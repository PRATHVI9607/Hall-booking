import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import ArrowLeft from 'lucide-react-native/icons/arrow-left';
import ArrowRight from 'lucide-react-native/icons/arrow-right';
import ImagePlus from 'lucide-react-native/icons/image-plus';
import Star from 'lucide-react-native/icons/star';
import Trash from 'lucide-react-native/icons/trash';
import { useState } from 'react';
import { Controller } from 'react-hook-form';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { FormInput } from '@/components/ui/form-input';
import { Input } from '@/components/ui/input';
import { SectionHeader } from '@/components/ui/section-header';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { EVENT_TYPES } from '@/features/halls/facilities';
import { errorMessage } from '@/lib/errors';
import { photoUrl } from '@/lib/photos';
import { useColors } from '@/theme/hooks';

import { submitHallForReview, updateHall } from '../api';
import { type StepKey, submitChecklist } from '../checklist';
import { ChecklistCard } from '../checklist-card';
import { FieldGroup } from '../fields';
import { useHallPrivate } from '../hooks';
import {
  deleteHallPhoto,
  MAX_PHOTOS,
  MIN_PHOTOS,
  move,
  reorderHallPhotos,
  uploadHallPhoto,
} from '../photos';
import { rulesPatch, rulesSchema, rulesValues, type RulesValues } from '../schemas';
import { StepShell, useStepForm } from '../step-form';
import type { HallPhoto } from '../types';
import { autosaves, type StepProps, useHallSaved } from './shared';

function IconButton({
  label,
  onPress,
  disabled,
  children,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`h-12 flex-1 items-center justify-center ${disabled ? 'opacity-30' : ''}`}
    >
      {children}
    </Pressable>
  );
}

/** Upload, reorder (cover first) and delete photos. Changes save immediately. */
function PhotoManager({ hallId, photos }: { hallId: string; photos: HallPhoto[] }) {
  const { t } = useTranslation();
  const c = useColors();
  const saved = useHallSaved();
  const { width } = useWindowDimensions();
  const size = Math.floor((width - 16 * 2 - 12) / 2);
  const [busy, setBusy] = useState<'upload' | 'order' | 'delete' | null>(null);
  const [progress, setProgress] = useState<string | null>(null);

  const run = async (
    label: 'upload' | 'order' | 'delete',
    fn: () => Promise<void>,
    done?: string,
  ) => {
    setBusy(label);
    try {
      await fn();
      if (done) toast(done);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      await saved(hallId);
      setBusy(null);
      setProgress(null);
    }
  };

  const add = async () => {
    const room = MAX_PHOTOS - photos.length;
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: room,
      quality: 1,
      exif: false,
    });
    if (picked.canceled) return;
    const assets = picked.assets.slice(0, room);
    let added = 0;
    await run('upload', async () => {
      for (const [i, asset] of assets.entries()) {
        setProgress(t('wizard.photos.uploading', { n: i + 1, total: assets.length }));
        await uploadHallPhoto(hallId, asset, photos.length + i);
        added += 1;
      }
    });
    if (added) toast(t('wizard.photos.added', { count: added }));
  };

  const reorder = (from: number, to: number) =>
    run('order', () => reorderHallPhotos(move(photos, from, to)), t('wizard.photos.reordered'));

  return (
    <View className="gap-3">
      <Text variant="secondary" tone="muted">
        {t('wizard.photos.hint', { min: MIN_PHOTOS, max: MAX_PHOTOS })}
      </Text>
      <View className="flex-row flex-wrap gap-3">
        {photos.map((p, i) => (
          <View
            key={p.id}
            style={{ width: size }}
            className="overflow-hidden rounded-card border border-line bg-surface"
          >
            <Image
              source={{ uri: photoUrl(p.thumb_path) }}
              placeholder={p.blurhash ? { blurhash: p.blurhash } : undefined}
              contentFit="cover"
              style={{ width: size, height: Math.round(size * 0.75) }}
              accessibilityLabel={t('hall.photoOf', { n: i + 1, total: photos.length })}
            />
            {i === 0 ? (
              <View className="absolute left-2 top-2 rounded-badge bg-accent px-2 py-0.5">
                <Text variant="caption" tone="accent-ink" className="font-semibold">
                  {t('wizard.photos.cover')}
                </Text>
              </View>
            ) : null}
            <View className="flex-row">
              <IconButton
                label={t('wizard.photos.makeCover', { n: i + 1 })}
                disabled={i === 0 || !!busy}
                onPress={() => void reorder(i, 0)}
              >
                <Star color={c.ink} size={18} />
              </IconButton>
              <IconButton
                label={t('wizard.photos.moveEarlier', { n: i + 1 })}
                disabled={i === 0 || !!busy}
                onPress={() => void reorder(i, i - 1)}
              >
                <ArrowLeft color={c.ink} size={18} />
              </IconButton>
              <IconButton
                label={t('wizard.photos.moveLater', { n: i + 1 })}
                disabled={i === photos.length - 1 || !!busy}
                onPress={() => void reorder(i, i + 1)}
              >
                <ArrowRight color={c.ink} size={18} />
              </IconButton>
              <IconButton
                label={t('wizard.photos.delete', { n: i + 1 })}
                disabled={!!busy}
                onPress={() =>
                  void run('delete', () => deleteHallPhoto(p), t('wizard.photos.deleted'))
                }
              >
                <Trash color={c.danger} size={18} />
              </IconButton>
            </View>
          </View>
        ))}
      </View>
      {progress ? (
        <Text variant="secondary" tone="muted" accessibilityLiveRegion="polite">
          {progress}
        </Text>
      ) : null}
      <Button
        variant="secondary"
        label={t('wizard.photos.add')}
        icon={<ImagePlus color={c.ink} size={18} />}
        loading={busy === 'upload'}
        disabled={photos.length >= MAX_PHOTOS || !!busy}
        onPress={() => void add()}
      />
    </View>
  );
}

