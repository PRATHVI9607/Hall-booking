import type { BookingStatus, Quote } from '@mantapa/shared';

import type { CancellationTier } from '@/features/halls/types';

export type PaymentStatus = 'submitted' | 'confirmed' | 'rejected';
export type RefundStatus = 'due' | 'sent' | 'received' | 'disputed';

export type BookingPaymentRow = {
  id: string;
  method: 'upi' | 'cash';
  amount_paise: number;
  utr: string | null;
  status: PaymentStatus;
  reject_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export type BookingRefundRow = {
  id: string;
  amount_paise: number;
  status: RefundStatus;
  customer_upi_id: string | null;
  method: 'upi' | 'cash' | null;
  refund_utr: string | null;
  due_by: string;
  sent_at: string | null;
  received_at: string | null;
};

export type BookingDisputeRow = {
  id: string;
  kind: 'payment_rejected' | 'refund_not_received';
  created_at: string;
  resolved_at: string | null;
  resolution: string | null;
};

export type BookingListItem = {
  id: string;
  code: string;
  hall_id: string;
  starts_at: string;
  ends_at: string;
  status: BookingStatus;
  expires_at: string | null;
  event_type: string;
  guest_count: number;
  total_paise: number;
  advance_paise: number;
  balance_paise: number;
  balance_paid: boolean;
  created_at: string;
  hall: { name: string; locality: string | null; timezone: string } | null;
};

export type BookingDetail = Omit<BookingListItem, 'hall'> & {
  contact_name: string;
  notes: string | null;
  price_snapshot: Quote;
  policy_snapshot: CancellationTier[];
  balance_due_at: string | null;
  cancel_reason: string | null;
  hall: {
    id: string;
    name: string;
    locality: string | null;
    city: string | null;
    address: string | null;
    timezone: string;
    contact_phone: string | null;
    maps_url: string | null;
    lat: number | null;
    lng: number | null;
    approval_response_hours: number;
    payment_review_hours: number;
  } | null;
  booking_events: { to_status: BookingStatus; reason: string | null; at: string }[];
  payments: BookingPaymentRow[];
  refunds: BookingRefundRow[];
  payment_disputes: BookingDisputeRow[];
  review: { id: string; rating: number; comment: string | null; created_at: string } | null;
};

/** quote_cancellation */
export type CancellationQuote = {
  booking_id: string;
  actor_role: 'customer' | 'manager';
  cancellable: boolean;
  hours_before: number;
  paid_paise: number;
  refund_pct: number;
  refund_paise: number;
  /** A refund is due to a customer: they must give the UPI ID to refund to. */
  needs_upi: boolean;
};
