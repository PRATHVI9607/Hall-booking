import type { AvailabilityRule } from '@/features/halls/types';

/** 'HH:MM' → minutes after midnight; '24:00' → 1440. */
export function toMinutes(time: string): number {
  const [h = '0', m = '0'] = time.split(':');
  return Number(h) * 60 + Number(m);
}

export function toClock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

type Rule = Pick<AvailabilityRule, 'start' | 'min_hours' | 'step_minutes'>;

/**
 * Valid start times (minutes) inside the free intervals: aligned to the rule's step from its
 * opening time (as create_booking checks) and leaving room for the minimum hours.
 */
export function hourlyStarts(rule: Rule, free: [string, string][]): number[] {
  const open = toMinutes(rule.start);
  const step = rule.step_minutes;
  const min = (rule.min_hours ?? 1) * 60;
  const starts: number[] = [];
  for (const [s, e] of free) {
    const end = toMinutes(e);
    for (let m = open + Math.ceil((toMinutes(s) - open) / step) * step; m + min <= end; m += step) {
      starts.push(m);
    }
  }
  return starts;
}

/** Longest booking (minutes) from `start` before its free interval ends. */
export function maxMinutesFrom(start: number, free: [string, string][]): number {
  const interval = free.find(([s, e]) => toMinutes(s) <= start && start < toMinutes(e));
  return interval ? toMinutes(interval[1]) - start : 0;
}

/**
 * Display estimate of hourly rent, mirroring compute_quote's rounding (half up to the paise,
 * day cap before the date multiplier). The server quote on Review & pay is what's charged.
 */
export function hourlyEstimate(
  rule: Pick<AvailabilityRule, 'price_per_hour_paise' | 'day_cap_paise'>,
  minutes: number,
  multiplier: number,
): number {
  let base = Math.round(((rule.price_per_hour_paise ?? 0) * minutes) / 60);
  if (rule.day_cap_paise != null) base = Math.min(base, rule.day_cap_paise);
  return Math.round(base * multiplier);
}
