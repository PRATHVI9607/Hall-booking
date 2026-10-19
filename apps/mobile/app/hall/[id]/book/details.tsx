import { zodResolver } from '@hookform/resolvers/zod';
import { eventDetailsSchema } from '@mantapa/shared';
import { router, useLocalSearchParams } from 'expo-router';
import Lock from 'lucide-react-native/icons/lock';
import { useEffect, useMemo } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { BottomBar } from '@/components/ui/bottom-bar';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { FormInput } from '@/components/ui/form-input';
import { Screen } from '@/components/ui/screen';
import { Stepper } from '@/components/ui/stepper';
import { Text } from '@/components/ui/text';
import { TopBar } from '@/components/ui/top-bar';
import { useHall } from '@/features/halls/hooks';
import { useProfile } from '@/features/profile/api';
import i18n from '@/i18n';
import { useBookingDraft } from '@/stores/booking-draft';
import { useColors } from '@/theme/hooks';

/** Step 2 of 3 (PRD §4.2). Values are saved to the draft as typed, so Back keeps them. */
export default function EventDetailsScreen() {
  const { t } = useTranslation();
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const hall = useHall(id).data?.hall;
  const profile = useProfile().data;
  const { slot, event, bookingId, setEvent } = useBookingDraft();
  const locked = !!bookingId;
  const maxGuests = hall?.max_guests ?? 10_000;

  const schema = useMemo(
    () =>
      eventDetailsSchema.extend({
        event_type: z.string().trim().min(1, i18n.t('validation.eventType')).max(60),
        guest_count: z
          .number()
          .int()
          .min(1)
          .max(maxGuests, i18n.t('validation.guestsMax', { max: maxGuests })),
        contact_name: z.string().trim().min(1, i18n.t('validation.nameRequired')).max(100),
        contact_phone: z
          .string()
          .trim()
          .regex(/^(\+91)?[6-9]\d{9}$/, i18n.t('validation.phone')),
      }),
    [maxGuests],
  );

  const { control, handleSubmit, reset, getValues } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      event_type: event?.event_type ?? '',
      guest_count: event?.guest_count ?? Math.min(100, maxGuests),
      contact_name: event?.contact_name ?? '',
      contact_phone: event?.contact_phone ?? '',
      notes: event?.notes ?? '',
    },
  });

  // Prefill contact from the profile once it loads, without overwriting what the user typed.
  useEffect(() => {
    if (!profile) return;
    const v = getValues();
    reset({
      ...v,
      contact_name: v.contact_name || profile.full_name,
      contact_phone: v.contact_phone || (profile.phone ?? ''),
    });
  }, [profile, reset, getValues]);

  const values = useWatch({ control });
  useEffect(() => setEvent(values), [values, setEvent]);

  if (!slot) {
    return (
      <Screen>
        <TopBar />
        <EmptyState
          title={t('booking.noSlotTitle')}
          actionLabel={t('booking.pickSlot')}
          onAction={() => router.replace({ pathname: '/hall/[id]/book/slot', params: { id } })}
        />
      </Screen>
    );
  }

  const allowed = hall?.allowed_event_types ?? [];
  const submit = handleSubmit((values) => {
    setEvent(values);
    router.push({ pathname: '/hall/[id]/book/review', params: { id } });
  });

  return (
    <View className="flex-1 bg-bg">
      <Screen scroll className="gap-5 pb-section">
        <TopBar title={t('booking.detailsTitle')} subtitle={t('booking.step', { n: 2 })} />
        {locked ? (
          <View className="flex-row gap-2 rounded-input bg-surface-2 p-3" accessibilityRole="text">
            <Lock color={c['ink-muted']} size={16} />
            <Text variant="secondary" className="flex-1">
              {t('booking.detailsLocked')}
            </Text>
          </View>
        ) : null}
        <View
          pointerEvents={locked ? 'none' : 'auto'}
          className={`gap-5 ${locked ? 'opacity-60' : ''}`}
        >
          <Controller
            control={control}
            name="event_type"
            render={({ field, fieldState }) =>
              allowed.length > 0 ? (
                <View className="gap-2">
                  <Text variant="secondary" className="font-semibold">
                    {t('booking.eventType')}
                  </Text>
                  <View className="flex-row flex-wrap gap-2">
                    {allowed.map((type) => (
                      <Chip
                        key={type}
                        label={type}
                        selected={field.value === type}
                        onPress={() => field.onChange(type)}
                      />
                    ))}
                  </View>
                  {fieldState.error ? (
                    <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
                      {fieldState.error.message}
                    </Text>
                  ) : null}
                </View>
              ) : (
                <FormInput control={control} name="event_type" label={t('booking.eventType')} />
              )
            }
          />
          <Controller
            control={control}
            name="guest_count"
            render={({ field, fieldState }) => (
              <View className="gap-1">
                <Stepper
                  label={t('booking.guests')}
                  value={field.value}
                  onChange={field.onChange}
                  min={1}
                  max={maxGuests}
                  step={field.value >= 100 ? 25 : 10}
                />
                <Text variant="caption" tone={fieldState.error ? 'danger' : 'muted'}>
                  {fieldState.error?.message ?? t('booking.guestsHint', { max: maxGuests })}
                </Text>
              </View>
            )}
          />
          <FormInput
            control={control}
            name="contact_name"
            label={t('booking.contactName')}
            autoComplete="name"
          />
          <FormInput
            control={control}
            name="contact_phone"
            label={t('booking.contactPhone')}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
          />
          <FormInput
            control={control}
            name="notes"
            label={t('booking.notes')}
            placeholder={t('booking.notesPlaceholder')}
            multiline
            maxLength={500}
            textAlignVertical="top"
            className="min-h-24 flex-1 px-4 py-3 font-sans text-body text-ink"
          />
        </View>
      </Screen>
      <BottomBar>
        <Button label={t('booking.continue')} onPress={() => void submit()} />
      </BottomBar>
    </View>
  );
}
