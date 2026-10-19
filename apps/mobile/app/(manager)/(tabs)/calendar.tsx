import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import { addLocalDays, formatDay, localInstant, todayIn } from '@mantapa/shared';
import * as Haptics from 'expo-haptics';
import CalendarOff from 'lucide-react-native/icons/calendar-off';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import Lock from 'lucide-react-native/icons/lock';
import { useMemo, useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AvailabilityMonth, type MonthDays } from '@/components/domain/availability-month';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Screen } from '@/components/ui/screen';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { monthRange, monthsBetween, toMonthDays } from '@/features/booking/availability';
import { useAvailability } from '@/features/halls/hooks';
import { BlockSheetContent } from '@/features/manage/block-sheet';
import { ManagerBookingRow } from '@/features/manage/booking-row';
import {
  useBlocks,
  useDeleteBlock,
  useManagerBookings,
  useMyHalls,
  useRefetchOnFocus,
} from '@/features/manage/hooks';
import { NoHalls } from '@/features/manage/no-halls';
import { parseTstzRange } from '@/features/manage/ranges';
import type { HallBlock, ManagerBooking } from '@/features/manage/types';
import { errorMessage } from '@/lib/errors';
import { formatTimeRange } from '@/lib/format';
import { useColors } from '@/theme/hooks';

type View_ = 'month' | 'week';

/** Monday of the week containing `date` (hall-local 'YYYY-MM-DD'). */
function weekStart(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return addLocalDays(date, -dow);
}

function DayAgenda({
  date,
  bookings,
  blocks,
  timezone,
  onBlock,
  onUnblock,
}: {
  date: string;
  bookings: ManagerBooking[];
  blocks: HallBlock[];
  timezone: string;
  onBlock?: (date: string) => void;
  onUnblock: (b: HallBlock) => void;
}) {
  const { t } = useTranslation();
  const c = useColors();
  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between">
        <Text variant="heading" accessibilityRole="header">
          {formatDay(date)}
        </Text>
        {onBlock ? (
          <Button
            variant="ghost"
            label={t('mcal.blockDay')}
            icon={<CalendarOff color={c.accent} size={18} />}
            onPress={() => onBlock(date)}
          />
        ) : null}
      </View>
      {blocks.map((b) => {
        const r = parseTstzRange(b.range);
        return (
          <View
            key={b.id}
            className="flex-row items-center gap-3 rounded-card border border-line bg-surface-2 p-3"
          >
            <Lock color={c['ink-muted']} size={18} />
            <View className="flex-1" accessible>
              <Text variant="secondary" className="font-semibold">
                {t('mcal.blocked')}
                {r ? ` · ${formatTimeRange(r.start, r.end, timezone)}` : ''}
              </Text>
              <Text variant="caption" tone="muted">
                {b.reason}
              </Text>
            </View>
            <Button variant="ghost" label={t('mcal.unblock')} onPress={() => onUnblock(b)} />
          </View>
        );
      })}
      {bookings.map((b) => (
        <ManagerBookingRow key={b.id} b={b} timezone={timezone} showDate={false} />
      ))}
      {bookings.length === 0 && blocks.length === 0 ? (
        <Text variant="secondary" tone="muted">
          {t('mcal.free')}
        </Text>
      ) : null}
    </View>
  );
}

