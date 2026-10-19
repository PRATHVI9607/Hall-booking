import { router } from 'expo-router';
import { memo } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { formatDate, formatINR, formatTimeRange } from '@/lib/format';

import type { ManagerBooking } from './types';

export const openManagerBooking = (id: string) =>
  router.push({ pathname: '/manage/booking/[id]', params: { id } });

/** One booking in manager lists. `showDate` for multi-day lists, `showHall` for many halls. */
export const ManagerBookingRow = memo(function ManagerBookingRow({
  b,
  timezone,
  showDate = true,
  showHall = false,
  amount,
}: {
  b: ManagerBooking;
  timezone: string;
  showDate?: boolean;
  showHall?: boolean;
  /** Right-aligned money line, e.g. the balance due. */
  amount?: string;
}) {
  const { t } = useTranslation();
  const when = `${showDate ? `${formatDate(b.starts_at, timezone)} · ` : ''}${formatTimeRange(b.starts_at, b.ends_at, timezone)}`;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={[
        when,
        b.contact_name,
        t('booking.eventSummary', { type: b.event_type, count: b.guest_count }),
        t(`status.booking.${b.status}`),
        showHall ? b.hall_name : null,
        amount,
      ]
        .filter(Boolean)
        .join(', ')}
      onPress={() => openManagerBooking(b.id)}
      className="mb-3 gap-1.5 rounded-card border border-line bg-surface p-4"
    >
      <View className="flex-row items-start justify-between gap-3">
        <Text className="flex-1 font-semibold" style={{ fontVariant: ['tabular-nums'] }}>
          {when}
        </Text>
        <Badge kind="booking" status={b.status} />
      </View>
      <Text variant="secondary">
        {`${b.contact_name} · ${t('booking.eventSummary', { type: b.event_type, count: b.guest_count })}`}
      </Text>
      <View className="flex-row justify-between gap-3">
        <Text variant="caption" tone="muted" className="flex-1" numberOfLines={1}>
          {[b.code, showHall ? b.hall_name : null].filter(Boolean).join(' · ')}
        </Text>
        <Text variant="caption" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>
          {amount ?? formatINR(b.total_paise)}
        </Text>
      </View>
    </PressableScale>
  );
});
