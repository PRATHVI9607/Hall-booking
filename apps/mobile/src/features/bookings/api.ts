import { supabase } from '@/lib/supabase';

import type { BookingDetail, BookingListItem, CancellationQuote } from './types';

/** 'bookings' is a persisted root: own bookings work offline (PRD §12.3). */
export const bookingKeys = {
  mine: ['bookings', 'mine'] as const,
  detail: (id: string) => ['bookings', id] as const,
  cancelQuote: (id: string) => ['cancel-quote', id] as const,
};

// Explicit columns: contact_phone is not granted to clients, and payloads stay small.
const LIST_COLUMNS =
  'id, code, hall_id, starts_at, ends_at, status, expires_at, event_type, guest_count, total_paise, advance_paise, balance_paise, balance_paid, created_at, hall:halls(name, locality, timezone)';
const DETAIL_COLUMNS = `${LIST_COLUMNS.replace(
  'hall:halls(name, locality, timezone)',
  'hall:halls(id, name, locality, city, address, timezone, contact_phone, maps_url, lat, lng, approval_response_hours, payment_review_hours)',
)}, contact_name, notes, price_snapshot, policy_snapshot, balance_due_at, cancel_reason, booking_events(to_status, reason, at), payments(id, method, amount_paise, utr, status, reject_reason, created_at, reviewed_at), refunds(id, amount_paise, status, customer_upi_id, method, refund_utr, due_by, sent_at, received_at), payment_disputes(id, kind, created_at, resolved_at, resolution), review:reviews(id, rating, comment, created_at)`;

export async function listMyBookings(userId: string): Promise<BookingListItem[]> {
  // shortcut: newest 200 only, no paging; add keyset paging if someone books more.
  const { data, error } = await supabase
    .from('bookings')
    .select(LIST_COLUMNS)
    .eq('customer_id', userId)
    .eq('walk_in', false)
    .order('starts_at', { ascending: false })
    .limit(200);
  if (error) throw error;
  return data as unknown as BookingListItem[];
}

export async function getBooking(id: string): Promise<BookingDetail | null> {
  const { data, error } = await supabase
    .from('bookings')
    .select(DETAIL_COLUMNS)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  // refunds.booking_id is unique, so PostgREST embeds it as one object or null, not an array.
  const { refunds, ...rest } = data as unknown as Omit<BookingDetail, 'refunds'> & {
    refunds: BookingDetail['refunds'][number] | null;
  };
  return { ...rest, refunds: refunds ? [refunds] : [] };
}

export async function quoteCancellation(id: string): Promise<CancellationQuote> {
  const { data, error } = await supabase.rpc('quote_cancellation', { p_booking_id: id });
  if (error) throw error;
  return data as unknown as CancellationQuote;
}

/** cancel_booking: the refund is recomputed in SQL; a paid customer cancel needs a UPI ID. */
export async function cancelBooking(id: string, reason: string, refundUpiId: string | null) {
  const { data, error } = await supabase.rpc('cancel_booking', {
    p_booking_id: id,
    p_reason: reason.trim(),
    p_refund_upi_id: refundUpiId?.trim() || undefined,
  });
  if (error) throw error;
  return data as { refund_paise: number; refund_id: string | null };
}

export async function submitReview(bookingId: string, rating: number, comment: string) {
  const { error } = await supabase.rpc('submit_review', {
    p_booking_id: bookingId,
    p_rating: rating,
    p_comment: comment,
  });
  if (error) throw error;
}

export async function editReview(reviewId: string, rating: number, comment: string) {
  const { error } = await supabase.rpc('edit_review', {
    p_review_id: reviewId,
    p_rating: rating,
    p_comment: comment,
  });
  if (error) throw error;
}
