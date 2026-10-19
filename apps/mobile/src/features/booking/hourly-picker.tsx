import { formatWallClock, localInstant } from '@mantapa/shared';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Chip } from '@/components/ui/chip';
import { Stepper } from '@/components/ui/stepper';
import { Text } from '@/components/ui/text';
import type { AvailabilityRule } from '@/features/halls/types';
import { formatINR } from '@/lib/format';
import type { SlotSelection } from '@/stores/booking-draft';

import { hourlyEstimate, hourlyStarts, maxMinutesFrom, toClock } from './hourly';

type Props = {
  rule: AvailabilityRule;
  free: [string, string][];
  date: string;
  timezone: string;
  multiplier: number;
  /** Current draft slot; used to restore the picker when coming back. */
  value: SlotSelection | null;
  onChange: (slot: SlotSelection) => void;
};

/** Hourly booking: start-time chips + duration stepper with the minimum enforced (PRD §4.2). */
export function HourlyPicker({ rule, free, date, timezone, multiplier, value, onChange }: Props) {
  const { t } = useTranslation();
  const starts = useMemo(() => hourlyStarts(rule, free), [rule, free]);
  const stepHours = rule.step_minutes / 60;
  const minHours = rule.min_hours ?? 1;

  const restored = useMemo(() => {
    if (!value || value.slotRuleId !== rule.id) return null;
    const start = starts.find((m) => localInstant(date, toClock(m), timezone) === value.startsAt);
    if (start === undefined) return null;
    return { start, hours: (Date.parse(value.endsAt) - Date.parse(value.startsAt)) / 3_600_000 };
  }, [value, rule.id, starts, date, timezone]);

  const [start, setStart] = useState<number | null>(restored?.start ?? null);
  const [hours, setHours] = useState(restored?.hours ?? minHours);
  const maxHours = start === null ? minHours : Math.max(minHours, maxMinutesFrom(start, free) / 60);

  useEffect(() => {
    if (start === null) return;
    const end = start + Math.min(hours, maxHours) * 60;
    onChange({
      slotRuleId: rule.id,
      startsAt: localInstant(date, toClock(start), timezone),
      endsAt: localInstant(date, toClock(end), timezone),
    });
  }, [start, hours, maxHours, rule.id, date, timezone, onChange]);

  if (starts.length === 0) {
    return (
      <Text variant="secondary" tone="muted">
        {t('slot.noHourly')}
      </Text>
    );
  }

  const shown = Math.min(hours, maxHours);
  return (
    <View className="gap-4 rounded-card border border-line bg-surface p-4">
      <View className="gap-1">
        <Text className="font-semibold">{t('slot.hourlyTitle')}</Text>
        <Text variant="caption" tone="muted">
          {t('slot.perHourMin', {
            price: formatINR(rule.price_per_hour_paise ?? 0),
            count: minHours,
          })}
        </Text>
      </View>
      <View className="gap-2">
        <Text variant="secondary" className="font-semibold">
          {t('slot.startTime')}
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2"
        >
          {starts.map((m) => (
            <Chip
              key={m}
              label={formatWallClock(toClock(m))}
              selected={start === m}
              onPress={() => {
                setStart(m);
                setHours((h) => Math.min(h, Math.max(minHours, maxMinutesFrom(m, free) / 60)));
              }}
            />
          ))}
        </ScrollView>
      </View>
      {start !== null ? (
        <>
          <Stepper
            label={t('slot.duration')}
            value={shown}
            min={minHours}
            max={maxHours}
            step={stepHours}
            onChange={setHours}
          />
          <View className="flex-row justify-between" accessible>
            <Text variant="secondary" tone="muted">
              {`${formatWallClock(toClock(start))} – ${formatWallClock(toClock(start + shown * 60))}`}
            </Text>
            <Text className="font-semibold" style={{ fontVariant: ['tabular-nums'] }}>
              {formatINR(hourlyEstimate(rule, shown * 60, multiplier))}
            </Text>
          </View>
        </>
      ) : null}
    </View>
  );
}