/** Month/week view of one hall (PRD §4.3): tap a day for its bookings, long-press to block. */
export default function Calendar() {
  const { t } = useTranslation();
  const c = useColors();
  const halls = useMyHalls();
  const [hallId, setHallId] = useState<string | null>(null);
  const hall = halls.data?.find((h) => h.id === hallId) ?? halls.data?.[0] ?? null;
  const tz = hall?.timezone ?? 'Asia/Kolkata';
  const today = todayIn(tz);
  const months = useMemo(
    () => monthsBetween(addLocalDays(today, -62), addLocalDays(today, 300)),
    [today],
  );
  const [mode, setMode] = useState<View_>('month');
  const [selected, setSelected] = useState(today);
  const [visible, setVisible] = useState(today.slice(0, 7));
  const [blockDate, setBlockDate] = useState<string | null>(null);
  const sheet = useRef<BottomSheetModal>(null);
  const unblock = useDeleteBlock();

  const [monthFrom, monthTo] = monthRange(visible);
  const week = weekStart(selected);
  const from = mode === 'month' ? monthFrom : week;
  const to = mode === 'month' ? monthTo : addLocalDays(week, 6);
  const fromIso = localInstant(from, '00:00', tz);
  const toIso = localInstant(to, '24:00', tz);

  const availability = useAvailability(hall?.id ?? '', monthFrom, monthTo, {
    enabled: !!hall && mode === 'month',
  });
  const bookings = useManagerBookings(hall ? [hall.id] : [], fromIso, toIso);
  const blocks = useBlocks(hall?.id ?? null, fromIso, toIso);
  const refetch = () => Promise.all([availability.refetch(), bookings.refetch(), blocks.refetch()]);
  useRefetchOnFocus(refetch);

  const days = useMemo<Record<string, MonthDays>>(
    () => (availability.data ? { [visible]: toMonthDays(availability.data.days, today) } : {}),
    [availability.data, visible, today],
  );

  const byDay = new Map<string, ManagerBooking[]>();
  for (const b of bookings.data ?? []) {
    const d = todayIn(tz, b.starts_at);
    byDay.set(d, [...(byDay.get(d) ?? []), b]);
  }
  const blocksOn = (date: string) => {
    const start = Date.parse(localInstant(date, '00:00', tz));
    const end = Date.parse(localInstant(date, '24:00', tz));
    return (blocks.data ?? []).filter((b) => {
      const r = parseTstzRange(b.range);
      return !!r && r.start < end && r.end > start;
    });
  };

  const openBlock = (date: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    setBlockDate(date);
    sheet.current?.present();
  };
  const onSelect = (date: string) => {
    void Haptics.selectionAsync().catch(() => undefined);
    setSelected(date);
  };
  const confirmUnblock = (b: HallBlock) =>
    Alert.alert(t('mcal.unblockTitle'), b.reason, [
      { text: t('common.notNow'), style: 'cancel' },
      {
        text: t('mcal.unblock'),
        style: 'destructive',
        onPress: () =>
          unblock.mutate(b.id, {
            onSuccess: () => toast(t('mcal.unblocked')),
            onError: (err) => toast.error(errorMessage(err)),
          }),
      },
    ]);

  const title = (
    <Text variant="title" accessibilityRole="header" className="pb-3 pt-2">
      {t('tabs.calendar')}
    </Text>
  );
  if (halls.isPending) {
    return (
      <Screen>
        {title}
        <Skeleton className="h-80 w-full" />
      </Screen>
    );
  }
  if (!hall) {
    return (
      <Screen>
        {title}
        <NoHalls error={halls.error} onRetry={() => void halls.refetch()} />
      </Screen>
    );
  }

  const loadError = availability.error ?? bookings.error ?? blocks.error;
  const weekDays = Array.from({ length: 7 }, (_, i) => addLocalDays(week, i));

  return (
    <Screen>
      <ScrollView
        className="-mx-gutter"
        contentContainerClassName="pb-section"
        refreshControl={
          <RefreshControl
            refreshing={bookings.isRefetching}
            onRefresh={() => void refetch()}
            colors={[c.accent]}
            progressBackgroundColor={c.surface}
          />
        }
      >
        <View className="px-gutter">
          {title}
          {(halls.data?.length ?? 0) > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-2 pb-3"
            >
              {halls.data!.map((h) => (
                <Chip
                  key={h.id}
                  label={h.name}
                  selected={h.id === hall.id}
                  onPress={() => setHallId(h.id)}
                />
              ))}
            </ScrollView>
          ) : null}
          <View
            accessibilityRole="tablist"
            className="mb-3 flex-row rounded-input bg-surface-2 p-1"
          >
            {(['month', 'week'] as const).map((m) => (
              <Pressable
                key={m}
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === m }}
                onPress={() => setMode(m)}
                className={`min-h-11 flex-1 items-center justify-center rounded-badge ${mode === m ? 'bg-surface' : ''}`}
              >
                <Text
                  variant="secondary"
                  tone={mode === m ? 'ink' : 'muted'}
                  className={mode === m ? 'font-semibold' : ''}
                >
                  {t(`mcal.${m}`)}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {loadError ? (
          <View className="gap-2 px-gutter pb-3">
            <Text tone="danger">{errorMessage(loadError)}</Text>
            <Button variant="secondary" label={t('common.retry')} onPress={() => void refetch()} />
          </View>
        ) : null}

        {mode === 'month' ? (
          <>
            <AvailabilityMonth
              key={hall.id}
              months={months}
              days={days}
              today={today}
              selected={selected}
              onSelect={onSelect}
              onMonthChange={setVisible}
              initialMonth={visible}
              selectAny
              onLongPress={openBlock}
            />
            <Text variant="caption" tone="muted" className="px-gutter pt-2">
              {t('mcal.hint')}
            </Text>
            <View className="px-gutter pt-4">
              {selected.startsWith(visible) ? (
                bookings.isPending ? (
                  <Skeleton className="h-24 w-full" />
                ) : (
                  <DayAgenda
                    date={selected}
                    bookings={byDay.get(selected) ?? []}
                    blocks={blocksOn(selected)}
                    timezone={tz}
                    onBlock={selected >= today ? openBlock : undefined}
                    onUnblock={confirmUnblock}
                  />
                )
              ) : null}
            </View>
          </>
        ) : (
          <View className="gap-5 px-gutter">
            <View className="flex-row items-center justify-between">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('mcal.prevWeek')}
                onPress={() => setSelected(addLocalDays(week, -7))}
                className="h-12 w-12 items-center justify-center"
              >
                <ChevronLeft color={c.ink} size={22} />
              </Pressable>
              <Text variant="heading" accessibilityLiveRegion="polite">
                {t('mcal.weekOf', { from: formatDay(week), to: formatDay(addLocalDays(week, 6)) })}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('mcal.nextWeek')}
                onPress={() => setSelected(addLocalDays(week, 7))}
                className="h-12 w-12 items-center justify-center"
              >
                <ChevronRight color={c.ink} size={22} />
              </Pressable>
            </View>
            {bookings.isPending ? (
              <Skeleton className="h-64 w-full" />
            ) : (
              weekDays.map((d) => (
                <DayAgenda
                  key={d}
                  date={d}
                  bookings={byDay.get(d) ?? []}
                  blocks={blocksOn(d)}
                  timezone={tz}
                  onBlock={d >= today ? openBlock : undefined}
                  onUnblock={confirmUnblock}
                />
              ))
            )}
          </View>
        )}
      </ScrollView>
      <Sheet ref={sheet} onDismiss={() => setBlockDate(null)}>
        <BlockSheetContent
          halls={[hall]}
          hallId={hall.id}
          date={blockDate}
          onDone={() => sheet.current?.dismiss()}
        />
      </Sheet>
    </Screen>
  );
}
