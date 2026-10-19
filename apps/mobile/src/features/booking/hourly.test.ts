import { hourlyEstimate, hourlyStarts, maxMinutesFrom, toClock, toMinutes } from './hourly';

const rule = { start: '09:00', min_hours: 3, step_minutes: 60 };

describe('hourly slots', () => {
  it('parses and prints clock times', () => {
    expect(toMinutes('24:00')).toBe(1440);
    expect(toClock(13 * 60 + 30)).toBe('13:30');
  });

  it('aligns starts to the step from opening and leaves room for minimum hours', () => {
    expect(hourlyStarts(rule, [['09:00', '14:00']]).map(toClock)).toEqual([
      '09:00',
      '10:00',
      '11:00',
    ]);
    // A free range starting off-step (after a buffer) begins at the next aligned hour.
    expect(hourlyStarts(rule, [['13:30', '18:00']]).map(toClock)).toEqual(['14:00', '15:00']);
    expect(hourlyStarts(rule, [['09:00', '11:00']])).toEqual([]);
    expect(
      hourlyStarts({ ...rule, step_minutes: 30, min_hours: 1 }, [['20:00', '21:30']]).map(toClock),
    ).toEqual(['20:00', '20:30']);
  });

  it('finds the longest stay from a start', () => {
    const free: [string, string][] = [
      ['09:00', '12:00'],
      ['15:00', '24:00'],
    ];
    expect(maxMinutesFrom(toMinutes('10:00'), free)).toBe(120);
    expect(maxMinutesFrom(toMinutes('16:00'), free)).toBe(480);
    expect(maxMinutesFrom(toMinutes('13:00'), free)).toBe(0);
  });

  it('estimates rent like compute_quote', () => {
    expect(hourlyEstimate({ price_per_hour_paise: 150_000, day_cap_paise: null }, 210, 1)).toBe(
      525_000,
    );
    expect(
      hourlyEstimate({ price_per_hour_paise: 150_000, day_cap_paise: 1_000_000 }, 600, 1.5),
    ).toBe(1_500_000);
    expect(hourlyEstimate({ price_per_hour_paise: 333, day_cap_paise: null }, 60, 1.25)).toBe(416);
  });
});
