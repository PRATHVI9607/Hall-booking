import Timer from 'lucide-react-native/icons/timer';
import { memo } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { formatDate, formatINR, formatTimeRange } from '@/lib/format';
import { useColors } from '@/theme/hooks';

import { timeLeft, URGENT_MS } from './format';
import type { ManagerBooking } from './types';

/** An approval request (PRD §4.3): what, when, who, how long left to reply, accept/decline. */
export const RequestCard = memo(function RequestCard({
  b,
  timezone,
  now,
  showHall,
  accepting,
  onAccept,
  onDecline,
  onOpen,
}: {
  b: ManagerBooking;
  timezone: string;
  now: number;
  showHall: boolean;
  accepting: boolean;
  onAccept: (b: ManagerBooking) => void;
  onDecline: (b: ManagerBooking) => void;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const left = b.expires_at ? timeLeft(b.expires_at, now) : null;
  const urgent = !!b.expires_at && Date.parse(b.expires_at) - now < URGENT_MS;
  return (
    <View className="mb-3 gap-3 rounded-card border border-line bg-surface p-4">
      <View accessible className="gap-1">
        <Text className="font-semibold" style={{ fontVariant: ['tabular-nums'] }}>
          {formatDate(b.starts_at, timezone)}
        </Text>
        <Text variant="secondary" style={{ fontVariant: ['tabular-nums'] }}>
          {formatTimeRange(b.starts_at, b.ends_at, timezone)}
        </Text>
        <Text variant="secondary">
          {t('booking.eventSummary', { type: b.event_type, count: b.guest_count })}
        </Text>
        <Text variant="secondary" tone="muted">
          {[b.contact_name, showHall ? b.hall_name : null, formatINR(b.total_paise)]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {b.notes ? (
          <Text variant="secondary" className="pt-1" numberOfLines={4}>
            {t('requests.notes', { notes: b.notes })}
          </Text>
        ) : null}
      </View>
      {left ? (
        <View
          className={`flex-row items-center gap-2 self-start rounded-badge px-2 py-1 ${urgent ? 'bg-warn/10' : 'bg-info/10'}`}
          accessible
          accessibilityLabel={t('requests.replyWithin', { time: left })}
        >
          <Timer color={urgent ? c.warn : c.info} size={14} />
          <Text
            variant="caption"
            className="font-semibold"
            style={{ fontVariant: ['tabular-nums'] }}
          >
            {t('requests.replyWithin', { time: left })}
          </Text>
        </View>
      ) : null}
      <View className="flex-row gap-2">
        <View className="flex-1">
          <Button
            variant="secondary"
            label={t('requests.decline')}
            accessibilityLabel={t('requests.declineFor', { code: b.code })}
            disabled={accepting}
            onPress={() => onDecline(b)}
          />
        </View>
        <View className="flex-1">
          <Button
            label={t('requests.accept')}
            accessibilityLabel={t('requests.acceptFor', { code: b.code })}
            loading={accepting}
            onPress={() => onAccept(b)}
          />
        </View>
      </View>
      <Button variant="ghost" label={t('requests.details')} onPress={() => onOpen(b.id)} />
    </View>
  );
});
