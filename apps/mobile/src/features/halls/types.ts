import type { Database } from '@mantapa/shared';

/** Shapes of the hall RPC payloads (supabase/migrations/*_functions.sql). Money in paise. */

export type FoodMode = 'in_house' | 'outside_allowed' | 'none';
export type SortKey = 'relevance' | 'price_asc' | 'capacity' | 'nearest';

export type HallFilters = {
  q: string;
  /** Hall-local date 'YYYY-MM-DD'. */
  date: string | null;
  guests: number | null;
  budgetMax: number | null;
  food: FoodMode | null;
  facilities: string[];
  eventType: string | null;
  sort: SortKey;
  /** Device position for 'nearest'; only in memory, never persisted or stored (PRD §14.2). */
  near: { lat: number; lng: number } | null;
};

export const EMPTY_FILTERS: HallFilters = {
  q: '',
  date: null,
  guests: null,
  budgetMax: null,
  food: null,
  facilities: [],
  eventType: null,
  sort: 'relevance',
  near: null,
};

export type PhotoRef = { path: string; thumb_path: string; blurhash: string | null };

/** search_halls → items[] */
export type HallSummary = {
  id: string;
  slug: string | null;
  name: string;
  locality: string | null;
  city: string | null;
  min_guests: number | null;
  max_guests: number;
  from_price_paise: number | null;
  price_unit: 'session' | 'hour';
  rating_avg: number | null;
  rating_count: number;
  requires_approval: boolean;
  cover: PhotoRef | null;
  distance_km: number | null;
  next_free_date: string | null;
};

export type SearchPage = { items: HallSummary[]; next_cursor: string | null };

/** get_hall_detail's hall: every column except `search` and the private admin_note / UPI fields. */
export type HallRow = Omit<
  Database['public']['Tables']['halls']['Row'],
  'search' | 'admin_note' | 'upi_id' | 'upi_payee_name' | 'upi_qr_path'
>;
export type SlotRuleRow = Omit<Database['public']['Tables']['slot_rules']['Row'], 'hall_id'>;
export type Layout = { type: string; capacity: number };
export type Food = {
  mode?: FoodMode;
  menu_range?: [number, number];
  kitchen?: boolean;
  water?: boolean;
};
export type Extra = { code: string; label: string; amount: number; mandatory?: boolean };
export type CancellationTier = { min_hours_before: number; refund_pct: number };

/** get_hall_detail */
export type HallDetail = {
  hall: HallRow;
  photos: (PhotoRef & { width: number | null; height: number | null })[];
  slot_rules: SlotRuleRow[];
  date_overrides: { date: string; closed: boolean; price_multiplier: number }[];
};

export type SessionStatus = 'available' | 'held' | 'pending' | 'booked' | 'closed' | 'past';

/** get_availability */
export type AvailabilityRule = {
  id: string;
  kind: 'session' | 'hourly';
  label: string | null;
  start: string;
  end: string;
  price_paise: number | null;
  price_per_hour_paise: number | null;
  min_hours: number | null;
  step_minutes: number;
  day_cap_paise: number | null;
  guest_cap: number | null;
};
export type AvailabilityDay = {
  date: string;
  free: number;
  total: number;
  closed: boolean;
  mult: number;
  sessions: { rule: string; status: SessionStatus }[];
  hourly: { rule: string; free: [string, string][] }[];
};
export type Availability = {
  hall_id: string;
  timezone: string;
  buffer_minutes: number;
  rules: AvailabilityRule[];
  days: AvailabilityDay[];
};

/** get_public_reviews */
export type PublicReview = {
  ref: string;
  rating: number;
  comment: string | null;
  reviewer: string;
  month: string;
};
export type ReviewsPage = { items: PublicReview[]; next_cursor: string | null; show_all: boolean };
