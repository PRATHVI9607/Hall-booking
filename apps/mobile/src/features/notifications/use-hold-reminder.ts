import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useTranslation } from 'react-i18next';

import { cancelReminder, scheduleHoldReminder } from './push';

/**
 * While a hold is live, schedules a local reminder when the app goes to the background and
 * cancels it on return (PRD §8 "hold about to expire, app in background").
 */
export function useHoldReminder(
  hold: { bookingId: string; expiresAt: string; hallName: string } | null,
) {
  const { t } = useTranslation();
  const bookingId = hold?.bookingId;
  const expiresAt = hold?.expiresAt;
  const hallName = hold?.hallName;
  useEffect(() => {
    if (!bookingId || !expiresAt) return;
    let pending: Promise<string | null> | null = null;
    const clear = () => {
      void pending?.then((id) => {
        if (id) void cancelReminder(id);
      });
      pending = null;
    };
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' && !pending) {
        pending = scheduleHoldReminder(
          expiresAt,
          t('notifications.holdTitle'),
          t('notifications.holdBody', { hall: hallName }),
          { booking_id: bookingId },
        ).catch(() => null);
      } else if (state === 'active') {
        clear();
      }
    });
    return () => {
      sub.remove();
      clear();
    };
  }, [bookingId, expiresAt, hallName, t]);
}
