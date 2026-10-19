import { UPI_ID_RE } from '@mantapa/shared';
import { z } from 'zod';

import type { CancellationTier, Extra, Food, FoodMode, Layout } from '@/features/halls/types';
import i18n from '@/i18n';

import type { ManagedHall, SlotRule } from './types';

/**
 * "List your hall" step schemas (PRD §4.3) and the mapping between hall rows and form values.
 * Number inputs stay strings in the form (that is what TextInput gives); the schemas check them
 * and `*Patch` converts them to DB values (money in integer paise). The database re-checks
 * everything with its own constraints.
 */

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);

// ---------------------------------------------------------------- money and numbers

/** Up to ₹99,99,999.99, so paise stay inside Postgres int. */
const RUPEES_RE = /^\d{1,7}(\.\d{1,2})?$/;

/** "2,500.5" → 250050 paise; null when it is not a rupee amount. No floats involved. */
export function rupeesToPaise(value: string): number | null {
  const v = value.trim().replace(/,/g, '');
  if (!RUPEES_RE.test(v)) return null;
  const [rupees, paise = ''] = v.split('.') as [string, string?];
  return Number(rupees) * 100 + Number(paise.padEnd(2, '0'));
}

/** 250050 → "2500.50", 250000 → "2500", null → "". */
export function paiseToRupees(paise: number | null | undefined): string {
  if (paise == null) return '';
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

const isInt = (v: string, min: number, max: number) =>
  /^\d{1,7}$/.test(v.trim()) && Number(v) >= min && Number(v) <= max;

const intField = (min: number, max: number) =>
  z
    .string()
    .trim()
    .refine((v) => isInt(v, min, max), t('validation.numberRange', { min, max }));

const optionalInt = (min: number, max: number) =>
  z
    .string()
    .trim()
    .refine((v) => v === '' || isInt(v, min, max), t('validation.numberRange', { min, max }));

const rupeesField = z
  .string()
  .trim()
  .refine((v) => rupeesToPaise(v) !== null, t('validation.rupees'));

const optionalRupees = z
  .string()
  .trim()
  .refine((v) => v === '' || rupeesToPaise(v) !== null, t('validation.rupees'));

const toInt = (v: string) => (v.trim() === '' ? null : Number(v));

// ---------------------------------------------------------------- times

const START_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Slot rules may end at "24:00" (midnight), PRD §5.1 / supabase README. */
const END_RE = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;

/** "18:30" → 1110. */
export function clockMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number) as [number, number];
  return h * 60 + m;
}

/** "9:5" / "930" / "09.30" → "09:30" while typing stays forgiving; anything else unchanged. */
export function normalizeClock(value: string): string {
  const v = value.trim().replace('.', ':');
  const m = /^(\d{1,2}):?(\d{2})$/.exec(v);
  return m ? `${m[1]!.padStart(2, '0')}:${m[2]}` : v;
}

// ---------------------------------------------------------------- step 1: basics

export const basicsSchema = z.object({
  name: z.string().trim().min(2, t('validation.hallName')).max(120),
  hall_type: z.string().trim().max(60),
  description: z
    .string()
    .trim()
    .max(4000, t('validation.tooLong', { max: 4000 })),
  contact_phone: z
    .string()
    .trim()
    .regex(/^(\+91)?[6-9]\d{9}$/, t('validation.phone')),
  max_guests: intField(1, 100_000),
});
export type BasicsValues = z.input<typeof basicsSchema>;

// ---------------------------------------------------------------- step 2: location

export const locationSchema = z
  .object({
    address: z.string().trim().min(3, t('validation.address')).max(300),
    locality: z.string().trim().max(120),
    city: z.string().trim().min(2, t('validation.city')).max(120),
    pincode: z
      .string()
      .trim()
      .regex(/^([1-9]\d{5})?$/, t('validation.pincode')),
    maps_url: z
      .string()
      .trim()
      .max(500)
      .refine((v) => v === '' || /^(https?:\/\/|geo:)/i.test(v), t('validation.mapsUrl')),
    lat: z.number().min(-90).max(90).nullable(),
    lng: z.number().min(-180).max(180).nullable(),
  })
  .refine((v) => (v.lat === null) === (v.lng === null), {
    path: ['maps_url'],
    message: t('validation.mapsUrl'),
  });
