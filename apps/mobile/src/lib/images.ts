import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export type Size = { width: number; height: number };

/** Scales so the longer side fits `maxSide`; never upscales. */
export function fitWithin({ width, height }: Size, maxSide: number): Size {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export type Encoded = Size & { uri: string; bytes: ArrayBuffer };

/** WebP at falling quality until it fits the byte budget (the last try is kept regardless). */
export async function encodeWebp(
  uri: string,
  size: Size,
  { qualities, maxBytes }: { qualities: readonly number[]; maxBytes: number },
): Promise<Encoded> {
  const context = ImageManipulator.manipulate(uri).resize(size);
  const image = await context.renderAsync();
  try {
    let out: Encoded | null = null;
    for (const compress of qualities) {
      const saved = await image.saveAsync({ format: SaveFormat.WEBP, compress });
      const bytes = await (await fetch(saved.uri)).arrayBuffer();
      out = { uri: saved.uri, width: saved.width, height: saved.height, bytes };
      if (bytes.byteLength <= maxBytes) break;
    }
    return out!;
  } finally {
    image.release();
    context.release();
  }
}
