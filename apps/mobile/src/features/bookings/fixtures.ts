import type { Quote } from '@mantapa/shared';

import type { BookingDetail } from './types';

/** The PRD §5.5 example quote. Test fixture only. */
export const QUOTE: Quote = {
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

export const BOOKING: BookingDetail = {
  id: 'b1',
  code: 'MNT-7KQ2-9F',
  hall_id: 'h1',
  starts_at: '2026-11-14T12:30:00Z',
  ends_at: '2026-11-14T17:30:00Z',
  status: 'confirmed',
  expires_at: null,
  event_type: 'Wedding',
  guest_count: 250,
  total_paise: 2650000,
  advance_paise: 795000,
  balance_paise: 1855000,
  balance_paid: false,
  created_at: '2026-10-18T10:00:00Z',
  contact_name: 'Asha <Rao>',
  notes: null,
  price_snapshot: QUOTE,
  policy_snapshot: [
    { min_hours_before: 720, refund_pct: 100 },
    { min_hours_before: 168, refund_pct: 50 },
    { min_hours_before: 0, refund_pct: 0 },
  ],
  balance_due_at: '2026-11-07T18:30:00Z',
  cancel_reason: null,
  hall: {
    id: 'h1',
    name: 'Sri Krishna Convention Hall',
    locality: 'Car Street',
    city: 'Udupi',
    address: '12 Car Street',
    timezone: 'Asia/Kolkata',
    contact_phone: '+919448011111',
    maps_url: null,
    lat: null,
    lng: null,
    approval_response_hours: 24,
    payment_review_hours: 24,
  },
  booking_events: [],
  payments: [
    {
      id: 'p1',
      method: 'upi',
      amount_paise: 795000,
      utr: '123456789012',
      status: 'confirmed',
      reject_reason: null,
      created_at: '2026-10-18T10:01:00Z',
      reviewed_at: '2026-10-18T10:05:00Z',
    },
  ],
  refunds: [],
  payment_disputes: [],
  review: null,
};
