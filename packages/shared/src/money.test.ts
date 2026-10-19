import { describe, expect, it } from 'vitest';

import { formatINR } from './money.ts';

describe('formatINR', () => {
  it.each([
    [0, '₹0'],
    [99, '₹0.99'],
    [100, '₹1'],
    [100000, '₹1,000'],
    [795000, '₹7,950'],
    [795050, '₹7,950.50'],
    [12345000, '₹1,23,450'],
    [12345678, '₹1,23,456.78'],
    [1000000000, '₹1,00,00,000'],
    [-5000, '-₹50'],
    [-12345678, '-₹1,23,456.78'],
  ])('%i paise → %s', (paise, expected) => {
    expect(formatINR(paise)).toBe(expected);
  });

  it('refuses non-integer or unsafe amounts', () => {
    expect(() => formatINR(10.5)).toThrow(RangeError);
    expect(() => formatINR(Number.NaN)).toThrow(RangeError);
    expect(() => formatINR(2 ** 53)).toThrow(RangeError);
  });
});
