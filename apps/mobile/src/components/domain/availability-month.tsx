import { tz } from '@date-fns/tz';
import { getDateLocale } from '@mantapa/shared';
import { format } from 'date-fns';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  useWindowDimensions,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui/text';
import { useColors } from '@/theme/hooks';

/** Day summary shown in the grid. `few` = some slots free, some taken. */
export type DayStatus = 'available' | 'few' | 'held' | 'pending' | 'booked' | 'closed' | 'past';
/** One tiny bar per session (or per hourly range), max three per day (PRD §13.4). */
export type BarStatus = 'available' | 'held' | 'pending' | 'booked' | 'closed';
export type DayView = { status: DayStatus; bars: BarStatus[]; free: number; total: number };
/** 'YYYY-MM' → 'YYYY-MM-DD' → view. Keep each month's object stable so pages stay memoised. */
export type MonthDays = Record<string, DayView>;

const TAPPABLE: ReadonlySet<DayStatus> = new Set(['available', 'few']);
const utc = { in: tz('UTC') };
const CELL_HEIGHT = 56;

function utcDate(date: string) {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

/** The 'YYYY-MM-DD' cells of a month grid, Monday first; null pads the first week. */
export function monthCells(month: string): (string | null)[] {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  ];
}

function Bar({ status }: { status: BarStatus }) {
  // Shape differs by status too, so status is never color alone: solid = free,
  // outlined = held/pending, thin = booked/closed.
  const look: Record<BarStatus, string> = {
    available: 'h-1 bg-accent',
    held: 'h-1.5 border border-warn',
    pending: 'h-1.5 border border-info',
    booked: 'h-0.5 bg-booked',
    closed: 'h-0.5 bg-line',
  };
  return <View className={`w-2 rounded-full ${look[status]}`} />;
}

type CellProps = {
  date: string;
  view: DayView | undefined;
  isToday: boolean;
  isSelected: boolean;
  onSelect: (date: string) => void;
  selectAny: boolean;
  onLongPress?: (date: string) => void;
};

const DayCell = memo(function DayCell({
  date,
  view,
  isToday,
  isSelected,
  onSelect,
  selectAny,
  onLongPress,
}: CellProps) {
  const { t } = useTranslation();
  const tappable = selectAny || (!!view && TAPPABLE.has(view.status));
  const dim =
    !view || view.status === 'past' || view.status === 'closed' || view.status === 'booked';
  const label = [
    format(utcDate(date), 'EEEE, d MMMM', { ...utc, locale: getDateLocale() }),
    isToday ? t('calendar.today') : null,
    view ? t(`calendar.status.${view.status}`) : t('common.loading'),
    view && view.total > 0 && TAPPABLE.has(view.status)
      ? t('calendar.freeCount', { free: view.free, total: view.total })
      : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !tappable, selected: isSelected }}
      accessibilityHint={onLongPress ? t('calendar.longPressHint') : undefined}
      disabled={!tappable}
      onPress={() => onSelect(date)}
      onLongPress={onLongPress ? () => onLongPress(date) : undefined}
      style={{ height: CELL_HEIGHT }}
      className="w-[14.2857%] items-center pt-1"
    >
      <View
        className={`h-9 w-9 items-center justify-center rounded-full ${isSelected ? 'bg-accent' : isToday ? 'border-2 border-accent' : ''}`}
      >
        <Text
          variant="secondary"
          tone={isSelected ? 'accent-ink' : dim ? 'muted' : 'ink'}
          className={`${isSelected || isToday ? 'font-semibold' : ''} ${view?.status === 'closed' ? 'line-through' : ''} ${view?.status === 'past' ? 'opacity-50' : ''}`}
          style={{ fontVariant: ['tabular-nums'] }}
          maxFontSizeMultiplier={1.15}
        >
          {Number(date.slice(8))}
        </Text>
      </View>
      <View className="mt-1 h-1.5 flex-row items-center gap-0.5">
        {view?.bars.slice(0, 3).map((bar, i) => (
          <Bar key={i} status={bar} />
        ))}
      </View>
    </Pressable>
  );
});

type PageProps = {
  month: string;
  days: MonthDays | undefined;
  today: string;
  selected: string | null;
  onSelect: (date: string) => void;
  width: number;
  selectAny: boolean;
  onLongPress?: (date: string) => void;
};

const MonthPage = memo(function MonthPage({
  month,
  days,
  today,
  selected,
  onSelect,
  width,
  selectAny,
  onLongPress,
}: PageProps) {
  const cells = useMemo(() => monthCells(month), [month]);
  return (
    <View style={{ width, height: CELL_HEIGHT * 6 }} className="flex-row flex-wrap px-gutter">
      {cells.map((date, i) =>
        date ? (
          <DayCell
            key={date}
            date={date}
            view={days?.[date]}
            isToday={date === today}
            isSelected={date === selected}
            onSelect={onSelect}
            selectAny={selectAny}
            onLongPress={onLongPress}
          />
        ) : (
          <View key={`pad-${i}`} className="w-[14.2857%]" style={{ height: CELL_HEIGHT }} />
        ),
      )}
    </View>
  );
});

