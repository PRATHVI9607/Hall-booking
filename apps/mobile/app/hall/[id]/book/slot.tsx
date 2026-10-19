import { addLocalDays, formatDay, localInstant, todayIn } from '@mantapa/shared';
import { useQueries } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { AvailabilityMonth, type MonthDays } from '@/components/domain/availability-month';
import { SlotCard } from '@/components/domain/slot-card';
import { BottomBar } from '@/components/ui/bottom-bar';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { OfflineBanner } from '@/components/ui/offline-banner';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TopBar } from '@/components/ui/top-bar';
import { ensureCanBook } from '@/features/auth/gate';
import { monthRange, monthsBetween, toMonthDays } from '@/features/booking/availability';
import { HourlyPicker } from '@/features/booking/hourly-picker';
import { getAvailability, hallKeys } from '@/features/halls/api';
import { formatClockRange } from '@/features/halls/format';
import { useHall } from '@/features/halls/hooks';
import type { Availability, AvailabilityRule, SessionStatus } from '@/features/halls/types';
import { errorMessage } from '@/lib/errors';
import { formatINR, formatTimeRange } from '@/lib/format';
import { type SlotSelection, useBookingDraft } from '@/stores/booking-draft';

// One MonthDays object per fetched month, so memoised month pages skip re-rendering.
const monthCache = new WeakMap<Availability, { today: string; days: MonthDays }>();
function monthDaysFor(data: Availability, today: string): MonthDays {
  const hit = monthCache.get(data);
  if (hit?.today === today) return hit.days;
  const days = toMonthDays(data.days, today);
  monthCache.set(data, { today, days });
  return days;
}