export type LocationValues = z.input<typeof locationSchema>;

// ---------------------------------------------------------------- step 3: capacity

export const LAYOUT_TYPES = ['theatre', 'dining', 'classroom', 'open_floor'] as const;

export const capacitySchema = z
  .object({
    min_guests: optionalInt(1, 100_000),
    max_guests: intField(1, 100_000),
    layouts: z.array(z.object({ type: z.enum(LAYOUT_TYPES), capacity: intField(1, 100_000) })),
  })
  .superRefine((v, ctx) => {
    const max = Number(v.max_guests);
    if (v.min_guests !== '' && Number(v.min_guests) > max) {
      ctx.addIssue({ code: 'custom', path: ['min_guests'], message: t('validation.minOverMax') });
    }
    v.layouts.forEach((l, i) => {
      if (Number(l.capacity) > max) {
        ctx.addIssue({
          code: 'custom',
          path: ['layouts', i, 'capacity'],
          message: t('validation.guestsMax', { max }),
        });
      }
    });
  });
export type CapacityValues = z.input<typeof capacitySchema>;

// ---------------------------------------------------------------- step 4: facilities & food

export const FOOD_MODES: FoodMode[] = ['in_house', 'outside_allowed', 'none'];

export const facilitiesSchema = z
  .object({
    facilities: z.array(z.string()),
    food_mode: z.enum(['in_house', 'outside_allowed', 'none']).nullable(),
    menu_from: optionalRupees,
    menu_to: optionalRupees,
    kitchen: z.boolean(),
    water: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if ((v.menu_from === '') !== (v.menu_to === '')) {
      ctx.addIssue({ code: 'custom', path: ['menu_to'], message: t('validation.menuBoth') });
    } else if (v.menu_from !== '' && rupeesToPaise(v.menu_from)! > rupeesToPaise(v.menu_to)!) {
      ctx.addIssue({ code: 'custom', path: ['menu_to'], message: t('validation.menuOrder') });
    }
  });
export type FacilitiesValues = z.input<typeof facilitiesSchema>;

// ---------------------------------------------------------------- step 5: slots & pricing

export const slotRuleSchema = z
  .object({
    id: z.string().optional(),
    kind: z.enum(['session', 'hourly']),
    label: z.string().trim().max(40),
    weekdays: z.array(z.number().int().min(1).max(7)).min(1, t('validation.weekdays')),
    start: z.string().trim().regex(START_RE, t('validation.time')),
    end: z.string().trim().regex(END_RE, t('validation.time')),
    price: z.string().trim(),
    price_per_hour: z.string().trim(),
    min_hours: z.string().trim(),
    step_minutes: z.enum(['30', '60']),
    day_cap: optionalRupees,
    guest_cap: optionalInt(1, 100_000),
  })
  .superRefine((r, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });
    const timesOk = START_RE.test(r.start) && END_RE.test(r.end);
    if (timesOk && clockMinutes(r.end) <= clockMinutes(r.start)) {
      issue('end', t('validation.endAfterStart'));
    }
    if (r.kind === 'session') {
      if (r.label === '') issue('label', t('validation.sessionLabel'));
      if (rupeesToPaise(r.price) === null) issue('price', t('validation.rupees'));
      return;
    }
    if (rupeesToPaise(r.price_per_hour) === null) issue('price_per_hour', t('validation.rupees'));
    if (!isInt(r.min_hours, 1, 24)) {
      issue('min_hours', t('validation.numberRange', { min: 1, max: 24 }));
    } else if (timesOk && clockMinutes(r.end) - clockMinutes(r.start) < Number(r.min_hours) * 60) {
      issue('min_hours', t('validation.minHoursFit'));
    }
  });
