import { localInstant } from '@mantapa/shared';

import { clockMinutes } from './schemas';

/** Postgres tstzrange text '["2026-11-14 00:00:00+05:30","2026-11-15 00:00:00+05:30")' → ms. */
export function parseTstzRange(range: string): { start: number; end: number } | null {
  const m = /^[[(]"?([^",]+)"?,"?([^",)\]]+)"?[)\]]$/.exec(range.trim());
  if (!m) return null;
  const iso = (s: string) =>
    Date.parse(
      s
        .trim()
        .replace(' ', 'T')
        .replace(/([+-]\d{2})$/, '$1:00'),
    );
  const start = iso(m[1]!);
  const end = iso(m[2]!);
  return Number.isFinite(start) && Number.isFinite(end) ? { start, end } : null;
}

/** Half-open range literal for create_block / overlap filters. */
export function tstzRange(startIso: string, endIso: string): string {
  return `[${startIso},${endIso})`;
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const END_RE = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;

/**
 * Hall-local date + times → the instants create_block() takes, or an i18n error key.
 * A whole day is 00:00–24:00 in the hall's timezone.
 */
export function blockRange(
  date: string,
  wholeDay: boolean,
  start: string,
  end: string,
  timeZone: string,
): { startIso: string; endIso: string } | { error: string } {
  if (wholeDay) {
    return {
      startIso: localInstant(date, '00:00', timeZone),
      endIso: localInstant(date, '24:00', timeZone),
    };
  }
  if (!TIME_RE.test(start) || !END_RE.test(end)) return { error: 'validation.time' };
  if (clockMinutes(end) <= clockMinutes(start)) return { error: 'validation.endAfterStart' };
  return {
    startIso: localInstant(date, start, timeZone),
    endIso: localInstant(date, end, timeZone),
  };
}
