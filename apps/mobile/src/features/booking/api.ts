import { type EventDetails, type Quote, quoteSchema } from '@mantapa/shared';

import { supabase } from '@/lib/supabase';
import type { SlotSelection } from '@/stores/booking-draft';

export const quoteKey = (hallId: string, slot: SlotSelection, guests: number) =>
  ['quote', hallId, slot.slotRuleId, slot.startsAt, slot.endsAt, guests] as const;

/** Server price preview (same code path as create_booking). Validated: integer paise only. */
export async function getQuote(
  hallId: string,
  slot: SlotSelection,
  guests: number,
): Promise<Quote> {
  const { data, error } = await supabase.rpc('get_quote', {
    p_hall_id: hallId,
    p_slot_rule_id: slot.slotRuleId,
    p_starts_at: slot.startsAt,
    p_ends_at: slot.endsAt,
    p_guests: guests,
  });
  if (error) throw error;
  return quoteSchema.parse(data);
}

export type CreatedBooking = {
  id: string;
  code: string;
  status: string;
  expires_at: string | null;
};

/** Idempotent per key: a retry with the same key returns the booking made the first time. */
export async function createBooking(
  hallId: string,
  slot: SlotSelection,
  event: EventDetails,
  idempotencyKey: string,
): Promise<CreatedBooking> {
  const { data, error } = await supabase.rpc('create_booking', {
    p_hall_id: hallId,
    p_slot_rule_id: slot.slotRuleId,
    p_starts_at: slot.startsAt,
    p_ends_at: slot.endsAt,
    p_event_type: event.event_type,
    p_guests: event.guest_count,
    p_contact_name: event.contact_name,
    p_contact_phone: event.contact_phone,
    p_notes: event.notes ?? '',
    p_idempotency_key: idempotencyKey,
  });
  if (error) throw error;
  const { id, code, status, expires_at } = data;
  return { id, code, status, expires_at };
}