/** Step 1 of 3: the signature availability month + slot cards (PRD §4.2, §13.4). */
export default function PickSlot() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { id, date: initialDate } = useLocalSearchParams<{ id: string; date?: string }>();
  const hall = useHall(id);
  const draft = useBookingDraft();
  const { startDraft, selectSlot } = draft;
  useEffect(() => startDraft(id), [id, startDraft]);

  const tz = hall.data?.hall.timezone ?? 'Asia/Kolkata';
  const today = useMemo(() => todayIn(tz), [tz]);
  const lastDay = addLocalDays(today, Math.min(hall.data?.hall.max_advance_days ?? 365, 365));
  const months = useMemo(() => monthsBetween(today, lastDay), [today, lastDay]);

  const draftDate = draft.hallId === id && draft.slot ? todayIn(tz, draft.slot.startsAt) : null;
  const [selected, setSelected] = useState<string | null>(initialDate ?? draftDate);
  const [visible, setVisible] = useState(() => (initialDate ?? draftDate ?? today).slice(0, 7));
  const [loaded, setLoaded] = useState<string[]>(() => [visible]);
  const onMonthChange = useCallback((m: string) => {
    setVisible(m);
    setLoaded((l) => (l.includes(m) ? l : [...l, m]));
  }, []);

  const results = useQueries({
    queries: loaded.map((m) => {
      const [from, to] = monthRange(m);
      return {
        queryKey: hallKeys.availability(id, from, to),
        queryFn: () => getAvailability(id, from, to),
        staleTime: 60_000,
        refetchOnMount: 'always' as const,
      };
    }),
  });

  const days: Record<string, MonthDays> = {};
  loaded.forEach((m, i) => {
    const data = results[i]?.data;
    if (data) days[m] = monthDaysFor(data, today);
  });

  const monthData = selected ? results[loaded.indexOf(selected.slice(0, 7))]?.data : undefined;
  const day = monthData?.days.find((d) => d.date === selected);
  const visibleQuery = results[loaded.indexOf(visible)];

  const onSelectDay = useCallback((d: string) => {
    void Haptics.selectionAsync().catch(() => undefined);
    setSelected(d);
  }, []);
  const pick = useCallback((slot: SlotSelection) => selectSlot(slot), [selectSlot]);

  const slotOnDay =
    draft.slot && selected && todayIn(tz, draft.slot.startsAt) === selected ? draft.slot : null;
  const next = `/hall/${id}/book/details`;

  if (hall.isPending) {
    return (
      <View className="flex-1 gap-4 bg-bg px-gutter" style={{ paddingTop: insets.top }}>
        <TopBar title={t('booking.pickTitle')} />
        <Skeleton className="h-80 w-full" />
      </View>
    );
  }
  if (!hall.data) {
    return (
      <View className="flex-1 bg-bg px-gutter" style={{ paddingTop: insets.top }}>
        <TopBar />
        <EmptyState
          title={t('hall.notFoundTitle')}
          body={hall.error ? errorMessage(hall.error) : undefined}
        />
      </View>
    );
  }

  const rules = monthData?.rules ?? [];
  const ruleById = (rid: string) => rules.find((r) => r.id === rid);

  return (
    <View className="flex-1 bg-bg">
      <View style={{ paddingTop: insets.top }} className="px-gutter">
        <OfflineBanner />
        <TopBar title={hall.data.hall.name} subtitle={t('booking.step', { n: 1 })} />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <AvailabilityMonth
          months={months}
          days={days}
          today={today}
          selected={selected}
          onSelect={onSelectDay}
          onMonthChange={onMonthChange}
          initialMonth={visible}
        />
        {visibleQuery?.isError && !visibleQuery.data ? (
          <View className="px-gutter pt-3">
            <Text tone="danger" variant="secondary">
              {errorMessage(visibleQuery.error)}
            </Text>
            <Button
              variant="ghost"
              label={t('common.retry')}
              onPress={() => void visibleQuery.refetch()}
            />
          </View>
        ) : null}
        <View className="gap-3 px-gutter pt-section">
          {!selected ? (
            <Text tone="muted">{t('booking.pickDayHint')}</Text>
          ) : !day ? (
            <Skeleton className="h-16 w-full" />
          ) : (
            <Animated.View
              key={selected}
              entering={FadeInDown.springify().damping(18).reduceMotion(ReduceMotion.System)}
              className="gap-3"
            >
              <Text variant="heading" accessibilityRole="header">
                {formatDay(selected, true)}
              </Text>
              {day.mult !== 1 ? (
                <Text variant="caption" tone="muted">
                  {t('booking.specialPricing')}
                </Text>
              ) : null}
              {day.sessions.map((s) => {
                const rule = ruleById(s.rule);
                if (!rule) return null;
                return (
                  <SessionSlot
                    key={s.rule}
                    rule={rule}
                    status={s.status}
                    date={selected}
                    timezone={tz}
                    multiplier={day.mult}
                    selected={slotOnDay?.slotRuleId === rule.id}
                    onPick={pick}
                  />
                );
              })}
              {day.hourly.map((h) => {
                const rule = ruleById(h.rule);
                return rule ? (
                  <HourlyPicker
                    key={`${selected}-${h.rule}`}
                    rule={rule}
                    free={h.free}
                    date={selected}
                    timezone={tz}
                    multiplier={day.mult}
                    value={slotOnDay}
                    onChange={pick}
                  />
                ) : null;
              })}
              <Text variant="caption" tone="muted">
                {t('booking.timesNote', { tz })}
              </Text>
            </Animated.View>
          )}
        </View>
      </ScrollView>
      <BottomBar>
        <View className="gap-2">
          {slotOnDay ? (
            <Text variant="secondary" tone="muted" className="text-center">
              {`${formatDay(selected!, true)} · ${formatTimeRange(slotOnDay.startsAt, slotOnDay.endsAt, tz)}`}
            </Text>
          ) : null}
          <Button
            label={t('booking.continue')}
            disabled={!slotOnDay}
            onPress={() =>
              ensureCanBook(next) &&
              router.push({ pathname: '/hall/[id]/book/details', params: { id } })
            }
          />
        </View>
      </BottomBar>
    </View>
  );
}

function SessionSlot({
  rule,
  status,
  date,
  timezone,
  multiplier,
  selected,
  onPick,
}: {
  rule: AvailabilityRule;
  status: SessionStatus;
  date: string;
  timezone: string;
  multiplier: number;
  selected: boolean;
  onPick: (slot: SlotSelection) => void;
}) {
  const { t } = useTranslation();
  const onPress = useCallback(() => {
    void Haptics.selectionAsync().catch(() => undefined);
    onPick({
      slotRuleId: rule.id,
      startsAt: localInstant(date, rule.start, timezone),
      endsAt: localInstant(date, rule.end, timezone),
    });
  }, [onPick, rule, date, timezone]);
  return (
    <SlotCard
      label={rule.label ?? t('slot.session')}
      timeRange={formatClockRange(rule.start, rule.end)}
      price={formatINR(Math.round((rule.price_paise ?? 0) * multiplier))}
      status={status}
      selected={selected}
      onPress={onPress}
    />
  );
}
