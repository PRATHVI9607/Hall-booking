import i18n from '@/i18n';

/** "4 h 05 m" / "12 m" until `iso`; null once it has passed. */
export function timeLeft(iso: string, now: number): string | null {
  const ms = Date.parse(iso) - now;
  if (ms <= 0) return null;
  const minutes = Math.max(1, Math.floor(ms / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0
    ? i18n.t('manage.hoursMinutes', { h, m: String(m).padStart(2, '0') })
    : i18n.t('manage.minutes', { m });
}

/** Under this much time left the reply timer turns to the warning tone. */
export const URGENT_MS = 3 * 60 * 60 * 1000;
