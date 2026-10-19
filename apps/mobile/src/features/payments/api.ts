import { uuid } from 'expo';

import { encodeWebp, fitWithin } from '@/lib/images';
import { supabase } from '@/lib/supabase';

/**
 * Direct UPI payments (PRD §6). The app only moves proofs and decisions; every rule (who may
 * submit, UTR format and uniqueness, windows, amounts) is enforced by the SQL RPCs and storage
 * policies.
 */

const must = <T>({ data, error }: { data: T; error: unknown }): T => {
  if (error) throw error;
  return data;
};

export type PaymentBucket = 'payment-qr' | 'payment-proofs';

/** Signed URLs for QR codes and screenshots live 5 minutes (privacy policy). */
export const SIGNED_URL_SECONDS = 300;

export async function signedUrl(bucket: PaymentBucket, path: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, SIGNED_URL_SECONDS);
  if (error) throw error;
  return data.signedUrl;
}

/** Screenshot and QR budget: under the 2 MB bucket limit, readable when zoomed. */
const PROOF = { maxSide: 1600, maxBytes: 600_000, qualities: [0.8, 0.65, 0.5] } as const;
const QR = { maxSide: 1024, maxBytes: 300_000, qualities: [0.9, 0.8] } as const;

type Picked = { uri: string; width: number; height: number };

async function compressAndUpload(
  bucket: PaymentBucket,
  folder: string,
  picked: Picked,
  budget: typeof PROOF | typeof QR,
): Promise<string> {
  const image = await encodeWebp(picked.uri, fitWithin(picked, budget.maxSide), budget);
  const path = `${folder}/${uuid.v4()}.webp`;
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, image.bytes, { contentType: 'image/webp', upsert: false });
  if (error) throw error;
  return path;
}

// ---------------------------------------------------------------- customer

export type PaymentDetails = {
  booking_id: string;
  booking_code: string;
  status: 'held' | 'awaiting_payment';
  amount_paise: number;
  expires_at: string;
  hall_name: string;
  upi_id: string;
  payee_name: string;
  qr_path: string | null;
  review_hours: number;
};

export async function getPaymentDetails(bookingId: string): Promise<PaymentDetails> {
  return must(
    await supabase.rpc('get_payment_details', { p_booking_id: bookingId }),
  ) as unknown as PaymentDetails;
}

/** Compresses the screenshot on the device and uploads it under the booking's folder. */
export function uploadProof(bookingId: string, picked: Picked): Promise<string> {
  return compressAndUpload('payment-proofs', `bookings/${bookingId}`, picked, PROOF);
}

export async function submitProof(bookingId: string, utr: string, screenshotPath: string) {
  must(
    await supabase.rpc('submit_payment_proof', {
      p_booking_id: bookingId,
      p_utr: utr,
      p_screenshot_path: screenshotPath,
    }),
  );
}

export async function reportDispute(bookingId: string, note: string) {
  must(await supabase.rpc('report_payment_dispute', { p_booking_id: bookingId, p_note: note }));
}

export async function setRefundUpi(refundId: string, upiId: string) {
  must(await supabase.rpc('set_refund_upi_id', { p_refund_id: refundId, p_upi_id: upiId }));
}

export async function confirmRefund(refundId: string, received: boolean, note: string | null) {
  must(
    await supabase.rpc('confirm_refund_received', {
      p_refund_id: refundId,
      p_received: received,
      p_note: note ?? undefined,
    }),
  );
}

// ---------------------------------------------------------------- manager

export type PaymentToVerify = {
  id: string;
  amount_paise: number;
  utr: string;
  screenshot_path: string | null;
  created_at: string;
  review_due_at: string;
  /** The booking (PostgREST alias `b`). */
  b: { id: string; code: string; hall_id: string; contact_name: string; starts_at: string };
};

/** Submitted payments for the manager's halls, oldest first. */
export async function paymentsToVerify(hallIds: string[]): Promise<PaymentToVerify[]> {
  const res = await supabase
    .from('payments')
    .select(
      'id, amount_paise, utr, screenshot_path, created_at, review_due_at, b:bookings!inner(id, code, hall_id, contact_name, starts_at)',
    )
    .eq('status', 'submitted')
    .in('b.hall_id', hallIds)
    .order('created_at')
    .limit(100);
  return must(res) as unknown as PaymentToVerify[];
}

export type RefundToSend = {
  id: string;
  amount_paise: number;
  customer_upi_id: string | null;
  due_by: string;
  /** The booking (PostgREST alias `b`). */
  b: { id: string; code: string; hall_id: string; contact_name: string };
};

/** Refunds the manager still has to send, most urgent first. */
export async function refundsToSend(hallIds: string[]): Promise<RefundToSend[]> {
  const res = await supabase
    .from('refunds')
    .select(
      'id, amount_paise, customer_upi_id, due_by, b:bookings!inner(id, code, hall_id, contact_name)',
    )
    .eq('status', 'due')
    .in('b.hall_id', hallIds)
    .order('due_by')
    .limit(100);
  return must(res) as unknown as RefundToSend[];
}

export async function confirmPayment(id: string) {
  must(await supabase.rpc('confirm_payment', { p_payment_id: id }));
}

export async function rejectPayment(id: string, reason: string) {
  must(await supabase.rpc('reject_payment', { p_payment_id: id, p_reason: reason.trim() }));
}

export type RefundMethod = 'upi' | 'cash';

/** UPI needs the refund's 12-digit UTR; cash has none (the customer still confirms receipt). */
export async function markRefundSent(id: string, method: RefundMethod, utr: string | null) {
  must(
    await supabase.rpc('mark_refund_sent', {
      p_refund_id: id,
      p_method: method,
      ...(method === 'upi' && utr ? { p_refund_utr: utr } : {}),
    }),
  );
}

/** Uploads a new QR for the hall, points the hall at it, then removes the old object. */
export async function uploadQr(hallId: string, picked: Picked, oldPath: string | null) {
  const path = await compressAndUpload('payment-qr', `halls/${hallId}`, picked, QR);
  const { error } = await supabase.from('halls').update({ upi_qr_path: path }).eq('id', hallId);
  if (error) {
    await supabase.storage.from('payment-qr').remove([path]);
    throw error;
  }
  // An orphaned old QR is harmless (nobody can sign it once the hall points elsewhere).
  if (oldPath) await supabase.storage.from('payment-qr').remove([oldPath]);
  return path;
}

// ---------------------------------------------------------------- admin

export type PaymentIssues = {
  overdue: {
    payment_id: string;
    booking_id: string;
    booking_code: string;
    hall_name: string;
    amount_paise: number;
    utr: string;
    submitted_at: string;
    review_due_at: string;
    customer_name: string;
  }[];
  disputes: {
    id: string;
    kind: 'payment_rejected' | 'refund_not_received';
    note: string;
    created_at: string;
    booking_id: string;
    booking_code: string;
    hall_name: string;
    customer_name: string;
  }[];
  refunds: {
    refund_id: string;
    booking_id: string;
    booking_code: string;
    hall_name: string;
    amount_paise: number;
    due_by: string;
    customer_upi_id: string | null;
  }[];
};

export async function adminPaymentIssues(): Promise<PaymentIssues> {
  return must(await supabase.rpc('admin_payment_issues')) as unknown as PaymentIssues;
}

export async function resolveDispute(id: string, resolution: string) {
  must(
    await supabase.rpc('admin_resolve_dispute', {
      p_dispute_id: id,
      p_resolution: resolution.trim(),
    }),
  );
}
