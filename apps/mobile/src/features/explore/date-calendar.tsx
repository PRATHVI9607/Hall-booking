import { tz } from '@date-fns/tz';
import { addLocalDays, getDateLocale } from '@mantapa/shared';
import { format } from 'date-fns';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { monthCells } from '@/components/domain/availability-month';
import { Chip } from '@/components/ui/chip';
import { Text } from '@/components/ui/text';
import { useColors } from '@/theme/hooks';

/** How far ahead a hall can be booked (hall default, PRD §4.2); later days are not offered. */
export const MAX_ADVANCE_DAYS = 365;

const utc = { in: tz('UTC') };
const utcDate = (d: string) => new Date(`${d}T00:00:00Z`);
const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return format(new Date(Date.UTC(y, m - 1 + by, 1)), 'yyyy-MM', utc);
};

type Props = {
  today: string;
  selected: string | null;
  onSelect: (date: string | null) => void;
};

/** Month grid for the Explore date filter: past and beyond-advance days disabled. */
export function DateCalendar({ today, selected, onSelect }: Props) {
  const { t } = useTranslation();
  const c = useColors();
  const first = today.slice(0, 7);
  const last = addLocalDays(today, MAX_ADVANCE_DAYS);
  const [month, setMonth] = useState((selected ?? today).slice(0, 7));
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    format(new Date(Date.UTC(2024, 0, 1 + i)), 'EEEEEE', { ...utc, locale: getDateLocale() }),
  );

  const arrow = (dir: -1 | 1) => {
    const disabled = dir === -1 ? month <= first : month >= last.slice(0, 7);
    const Icon = dir === -1 ? ChevronLeft : ChevronRight;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(dir === -1 ? 'calendar.prevMonth' : 'calendar.nextMonth')}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => setMonth(shiftMonth(month, dir))}
        className={`h-12 w-12 items-center justify-center ${disabled ? 'opacity-30' : ''}`}
      >
        <Icon color={c.ink} size={22} />
      </Pressable>
    );
  };

  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between">
        {arrow(-1)}
        <Text variant="heading" accessibilityRole="header" accessibilityLiveRegion="polite">
          {format(utcDate(`${month}-01`), 'MMMM yyyy', { ...utc, locale: getDateLocale() })}
        </Text>
        {arrow(1)}
      </View>
      <View
        className="flex-row"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {weekdays.map((d) => (
          <Text key={d} variant="caption" tone="muted" className="w-[14.2857%] text-center">
            {d}
          </Text>
        ))}
      </View>
      <View className="flex-row flex-wrap">
        {monthCells(month).map((date, i) => {
          if (!date) return <View key={`b${i}`} className="h-12 w-[14.2857%]" />;
          const disabled = date < today || date > last;
          const isSelected = date === selected;
          const isToday = date === today;
          const label = [
            format(utcDate(date), 'EEEE, d MMMM yyyy', { ...utc, locale: getDateLocale() }),
            isToday ? t('calendar.today') : null,
          ]
            .filter(Boolean)
            .join(', ');
          return (
            <Pressable
              key={date}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ disabled, selected: isSelected }}
              disabled={disabled}
              onPress={() => onSelect(date)}
              className="h-12 w-[14.2857%] items-center justify-center"
            >
              <View
                className={`h-10 w-10 items-center justify-center rounded-full ${isSelected ? 'bg-accent' : isToday ? 'border-2 border-accent' : ''}`}
              >
                <Text
                  variant="secondary"
                  tone={isSelected ? 'accent-ink' : disabled ? 'muted' : 'ink'}
                  className={`${isSelected || isToday ? 'font-semibold' : ''} ${disabled ? 'opacity-50' : ''}`}
                  style={{ fontVariant: ['tabular-nums'] }}
                  maxFontSizeMultiplier={1.15}
                >
                  {Number(date.slice(8))}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View className="flex-row">
        <Chip label={t('explore.anyDate')} selected={!selected} onPress={() => onSelect(null)} />
      </View>
    </View>
  );
}
