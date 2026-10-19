import type { EventDetails } from '@mantapa/shared';
import { uuid } from 'expo';
import { create } from 'zustand';

export type SlotSelection = {
  slotRuleId: string;
  /** ISO timestamptz */
  startsAt: string;
  /** ISO timestamptz */
  endsAt: string;
};

type BookingDraftState = {
  hallId: string | null;
  slot: SlotSelection | null;
  /** Event details as typed so far (kept when the user goes back, PRD §4.2). */
  event: Partial<EventDetails> | null;
  /**
   * Sent as create_booking's p_idempotency_key. The server returns the existing booking for a
   * repeated key, so it must stay stable across retries of the same attempt and change whenever
   * the hall or slot changes (PRD §12.3).
   */
  idempotencyKey: string | null;
  /** Set once create_booking succeeded for this key; the slot is then held for this user. */
  bookingId: string | null;
  /** Call when the slot screen opens. Keeps the draft (and key) when returning to the same hall. */
  startDraft: (hallId: string) => void;
  selectSlot: (slot: SlotSelection) => void;
  /** After SLOT_TAKEN: drop the slot but keep the (unused) key for the next pick. */
  clearSlot: () => void;
  setEvent: (event: Partial<EventDetails>) => void;
  setBookingId: (bookingId: string) => void;
  reset: () => void;
};

const empty = {
  hallId: null,
  slot: null,
  event: null,
  idempotencyKey: null,
  bookingId: null,
};

const sameSlot = (a: SlotSelection, b: SlotSelection) =>
  a.slotRuleId === b.slotRuleId && a.startsAt === b.startsAt && a.endsAt === b.endsAt;

/** In-memory only: an abandoned draft should not survive an app restart. */
export const useBookingDraft = create<BookingDraftState>()((set, get) => ({
  ...empty,
  startDraft: (hallId) => {
    if (get().hallId === hallId && get().idempotencyKey) return;
    set({ ...empty, hallId, idempotencyKey: uuid.v4() });
  },
  selectSlot: (slot) => {
    const { slot: prev, idempotencyKey } = get();
    if (prev && sameSlot(prev, slot)) return;
    // A different slot is a new attempt; the first pick keeps the key made on entering the screen.
    const rotate = !!prev || !idempotencyKey;
    set({
      slot,
      idempotencyKey: rotate ? uuid.v4() : idempotencyKey,
      bookingId: rotate ? null : get().bookingId,
    });
  },
  clearSlot: () => set({ slot: null, bookingId: null }),
  setEvent: (event) => set({ event }),
  setBookingId: (bookingId) => set({ bookingId }),
  reset: () => set(empty),
}));
