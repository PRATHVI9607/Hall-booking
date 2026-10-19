import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import {
  getAvailability,
  getHallDetail,
  getPublicReviews,
  hallKeys,
  reportReview,
  searchHalls,
} from './api';
import type { HallFilters } from './types';

export function useHallSearch(filters: HallFilters) {
  return useInfiniteQuery({
    queryKey: hallKeys.search(filters),
    queryFn: ({ pageParam }) => searchHalls(filters, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    placeholderData: keepPreviousData,
  });
}

export function useHall(id: string) {
  return useQuery({ queryKey: hallKeys.detail(id), queryFn: () => getHallDetail(id) });
}

/** Cached 60 s (PRD §5.2); `fresh` refetches on mount, e.g. every time the slot screen opens. */
export function useAvailability(
  id: string,
  from: string,
  to: string,
  { enabled = true, fresh = false }: { enabled?: boolean; fresh?: boolean } = {},
) {
  return useQuery({
    queryKey: hallKeys.availability(id, from, to),
    queryFn: () => getAvailability(id, from, to),
    staleTime: 60_000,
    refetchOnMount: fresh ? 'always' : true,
    enabled,
  });
}

export function usePublicReviews(id: string) {
  return useInfiniteQuery({
    queryKey: hallKeys.reviews(id),
    queryFn: ({ pageParam }) => getPublicReviews(id, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
}

export function useReportReview(hallId: string) {
  return useMutation({
    mutationFn: ({ ref, reason }: { ref: string; reason: string }) =>
      reportReview(hallId, ref, reason),
  });
}
