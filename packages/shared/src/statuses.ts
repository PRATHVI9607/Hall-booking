/** Mirrors the Postgres enums `booking_status` and `hall_status` (PRD §10.1). */
export const BOOKING_STATUSES = [
  'held',
  'pending_approval',
  'awaiting_payment',
  'payment_submitted',
  'confirmed',
  'completed',
  'cancelled',
  'expired',
  'rejected',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const HALL_STATUSES = [
  'draft',
  'pending_review',
  'active',
  'suspended',
  'rejected',
] as const;
export type HallStatus = (typeof HALL_STATUSES)[number];
