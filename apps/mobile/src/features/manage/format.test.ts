import '@/i18n';

import { timeLeft } from './format';

describe('reply timer', () => {
  const now = Date.parse('2026-10-18T10:00:00Z');
  it('counts down hours and minutes, then minutes', () => {
    expect(timeLeft('2026-10-18T14:05:30Z', now)).toBe('4 h 05 m');
    expect(timeLeft('2026-10-18T10:12:00Z', now)).toBe('12 m');
    expect(timeLeft('2026-10-18T10:00:20Z', now)).toBe('1 m');
  });
  it('is gone once expired', () => {
    expect(timeLeft('2026-10-18T09:59:00Z', now)).toBeNull();
  });
});
