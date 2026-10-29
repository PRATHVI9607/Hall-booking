import { TZDate, tz } from '@date-fns/tz';
import { format, type Locale } from 'date-fns';

/** Halls default to India time; every instant is stored as timestamptz (UTC). */
export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

let locale: Locale | undefined;

/** Locale for month and weekday names (date-fns). The app sets it from the chosen language. */
export function setDateLocale(next: Locale | undefined): void {
  locale = next;
}

export function getDateLocale(): Locale | undefined {
  return locale;
}

type Instant = Date | string | number;

/** "Sat, 14 Nov 2026" in the hall's timezone. */
export function formatDate(instant: Instant, timeZone: string = DEFAULT_TIMEZONE): string {
  return format(instant, 'EEE, d MMM yyyy', { in: tz(timeZone), locale });
}

/** "6:00 pm" in the hall's timezone. */
export function formatTime(instant: Instant, timeZone: string = DEFAULT_TIMEZONE): string {
  return format(instant, 'h:mm aaa', { in: tz(timeZone) });
}

/** "6:00 pm – 11:00 pm" in the hall's timezone. */
export function formatTimeRange(
  start: Instant,
  end: Instant,
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  return `${formatTime(start, timeZone)} – ${formatTime(end, timeZone)}`;
}

/** A hall-local calendar date "2026-11-14" (no instant attached). */
export type LocalDate = string;

function parseLocalDate(date: LocalDate): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new RangeError(`Expected YYYY-MM-DD, got ${date}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** "Sat, 14 Nov" (or "Sat, 14 Nov 2026" with `withYear`) for a hall-local calendar date. */
export function formatDay(date: LocalDate, withYear = false): string {
  const [y, m, d] = parseLocalDate(date);
  // Format in UTC so the device timezone can never shift the calendar date.
  return format(new Date(Date.UTC(y, m - 1, d)), withYear ? 'EEE, d MMM yyyy' : 'EEE, d MMM', {
    in: tz('UTC'),
    locale,
  });
}

/** Wall-clock "18:00" / "18:00:00" / "24:00" → "6:00 pm" / "12:00 am". */
export function formatWallClock(time: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!m) throw new RangeError(`Expected HH:MM, got ${time}`);
  const h = Number(m[1]) % 24;
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h < 12 ? 'am' : 'pm'}`;
}

/** The instant (UTC ISO string) of wall-clock `time` on hall-local `date`. "24:00" is next midnight. */
export function localInstant(
  date: LocalDate,
  time: string,
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  const [y, mo, d] = parseLocalDate(date);
  const m = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!m) throw new RangeError(`Expected HH:MM, got ${time}`);
  return new Date(
    new TZDate(y, mo - 1, d, Number(m[1]), Number(m[2]), timeZone).getTime(),
  ).toISOString();
}

/** Today's calendar date in the hall's timezone, "2026-11-14". */
export function todayIn(timeZone: string = DEFAULT_TIMEZONE, now: Instant = Date.now()): LocalDate {
  return format(now, 'yyyy-MM-dd', { in: tz(timeZone) });
}

/** Calendar arithmetic on local dates: addDays("2026-11-30", 1) → "2026-12-01". */
export function addLocalDays(date: LocalDate, days: number): LocalDate {
  const [y, m, d] = parseLocalDate(date);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
