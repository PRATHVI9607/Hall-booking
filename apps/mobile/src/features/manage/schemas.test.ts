import '@/i18n';
import en from '@/i18n/en.json';

import {
  capacitySchema,
  newRule,
  paiseToRupees,
  pricingPatch,
  pricingSchema,
  type PricingValues,
  rupeesToPaise,
  slotRuleSchema,
  tierProblem,
} from './schemas';

const messages = (r: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) => Object.fromEntries((r.error?.issues ?? []).map((i) => [i.path.join('.'), i.message]));

describe('money strings', () => {
  it('turns rupees into integer paise without floats', () => {
    expect(rupeesToPaise('2500')).toBe(250000);
    expect(rupeesToPaise('1,23,450.5')).toBe(12345050);
    expect(rupeesToPaise('0.07')).toBe(7);
    expect(rupeesToPaise('19.99')).toBe(1999);
    expect(rupeesToPaise('')).toBeNull();
    expect(rupeesToPaise('12.345')).toBeNull();
    expect(rupeesToPaise('-5')).toBeNull();
    expect(rupeesToPaise('99999999')).toBeNull(); // would overflow Postgres int
  });

  it('shows paise as rupees', () => {
    expect(paiseToRupees(250000)).toBe('2500');
    expect(paiseToRupees(250050)).toBe('2500.50');
    expect(paiseToRupees(null)).toBe('');
  });
});

describe('capacity step', () => {
  it('needs a max, min not above it, layouts within it', () => {
    expect(
      capacitySchema.safeParse({ min_guests: '', max_guests: '300', layouts: [] }).success,
    ).toBe(true);
    const bad = capacitySchema.safeParse({
      min_guests: '400',
      max_guests: '300',
      layouts: [{ type: 'dining', capacity: '350' }],
    });
    expect(messages(bad)).toEqual({
      min_guests: en.validation.minOverMax,
      'layouts.0.capacity': 'This hall holds up to 300 guests.',
    });
    expect(capacitySchema.safeParse({ min_guests: '', max_guests: '0', layouts: [] }).success).toBe(
      false,
    );
    expect(
      capacitySchema.safeParse({ min_guests: '', max_guests: '12.5', layouts: [] }).success,
    ).toBe(false);
  });
});

describe('slot rules', () => {
  const session = { ...newRule('session'), label: 'Evening', price: '25000' };
  const hourly = { ...newRule('hourly'), price_per_hour: '1500', min_hours: '3' };

  it('accepts a complete session and hourly rule, midnight end included', () => {
    expect(slotRuleSchema.safeParse(session).success).toBe(true);
    expect(slotRuleSchema.safeParse({ ...session, end: '24:00' }).success).toBe(true);
    expect(slotRuleSchema.safeParse(hourly).success).toBe(true);
  });

  it('rejects bad or backwards times', () => {
    expect(messages(slotRuleSchema.safeParse({ ...session, start: '25:00' }))).toEqual({
      start: en.validation.time,
    });
    expect(
      messages(slotRuleSchema.safeParse({ ...session, start: '18:00', end: '17:00' })),
    ).toEqual({
      end: en.validation.endAfterStart,
    });
    expect(messages(slotRuleSchema.safeParse({ ...session, start: '24:00' }))).toEqual({
      start: en.validation.time,
    });
  });

  it('needs a label and price for sessions, a fitting minimum for hourly', () => {
    expect(messages(slotRuleSchema.safeParse({ ...session, label: '', price: '' }))).toEqual({
      label: en.validation.sessionLabel,
      price: en.validation.rupees,
    });
    expect(
      messages(
        slotRuleSchema.safeParse({ ...hourly, start: '10:00', end: '12:00', min_hours: '3' }),
      ),
    ).toEqual({ min_hours: en.validation.minHoursFit });
    expect(messages(slotRuleSchema.safeParse({ ...hourly, weekdays: [] }))).toEqual({
      weekdays: en.validation.weekdays,
    });
  });
});

describe('cancellation tiers', () => {
  const tiers = (...rows: [string, string][]) => rows.map(([hours, pct]) => ({ hours, pct }));

  it('accepts the default policy', () => {
    expect(tierProblem(tiers(['720', '100'], ['168', '50'], ['0', '0']))).toBeNull();
  });

  it('needs a 0-hour tier, distinct hours and refunds that never grow closer to the event', () => {
    expect(tierProblem(tiers(['720', '100'], ['168', '50']))).toBe(en.validation.tiersZero);
    expect(tierProblem(tiers(['168', '100'], ['168', '50'], ['0', '0']))).toBe(
      en.validation.tiersDistinct,
    );
    expect(tierProblem(tiers(['720', '50'], ['168', '100'], ['0', '0']))).toBe(
      en.validation.tiersOrder,
    );
  });
});

describe('pricing step', () => {
  const base: PricingValues = {
    rules: [{ ...newRule('session'), label: 'Evening', price: '25000' }],
    requires_approval: false,
    buffer_minutes: '60',
    min_lead_hours: '24',
    max_advance_days: '365',
    advance_type: 'percent',
    advance_value: '30',
    deposit: '5000',
    tax_percent: '0',
    extras: [],
    tiers: [
      { hours: '720', pct: '100' },
      { hours: '0', pct: '0' },
    ],
  };

  it('accepts a complete step and converts money to paise', () => {
    expect(pricingSchema.safeParse(base).success).toBe(true);
    const patch = pricingPatch({
      ...base,
      advance_type: 'fixed',
      advance_value: '7950',
      extras: [
        { code: '', label: 'Cleaning', amount: '1500', mandatory: true },
        { code: 'cleaning', label: 'Old cleaning', amount: '1000', mandatory: false },
      ],
    });
    expect(patch.advance_value).toBe(795000);
    expect(patch.deposit_paise).toBe(500000);
    expect(patch.extras.map((e) => [e.code, e.amount])).toEqual([
      ['cleaning_2', 150000],
      ['cleaning', 100000],
    ]);
    expect(patch.cancellation_tiers).toEqual([
      { min_hours_before: 720, refund_pct: 100 },
      { min_hours_before: 0, refund_pct: 0 },
    ]);
  });

  it('checks the advance for its type', () => {
    expect(messages(pricingSchema.safeParse({ ...base, advance_value: '0' }))).toEqual({
      advance_value: 'Enter a number from 1 to 100.',
    });
    expect(messages(pricingSchema.safeParse({ ...base, advance_value: '120' }))).toEqual({
      advance_value: 'Enter a number from 1 to 100.',
    });
    expect(
      messages(pricingSchema.safeParse({ ...base, advance_type: 'fixed', advance_value: '0' })),
    ).toEqual({ advance_value: en.validation.advanceFixed });
    expect(
      pricingSchema.safeParse({ ...base, advance_type: 'fixed', advance_value: '7950.50' }).success,
    ).toBe(true);
  });

  it('needs at least one slot rule and a valid tier list', () => {
    expect(messages(pricingSchema.safeParse({ ...base, rules: [] }))).toEqual({
      rules: en.validation.rulesMin,
    });
    expect(
      messages(pricingSchema.safeParse({ ...base, tiers: [{ hours: '72', pct: '100' }] })),
    ).toEqual({ tiers: en.validation.tiersZero });
  });
});
