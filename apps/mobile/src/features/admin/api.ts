import type { HallStatus } from '@mantapa/shared';

import { supabase } from '@/lib/supabase';

/**
 * Admin reads/writes (PRD §4.4). Every RPC and every admin RLS read needs an aal2 session
 * (is_admin()); the admin tab steps up with TOTP first (AdminGate).
 */

const must = <T>({ data, error }: { data: T; error: unknown }): T => {
  if (error) throw error;
  return data;
};

export const adminKeys = {
  queue: ['admin', 'queue'] as const,
  reports: ['admin', 'reports'] as const,
  users: (q: string) => ['admin', 'users', q] as const,
  audit: (table: string | null) => ['admin', 'audit', table] as const,
  config: ['admin', 'config'] as const,
};

export type QueueHall = {
  id: string;
  name: string;
  hall_type: string | null;
  locality: string | null;
  city: string | null;
  max_guests: number;
  contact_phone: string | null;
  submitted_at: string | null;
  status: HallStatus;
  hall_photos: { thumb_path: string; blurhash: string | null }[];
};

export async function verificationQueue(): Promise<QueueHall[]> {
  const res = await supabase
    .from('halls')
    .select(
      'id, name, hall_type, locality, city, max_guests, contact_phone, submitted_at, status, hall_photos(thumb_path, blurhash, position)',
    )
    .eq('status', 'pending_review')
    .order('submitted_at')
    .order('position', { referencedTable: 'hall_photos' })
    .limit(3, { referencedTable: 'hall_photos' })
    .limit(100);
  return must(res) as unknown as QueueHall[];
}

export async function setHallStatus(
  id: string,
  status: 'active' | 'rejected' | 'suspended',
  note: string,
): Promise<void> {
  const { error } = await supabase.rpc('admin_set_hall_status', {
    p_hall_id: id,
    p_status: status,
    p_note: note.trim(),
  });
  if (error) throw error;
}

export type ReportedReview = {
  id: string;
  hall_id: string;
  rating: number;
  comment: string | null;
  moderation_status: 'approved' | 'pending' | 'hidden';
  created_at: string;
  hall: { name: string } | null;
  reports: { reason: string; created_at: string }[];
};

/** Reported reviews, newest report first, one entry per review. */
export async function reportedReviews(): Promise<ReportedReview[]> {
  const res = await supabase
    .from('review_reports')
    .select(
      'reason, created_at, review:reviews(id, hall_id, rating, comment, moderation_status, created_at, hall:halls(name))',
    )
    .order('created_at', { ascending: false })
    .limit(300);
  const rows = must(res) as unknown as {
    reason: string;
    created_at: string;
    review: Omit<ReportedReview, 'reports'> | null;
  }[];
  const byId = new Map<string, ReportedReview>();
  for (const r of rows) {
    if (!r.review) continue;
    const entry = byId.get(r.review.id) ?? { ...r.review, reports: [] };
    entry.reports.push({ reason: r.reason, created_at: r.created_at });
    byId.set(r.review.id, entry);
  }
  return [...byId.values()];
}

/** 'hidden' hides the comment text only; the rating always stays (PRD §7). */
export async function moderateReview(id: string, status: 'approved' | 'hidden'): Promise<void> {
  const { error } = await supabase.rpc('admin_moderate_review', {
    p_review_id: id,
    p_status: status,
  });
  if (error) throw error;
}

export type AdminUser = {
  id: string;
  full_name: string;
  phone: string | null;
  is_manager: boolean;
  is_admin: boolean;
  disabled_at: string | null;
  deleted_at: string | null;
  created_at: string;
};

/** Name or phone contains `q` (PostgREST filter syntax characters are dropped). */
export async function searchUsers(q: string): Promise<AdminUser[]> {
  const term = q.replace(/[,()%*\\"]/g, ' ').trim();
  let query = supabase
    .from('profiles')
    .select('id, full_name, phone, is_manager, is_admin, disabled_at, deleted_at, created_at')
    .order('created_at', { ascending: false })
    .limit(30);
  if (term) query = query.or(`full_name.ilike."*${term}*",phone.ilike."*${term}*"`);
  return must(await query) as AdminUser[];
}

export async function setUserDisabled(id: string, disabled: boolean): Promise<void> {
  const { error } = await supabase.rpc('admin_set_user_disabled', {
    p_user_id: id,
    p_disabled: disabled,
  });
  if (error) throw error;
}

export type AuditRow = {
  id: number;
  table_name: string;
  row_id: string;
  action: string;
  actor: string | null;
  at: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
};

export const AUDIT_PAGE = 30;

/** Keyset-paginated audit log, newest first; `before` is the last id of the previous page. */
export async function auditPage(table: string | null, before: number | null): Promise<AuditRow[]> {
  let query = supabase
    .from('audit_log')
    .select('id, table_name, row_id, action, actor, at, old_data, new_data')
    .order('id', { ascending: false })
    .limit(AUDIT_PAGE);
  if (table) query = query.eq('table_name', table);
  if (before !== null) query = query.lt('id', before);
  return must(await query) as AuditRow[];
}

/** Keys whose values differ between old and new row data. */
export function changedKeys(row: Pick<AuditRow, 'old_data' | 'new_data'>): string[] {
  const keys = new Set([...Object.keys(row.old_data ?? {}), ...Object.keys(row.new_data ?? {})]);
  return [...keys].filter(
    (k) =>
      k !== 'updated_at' &&
      JSON.stringify(row.old_data?.[k] ?? null) !== JSON.stringify(row.new_data?.[k] ?? null),
  );
}

export async function readConfig(): Promise<Record<string, unknown>> {
  const res = await supabase.from('app_config').select('key, value');
  return Object.fromEntries(
    (must(res) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]),
  );
}

export async function upsertConfig(key: string, value: unknown): Promise<void> {
  const { error } = await supabase.rpc('admin_upsert_config', {
    p_key: key,
    p_value: value as never,
  });
  if (error) throw error;
}
