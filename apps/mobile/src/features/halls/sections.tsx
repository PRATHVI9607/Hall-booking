import { addLocalDays, formatDay, todayIn } from '@mantapa/shared';
import { router } from 'expo-router';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import Info from 'lucide-react-native/icons/info';
import { useMemo } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { DayStatus } from '@/components/domain/availability-month';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { toDayView } from '@/features/booking/availability';
import { formatINR } from '@/lib/format';
import { useColors } from '@/theme/hooks';

import { facilityIcon, facilityLabel } from './facilities';
import { formatClockRange, formatWeekdays } from './format';
import { useAvailability } from './hooks';
import type { Extra, Food, HallDetail, Layout } from './types';

/** Lowest session price, else lowest hourly price (matches search_halls "from"). */
export function fromPrice(
  rules: HallDetail['slot_rules'],
): { paise: number; unit: 'session' | 'hour' } | null {
  const sessions = rules
    .filter((r) => r.kind === 'session' && r.price_paise != null)
    .map((r) => r.price_paise!);
  if (sessions.length) return { paise: Math.min(...sessions), unit: 'session' };
  const hourly = rules
    .filter((r) => r.price_per_hour_paise != null)
    .map((r) => r.price_per_hour_paise!);
  return hourly.length ? { paise: Math.min(...hourly), unit: 'hour' } : null;
}

function Line({ children, icon = true }: { children: string; icon?: boolean }) {
  const c = useColors();
  return (
    <View className="flex-row gap-2 py-1">
      {icon ? <Info color={c['ink-muted']} size={16} style={{ marginTop: 3 }} /> : null}
      <Text variant="secondary" className="flex-1">
        {children}
      </Text>
    </View>
  );
}

export function PriceSummary({ detail }: { detail: HallDetail }) {
  const { t } = useTranslation();
  const { hall, slot_rules: rules } = detail;
  const from = fromPrice(rules);
  const extras = ((hall.extras as Extra[] | null) ?? []).filter((e) => e.mandatory);
  return (
    <View className="gap-3 rounded-card border border-line bg-surface p-4">
      {from ? (
        <Text variant="title" style={{ fontVariant: ['tabular-nums'] }}>
          {t(from.unit === 'hour' ? 'hall.fromPerHour' : 'hall.fromPerSession', {
            price: formatINR(from.paise),
          })}
        </Text>
      ) : null}
      <View>
        {rules.map((r) => (
          <View key={r.id} className="flex-row justify-between gap-3 py-1">
            <Text variant="secondary" className="flex-1">
              {r.kind === 'session' ? (r.label ?? t('slot.session')) : t('slot.hourly')}
            </Text>
            <Text
              variant="secondary"
              className="font-semibold"
              style={{ fontVariant: ['tabular-nums'] }}
            >
              {r.kind === 'session'
                ? formatINR(r.price_paise ?? 0)
                : t('slot.perHourMin', {
                    price: formatINR(r.price_per_hour_paise ?? 0),
                    count: r.min_hours ?? 1,
                  })}
            </Text>
          </View>
        ))}
      </View>
      <View>
        <Line>
          {hall.advance_type === 'percent'
            ? t('hall.advancePercent', { pct: hall.advance_value })
            : t('hall.advanceFixed', { price: formatINR(hall.advance_value) })}
        </Line>
        {hall.requires_approval ? (
          <Line>{t('hall.approvalNote', { hours: hall.approval_response_hours })}</Line>
        ) : null}
        <Line>
          {t('hall.balanceAtHall', {
            count: hall.balance_due_days_before,
          })}
        </Line>
        {hall.deposit_paise > 0 ? (
          <Line>{t('hall.depositNote', { price: formatINR(hall.deposit_paise) })}</Line>
        ) : null}
        {extras.map((e) => (
          <Line key={e.code}>
            {t('hall.extraNote', { label: e.label, price: formatINR(e.amount) })}
          </Line>
        ))}
        {Number(hall.tax_percent) > 0 ? (
          <Line>{t('hall.taxNote', { percent: Number(hall.tax_percent) })}</Line>
        ) : null}
      </View>
    </View>
  );
}

const PILL: Record<DayStatus, string> = {
  available: 'border-accent',
  few: 'border-accent',
  held: 'border-line',
  pending: 'border-line',
  booked: 'border-line',
  closed: 'border-line',
  past: 'border-line',
};

