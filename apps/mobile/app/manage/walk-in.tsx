import {
  addLocalDays,
  formatDay,
  formatINR,
  indianMobileSchema,
  localInstant,
  todayIn,
} from '@mantapa/shared';
import { useQueryClient } from '@tanstack/react-query';
import { uuid } from 'expo';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { ScrollView as GestureScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { SlotCard } from '@/components/domain/slot-card';
import { BottomBar } from '@/components/ui/bottom-bar';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Input } from '@/components/ui/input';
import { OfflineBanner } from '@/components/ui/offline-banner';
import { SectionHeader } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Stepper } from '@/components/ui/stepper';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TopBar } from '@/components/ui/top-bar';
import { HourlyPicker } from '@/features/booking/hourly-picker';
import { formatClockRange } from '@/features/halls/format';
import { useAvailability } from '@/features/halls/hooks';
import { createWalkIn } from '@/features/manage/api';
import { useMyHalls } from '@/features/manage/hooks';
import { errorMessage } from '@/lib/errors';
import { useIsOnline } from '@/lib/network';
import type { SlotSelection } from '@/stores/booking-draft';

type Method = 'none' | 'cash' | 'upi';

/**
 * Walk-in booking at the counter (PRD §4.3): pick a free slot, the customer's details and
 * whether the advance was paid. create_walk_in_booking enforces the same overlap rules,
 * slot rules and price snapshot as any booking.
 */
