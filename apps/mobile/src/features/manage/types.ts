import type { BookingStatus, Database, HallStatus } from '@mantapa/shared';

import type { HallRow } from '@/features/halls/types';

export type SlotRule = Omit<
  Database['public']['Tables']['slot_rules']['Row'],
  'hall_id' | 'created_at' | 'updated_at'
>;

export type HallPhoto = {
  id: string;
  path: string;
  thumb_path: string;
  blurhash: string | null;
  width: number | null;
  height: number | null;
  position: number;
};

/** The manager's own hall with everything the wizard edits (active slot rules only). */
export type ManagedHall = Omit<HallRow, 'slug' | 'manager_cancel_count'> & {
  hall_photos: HallPhoto[];
  slot_rules: SlotRule[];
};

/** Row of the Halls tab. */
export type MyHall = {
  id: string;
  name: string;
  status: HallStatus;
  locality: string | null;
  city: string | null;
  timezone: string;
  requires_approval: boolean;
  hall_photos: { thumb_path: string; blurhash: string | null }[];
};

/** manager_bookings_v: contact_phone is null unless the booking is confirmed/completed (F21). */
export type ManagerBooking = {
  id: string;
  code: string;
  hall_id: string;
  hall_name: string | null;
  starts_at: string;
  ends_at: string;
  status: BookingStatus;
  expires_at: string | null;
  event_type: string;
  guest_count: number;
  contact_name: string;
  contact_phone: string | null;
  notes: string | null;
  total_paise: number;
  advance_paise: number;
  balance_paise: number;
  balance_due_at: string | null;
  balance_paid: boolean;
  balance_paid_at: string | null;
  cancel_reason: string | null;
  walk_in: boolean;
  issue_kind: 'no_show' | 'issue' | null;
  issue_note: string | null;
  created_at: string;
};

export type HallBlock = { id: string; hall_id: string; range: string; reason: string };

export type ManagerReview = {
  id: string;
  hall_id: string;
  rating: number;
  comment: string | null;
  moderation_status: 'approved' | 'pending' | 'hidden';
  created_at: string;
  edited_at: string | null;
  booking: { code: string } | null;
};
