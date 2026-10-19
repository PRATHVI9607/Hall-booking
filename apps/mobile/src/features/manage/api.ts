import type { Database } from '@mantapa/shared';

import { md5 } from '@/lib/md5';
import { supabase } from '@/lib/supabase';

import { rulePatch, type SlotRuleValues } from './schemas';
import type { HallBlock, ManagedHall, ManagerBooking, ManagerReview, MyHall } from './types';

/**
 * Manager reads and writes (PRD §4.3). Owner-scoped hall drafts, photos and slot rules are
 * plain writes under RLS; anything about bookings, blocks, status or money goes through RPCs
 * or Edge Functions. Every query filters by the manager's own hall ids: bookings RLS also
 * returns the manager's own customer bookings.
 */

// Explicit columns: halls.admin_note is not granted (select=* fails), README "Private hall fields".
const HALL_COLUMNS =
  'id, manager_id, status, name, hall_type, description, contact_phone, address, locality, city, pincode, lat, lng, maps_url, timezone, min_guests, max_guests, layouts, facilities, food, rules, allowed_event_types, requires_approval, approval_response_hours, payment_window_hours, hold_minutes, payment_review_hours, buffer_minutes, min_lead_hours, max_advance_days, advance_type, advance_value, deposit_paise, deposit_collect, balance_due_days_before, extras, tax_percent, cancellation_tiers, public_rating_avg, public_rating_count, submitted_at, created_at, updated_at, hall_photos(id, path, thumb_path, blurhash, width, height, position), slot_rules(id, kind, label, weekdays, start_time, end_time, price_paise, price_per_hour_paise, min_hours, step_minutes, day_cap_paise, guest_cap, active)';

// manager_bookings_v hides contact_phone until the booking is confirmed/completed (F21).
const BOOKING_COLUMNS =
  'id, code, hall_id, hall_name, starts_at, ends_at, status, expires_at, event_type, guest_count, contact_name, contact_phone, notes, total_paise, advance_paise, balance_paise, balance_due_at, balance_paid, balance_paid_at, cancel_reason, walk_in, issue_kind, issue_note, created_at';

const must = <T>({ data, error }: { data: T; error: unknown }): T => {
  if (error) throw error;
  return data;
};

// ---------------------------------------------------------------- halls

export async function listMyHalls(userId: string): Promise<MyHall[]> {
  const res = await supabase
    .from('halls')
    .select(
      'id, name, status, locality, city, timezone, requires_approval, hall_photos(thumb_path, blurhash, position)',
    )
    .eq('manager_id', userId)
    .order('created_at')
    .order('position', { referencedTable: 'hall_photos' })
    .limit(1, { referencedTable: 'hall_photos' });
  return must(res) as unknown as MyHall[];
}

export async function getManagedHall(id: string): Promise<ManagedHall | null> {
  const res = await supabase
    .from('halls')
    .select(HALL_COLUMNS)
    .eq('id', id)
    .eq('slot_rules.active', true)
    .order('position', { referencedTable: 'hall_photos' })
    .order('start_time', { referencedTable: 'slot_rules' })
    .maybeSingle();
  return must(res) as unknown as ManagedHall | null;
}

/** First wizard save: a draft owned by the caller (RLS: manager_id = auth.uid(), status draft). */
type HallInsert = Database['public']['Tables']['halls']['Insert'];
type HallUpdate = Database['public']['Tables']['halls']['Update'];

export async function createHallDraft(
  userId: string,
  patch: Omit<HallInsert, 'manager_id'>,
): Promise<string> {
  const res = await supabase
    .from('halls')
    .insert({ ...patch, manager_id: userId })
    .select('id')
    .single();
  return must(res)!.id;
}

export async function updateHall(id: string, patch: HallUpdate): Promise<void> {
  const { error } = await supabase.from('halls').update(patch).eq('id', id);
  if (error) throw error;
}

/**
 * Upserts the form's slot rules and returns their ids in form order. Rules removed in the form
 * are deactivated, not deleted, so past bookings keep pointing at the rule they were made from.
 */
export async function saveSlotRules(
  hallId: string,
  rules: SlotRuleValues[],
  existingIds: string[],
): Promise<string[]> {
  const keep = new Set(rules.flatMap((r) => (r.id ? [r.id] : [])));
  const removed = existingIds.filter((id) => !keep.has(id));
  if (removed.length) {
    const { error } = await supabase.from('slot_rules').update({ active: false }).in('id', removed);
    if (error) throw error;
  }
  const ids: string[] = [];
  for (const r of rules) {
    const row = { ...rulePatch(r), hall_id: hallId, active: true };
    if (r.id) {
      const { error } = await supabase.from('slot_rules').update(row).eq('id', r.id);
      if (error) throw error;
      ids.push(r.id);
    } else {
      const res = await supabase.from('slot_rules').insert(row).select('id').single();
      ids.push(must(res)!.id);
    }
  }
  return ids;
}

