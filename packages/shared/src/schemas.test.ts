import { describe, expect, it } from 'vitest';

import {
  cancellationTiersSchema,
  eventDetailsSchema,
  indianMobileSchema,
  quoteSchema,
  reviewSchema,
  signUpSchema,
} from './schemas.ts';

describe('indianMobileSchema', () => {
  it.each(['9876543210', '+919876543210', ' 6000000000 '])('accepts %s', (phone) => {
    expect(indianMobileSchema.safeParse(phone).success).toBe(true);
  });

  it.each(['5876543210', '987654321', '98765432101', '+91 9876543210', '919876543210', ''])(
    'rejects %s',
    (phone) => {
      expect(indianMobileSchema.safeParse(phone).success).toBe(false);
    },
  );
});

describe('eventDetailsSchema', () => {
  const valid = {
    event_type: 'Wedding',
    guest_count: 250,
    contact_name: 'Asha',
    contact_phone: '9876543210',
  };

  it('accepts valid details', () => {
    expect(eventDetailsSchema.safeParse(valid).success).toBe(true);
  });

  it('rejects zero or fractional guests and long notes', () => {
    expect(eventDetailsSchema.safeParse({ ...valid, guest_count: 0 }).success).toBe(false);
    expect(eventDetailsSchema.safeParse({ ...valid, guest_count: 1.5 }).success).toBe(false);
    expect(eventDetailsSchema.safeParse({ ...valid, notes: 'x'.repeat(501) }).success).toBe(false);
  });
});

describe('signUpSchema / reviewSchema', () => {
  it('validates sign-up', () => {
    expect(signUpSchema.safeParse({ email: 'a@b.in', password: '12345678' }).success).toBe(true);
    expect(signUpSchema.safeParse({ email: 'a@b.in', password: '1234567' }).success).toBe(false);
    expect(signUpSchema.safeParse({ email: 'nope', password: '12345678' }).success).toBe(false);
  });

  it('validates review rating and comment', () => {
    expect(reviewSchema.safeParse({ rating: 5 }).success).toBe(true);
    expect(reviewSchema.safeParse({ rating: 0 }).success).toBe(false);
    expect(reviewSchema.safeParse({ rating: 4.5 }).success).toBe(false);
    expect(reviewSchema.safeParse({ rating: 3, comment: 'x'.repeat(1001) }).success).toBe(false);
  });
});

describe('cancellationTiersSchema', () => {
  it('accepts the PRD example', () => {
    const tiers = [
      { min_hours_before: 720, refund_pct: 100 },
      { min_hours_before: 168, refund_pct: 50 },
      { min_hours_before: 0, refund_pct: 0 },
    ];
    expect(cancellationTiersSchema.safeParse(tiers).success).toBe(true);
  });

  it('rejects empty, duplicate, out-of-range and missing-zero tiers', () => {
    expect(cancellationTiersSchema.safeParse([]).success).toBe(false);
    expect(
      cancellationTiersSchema.safeParse([
        { min_hours_before: 0, refund_pct: 0 },
        { min_hours_before: 0, refund_pct: 50 },
      ]).success,
    ).toBe(false);
    expect(
      cancellationTiersSchema.safeParse([{ min_hours_before: 0, refund_pct: 101 }]).success,
    ).toBe(false);
    expect(
      cancellationTiersSchema.safeParse([{ min_hours_before: 24, refund_pct: 50 }]).success,
    ).toBe(false);
  });
});

describe('quoteSchema', () => {
  const quote = {
    currency: 'INR',
    items: [
      { code: 'rent', label: 'Evening session', amount: 2500000 },
      { code: 'cleaning', label: 'Cleaning', amount: 150000 },
    ],
    discount: 0,
    tax: { percent: 0, amount: 0 },
    total: 2650000,
    advance: 795000,
    balance: 1855000,
    balance_due_at: '2026-11-07T18:30:00Z',
    deposit: { amount: 500000, collect: 'at_hall' },
  };

  it('accepts the PRD example', () => {
    expect(quoteSchema.safeParse(quote).success).toBe(true);
  });

  it('accepts what compute_quote returns: Postgres timestamps, null due date, extra keys', () => {
    expect(
      quoteSchema.safeParse({
        ...quote,
        balance_due_at: '2026-11-07T18:30:00.123456+00:00',
        multiplier: 1,
      }).success,
    ).toBe(true);
    expect(quoteSchema.safeParse({ ...quote, balance: 0, balance_due_at: null }).success).toBe(
      true,
    );
  });

  it('rejects float money', () => {
    expect(quoteSchema.safeParse({ ...quote, total: 26500.5 }).success).toBe(false);
  });
});