export default function WalkIn() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const online = useIsOnline();
  const qc = useQueryClient();
  const halls = useMyHalls();
  const active = useMemo(
    () => (halls.data ?? []).filter((h) => h.status === 'active'),
    [halls.data],
  );
  const [hallId, setHallId] = useState<string | null>(null);
  const hall = active.find((h) => h.id === hallId) ?? active[0] ?? null;
  const tz = hall?.timezone ?? 'Asia/Kolkata';
  const today = todayIn(tz);
  const dates = useMemo(
    () => Array.from({ length: 90 }, (_, i) => addLocalDays(today, i)),
    [today],
  );
  const [date, setDate] = useState(today);
  const availability = useAvailability(hall?.id ?? '', date, date, {
    enabled: !!hall,
    fresh: true,
  });
  const day = availability.data?.days[0];
  const rules = availability.data?.rules ?? [];

  const [slot, setSlot] = useState<SlotSelection | null>(null);
  const [eventType, setEventType] = useState('');
  const [guests, setGuests] = useState(50);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [method, setMethod] = useState<Method>('none');
  const [utr, setUtr] = useState('');
  const [key] = useState(() => uuid.v4());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickHall = (id: string) => {
    setHallId(id);
    setSlot(null);
  };
  const pickDate = (d: string) => {
    setDate(d);
    setSlot(null);
  };

  const save = async () => {
    if (!hall || !slot) return setError(t('walkin.pickSlot'));
    if (!eventType.trim() || !name.trim()) return setError(errorMessage('VALIDATION_FAILED'));
    if (!indianMobileSchema.safeParse(phone).success) return setError(t('validation.phone'));
    if (!online) return setError(errorMessage('NETWORK_OFFLINE'));
    setBusy(true);
    setError(null);
    try {
      const b = await createWalkIn({
        hallId: hall.id,
        slotRuleId: slot.slotRuleId,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        eventType: eventType.trim(),
        guests,
        name: name.trim(),
        phone: phone.trim(),
        notes,
        method,
        utr,
        idempotencyKey: key,
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['manage'] }),
        qc.invalidateQueries({ queryKey: ['availability'] }),
      ]);
      toast(t('walkin.saved'));
      router.replace({ pathname: '/manage/booking/[id]', params: { id: b.id } });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="flex-1 bg-bg">
      <View style={{ paddingTop: insets.top }} className="px-gutter">
        <OfflineBanner />
        <TopBar title={t('walkin.title')} />
      </View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-4 px-gutter pb-section"
        >
          <Text variant="secondary" tone="muted">
            {t('walkin.intro')}
          </Text>
          {active.length > 1 ? (
            <View className="flex-row flex-wrap gap-2">
              {active.map((h) => (
                <Chip
                  key={h.id}
                  label={h.name}
                  selected={h.id === hall?.id}
                  onPress={() => pickHall(h.id)}
                />
              ))}
            </View>
          ) : null}

          <SectionHeader title={t('walkin.date')} />
          <GestureScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-2"
          >
            {dates.map((d) => (
              <Chip
                key={d}
                label={formatDay(d)}
                selected={d === date}
                onPress={() => pickDate(d)}
              />
            ))}
          </GestureScrollView>

          <SectionHeader title={t('walkin.slot')} />
          {!hall || availability.isPending ? (
            <Skeleton className="h-16 w-full" />
          ) : availability.isError ? (
            <Text tone="danger">{errorMessage(availability.error)}</Text>
          ) : day && (day.sessions.length || day.hourly.length) ? (
            <View className="gap-3">
              {day.sessions.map((s) => {
                const rule = rules.find((r) => r.id === s.rule);
                if (!rule) return null;
                const pick = {
                  slotRuleId: rule.id,
                  startsAt: localInstant(date, rule.start, tz),
                  endsAt: localInstant(date, rule.end, tz),
                };
                return (
                  <SlotCard
                    key={s.rule}
                    label={rule.label ?? t('slot.session')}
                    timeRange={formatClockRange(rule.start, rule.end)}
                    price={formatINR(Math.round((rule.price_paise ?? 0) * day.mult))}
                    status={s.status}
                    selected={slot?.slotRuleId === rule.id && slot.startsAt === pick.startsAt}
                    onPress={() => setSlot(pick)}
                  />
                );
              })}
              {day.hourly.map((h) => {
                const rule = rules.find((r) => r.id === h.rule);
                return rule ? (
                  <HourlyPicker
                    key={`${date}-${h.rule}`}
                    rule={rule}
                    free={h.free}
                    date={date}
                    timezone={tz}
                    multiplier={day.mult}
                    value={slot}
                    onChange={setSlot}
                  />
                ) : null;
              })}
            </View>
          ) : (
            <Text tone="muted">{t('walkin.noSlots')}</Text>
          )}

          <SectionHeader title={t('walkin.event')} />
          <Input
            label={t('walkin.event')}
            value={eventType}
            onChangeText={setEventType}
            maxLength={60}
          />
          <Stepper
            label={t('walkin.guests')}
            value={guests}
            onChange={setGuests}
            min={1}
            max={100000}
          />
          <Input label={t('walkin.name')} value={name} onChangeText={setName} maxLength={120} />
          <Input
            label={t('walkin.phone')}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            maxLength={13}
          />
          <Input
            label={t('walkin.notes')}
            value={notes}
            onChangeText={setNotes}
            maxLength={1000}
            multiline
          />

          <SectionHeader title={t('walkin.payment')} />
          <View className="flex-row flex-wrap gap-2">
            {(['none', 'cash', 'upi'] as const).map((m) => (
              <Chip
                key={m}
                label={t(
                  m === 'none'
                    ? 'walkin.paymentNone'
                    : m === 'cash'
                      ? 'walkin.paymentCash'
                      : 'walkin.paymentUpi',
                )}
                selected={method === m}
                onPress={() => setMethod(m)}
              />
            ))}
          </View>
          {method === 'upi' ? (
            <Input
              label={t('walkin.utr')}
              value={utr}
              onChangeText={setUtr}
              keyboardType="number-pad"
              maxLength={16}
            />
          ) : null}
          {error ? (
            <Text variant="secondary" tone="danger" accessibilityLiveRegion="assertive">
              {error}
            </Text>
          ) : null}
        </ScrollView>
        <BottomBar>
          <Button
            label={t('walkin.save')}
            loading={busy}
            disabled={!slot}
            onPress={() => void save()}
          />
        </BottomBar>
      </KeyboardAvoidingView>
    </View>
  );
}
