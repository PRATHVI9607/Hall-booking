import { useFocusEffect } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';

import { useAuthStore } from '@/stores/auth';

import {
  advanceReceivedSince,
  approveBooking,
  balancesDue,
  bookingsBetween,
  createBlock,
  deleteBlock,
  flagReview,
  getHallPrivate,
  getManagedHall,
  getManagerBooking,
  listBlocks,
  listHallReviews,
  listMyHalls,
  managerCancel,
  markBalanceReceived,
  markBookingIssue,
  pendingRequests,
  rejectBooking,
} from './api';

/** Manager data is not persisted to disk ('manage' is not a persisted root, lib/query.ts). */
export const manageKeys = {
  all: ['manage'] as const,
  halls: ['manage', 'halls'] as const,
  hall: (id: string) => ['manage', 'hall', id] as const,
  hallPrivate: (id: string) => ['manage', 'hall', id, 'private'] as const,
  bookings: (ids: string[], from: string, to: string) =>
    ['manage', 'bookings', ids, from, to] as const,
  requests: (ids: string[]) => ['manage', 'requests', ids] as const,
  balances: (ids: string[]) => ['manage', 'balances', ids] as const,
  advance: (ids: string[], since: string) => ['manage', 'advance', ids, since] as const,
  booking: (id: string) => ['manage', 'booking', id] as const,
  blocks: (hallId: string, from: string, to: string) =>
    ['manage', 'blocks', hallId, from, to] as const,
  reviews: (ids: string[]) => ['manage', 'reviews', ids] as const,
};

/** Refetches when a tab or screen comes back into focus (skips the first focus = mount). */
export function useRefetchOnFocus(refetch: () => unknown) {
  const first = useRef(true);
  const latest = useRef(refetch);
  useEffect(() => {
    latest.current = refetch;
  });
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      void latest.current();
    }, []),
  );
}

export function useMyHalls() {
  const userId = useAuthStore((s) => s.user?.id);
  return useQuery({
    queryKey: manageKeys.halls,
    queryFn: () => listMyHalls(userId!),
    enabled: !!userId,
  });
}

/** The ids of the manager's halls, stable while the list is unchanged. */
export function useMyHallIds() {
  const halls = useMyHalls();
  const ids = halls.data?.map((h) => h.id) ?? [];
  return { halls, ids };
}

export function useManagedHall(id: string | undefined) {
  return useQuery({
    queryKey: manageKeys.hall(id ?? ''),
    queryFn: () => getManagedHall(id!),
    enabled: !!id,
  });
}

/** Admin note + UPI details (get_hall_private): not selectable from halls directly. */
export function useHallPrivate(id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: manageKeys.hallPrivate(id ?? ''),
    queryFn: () => getHallPrivate(id!),
    enabled: enabled && !!id,
  });
}

export function useManagerBookings(ids: string[], fromIso: string, toIso: string) {
  return useQuery({
    queryKey: manageKeys.bookings(ids, fromIso, toIso),
    queryFn: () => bookingsBetween(ids, fromIso, toIso),
    enabled: ids.length > 0,
  });
}

export function usePendingRequests(ids: string[]) {
  return useQuery({
    queryKey: manageKeys.requests(ids),
    queryFn: () => pendingRequests(ids),
    enabled: ids.length > 0,
  });
}

export function useBalancesDue(ids: string[]) {
  return useQuery({
    queryKey: manageKeys.balances(ids),
    queryFn: () => balancesDue(ids),
    enabled: ids.length > 0,
  });
}

export function useAdvanceReceived(ids: string[], sinceIso: string) {
  return useQuery({
    queryKey: manageKeys.advance(ids, sinceIso),
    queryFn: () => advanceReceivedSince(ids, sinceIso),
    enabled: ids.length > 0,
  });
}

export function useManagerBooking(id: string) {
  return useQuery({
    queryKey: manageKeys.booking(id),
    queryFn: () => getManagerBooking(id),
    enabled: !!id,
  });
}

export function useBlocks(hallId: string | null, fromIso: string, toIso: string) {
  return useQuery({
    queryKey: manageKeys.blocks(hallId ?? '', fromIso, toIso),
    queryFn: () => listBlocks(hallId!, fromIso, toIso),
    enabled: !!hallId,
  });
}

export function useHallReviews(ids: string[]) {
  return useQuery({
    queryKey: manageKeys.reviews(ids),
    queryFn: () => listHallReviews(ids),
    enabled: ids.length > 0,
  });
}

/** Booking, availability and block changes ripple through every manager view: refresh all. */
function useInvalidateManage() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: manageKeys.all }),
      qc.invalidateQueries({ queryKey: ['availability'] }),
    ]);
}

export function useApproveBooking() {
  const invalidate = useInvalidateManage();
  return useMutation({ mutationFn: approveBooking, onSettled: invalidate });
}

export function useRejectBooking() {
  const invalidate = useInvalidateManage();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => rejectBooking(id, reason),
    onSettled: invalidate,
  });
}

export function useMarkBalanceReceived() {
  const invalidate = useInvalidateManage();
  return useMutation({ mutationFn: markBalanceReceived, onSettled: invalidate });
}

export function useManagerCancel() {
  const invalidate = useInvalidateManage();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => managerCancel(id, reason),
    onSettled: invalidate,
  });
}

export function useMarkBookingIssue() {
  const invalidate = useInvalidateManage();
  return useMutation({
    mutationFn: (v: { id: string; kind: 'no_show' | 'issue'; note: string }) =>
      markBookingIssue(v.id, v.kind, v.note),
    onSettled: invalidate,
  });
}

export function useCreateBlock() {
  const invalidate = useInvalidateManage();
  return useMutation({
    mutationFn: (b: { hallId: string; startIso: string; endIso: string; reason: string }) =>
      createBlock(b.hallId, b.startIso, b.endIso, b.reason),
    onSuccess: invalidate,
  });
}

export function useDeleteBlock() {
  const invalidate = useInvalidateManage();
  return useMutation({ mutationFn: deleteBlock, onSuccess: invalidate });
}

export function useFlagReview() {
  return useMutation({
    mutationFn: (r: { hallId: string; reviewId: string; reason: string }) =>
      flagReview(r.hallId, r.reviewId, r.reason),
  });
}