export async function submitHallForReview(id: string): Promise<void> {
  const { error } = await supabase.rpc('submit_hall_for_review', { p_hall_id: id });
  if (error) throw error;
}

/** Fields clients cannot select: admin note and UPI details (manager of the hall / admin). */
export type HallPrivate = {
  hall_id: string;
  admin_note: string | null;
  upi_id: string | null;
  upi_payee_name: string | null;
  upi_qr_path: string | null;
  upi_ready: boolean;
  manager_name: string;
};

export async function getHallPrivate(id: string): Promise<HallPrivate> {
  return must(await supabase.rpc('get_hall_private', { p_hall_id: id })) as unknown as HallPrivate;
}

// ---------------------------------------------------------------- bookings

export async function bookingsBetween(
  hallIds: string[],
  fromIso: string,
  toIso: string,
): Promise<ManagerBooking[]> {
  const res = await supabase
    .from('manager_bookings_v')
    .select(BOOKING_COLUMNS)
    .in('hall_id', hallIds)
    .in('status', [
      'held',
      'pending_approval',
      'awaiting_payment',
      'payment_submitted',
      'confirmed',
      'completed',
    ])
    .lt('starts_at', toIso)
    .gt('ends_at', fromIso)
    .order('starts_at')
    .limit(300);
  return must(res) as unknown as ManagerBooking[];
}

/** Open approval requests, the most urgent first. */
export async function pendingRequests(hallIds: string[]): Promise<ManagerBooking[]> {
  const res = await supabase
    .from('manager_bookings_v')
    .select(BOOKING_COLUMNS)
    .in('hall_id', hallIds)
    .eq('status', 'pending_approval')
    .gt('expires_at', new Date().toISOString())
    .order('expires_at')
    .limit(100);
  return must(res) as unknown as ManagerBooking[];
}

/** Confirmed/completed bookings whose balance is still open, by due date. */
export async function balancesDue(hallIds: string[]): Promise<ManagerBooking[]> {
  const res = await supabase
    .from('manager_bookings_v')
    .select(BOOKING_COLUMNS)
    .in('hall_id', hallIds)
    .in('status', ['confirmed', 'completed'])
    .eq('balance_paid', false)
    .gt('balance_paise', 0)
    .order('balance_due_at', { nullsFirst: false })
    .limit(50);
  return must(res) as unknown as ManagerBooking[];
}

export type BookingPayment = {
  id: string;
  source: 'customer' | 'manager';
  method: 'upi' | 'cash';
  amount_paise: number;
  utr: string | null;
  screenshot_path: string | null;
  status: 'submitted' | 'confirmed' | 'rejected';
  reject_reason: string | null;
  review_due_at: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export type BookingRefund = {
  id: string;
  amount_paise: number;
  status: 'due' | 'sent' | 'received' | 'disputed';
  customer_upi_id: string | null;
  method: 'upi' | 'cash' | null;
  refund_utr: string | null;
  due_by: string;
};

export type ManagerBookingDetail = ManagerBooking & {
  timezone: string;
  payments: BookingPayment[];
  refunds: BookingRefund[];
};

export async function getManagerBooking(id: string): Promise<ManagerBookingDetail | null> {
  const [booking, payments, refunds] = await Promise.all([
    supabase
      .from('manager_bookings_v')
      .select(`${BOOKING_COLUMNS}, hall:halls(timezone)`)
      .eq('id', id)
      .maybeSingle(),
    supabase
      .from('payments')
      .select(
        'id, source, method, amount_paise, utr, screenshot_path, status, reject_reason, review_due_at, created_at, reviewed_at',
      )
      .eq('booking_id', id)
      .order('created_at'),
    supabase
      .from('refunds')
      .select('id, amount_paise, status, customer_upi_id, method, refund_utr, due_by')
      .eq('booking_id', id),
  ]);
  const b = must(booking) as unknown as
    (ManagerBooking & { hall: { timezone: string } | null }) | null;
  if (!b) return null;
  return {
    ...b,
    timezone: b.hall?.timezone ?? 'Asia/Kolkata',
    payments: must(payments) as BookingPayment[],
    refunds: must(refunds) as BookingRefund[],
  };
}

/** Advance the manager confirmed this month across their halls (gross, before refunds). */
export async function advanceReceivedSince(hallIds: string[], sinceIso: string): Promise<number> {
  const res = await supabase
    .from('payments')
    .select('amount_paise, b:bookings!inner(hall_id)')
    .eq('status', 'confirmed')
    .gte('reviewed_at', sinceIso)
    .in('b.hall_id', hallIds);
  return (must(res) as { amount_paise: number }[]).reduce((sum, p) => sum + p.amount_paise, 0);
}

export async function approveBooking(id: string): Promise<void> {
  const { error } = await supabase.rpc('approve_booking', { p_booking_id: id });
  if (error) throw error;
}

export async function rejectBooking(id: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('reject_booking', {
    p_booking_id: id,
    p_reason: reason.trim(),
  });
  if (error) throw error;
}

export async function markBalanceReceived(id: string): Promise<void> {
  const { error } = await supabase.rpc('mark_balance_received', { p_booking_id: id });
  if (error) throw error;
}

/** Manager cancel: the customer is owed a full refund (sent by UPI); a reason is required. */
export async function managerCancel(id: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_booking', {
    p_booking_id: id,
    p_reason: reason.trim(),
  });
  if (error) throw error;
}

