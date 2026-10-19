import { describe, expect, it } from 'vitest';

import { normalizeUtr, upiIdSchema, utrSchema } from './schemas.ts';
import { upiAmount, upiPayUrl } from './upi.ts';

describe('upiAmount', () => {
  it('always has two decimals and no grouping', () => {
    expect(upiAmount(795000)).toBe('7950.00');
    expect(upiAmount(795050)).toBe('7950.50');
    expect(upiAmount(5)).toBe('0.05');
    expect(upiAmount(12345678900)).toBe('123456789.00');
  });

  it('rejects zero, negative and fractional paise', () => {
    expect(() => upiAmount(0)).toThrow(RangeError);
    expect(() => upiAmount(-100)).toThrow(RangeError);
    expect(() => upiAmount(10.5)).toThrow(RangeError);
  });
});

describe('upiPayUrl', () => {
  it('builds the NPCI deep link with encoded values', () => {
    expect(
      upiPayUrl({
        upiId: ' suresh.bhat@okhdfc ',
        payeeName: 'Suresh Bhat & Sons',
        amountPaise: 795050,
        note: 'MNT-7KQ2-9F',
      }),
    ).toBe(
      'upi://pay?pa=suresh.bhat@okhdfc&pn=Suresh%20Bhat%20%26%20Sons&am=7950.50&cu=INR&tn=MNT-7KQ2-9F',
    );
  });

  it('cannot be broken by query characters in the payee name', () => {
    const url = upiPayUrl({ upiId: 'a1@ybl', payeeName: 'x&am=1', amountPaise: 100, note: 'n' });
    expect(url).toContain('pn=x%26am%3D1&am=1.00');
  });
});

describe('UPI ID and UTR schemas', () => {
  it('accepts NPCI-style UPI IDs', () => {
    for (const ok of ['name@bank', 'Asha.Rao-1_x@okicici', '9845012345@ybl']) {
      expect(upiIdSchema.safeParse(ok).success).toBe(true);
    }
    for (const bad of ['a@okhdfc', 'name', 'name@', 'name@1bank', 'na me@bank', 'name@b']) {
      expect(upiIdSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('normalises and checks UTRs like the database', () => {
    expect(normalizeUtr(' 1234 5678 9012 ')).toBe('123456789012');
    expect(utrSchema.parse('1234 5678 9012')).toBe('123456789012');
    expect(utrSchema.safeParse('12345678901').success).toBe(false);
    expect(utrSchema.safeParse('1234-5678-9012').success).toBe(false);
    expect(utrSchema.safeParse('12345678901A').success).toBe(false);
  });
});