export type SlotRuleValues = z.input<typeof slotRuleSchema>;

/** Plain checks on the tier list; refunds never grow as the event gets closer. */
export function tierProblem(tiers: { hours: string; pct: string }[]): string | null {
  if (tiers.some((x) => !isInt(x.hours, 0, 8760) || !isInt(x.pct, 0, 100))) return null;
  const hours = tiers.map((x) => Number(x.hours));
  if (new Set(hours).size !== hours.length) return t('validation.tiersDistinct');
  if (!hours.includes(0)) return t('validation.tiersZero');
  const sorted = [...tiers].sort((a, b) => Number(b.hours) - Number(a.hours));
  for (let i = 1; i < sorted.length; i++) {
    if (Number(sorted[i]!.pct) > Number(sorted[i - 1]!.pct)) return t('validation.tiersOrder');
  }
  return null;
}

export const pricingSchema = z
  .object({
    rules: z.array(slotRuleSchema).min(1, t('validation.rulesMin')),
    requires_approval: z.boolean(),
    buffer_minutes: intField(0, 1440),
    min_lead_hours: intField(0, 2160),
    max_advance_days: intField(1, 730),
    advance_type: z.enum(['percent', 'fixed']),
    advance_value: z.string().trim(),
    deposit: rupeesField,
    tax_percent: z
      .string()
      .trim()
      .refine(
        (v) => /^\d{1,3}(\.\d{1,2})?$/.test(v) && Number(v) <= 100,
        t('validation.numberRange', { min: 0, max: 100 }),
      ),
    extras: z
      .array(
        z.object({
          code: z.string(),
          label: z.string().trim().min(1, t('validation.extraLabel')).max(60),
          amount: rupeesField,
          mandatory: z.boolean(),
        }),
      )
      .max(30), // SQL valid_extras: at most 30
    tiers: z
      .array(z.object({ hours: intField(0, 8760), pct: intField(0, 100) }))
      .min(1, t('validation.tiersZero'))
      .max(20), // SQL valid_cancellation_tiers: at most 20
  })
  .superRefine((v, ctx) => {
    if (
      v.advance_type === 'percent'
        ? !isInt(v.advance_value, 1, 100)
        : !(rupeesToPaise(v.advance_value)! > 0)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['advance_value'],
        message:
          v.advance_type === 'percent'
            ? t('validation.numberRange', { min: 1, max: 100 })
            : t('validation.advanceFixed'),
      });
    }
    const problem = tierProblem(v.tiers);
    if (problem) ctx.addIssue({ code: 'custom', path: ['tiers'], message: problem });
  });
export type PricingValues = z.input<typeof pricingSchema>;

// ---------------------------------------------------------------- step 6: UPI payments

export const upiSchema = z.object({
  upi_id: z.string().trim().regex(UPI_ID_RE, t('validation.upiId')),
  upi_payee_name: z.string().trim().min(1, t('validation.payeeName')).max(100),
  hold_minutes: intField(15, 120),
  payment_window_hours: intField(1, 72),
  payment_review_hours: intField(6, 72),
});
export type UpiValues = z.input<typeof upiSchema>;

// ---------------------------------------------------------------- step 7: photos & rules

export const rulesSchema = z.object({
  rules: z
    .string()
    .trim()
    .max(4000, t('validation.tooLong', { max: 4000 })),
  allowed_event_types: z
    .array(z.string().trim().min(1).max(60))
    .min(1, t('validation.eventTypes'))
    .max(20),
});
export type RulesValues = z.input<typeof rulesSchema>;

// ---------------------------------------------------------------- hall row <-> form values

export function basicsValues(h: ManagedHall | null): BasicsValues {
  return {
    name: h?.name ?? '',
    hall_type: h?.hall_type ?? '',
    description: h?.description ?? '',
    contact_phone: h?.contact_phone ?? '',
    max_guests: h ? String(h.max_guests) : '',
  };
}
export const basicsPatch = (v: BasicsValues) => ({
  name: v.name.trim(),
  hall_type: v.hall_type.trim() || null,
  description: v.description.trim() || null,
  contact_phone: v.contact_phone.replace(/\s/g, ''),
  max_guests: Number(v.max_guests),
});

