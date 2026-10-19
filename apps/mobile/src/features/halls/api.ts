import { supabase } from '@/lib/supabase';

import type { Availability, HallDetail, HallFilters, ReviewsPage, SearchPage } from './types';

/** Query keys (PRD §12.3). 'halls' and 'hall' roots are persisted for offline use. */
export const hallKeys = {
  search: (filters: HallFilters) => ['halls', filters] as const,
  detail: (id: string) => ['hall', id] as const,
  reviews: (id: string) => ['hall', id, 'reviews'] as const,
  availability: (id: string, from: string, to: string) => ['availability', id, from, to] as const,
};

export async function searchHalls(
  filters: HallFilters,
  cursor: string | null,
): Promise<SearchPage> {
  const { data, error } = await supabase.rpc('search_halls', {
    p_q: filters.q.trim() || undefined,
    p_date: filters.date ?? undefined,
    p_guests: filters.guests ?? undefined,
    p_budget_max: filters.budgetMax ?? undefined,
    p_food_mode: filters.food ?? undefined,
    p_facilities: filters.facilities.length ? filters.facilities : undefined,
    p_event_type: filters.eventType ?? undefined,
    p_sort: filters.sort === 'nearest' && !filters.near ? 'relevance' : filters.sort,
    p_lat: filters.near?.lat,
    p_lng: filters.near?.lng,
    p_cursor: cursor ?? undefined,
  });
  if (error) throw error;
  return data as unknown as SearchPage;
}

export async function getHallDetail(id: string): Promise<HallDetail | null> {
  const { data, error } = await supabase.rpc('get_hall_detail', { p_hall_id: id });
  if (error) throw error;
  return (data as unknown as HallDetail | null) ?? null;
}

/** Hall-local dates, inclusive; at most 63 days per call. */
export async function getAvailability(id: string, from: string, to: string): Promise<Availability> {
  const { data, error } = await supabase.rpc('get_availability', {
    p_hall_id: id,
    p_from: from,
    p_to: to,
  });
  if (error) throw error;
  return data as unknown as Availability;
}

export async function getPublicReviews(id: string, cursor: string | null): Promise<ReviewsPage> {
  const { data, error } = await supabase.rpc('get_public_reviews', {
    p_hall_id: id,
    p_cursor: cursor ?? undefined,
    p_limit: 10,
  });
  if (error) throw error;
  return data as unknown as ReviewsPage;
}

export async function reportReview(hallId: string, ref: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('report_review', {
    p_hall_id: hallId,
    p_ref: ref,
    p_reason: reason,
  });
  if (error) throw error;
}
