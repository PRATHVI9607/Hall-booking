import { z } from 'zod';

const paise = z.number().int().nonnegative();

/** Indian mobile: 10 digits starting 6–9, optional +91. */
export const indianMobileSchema = z
  .string()
  .trim()
  .regex(/^(\+91)?[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number');

export const eventDetailsSchema = z.object({
  event_type: z.string().trim().min(1, 'Pick an event type').max(60),
  guest_count: z.number().int().positive(),
  contact_name: z.string().trim().min(1, 'Enter a contact name').max(100),
  contact_phone: indianMobileSchema,
  notes: z.string().trim().max(500).optional(),
});
export type EventDetails = z.infer<typeof eventDetailsSchema>;

export const signUpSchema = z.object({
  email: z.email('Enter a valid email'),
  // 72 is the bcrypt limit Supabase Auth enforces.
  password: z.string().min(8, 'Use at least 8 characters').max(72),
});
export type SignUp = z.infer<typeof signUpSchema>;

export const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
});
export type Review = z.infer<typeof reviewSchema>;

/** e.g. [{min_hours_before:720,refund_pct:100},{min_hours_before:0,refund_pct:0}] (PRD §6.7). */
export const cancellationTiersSchema = z
  .array(
    z.object({
      min_hours_before: z.number().int().nonnegative(),
      refund_pct: z.number().int().min(0).max(100),
    }),
  )
  .min(1)
  .refine(
    (tiers) => new Set(tiers.map((t) => t.min_hours_before)).size === tiers.length,
    'Each tier needs a different number of hours',
  )
  .refine(
    (tiers) => tiers.some((t) => t.min_hours_before === 0),
    'Add a tier for cancellations up to the event start (0 hours)',
  );
export type CancellationTiers = z.infer<typeof cancellationTiersSchema>;

/**
 * UPI ID (VPA), NPCI style: `handle@bank`. Same rule as SQL valid_upi_id(): handle of 2–256
 * letters, digits, `.`, `-`, `_`; bank of 2–64 letters/digits starting with a letter.
 */
export const UPI_ID_RE = /^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$/;
export const upiIdSchema = z.string().trim().regex(UPI_ID_RE, 'Enter a UPI ID like name@bank');

/** UTR as the database stores it (SQL normalize_utr): spaces removed, upper case. */
export function normalizeUtr(value: string): string {
  return value.replace(/\s/g, '').toUpperCase();
}

/** 12-digit UPI transaction reference (UTR / RRN), spaces allowed while typing. */
export const utrSchema = z
  .string()
  .transform(normalizeUtr)
  .pipe(z.string().regex(/^\d{12}$/, 'Enter the 12-digit UTR'));

/** Output of compute_quote() (PRD §5.5). All amounts in paise. */
export const quoteSchema = z.object({
  currency: z.literal('INR'),
  items: z.array(z.object({ code: z.string(), label: z.string(), amount: paise })),
  discount: paise,
  tax: z.object({ percent: z.number().nonnegative(), amount: paise }),
  total: paise,
  advance: paise,
  balance: paise,
  /** Null when there is no balance. */
  balance_due_at: z.iso.datetime({ offset: true }).nullable(),
  /** True for approval halls and for zero-advance quotes (nothing to pay to hold the slot). */
  requires_approval: z.boolean().optional(),
  deposit: z.object({ amount: paise, collect: z.string() }),
});
export type Quote = z.infer<typeof quoteSchema>;
