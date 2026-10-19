// Test harness: handlers run in-process against the LOCAL Supabase stack (real Postgres, Auth,
// PostgREST); Expo push is an in-memory fake injected as `fetch`.
// Needs `supabase start` + `supabase db reset`. Config from env (SUPABASE_URL, SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY, SUPABASE_JWT_SECRET) or `supabase status -o env`.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { Deps, Env } from '../_shared/deps.ts';

export const DB_SECRET = 'test_db_secret';

async function statusEnv(): Promise<Record<string, string>> {
  const home = Deno.env.get('HOME') ?? '';
  for (const bin of [Deno.env.get('SUPABASE_BIN'), 'supabase', `${home}/.local/bin/supabase`]) {
    if (!bin) continue;
    try {
      const out = await new Deno.Command(bin, { args: ['status', '-o', 'env'], stderr: 'null' })
        .output();
      if (!out.success) continue;
      const env: Record<string, string> = {};
      for (const line of new TextDecoder().decode(out.stdout).split('\n')) {
        const m = line.match(/^([A-Z_]+)="?(.*?)"?$/);
        if (m) env[m[1]!] = m[2]!;
      }
      return env;
    } catch {
      // try the next binary
    }
  }
  return {};
}

const st = Deno.env.get('SUPABASE_URL') ? {} : await statusEnv();
export const cfg = {
  url: Deno.env.get('SUPABASE_URL') ?? st.API_URL ?? '',
  anonKey: Deno.env.get('SUPABASE_ANON_KEY') ?? st.ANON_KEY ?? '',
  serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? st.SERVICE_ROLE_KEY ?? '',
  jwtSecret: Deno.env.get('SUPABASE_JWT_SECRET') ?? st.JWT_SECRET ?? '',
};
if (!cfg.url || !cfg.serviceKey || !cfg.jwtSecret || !cfg.anonKey) {
  throw new Error('Local Supabase not found: run `supabase start` (or set SUPABASE_URL & keys).');
}

