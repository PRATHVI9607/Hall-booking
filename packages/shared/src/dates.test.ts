import { hi } from 'date-fns/locale/hi';
import { describe, expect, it } from 'vitest';

import {
  addLocalDays,
  formatDate,
  formatDay,
  formatTime,
  formatTimeRange,
  formatWallClock,
  setDateLocale,
  localInstant,
  todayIn,
} from './dates.ts';

describe('dates (hall timezone)', () => {
  it('formats a date in IST', () => {
    expect(formatDate('2026-11-14T06:00:00Z')).toBe('Sat, 14 Nov 2026');
  });

  it('uses the hall day when the UTC instant crosses midnight IST', () => {
    // 18:30 UTC on the 14th is 00:00 IST on the 15th.
    expect(formatDate('2026-11-14T18:30:00Z')).toBe('Sun, 15 Nov 2026');
    expect(formatTime('2026-11-14T18:30:00Z')).toBe('12:00 am');
    expect(formatDate('2026-11-14T18:29:59Z')).toBe('Sat, 14 Nov 2026');
  });

  it('formats a time range with lowercase am/pm and an en dash', () => {
    expect(formatTimeRange('2026-11-14T12:30:00Z', '2026-11-14T17:30:00Z')).toBe(
      '6:00 pm – 11:00 pm',
    );
  });

  it('honours another timezone and accepts Date and epoch ms', () => {
    const instant = new Date('2026-11-14T18:30:00Z');
    expect(formatDate(instant, 'UTC')).toBe('Sat, 14 Nov 2026');
    expect(formatTime(instant.getTime(), 'UTC')).toBe('6:30 pm');
  });
});

describe('local calendar helpers', () => {
  it('formats a local date without timezone drift', () => {
    expect(formatDay('2026-11-14')).toBe('Sat, 14 Nov');
    expect(formatDay('2026-11-14', true)).toBe('Sat, 14 Nov 2026');
    expect(() => formatDay('14/11/2026')).toThrow(RangeError);
  });

  it('formats wall-clock times', () => {
    expect(formatWallClock('18:00')).toBe('6:00 pm');
    expect(formatWallClock('09:30:00')).toBe('9:30 am');
    expect(formatWallClock('12:00')).toBe('12:00 pm');
    expect(formatWallClock('00:00')).toBe('12:00 am');
    expect(formatWallClock('24:00')).toBe('12:00 am');
  });

  it('turns a hall-local date and time into a UTC instant', () => {
    expect(localInstant('2026-11-14', '18:00')).toBe('2026-11-14T12:30:00.000Z');
    expect(localInstant('2026-11-14', '24:00')).toBe('2026-11-14T18:30:00.000Z');
    expect(localInstant('2026-11-14', '00:30')).toBe('2026-11-13T19:00:00.000Z');
    expect(localInstant('2026-03-29', '02:30', 'Europe/London')).toBe('2026-03-29T01:30:00.000Z');
  });

  it('knows the hall-local today and adds days across months', () => {
    expect(todayIn('Asia/Kolkata', '2026-11-14T18:30:00Z')).toBe('2026-11-15');
    expect(todayIn('UTC', '2026-11-14T18:30:00Z')).toBe('2026-11-14');
    expect(addLocalDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addLocalDays('2026-01-01', -1)).toBe('2025-12-31');
  });
});

describe('date locale', () => {
  it('translates month and weekday names, keeps the hall day', () => {
    setDateLocale(hi);
    try {
      expect(formatDate('2026-11-14T06:00:00Z')).toBe(
        `${hi.localize.day(6, { width: 'abbreviated' })}, 14 ${hi.localize.month(10, { width: 'abbreviated' })} 2026`,
      );
      expect(formatDay('2026-11-14')).toContain(hi.localize.month(10, { width: 'abbreviated' }));
    } finally {
      setDateLocale(undefined);
    }
    expect(formatDate('2026-11-14T06:00:00Z')).toBe('Sat, 14 Nov 2026');
  });
});
