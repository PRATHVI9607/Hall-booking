import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/auth';

import {
  bookingKeys,
  cancelBooking,
  editReview,
  getBooking,
  listMyBookings,
  quoteCancellation,
  submitReview,
} from './api';

export function useMyBookings() {
  const userId = useAuthStore((s) => s.user?.id);
  return useQuery({
    queryKey: bookingKeys.mine,
    queryFn: () => listMyBookings(userId!),
    enabled: !!userId,
  });
}

const POLL_MS = 3000;
const POLL_FOR_MS = 60_000;

/**
 * One booking. With `watch`, follows status live: a Realtime subscription on the row plus
 * 3 s polling for the first 60 s as a fallback (PRD §6.2, §12.3).
 */
export function useBooking(id: string, { watch = false }: { watch?: boolean } = {}) {
  const qc = useQueryClient();
  const [pollUntil] = useState(() => Date.now() + POLL_FOR_MS);

  useEffect(() => {
    if (!watch || !id) return;
    const channel = supabase
      .channel(`booking:${id}:${Date.now()}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'bookings', filter: `id=eq.${id}` },
        () => void qc.invalidateQueries({ queryKey: bookingKeys.detail(id) }),
      )
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, [watch, id, qc]);

  return useQuery({
    queryKey: bookingKeys.detail(id),
    queryFn: () => getBooking(id),
    enabled: !!id,
    refetchInterval: watch ? () => (Date.now() < pollUntil ? POLL_MS : false) : false,
  });
}

/** Refreshes the booking list and this booking after any change to it. */
function useInvalidateBooking(id: string) {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: bookingKeys.detail(id) }),
      qc.invalidateQueries({ queryKey: bookingKeys.mine }),
    ]);
}

export function useCancellationQuote(id: string, enabled: boolean) {
  return useQuery({
    queryKey: bookingKeys.cancelQuote(id),
    queryFn: () => quoteCancellation(id),
    enabled,
    staleTime: 0,
  });
}

export function useCancelBooking(id: string) {
  const invalidate = useInvalidateBooking(id);
  return useMutation({
    mutationFn: (v: { reason: string; upiId: string | null }) =>
      cancelBooking(id, v.reason, v.upiId),
    onSettled: invalidate,
  });
}

export function useSaveReview(bookingId: string, reviewId: string | null) {
  const invalidate = useInvalidateBooking(bookingId);
  return useMutation({
    mutationFn: ({ rating, comment }: { rating: number; comment: string }) =>
      reviewId ? editReview(reviewId, rating, comment) : submitReview(bookingId, rating, comment),
    onSuccess: invalidate,
  });
}
