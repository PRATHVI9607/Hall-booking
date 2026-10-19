import type { BarStatus, DayView, MonthDays } from '@/components/domain/availability-month';
import type { AvailabilityDay, SessionStatus } from '@/features/halls/types';

const BAR: Record<SessionStatus, BarStatus> = {
  available: 'available',
  held: 'held',
  pending: 'pending',
  booked: 'booked',
  closed: 'closed',
  past: 'closed',
};

/** get_availability day → what the month grid shows. `today` is the hall-local date. */
export function toDayView(day: AvailabilityDay, today: string): DayView {
  const bars: BarStatus[] = [
    ...day.sessions.map((s) => BAR[s.status]),
    ...day.hourly.map((h): BarStatus =>
      h.free.length > 0 ? 'available' : day.closed ? 'closed' : 'booked',
    ),
  ];
  const base = { bars, free: day.free, total: day.total };
  if (day.date < today) return { ...base, bars: [], status: 'past' };
  if (day.closed) return { ...base, bars: [], status: 'closed' };
  if (day.free > 0) return { ...base, status: day.free === day.total ? 'available' : 'few' };
  const statuses = new Set(day.sessions.map((s) => s.status));
  if (
    day.sessions.length > 0 &&
    day.hourly.length === 0 &&
    [...statuses].every((s) => s === 'past')
  ) {
    return { ...base, bars: [], status: 'past' };
  }
  if (statuses.has('booked') || day.hourly.length > 0) return { ...base, status: 'booked' };
  if (statuses.has('pending')) return { ...base, status: 'pending' };
  if (statuses.has('held')) return { ...base, status: 'held' };
  return { ...base, status: 'closed' };
}

export function toMonthDays(days: AvailabilityDay[], today: string): MonthDays {
  return Object.fromEntries(days.map((d) => [d.date, toDayView(d, today)]));
}

/** First and last date of a 'YYYY-MM' month. */
export function monthRange(month: string): [string, string] {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${month}-01`, `${month}-${String(last).padStart(2, '0')}`];
}

/** 'YYYY-MM' keys from `from`'s month to `to`'s month, at most 13. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.split('-').map(Number) as [number, number];
  const end = to.slice(0, 7);
  for (let i = 0; i < 13; i++) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    out.push(key);
    if (key >= end) break;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}
