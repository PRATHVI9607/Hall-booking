import { uuid } from 'expo';
import { Image } from 'expo-image';

import { encodeWebp, fitWithin, type Size } from '@/lib/images';
import { supabase } from '@/lib/supabase';

import type { HallPhoto } from './types';

/** PRD §4.3 / §12.4: 3–20 photos; full ≤ 1600 px (~250 KB), thumb ≤ 480 px (~30 KB). */
export const MIN_PHOTOS = 3;
export const MAX_PHOTOS = 20;

export const PHOTO_SIZES = {
  full: { maxSide: 1600, maxBytes: 300_000, qualities: [0.72, 0.6, 0.5] },
  thumb: { maxSide: 480, maxBytes: 40_000, qualities: [0.6, 0.5, 0.4] },
} as const;

export { fitWithin };

/** Output sizes for one picked photo. */
export function resizePlan(source: Size): { full: Size; thumb: Size } {
  return {
    full: fitWithin(source, PHOTO_SIZES.full.maxSide),
    thumb: fitWithin(source, PHOTO_SIZES.thumb.maxSide),
  };
}

/**
 * Resizes, compresses and uploads one photo to `hall-photos/halls/{hall_id}/…` (PRD §10.8),
 * then adds its hall_photos row. Cleans up the uploaded files if the row cannot be written.
 */
export async function uploadHallPhoto(
  hallId: string,
  picked: { uri: string; width: number; height: number },
  position: number,
): Promise<void> {
  const plan = resizePlan(picked);
  const full = await encodeWebp(picked.uri, plan.full, PHOTO_SIZES.full);
  const thumb = await encodeWebp(picked.uri, plan.thumb, PHOTO_SIZES.thumb);
  // expo-image generates blurhash on Android and iOS; a failure just means no placeholder.
  const blurhash = await Image.generateBlurhashAsync(thumb.uri, [4, 3]).catch(() => null);

  const id = uuid.v4();
  const path = `halls/${hallId}/${id}.webp`;
  const thumbPath = `halls/${hallId}/${id}_thumb.webp`;
  const bucket = supabase.storage.from('hall-photos');
  const options = { contentType: 'image/webp', upsert: false };
  const up1 = await bucket.upload(path, full.bytes, options);
  if (up1.error) throw up1.error;
  const up2 = await bucket.upload(thumbPath, thumb.bytes, options);
  if (up2.error) {
    await bucket.remove([path]);
    throw up2.error;
  }
  const { error } = await supabase.from('hall_photos').insert({
    hall_id: hallId,
    path,
    thumb_path: thumbPath,
    blurhash,
    width: full.width,
    height: full.height,
    position,
  });
  if (error) {
    await bucket.remove([path, thumbPath]);
    throw error;
  }
}

export async function deleteHallPhoto(photo: HallPhoto): Promise<void> {
  const { error } = await supabase.from('hall_photos').delete().eq('id', photo.id);
  if (error) throw error;
  // The row is gone either way; an orphaned file is harmless and not worth failing the delete.
  await supabase.storage.from('hall-photos').remove([photo.path, photo.thumb_path]);
}

/** Writes positions 0..n-1 in the given order (first = cover). */
export async function reorderHallPhotos(ordered: HallPhoto[]): Promise<void> {
  const changed = ordered.filter((p, i) => p.position !== i);
  const results = await Promise.all(
    changed.map((p) =>
      supabase
        .from('hall_photos')
        .update({ position: ordered.indexOf(p) })
        .eq('id', p.id),
    ),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
}

/** Moves item `from` one step up/down, or to the front with to = 0. */
export function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}
