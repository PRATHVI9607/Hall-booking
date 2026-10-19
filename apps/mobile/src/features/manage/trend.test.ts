import { monthlyTrend, shiftMonth } from './trend';
import { parseTstzRange } from './ranges';

describe('monthly rating trend', () => {
  const now = Date.parse('2026-10-18T06:00:00Z');
  const ist = () => 'Asia/Kolkata';

  it('buckets by month in the hall timezone, oldest first', () => {
    const trend = monthlyTrend(
      [
        { hall_id: 'h', rating: 5, created_at: '2026-10-01T10:00:00Z' },
        { hall_id: 'h', rating: 2, created_at: '2026-10-05T10:00:00Z' },
        // 31 Aug 20:00 UTC is already 1 Sep in India.
        { hall_id: 'h', rating: 4, created_at: '2026-08-31T20:00:00Z' },
        // Older than six months: ignored.
        { hall_id: 'h', rating: 1, created_at: '2026-03-31T10:00:00Z' },
      ],
      ist,
      now,
    );
    expect(trend.map((b) => b.month)).toEqual([
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
    ]);
    expect(trend.at(-1)).toEqual({ month: '2026-10', count: 2, avg: 3.5 });
    expect(trend.find((b) => b.month === '2026-09')).toEqual({
      month: '2026-09',
      count: 1,
      avg: 4,
    });
    expect(trend.find((b) => b.month === '2026-08')).toEqual({
      month: '2026-08',
      count: 0,
      avg: null,
    });
  });

  it('uses each hall timezone', () => {
    const trend = monthlyTrend(
      [{ hall_id: 'ny', rating: 3, created_at: '2026-10-01T02:00:00Z' }],
      (id) => (id === 'ny' ? 'America/New_York' : 'Asia/Kolkata'),
      now,
      2,
    );
    expect(trend).toEqual([
      { month: '2026-09', count: 1, avg: 3 },
      { month: '2026-10', count: 0, avg: null },
    ]);
  });

  it('shifts months across years', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });
});

describe('tstzrange text', () => {
  it('parses what PostgREST returns', () => {
    expect(parseTstzRange('["2026-11-14 18:30:00+00","2026-11-15 18:30:00+00")')).toEqual({
      start: Date.parse('2026-11-14T18:30:00Z'),
      end: Date.parse('2026-11-15T18:30:00Z'),
    });
    expect(parseTstzRange('garbage')).toBeNull();
  });
});