/** Event types: common ones as chips, plus any the manager types in. */
function EventTypes({
  value,
  onChange,
  error,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  error?: string;
}) {
  const { t } = useTranslation();
  const [custom, setCustom] = useState('');
  const options = [...new Set([...EVENT_TYPES, ...value])];
  const add = () => {
    const v = custom.trim().slice(0, 60);
    if (v && !value.includes(v)) onChange([...value, v]);
    setCustom('');
  };
  return (
    <FieldGroup label={t('wizard.photos.eventTypes')} error={error}>
      <View className="flex-row flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o);
          return (
            <Chip
              key={o}
              label={o}
              selected={on}
              onPress={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}
            />
          );
        })}
      </View>
      <View className="flex-row items-end gap-2">
        <View className="flex-1">
          <Input
            label={t('wizard.photos.otherType')}
            value={custom}
            onChangeText={setCustom}
            onSubmitEditing={add}
            maxLength={60}
            returnKeyType="done"
          />
        </View>
        <Button variant="secondary" label={t('wizard.photos.addType')} onPress={add} />
      </View>
    </FieldGroup>
  );
}

/** Step 6: photos, house rules, allowed event types, then Submit for verification. */
export function PhotosStep({
  hall,
  mode,
  onDone,
  onFix,
}: StepProps & { onFix: (s: StepKey) => void }) {
  const { t } = useTranslation();
  const saved = useHallSaved();
  const { form, status, commit, flush, isDirty } = useStepForm({
    schema: rulesSchema,
    values: rulesValues(hall),
    save: async (v: RulesValues) => {
      await updateHall(hall.id, rulesPatch(v));
      await saved(hall.id);
    },
    autosave: autosaves(hall),
  });
  const { control } = form;
  const submitting = mode === 'wizard';
  const priv = useHallPrivate(hall.id, submitting);

  return (
    <StepShell
      step="photos"
      mode={mode}
      form={form}
      status={status}
      isDirty={isDirty}
      flush={flush}
      primaryLabel={submitting ? t('wizard.submit') : undefined}
      footer={
        submitting ? (
          <Text variant="caption" tone="muted">
            {t('wizard.submitHint')}
          </Text>
        ) : undefined
      }
      onSubmit={async (v) => {
        await commit(v);
        if (!submitting) {
          toast(t('wizard.saved'));
          return onDone(hall.id);
        }
        // HALL_INCOMPLETE is toasted by the shell; the checklist below says what is missing.
        await submitHallForReview(hall.id);
        await saved(hall.id);
        toast(t('wizard.submitted'));
        onDone(hall.id);
      }}
    >
      <SectionHeader title={t('wizard.photos.title')} />
      <PhotoManager hallId={hall.id} photos={hall.hall_photos} />
      <SectionHeader title={t('wizard.photos.rulesTitle')} />
      <FormInput
        control={control}
        name="rules"
        label={t('wizard.photos.rules')}
        placeholder={t('wizard.photos.rulesPlaceholder')}
        multiline
        maxLength={4000}
        textAlignVertical="top"
        className="min-h-28 px-4 py-3 font-sans text-body text-ink"
      />
      <Controller
        control={control}
        name="allowed_event_types"
        render={({ field, fieldState }) => (
          <EventTypes
            value={field.value}
            onChange={field.onChange}
            error={fieldState.error?.message}
          />
        )}
      />
      {submitting ? (
        <ChecklistCard items={submitChecklist(hall, !!priv.data?.upi_ready)} onFix={onFix} />
      ) : null}
    </StepShell>
  );
}