export const locationValues = (h: ManagedHall): LocationValues => ({
  address: h.address ?? '',
  locality: h.locality ?? '',
  city: h.city ?? '',
  pincode: h.pincode ?? '',
  maps_url: h.maps_url ?? '',
  lat: h.lat,
  lng: h.lng,
});
export const locationPatch = (v: LocationValues) => ({
  address: v.address.trim(),
  locality: v.locality.trim() || null,
  city: v.city.trim(),
  pincode: v.pincode.trim() || null,
  maps_url: v.maps_url.trim() || null,
  lat: v.lat,
  lng: v.lng,
});

export const capacityValues = (h: ManagedHall): CapacityValues => ({
  min_guests: h.min_guests == null ? '' : String(h.min_guests),
  max_guests: String(h.max_guests),
  layouts: (h.layouts as Layout[])
    .filter((l): l is Layout & { type: (typeof LAYOUT_TYPES)[number] } =>
      (LAYOUT_TYPES as readonly string[]).includes(l.type),
    )
    .map((l) => ({ type: l.type, capacity: String(l.capacity) })),
});
export const capacityPatch = (v: CapacityValues) => ({
  min_guests: toInt(v.min_guests),
  max_guests: Number(v.max_guests),
  layouts: v.layouts.map((l) => ({ type: l.type, capacity: Number(l.capacity) })),
});

export function facilitiesValues(h: ManagedHall): FacilitiesValues {
  const food = h.food as Food;
  return {
    facilities: h.facilities,
    food_mode: food.mode ?? null,
    menu_from: paiseToRupees(food.menu_range?.[0]),
    menu_to: paiseToRupees(food.menu_range?.[1]),
    kitchen: !!food.kitchen,
    water: !!food.water,
  };
}
export const facilitiesPatch = (v: FacilitiesValues) => ({
  facilities: v.facilities,
  food: {
    ...(v.food_mode && { mode: v.food_mode }),
    ...(v.menu_from !== '' && {
      menu_range: [rupeesToPaise(v.menu_from)!, rupeesToPaise(v.menu_to)!],
    }),
    kitchen: v.kitchen,
    water: v.water,
  } satisfies Food,
});

const hhmm = (time: string) => time.slice(0, 5);

export function newRule(kind: 'session' | 'hourly'): SlotRuleValues {
  return {
    kind,
    label: '',
    weekdays: [1, 2, 3, 4, 5, 6, 7],
    start: kind === 'session' ? '18:00' : '09:00',
    end: kind === 'session' ? '23:00' : '22:00',
    price: '',
    price_per_hour: '',
    min_hours: '2',
    step_minutes: '60',
    day_cap: '',
    guest_cap: '',
  };
}

export function ruleValues(r: SlotRule): SlotRuleValues {
  return {
    id: r.id,
    kind: r.kind,
    label: r.label ?? '',
    weekdays: r.weekdays,
    start: hhmm(r.start_time),
    end: hhmm(r.end_time),
    price: paiseToRupees(r.price_paise),
    price_per_hour: paiseToRupees(r.price_per_hour_paise),
    min_hours: r.min_hours == null ? '' : String(r.min_hours),
    step_minutes: r.step_minutes === 30 ? '30' : '60',
    day_cap: paiseToRupees(r.day_cap_paise),
    guest_cap: r.guest_cap == null ? '' : String(r.guest_cap),
  };
}

/** slot_rules columns for one form rule (hall_id/active added by the caller). */
export function rulePatch(r: SlotRuleValues) {
  const session = r.kind === 'session';
  return {
    kind: r.kind,
    label: r.label.trim() || null,
    weekdays: [...r.weekdays].sort((a, b) => a - b),
    start_time: r.start,
    end_time: r.end,
    price_paise: session ? rupeesToPaise(r.price) : null,
    price_per_hour_paise: session ? null : rupeesToPaise(r.price_per_hour),
    min_hours: session ? null : Number(r.min_hours),
    step_minutes: Number(r.step_minutes),
    day_cap_paise: session || r.day_cap === '' ? null : rupeesToPaise(r.day_cap),
    guest_cap: toInt(r.guest_cap),
  };
}

