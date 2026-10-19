import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { bookingKeys } from '@/features/bookings/api';

import {
  adminPaymentIssues,
  confirmPayment,
  confirmRefund,
  getPaymentDetails,
  markRefundSent,
  type PaymentBucket,
  type RefundMethod,
  paymentsToVerify,
  refundsToSend,
  rejectPayment,
  reportDispute,
  resolveDispute,
  setRefundUpi,
  SIGNED_URL_SECONDS,
  signedUrl,
} from './api';

/** Not persisted to disk ('payments' is not a persisted root, lib/query.ts). */
export const paymentKeys = {
  all: ['payments'] as const,
  details: (bookingId: string) => ['payments', 'details', bookingId] as const,
  signed: (bucket: PaymentBucket, path: string) => ['payments', 'signed', bucket, path] as const,
  verify: (hallIds: string[]) => ['payments', 'verify', hallIds] as const,
  refunds: (hallIds: string[]) => ['payments', 'refunds', hallIds] as const,
  issues: ['payments', 'issues'] as const,
};

export function usePaymentDetails(bookingId: string, enabled: boolean) {
  return useQuery({
    queryKey: paymentKeys.details(bookingId),
    queryFn: () => getPaymentDetails(bookingId),
    enabled: enabled && !!bookingId,
    retry: false,
  });
}

/** Short-lived signed URL (5 min); refreshed a minute before it expires. */
export function useSignedUrl(bucket: PaymentBucket, path: string | null | undefined) {
  return useQuery({
    queryKey: paymentKeys.signed(bucket, path ?? ''),
    queryFn: () => signedUrl(bucket, path!),
    enabled: !!path,
    staleTime: (SIGNED_URL_SECONDS - 60) * 1000,
    gcTime: SIGNED_URL_SECONDS * 1000,
    refetchInterval: (SIGNED_URL_SECONDS - 60) * 1000,
    retry: false,
  });
}

export function usePaymentsToVerify(hallIds: string[]) {
  return useQuery({
    queryKey: paymentKeys.verify(hallIds),
    queryFn: () => paymentsToVerify(hallIds),
    enabled: hallIds.length > 0,
  });
}

export function useRefundsToSend(hallIds: string[]) {
  return useQuery({
    queryKey: paymentKeys.refunds(hallIds),
    queryFn: () => refundsToSend(hallIds),
    enabled: hallIds.length > 0,
  });
}

export function useAdminPaymentIssues() {
  return useQuery({ queryKey: paymentKeys.issues, queryFn: adminPaymentIssues });
}

/** Any payment/refund decision changes bookings, manager lists and money stats: refresh all. */
function useInvalidatePayments() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: paymentKeys.all }),
      qc.invalidateQueries({ queryKey: ['manage'] }),
      qc.invalidateQueries({ queryKey: ['bookings'] }),
      qc.invalidateQueries({ queryKey: ['availability'] }),
    ]);
}

export function useConfirmPayment() {
  const invalidate = useInvalidatePayments();
  return useMutation({ mutationFn: confirmPayment, onSettled: invalidate });
}

export function useRejectPayment() {
  const invalidate = useInvalidatePayments();
  return useMutation({
    mutationFn: (v: { id: string; reason: string }) => rejectPayment(v.id, v.reason),
    onSettled: invalidate,
  });
}

export function useMarkRefundSent() {
  const invalidate = useInvalidatePayments();
  return useMutation({
    mutationFn: (v: { id: string; method: RefundMethod; utr: string | null }) =>
      markRefundSent(v.id, v.method, v.utr),
    onSettled: invalidate,
  });
}

export function useResolveDispute() {
  const invalidate = useInvalidatePayments();
  return useMutation({
    mutationFn: (v: { id: string; resolution: string }) => resolveDispute(v.id, v.resolution),
    onSettled: invalidate,
  });
}

/** Customer-side actions on one booking's payment and refund. */
export function useBookingPaymentActions(bookingId: string) {
  const qc = useQueryClient();
  const onSettled = () => qc.invalidateQueries({ queryKey: bookingKeys.detail(bookingId) });
  return {
    dispute: useMutation({
      mutationFn: (note: string) => reportDispute(bookingId, note),
      onSettled,
    }),
    setUpi: useMutation({
      mutationFn: (v: { refundId: string; upiId: string }) => setRefundUpi(v.refundId, v.upiId),
      onSettled,
    }),
    confirmRefund: useMutation({
      mutationFn: (v: { refundId: string; received: boolean; note: string | null }) =>
        confirmRefund(v.refundId, v.received, v.note),
      onSettled,
    }),
  };
}