const LEGEND: { key: DayStatus; bars: BarStatus[] }[] = [
  { key: 'available', bars: ['available'] },
  { key: 'few', bars: ['available', 'booked'] },
  { key: 'held', bars: ['held'] },
  { key: 'pending', bars: ['pending'] },
  { key: 'booked', bars: ['booked'] },
  { key: 'closed', bars: ['closed'] },
];

export function AvailabilityLegend() {
  const { t } = useTranslation();
  return (
    <View className="flex-row flex-wrap gap-x-4 gap-y-2 px-gutter">
      {LEGEND.map(({ key, bars }) => (
        <View key={key} className="flex-row items-center gap-1.5">
          <View className="flex-row gap-0.5">
            {bars.map((bar, i) => (
              <Bar key={i} status={bar} />
            ))}
          </View>
          <Text variant="caption" tone="muted">
            {t(`calendar.status.${key}`)}
          </Text>
        </View>
      ))}
    </View>
  );
}

type AvailabilityMonthProps = {
  /** 'YYYY-MM', in order. One page each. */
  months: string[];
  days: Record<string, MonthDays | undefined>;
  /** Hall-local today, 'YYYY-MM-DD'. */
  today: string;
  selected: string | null;
  onSelect: (date: string) => void;
  /** Fires with the visible month so the parent can load it (and its neighbours). */
  onMonthChange?: (month: string) => void;
  initialMonth?: string;
  /** Manager calendar: every day is tappable (past and full days too). */
  selectAny?: boolean;
  /** Manager calendar: long-press a day to block it. */
  onLongPress?: (date: string) => void;
};

/**
 * The signature availability month (PRD §13.4): paged months, up to three status bars per day,
 * today ringed, selected day filled. Past, closed and full days are not tappable.
 */
export function AvailabilityMonth({
  months,
  days,
  today,
  selected,
  onSelect,
  onMonthChange,
  initialMonth,
  selectAny = false,
  onLongPress,
}: AvailabilityMonthProps) {
  const { t } = useTranslation();
  const c = useColors();
  const { width } = useWindowDimensions();
  const list = useRef<FlatList<string>>(null);
  const [index, setIndex] = useState(() => Math.max(0, months.indexOf(initialMonth ?? '')));
  const month = months[index] ?? months[0]!;

  const go = useCallback(
    (next: number) => {
      const clamped = Math.min(months.length - 1, Math.max(0, next));
      setIndex(clamped);
      list.current?.scrollToIndex({ index: clamped, animated: true });
      onMonthChange?.(months[clamped]!);
    },
    [months, onMonthChange],
  );

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    if (next !== index && months[next]) {
      setIndex(next);
      onMonthChange?.(months[next]);
    }
  };

  const weekdays = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) =>
        format(new Date(Date.UTC(2024, 0, 1 + i)), 'EEEEEE', { ...utc, locale: getDateLocale() }),
      ),
    [],
  );

  const arrow = (dir: -1 | 1) => {
    const disabled = dir === -1 ? index === 0 : index === months.length - 1;
    const Icon = dir === -1 ? ChevronLeft : ChevronRight;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(dir === -1 ? 'calendar.prevMonth' : 'calendar.nextMonth')}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => go(index + dir)}
        className={`h-12 w-12 items-center justify-center ${disabled ? 'opacity-30' : ''}`}
      >
        <Icon color={c.ink} size={22} />
      </Pressable>
    );
  };

  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between px-2">
        {arrow(-1)}
        <Text variant="heading" accessibilityRole="header" accessibilityLiveRegion="polite">
          {format(utcDate(`${month}-01`), 'MMMM yyyy', { ...utc, locale: getDateLocale() })}
        </Text>
        {arrow(1)}
      </View>
      <View
        className="flex-row px-gutter"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {weekdays.map((d) => (
          <Text key={d} variant="caption" tone="muted" className="w-[14.2857%] text-center">
            {d}
          </Text>
        ))}
      </View>
      <FlatList
        ref={list}
        data={months}
        keyExtractor={(m) => m}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={index}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        initialNumToRender={1}
        windowSize={3}
        maxToRenderPerBatch={1}
        onMomentumScrollEnd={onScrollEnd}
        renderItem={({ item }) => (
          <MonthPage
            month={item}
            days={days[item]}
            today={today}
            selected={selected?.startsWith(item) ? selected : null}
            onSelect={onSelect}
            width={width}
            selectAny={selectAny}
            onLongPress={onLongPress}
          />
        )}
      />
      <AvailabilityLegend />
    </View>
  );
}