export const db: SupabaseClient = createClient(cfg.url, cfg.serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export function testEnv(over: Partial<Env> = {}): Env {
  return {
    supabaseUrl: cfg.url,
    serviceRoleKey: cfg.serviceKey,
    expoAccessToken: 'expo_test_token',
    dbWebhookSecret: DB_SECRET,
    ...over,
  };
}

export function makeDeps(fetchImpl: typeof fetch, over: Partial<Env> = {}): Deps {
  return { env: testEnv(over), db, fetch: fetchImpl };
}

/** Throws on a supabase-js error or missing data, returns data. */
export function must<T>(res: { data: T; error: unknown }): NonNullable<T> {
  if (res.error) throw new Error(JSON.stringify(res.error));
  return res.data as NonNullable<T>;
}

// ------------------------------------------------------------------ users & tokens

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const encJson = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

/** HS256 access token with GoTrue's claim shape; `signedInAgoS` sets the amr timestamp. */
export async function mintToken(id: string, signedInAgoS = 0): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(cfg.jwtSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const now = Math.floor(Date.now() / 1000);
  const body = `${encJson({ alg: 'HS256', typ: 'JWT' })}.${
    encJson({
      sub: id,
      role: 'authenticated',
      aud: 'authenticated',
      aal: 'aal1',
      iat: now,
      exp: now + 900,
      amr: [{ method: 'password', timestamp: now - signedInAgoS }],
    })
  }`;
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
  return `${body}.${b64url(sig)}`;
}

export interface TestUser {
  id: string;
  email: string;
  token: string;
}

const created = { users: [] as string[], halls: [] as string[] };

export async function createUser(label: string, manager = false): Promise<TestUser> {
  const email = `fn-${label}-${crypto.randomUUID().slice(0, 8)}@mantapa.test`;
  const { data, error } = await db.auth.admin.createUser({
    email,
    password: 'Password123!',
    email_confirm: true,
    user_metadata: { full_name: `Fn ${label}` },
  });
  if (error) throw error;
  const id = data.user.id;
  created.users.push(id);
  if (manager) must(await db.from('profiles').update({ is_manager: true }).eq('id', id));
  return { id, email, token: await mintToken(id) };
}

/** supabase-js client acting as the user (RLS applies), for client-side RPCs like create_booking. */
export function userClient(u: TestUser): SupabaseClient {
  return createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${u.token}` } },
  });
}

// ------------------------------------------------------------------ halls & bookings

/** Active instant hall with UPI set up: Morning 08-14 ₹20,000, 30 % advance, default tiers. */
export async function makeHall(
  manager: TestUser,
  over: Record<string, unknown> = {},
): Promise<string> {
  const id = crypto.randomUUID();
  const hall = must(
    await db.from('halls').insert({
      id,
      manager_id: manager.id,
      status: 'active',
      name: `Fn Hall ${crypto.randomUUID().slice(0, 6)}`,
      city: 'Udupi',
      address: 'Main Road',
      contact_phone: '+919000000000',
      max_guests: 300,
      upi_id: 'fnhall@okhdfc',
      upi_payee_name: 'Fn Manager',
      upi_qr_path: `halls/${id}/qr.webp`,
      ...over,
    }).select('id').single(),
  );
  created.halls.push(hall.id);
  must(
    await db.from('slot_rules').insert({
      hall_id: hall.id,
      kind: 'session',
      label: 'Morning',
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      start_time: '08:00',
      end_time: '14:00',
      price_paise: 2_000_000,
    }),
  );
  return hall.id;
}

/** ISO instant for hall-local (IST) wall-clock time `daysAhead` days from today. */
export function istIso(daysAhead: number, hhmm: string): string {
  const ist = new Date(Date.now() + 5.5 * 3600_000);
  ist.setUTCDate(ist.getUTCDate() + daysAhead);
  return `${ist.toISOString().slice(0, 10)}T${hhmm}:00+05:30`;
}

export interface Booking {
  id: string;
  code: string;
  status: string;
  advance_paise: number;
  ends_at: string;
}

export async function book(u: TestUser, hallId: string, daysAhead: number): Promise<Booking> {
  const rule = must(
    await db.from('slot_rules').select('id').eq('hall_id', hallId).eq('label', 'Morning').single(),
  );
  return must(
    await userClient(u).rpc('create_booking', {
      p_hall_id: hallId,
      p_slot_rule_id: rule.id,
      p_starts_at: istIso(daysAhead, '08:00'),
      p_ends_at: istIso(daysAhead, '14:00'),
      p_event_type: 'Wedding',
      p_guests: 100,
      p_contact_name: 'Fn Customer',
      p_contact_phone: '+919812345678',
      p_notes: null,
      p_idempotency_key: crypto.randomUUID(),
    }),
  ) as Booking;
}

export async function bookingStatus(id: string): Promise<string> {
  return must(await db.from('bookings').select('status').eq('id', id).single()).status;
}

export async function countNotifications(
  userId: string,
  type: string,
  bookingId: string,
): Promise<number> {
  const { count, error } = await db.from('notifications').select('id', {
    count: 'exact',
    head: true,
  })
    .eq('user_id', userId).eq('type', type).eq('data->>booking_id', bookingId);
  if (error) throw error;
  return count ?? 0;
}

/** Deletes everything this test module created (local DB hygiene). */
export async function cleanup(): Promise<void> {
  if (created.halls.length) {
    const bookings = must(await db.from('bookings').select('id').in('hall_id', created.halls)).map((
      b,
    ) => b.id);
    if (bookings.length) {
      must(await db.from('payment_disputes').delete().in('booking_id', bookings));
      must(await db.from('refunds').delete().in('booking_id', bookings));
      must(await db.from('payments').delete().in('booking_id', bookings));
      must(await db.from('bookings').delete().in('id', bookings));
    }
    must(await db.from('halls').delete().in('id', created.halls));
  }
  for (const id of created.users) {
    await db.auth.admin.deleteUser(id);
    must(await db.from('profiles').delete().eq('id', id));
  }
  created.users = [];
  created.halls = [];
}

// ------------------------------------------------------------------ requests

export function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`http://local/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

export const bearer = (u: TestUser) => ({ Authorization: `Bearer ${u.token}` });

export async function call(
  handler: (req: Request) => Promise<Response>,
  req: Request,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await handler(req);
  return { status: res.status, body: await res.json() };
}
