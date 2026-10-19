import type { BookingStatus } from '@mantapa/shared';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { BOOKING_LOOK } from '@/components/ui/badge';
import { Text } from '@/components/ui/text';
import { formatDate, formatTime } from '@/lib/format';
import { useColors } from '@/theme/hooks';

export type TimelineEvent = {
  to_status: BookingStatus;
  reason: string | null;
  at: string;
};

const TONE_COLOR = {
  accent: 'accent',
  info: 'info',
  warn: 'warn',
  danger: 'danger',
  muted: 'ink-muted',
} as const;

/** Booking history from booking_events, oldest first. */
export function StatusTimeline({
  events,
  timezone,
}: {
  events: TimelineEvent[];
  timezone: string;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const sorted = [...events].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <View>
      {sorted.map((e, i) => {
        const { icon: Icon, tone } = BOOKING_LOOK[e.to_status];
        const title = t(`timeline.${e.to_status}`);
        const when = `${formatDate(e.at, timezone)}, ${formatTime(e.at, timezone)}`;
        const last = i === sorted.length - 1;
        return (
          <View
            key={`${e.to_status}-${e.at}`}
            accessible
            accessibilityLabel={`${title}, ${when}${e.reason ? `. ${e.reason}` : ''}`}
            className="flex-row gap-3"
          >
            <View className="items-center">
              <View className="h-8 w-8 items-center justify-center rounded-full bg-surface-2">
                <Icon color={c[TONE_COLOR[tone]]} size={16} />
              </View>
              {!last ? <View className="w-0.5 flex-1 bg-line" /> : null}
            </View>
            <View className={`flex-1 ${last ? '' : 'pb-4'}`}>
              <Text className="font-semibold">{title}</Text>
              <Text variant="caption" tone="muted">
                {when}
              </Text>
              {e.reason ? (
                <Text variant="secondary" tone="muted" className="mt-0.5">
                  {e.reason}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}
