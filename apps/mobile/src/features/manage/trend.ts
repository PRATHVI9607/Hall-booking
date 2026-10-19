import { DEFAULT_TIMEZONE, todayIn } from '@mantapa/shared';

export type MonthBucket = { month: string; count: number; avg: number | null };

/** 'YYYY-MM' shifted by `delta` months. */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

/**
 * Average rating per calendar month for the last `months` months, oldest first. Each review
 * counts in the month it was written in its hall's timezone (PRD §7 manager trend).
 */
export function monthlyTrend(
  reviews: { rating: number; created_at: string; hall_id: string }[],
  timezoneOf: (hallId: string) => string,
  now: number = Date.now(),
  months = 6,
): MonthBucket[] {
  const current = todayIn(DEFAULT_TIMEZONE, now).slice(0, 7);
  const keys = Array.from({ length: months }, (_, i) => shiftMonth(current, i - months + 1));
  const sums = new Map(keys.map((k) => [k, { sum: 0, count: 0 }]));
  for (const r of reviews) {
    const bucket = sums.get(todayIn(timezoneOf(r.hall_id), r.created_at).slice(0, 7));
    if (!bucket) continue;
    bucket.sum += r.rating;
    bucket.count += 1;
  }
  return keys.map((month) => {
    const { sum, count } = sums.get(month)!;
    return { month, count, avg: count ? Math.round((sum / count) * 10) / 10 : null };
  });
}
