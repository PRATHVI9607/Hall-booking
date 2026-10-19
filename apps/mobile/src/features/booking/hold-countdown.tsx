import Hourglass from 'lucide-react-native/icons/hourglass';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui/text';
import { useColors } from '@/theme/hooks';

/** "9:41" for the seconds left, "11:59:30" once there are hours (payment windows); never negative. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const ss = String(s % 60).padStart(2, '0');
  if (s < 3600) return `${Math.floor(s / 60)}:${ss}`;
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${ss}`;
}

/**
 * Hold timer (PRD §4.2). Before the hold exists it shows the full hold length; once held it
 * counts down to `expiresAt`. TalkBack hears whole minutes, not every second.
 */
export function HoldCountdown({
  expiresAt,
  holdMinutes,
  onExpire,
}: {
  expiresAt: string | null;
  holdMinutes: number;
  onExpire?: () => void;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!expiresAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [expiresAt]);

  const left = expiresAt ? (Date.parse(expiresAt) - now) / 1000 : holdMinutes * 60;
  const fired = useRef(false);
  useEffect(() => {
    if (expiresAt && left <= 0 && !fired.current) {
      fired.current = true;
      onExpire?.();
    }
  }, [expiresAt, left, onExpire]);

  const minutes = Math.ceil(Math.max(0, left) / 60);
  return (
    <View
      accessible
      accessibilityLabel={
        expiresAt
          ? t('booking.holdLeftA11y', { count: minutes })
          : t('booking.holdInfo', { time: formatCountdown(left) })
      }
      className="flex-row items-center gap-2 rounded-input bg-warn/10 px-3 py-2"
    >
      <Hourglass color={c.warn} size={16} />
      <Text variant="secondary" className="flex-1">
        {expiresAt ? t('booking.holdLeft') : t('booking.holdInfo', { time: formatCountdown(left) })}
      </Text>
      {expiresAt ? (
        <Text className="font-semibold" style={{ fontVariant: ['tabular-nums'] }}>
          {formatCountdown(left)}
        </Text>
      ) : null}
    </View>
  );
}