/** Next 14 days; tapping a free day opens the slot picker on it. */
export function AvailabilityStrip({ hallId, timezone }: { hallId: string; timezone: string }) {
  const { t } = useTranslation();
  const today = useMemo(() => todayIn(timezone), [timezone]);
  const to = addLocalDays(today, 13);
  const { data, isPending, isError } = useAvailability(hallId, today, to);
  if (isPending) return <Skeleton className="h-20 w-full" />;
  if (isError || !data) return <Text tone="muted">{t('hall.availabilityError')}</Text>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
      {data.days.map((day) => {
        const view = toDayView(day, today);
        const open = view.status === 'available' || view.status === 'few';
        const label = `${formatDay(day.date)}, ${t(`calendar.status.${view.status}`)}`;
        return (
          <Pressable
            key={day.date}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled: !open }}
            disabled={!open}
            onPress={() =>
              router.push({
                pathname: '/hall/[id]/book/slot',
                params: { id: hallId, date: day.date },
              })
            }
            className={`w-16 items-center gap-0.5 rounded-input border bg-surface py-2 ${PILL[view.status]} ${open ? '' : 'opacity-60'}`}
          >
            <Text variant="caption" tone="muted">
              {formatDay(day.date).slice(0, 3)}
            </Text>
            <Text className="font-semibold" style={{ fontVariant: ['tabular-nums'] }}>
              {Number(day.date.slice(8))}
            </Text>
            <Text variant="caption" tone={open ? 'accent' : 'muted'} numberOfLines={1}>
              {t(`calendar.short.${view.status}`)}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function CapacitySection({ detail }: { detail: HallDetail }) {
  const { t } = useTranslation();
  const { hall } = detail;
  const layouts = (hall.layouts as Layout[] | null) ?? [];
  return (
    <View className="gap-1">
      <Text>
        {hall.min_guests
          ? t('hall.capacityRange', { min: hall.min_guests, max: hall.max_guests })
          : t('hall.capacityUpTo', { max: hall.max_guests })}
      </Text>
      {layouts.map((l) => (
        <View key={l.type} className="flex-row justify-between py-1">
          <Text variant="secondary" tone="muted">
            {t(`layout.${l.type}`, { defaultValue: l.type })}
          </Text>
          <Text variant="secondary" style={{ fontVariant: ['tabular-nums'] }}>
            {t('hall.guests', { count: l.capacity })}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function FacilitiesGrid({ facilities }: { facilities: string[] }) {
  const { t } = useTranslation();
  const c = useColors();
  if (facilities.length === 0) return <Text tone="muted">{t('hall.noFacilities')}</Text>;
  return (
    <View className="flex-row flex-wrap">
      {facilities.map((f) => {
        const Icon = facilityIcon(f);
        return (
          <View key={f} className="w-1/2 flex-row items-center gap-2 py-2" accessible>
            <Icon color={c.accent} size={18} />
            <Text variant="secondary">{facilityLabel(f)}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function FoodSection({ food }: { food: Food }) {
  const { t } = useTranslation();
  const c = useColors();
  const yes = (label: string, on?: boolean) =>
    on === undefined ? null : (
      <View key={label} className="flex-row items-center gap-2 py-1">
        <CircleCheck color={on ? c.accent : c['ink-muted']} size={16} />
        <Text variant="secondary">{`${label}: ${on ? t('common.yes') : t('common.no')}`}</Text>
      </View>
    );
  return (
    <View className="gap-1">
      <Text>{food.mode ? t(`food.${food.mode}`) : t('food.unknown')}</Text>
      {food.menu_range ? (
        <Text variant="secondary" tone="muted">
          {t('food.menuRange', {
            from: formatINR(food.menu_range[0]),
            to: formatINR(food.menu_range[1]),
          })}
        </Text>
      ) : null}
      {yes(t('food.kitchen'), food.kitchen)}
      {yes(t('food.water'), food.water)}
    </View>
  );
}

export function TimingsSection({ detail }: { detail: HallDetail }) {
  const { t } = useTranslation();
  const { hall, slot_rules: rules } = detail;
  return (
    <View className="gap-2">
      {rules.map((r) => (
        <View key={r.id} className="flex-row justify-between gap-3">
          <View className="flex-1">
            <Text variant="secondary" className="font-semibold">
              {r.kind === 'session' ? (r.label ?? t('slot.session')) : t('slot.hourly')}
            </Text>
            <Text variant="caption" tone="muted">
              {formatWeekdays(r.weekdays)}
            </Text>
          </View>
          <Text variant="secondary" style={{ fontVariant: ['tabular-nums'] }}>
            {formatClockRange(r.start_time, r.end_time)}
          </Text>
        </View>
      ))}
      {hall.buffer_minutes > 0 ? (
        <Text variant="caption" tone="muted">
          {t('hall.bufferNote', { count: hall.buffer_minutes })}
        </Text>
      ) : null}
      <Text variant="caption" tone="muted">
        {t('hall.leadNote', { count: hall.min_lead_hours })}
      </Text>
    </View>
  );
}