export async function markBookingIssue(
  id: string,
  kind: 'no_show' | 'issue',
  note: string,
): Promise<void> {
  const { error } = await supabase.rpc('mark_booking_issue', {
    p_booking_id: id,
    p_kind: kind,
    p_note: note.trim(),
  });
  if (error) throw error;
}

export type WalkInInput = {
  hallId: string;
  slotRuleId: string;
  startsAt: string;
  endsAt: string;
  eventType: string;
  guests: number;
  name: string;
  phone: string;
  notes: string;
  method: 'none' | 'cash' | 'upi';
  utr: string;
  idempotencyKey: string;
};

/** Confirmed walk-in at the manager's own hall (same overlap rules as any booking). */
export async function createWalkIn(v: WalkInInput): Promise<{ id: string }> {
  const { data, error } = await supabase.rpc('create_walk_in_booking', {
    p_hall_id: v.hallId,
    p_slot_rule_id: v.slotRuleId,
    p_starts_at: v.startsAt,
    p_ends_at: v.endsAt,
    p_event_type: v.eventType,
    p_guests: v.guests,
    p_contact_name: v.name,
    p_contact_phone: v.phone,
    p_notes: v.notes,
    p_payment_method: v.method,
    p_utr: v.method === 'upi' ? v.utr : '',
    p_idempotency_key: v.idempotencyKey,
  });
  if (error) throw error;
  return { id: data.id };
}

// ---------------------------------------------------------------- blocks

export async function listBlocks(
  hallId: string,
  fromIso: string,
  toIso: string,
): Promise<HallBlock[]> {
  const res = await supabase
    .from('hall_blocks')
    .select('id, hall_id, range, reason')
    .eq('hall_id', hallId)
    .overlaps('range', `[${fromIso},${toIso})`)
    .limit(200);
  return must(res) as unknown as HallBlock[];
}

export async function createBlock(
  hallId: string,
  startIso: string,
  endIso: string,
  reason: string,
): Promise<void> {
  const { error } = await supabase.rpc('create_block', {
    p_hall_id: hallId,
    p_range: `[${startIso},${endIso})`,
    p_reason: reason.trim(),
  });
  if (error) throw error;
}

export async function deleteBlock(id: string): Promise<void> {
  const { error } = await supabase.from('hall_blocks').delete().eq('id', id);
  if (error) throw error;
}

// ---------------------------------------------------------------- reviews

export async function listHallReviews(hallIds: string[]): Promise<ManagerReview[]> {
  // shortcut: newest 500 only; enough for a trend and a filterable list. Page if halls grow.
  const res = await supabase
    .from('reviews')
    .select(
      'id, hall_id, rating, comment, moderation_status, created_at, edited_at, booking:bookings(code)',
    )
    .in('hall_id', hallIds)
    .order('created_at', { ascending: false })
    .limit(500);
  return must(res) as unknown as ManagerReview[];
}

/** report_review takes md5(review id) as the public reference (get_public_reviews' `ref`). */
export async function flagReview(hallId: string, reviewId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('report_review', {
    p_hall_id: hallId,
    p_ref: md5(reviewId),
    p_reason: reason.trim(),
  });
  if (error) throw error;
}