export function pricingValues(h: ManagedHall): PricingValues {
  return {
    rules: h.slot_rules.map(ruleValues),
    requires_approval: h.requires_approval,
    buffer_minutes: String(h.buffer_minutes),
    min_lead_hours: String(h.min_lead_hours),
    max_advance_days: String(h.max_advance_days),
    advance_type: h.advance_type === 'fixed' ? 'fixed' : 'percent',
    advance_value:
      h.advance_type === 'fixed' ? paiseToRupees(h.advance_value) : String(h.advance_value),
    deposit: paiseToRupees(h.deposit_paise),
    tax_percent: String(h.tax_percent),
    extras: (h.extras as Extra[]).map((e) => ({
      code: e.code,
      label: e.label,
      amount: paiseToRupees(e.amount),
      mandatory: !!e.mandatory,
    })),
    tiers: (h.cancellation_tiers as CancellationTier[])
      .slice()
      .sort((a, b) => b.min_hours_before - a.min_hours_before)
      .map((x) => ({ hours: String(x.min_hours_before), pct: String(x.refund_pct) })),
  };
}

/** "Generator (4 hrs)" → "generator_4_hrs"; unique within the list. */
export function extraCode(label: string, taken: Set<string>): string {
  const base =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 30) || 'extra';
  let code = base;
  for (let i = 2; taken.has(code); i++) code = `${base}_${i}`;
  taken.add(code);
  return code;
}

/** Hall columns of step 5. Slot rules are saved separately (saveSlotRules). */
export function pricingPatch(v: PricingValues) {
  const taken = new Set(v.extras.map((e) => e.code).filter(Boolean));
  return {
    requires_approval: v.requires_approval,
    buffer_minutes: Number(v.buffer_minutes),
    min_lead_hours: Number(v.min_lead_hours),
    max_advance_days: Number(v.max_advance_days),
    advance_type: v.advance_type,
    advance_value:
      v.advance_type === 'fixed' ? rupeesToPaise(v.advance_value)! : Number(v.advance_value),
    deposit_paise: rupeesToPaise(v.deposit)!,
    tax_percent: Number(v.tax_percent),
    extras: v.extras.map((e): Extra => ({
      code: e.code || extraCode(e.label, taken),
      label: e.label.trim(),
      amount: rupeesToPaise(e.amount)!,
      mandatory: e.mandatory,
    })),
    cancellation_tiers: v.tiers
      .map((x) => ({ min_hours_before: Number(x.hours), refund_pct: Number(x.pct) }))
      .sort((a, b) => b.min_hours_before - a.min_hours_before),
  };
}

export const rulesValues = (h: ManagedHall): RulesValues => ({
  rules: h.rules ?? '',
  allowed_event_types: h.allowed_event_types,
});
export const rulesPatch = (v: RulesValues) => ({
  rules: v.rules.trim() || null,
  allowed_event_types: v.allowed_event_types.map((x) => x.trim()),
});

export const upiValues = (
  h: ManagedHall,
  p: { upi_id: string | null; upi_payee_name: string | null },
): UpiValues => ({
  upi_id: p.upi_id ?? '',
  upi_payee_name: p.upi_payee_name ?? '',
  hold_minutes: String(h.hold_minutes),
  payment_window_hours: String(h.payment_window_hours),
  payment_review_hours: String(h.payment_review_hours),
});
export const upiPatch = (v: UpiValues) => ({
  upi_id: v.upi_id.trim(),
  upi_payee_name: v.upi_payee_name.trim(),
  hold_minutes: Number(v.hold_minutes),
  payment_window_hours: Number(v.payment_window_hours),
  payment_review_hours: Number(v.payment_review_hours),
});
