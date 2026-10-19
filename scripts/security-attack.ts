/**
 * Adversarial security suite (docs/security.md). Plays the attacker the threat model allows:
 * a decompiled APK (anon key + URL), any number of self-made accounts (customer, or manager via
 * become_manager), a phished admin password (aal1 session, no TOTP). Every attack is a REAL
 * request against the local stack: PostgREST tables/views/RPCs, embedded selects, Storage,
 * Realtime, Auth and Edge Functions. Exits non-zero if any attack succeeds (or an expected
 * error code changes).
 *
 *   supabase start && supabase db reset
 *   supabase functions serve --env-file supabase/functions/_tests/test.env   # optional
 *   deno run -A scripts/security-attack.ts            # VERBOSE=1 lists every check
 *
 * Edge Function checks are skipped when functions are not served, unless
 * SECURITY_REQUIRE_FUNCTIONS=1 (CI). Config comes from the environment or `supabase status`
 * (same as scripts/concurrency-test.ts). Fixtures are created with the service role and removed
 * at the end.
 */
// deno-lint-ignore no-import-prefix -- standalone script, intentionally no import map
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.118.0';

// ------------------------------------------------------------------ config

async function statusEnv(): Promise<Record<string, string>> {
  const home = Deno.env.get('HOME') ?? '';
  for (const bin of [Deno.env.get('SUPABASE_BIN'), 'supabase', `${home}/.local/bin/supabase`]) {
    if (!bin) continue;
    try {
      const out = await new Deno.Command(bin, {
        args: ['status', '-o', 'env'],
        stderr: 'null',
      }).output();
      if (!out.success) continue;
      const env: Record<string, string> = {};
      for (const line of new TextDecoder().decode(out.stdout).split('\n')) {
        const m = line.match(/^([A-Z_]+)="?(.*?)"?$/);
        if (m) env[m[1]!] = m[2]!;
      }
      return env;
    } catch {
      // next candidate
    }
  }
  return {};
}

const keys = [
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_JWT_SECRET',
];
const fromEnv = Object.fromEntries(keys.map((k) => [k, Deno.env.get(k)]));
const st = keys.every((k) => fromEnv[k]) ? {} : await statusEnv();
const cfg = {
  url: fromEnv.SUPABASE_URL ?? st.API_URL ?? '',
  anonKey: fromEnv.SUPABASE_ANON_KEY ?? st.ANON_KEY ?? '',
  serviceKey: fromEnv.SUPABASE_SERVICE_ROLE_KEY ?? st.SERVICE_ROLE_KEY ?? '',
  jwtSecret: fromEnv.SUPABASE_JWT_SECRET ?? st.JWT_SECRET ?? '',
};
for (const [k, v] of Object.entries(cfg)) {
  if (!v) throw new Error(`missing config ${k} (is the local stack running?)`);
}
const VERBOSE = Deno.env.get('VERBOSE') === '1';
const REQUIRE_FUNCTIONS = Deno.env.get('SECURITY_REQUIRE_FUNCTIONS') === '1';

// ------------------------------------------------------------------ harness

type Res = { data: unknown; error: { message: string; code?: string } | null };
type Judge = (r: Res) => string | null;

const breaches: string[] = [];
let passed = 0;
let skipped = 0;

function record(name: string, problem: string | null) {
  if (problem) {
    breaches.push(`${name}: ${problem}`);
    console.log(`BREACH  ${name}\n        ${problem}`);
  } else {
    passed++;
    if (VERBOSE) console.log(`ok      ${name}`);
  }
}

async function check(name: string, fn: () => Promise<string | null>) {
  try {
    record(name, await fn());
  } catch (e) {
    record(name, `threw ${e instanceof Error ? e.message : String(e)}`);
  }
}

async function attempt(name: string, op: PromiseLike<Res>, judge: Judge) {
  await check(name, async () => judge(await op));
}

const show = (v: unknown) => JSON.stringify(v)?.slice(0, 240) ?? String(v);

/** The attack must fail; with `code`, it must fail with exactly that error. */
const fails =
  (code?: string): Judge =>
  (r) => {
    if (!r.error) return `succeeded: ${show(r.data)}`;
    if (code && r.error.message !== code)
      return `expected ${code}, got ${r.error.code}: ${r.error.message}`;
    return null;
  };
/** Reads must be refused or return nothing. */
const nothing: Judge = (r) =>
  r.error || r.data == null || (Array.isArray(r.data) && r.data.length === 0)
    ? null
    : `returned ${show(r.data)}`;
/** The call may succeed, but its output must not contain any of `needles`. */
const hides =
  (...needles: string[]): Judge =>
  (r) => {
    const s = JSON.stringify(r.data ?? '');
    const hit = needles.filter((n) => n && s.includes(n));
    return hit.length ? `leaks ${hit.join(', ')}: ${show(r.data)}` : null;
  };
const ok: Judge = (r) => (r.error ? `expected success, got ${r.error.message}` : null);

// ------------------------------------------------------------------ tokens & clients

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
const encJson = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

async function sign(body: string, secret: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return b64url(
    new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))),
  );
}

/** HS256 access token with GoTrue's claim shape (equivalent to a password sign-in). */
async function mint(
  sub: string,
  o: { aal?: string; secret?: string; signedInAgoS?: number; role?: string; method?: string } = {},
) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${encJson({ alg: 'HS256', typ: 'JWT' })}.${encJson({
    sub,
    role: o.role ?? 'authenticated',
    aud: 'authenticated',
    aal: o.aal ?? 'aal1',
    iat: now,
    exp: now + 1800,
    amr: [{ method: o.method ?? 'password', timestamp: now - (o.signedInAgoS ?? 0) }],
  })}`;
  return `${body}.${await sign(body, o.secret ?? cfg.jwtSecret)}`;
}

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s) for a base32 secret, as authenticator apps compute it. */
async function totp(secret: string, at = Date.now()): Promise<string> {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret.replace(/=+$/, '').toUpperCase()]
    .map((ch) => alphabet.indexOf(ch).toString(2).padStart(5, '0'))
    .join('');
  const key = Uint8Array.from({ length: Math.floor(bits.length / 8) }, (_, i) =>
    parseInt(bits.slice(i * 8, i * 8 + 8), 2),
  );
  const counter = new Uint8Array(8);
  let n = Math.floor(at / 30_000);
  for (let i = 7; i >= 0; i--, n = Math.floor(n / 256)) counter[i] = n & 0xff;
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-1' }, false, [
    'sign',
  ]);
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', k, counter));
  const o = h[19]! & 0xf;
  const code = ((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!;
  return String(code % 1_000_000).padStart(6, '0');
}

const noSession = { persistSession: false, autoRefreshToken: false };
const svc = createClient(cfg.url, cfg.serviceKey, { auth: noSession });
const anon = createClient(cfg.url, cfg.anonKey, { auth: noSession });
const as = (token: string): SupabaseClient =>
  createClient(cfg.url, cfg.anonKey, {
    auth: noSession,
    accessToken: () => Promise.resolve(token),
  });

function must<T>(r: { data: T; error: unknown }): T {
  if (r.error) throw new Error(`fixture: ${JSON.stringify(r.error)}`);
  return r.data;
}

// ------------------------------------------------------------------ fixtures

const tag = crypto.randomUUID().slice(0, 8);
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  ),
  (c) => c.charCodeAt(0),
);
const utr = () => String(Math.floor(Math.random() * 9e11) + 1e11);
const istIso = (daysAhead: number, hhmm: string) => {
  const ist = new Date(Date.now() + 5.5 * 3600_000);
  ist.setUTCDate(ist.getUTCDate() + daysAhead);
  return `${ist.toISOString().slice(0, 10)}T${hhmm}:00+05:30`;
};

interface User {
  id: string;
  email: string;
  token: string;
  c: SupabaseClient;
}
const users: string[] = [];
const halls: string[] = [];

async function user(label: string, o: { confirmed?: boolean; aal?: string } = {}): Promise<User> {
  const email = `sec-${label}-${tag}@mantapa.test`;
  const { data, error } = await svc.auth.admin.createUser({
    email,
    password: 'Password123!',
    email_confirm: o.confirmed ?? true,
    user_metadata: { full_name: `Sec ${label}` },
  });
  if (error) throw error;
  users.push(data.user.id);
  // Signed in an hour ago (refreshed since): a normal session, not a fresh step-up sign-in.
  const token = await mint(data.user.id, { aal: o.aal, signedInAgoS: 3600 });
  return { id: data.user.id, email, token, c: as(token) };
}

async function hall(manager: User, over: Record<string, unknown> = {}) {
  const id = crypto.randomUUID();
  must(await svc.from('profiles').update({ is_manager: true }).eq('id', manager.id));
  must(
    await svc.from('halls').insert({
      id,
      manager_id: manager.id,
      status: 'active',
      name: `Sec Hall ${tag} ${halls.length}`,
      city: 'Udupi',
      address: 'Main Road',
      contact_phone: '+919000000000',
      max_guests: 300,
      upi_id: `sec${tag}${halls.length}@okhdfc`,
      upi_payee_name: `Payee ${tag}`,
      upi_qr_path: `halls/${id}/qr.png`,
      admin_note: `NOTE-${tag}`,
      ...over,
    }),
  );
  halls.push(id);
  const rule = must(
    await svc
      .from('slot_rules')
      .insert({
        hall_id: id,
        kind: 'session',
        label: 'Morning',
        weekdays: [1, 2, 3, 4, 5, 6, 7],
        start_time: '08:00',
        end_time: '14:00',
        price_paise: 2_000_000,
      })
      .select('id')
      .single(),
  ) as { id: string };
  return { id, rule: rule.id };
}

function bookArgs(
  h: { id: string; rule: string },
  day: number,
  extra: Record<string, unknown> = {},
) {
  return {
    p_hall_id: h.id,
    p_slot_rule_id: h.rule,
    p_starts_at: istIso(day, '08:00'),
    p_ends_at: istIso(day, '14:00'),
    p_event_type: 'Wedding',
    p_guests: 100,
    p_contact_name: `Contact ${tag}`,
    p_contact_phone: '+919822220000',
    p_notes: null,
    p_idempotency_key: crypto.randomUUID(),
    ...extra,
  };
}

interface Booking {
  id: string;
  code: string;
  status: string;
}
/** The victim (custA) books with its own phone so leaks of it are detectable. */
let victimId = '';
const VICTIM_PHONE = '+919811110000';
async function book(u: User, h: { id: string; rule: string }, day: number): Promise<Booking> {
  const phone = u.id === victimId ? { p_contact_phone: VICTIM_PHONE } : {};
  return must(await u.c.rpc('create_booking', bookArgs(h, day, phone))) as Booking;
}

/** As the customer: upload a real screenshot and submit the proof. Returns {payment_id, path, utr}. */
async function pay(u: User, b: Booking, theUtr = utr()) {
  const path = `bookings/${b.id}/${crypto.randomUUID()}.png`;
  must(await u.c.storage.from('payment-proofs').upload(path, PNG, { contentType: 'image/png' }));
  const r = must(
    await u.c.rpc('submit_payment_proof', {
      p_booking_id: b.id,
      p_utr: theUtr,
      p_screenshot_path: path,
    }),
  ) as { payment_id: string };
  return { payment: r.payment_id, path, utr: theUtr };
}

/** Raw completed booking in the past (cron would have completed it). */
async function pastBooking(h: { id: string }, customer: User, daysAgo: number) {
  const s = istIso(-daysAgo, '08:00');
  const e = istIso(-daysAgo, '14:00');
  return (
    must(
      await svc
        .from('bookings')
        .insert({
          code: `SEC-${crypto.randomUUID().slice(0, 8)}`,
          hall_id: h.id,
          customer_id: customer.id,
          starts_at: s,
          ends_at: e,
          block_range: `[${s},${e})`,
          status: 'completed',
          event_type: 'Wedding',
          guest_count: 50,
          contact_name: `Contact ${tag}`,
          contact_phone: VICTIM_PHONE,
          price_snapshot: {},
          total_paise: 1_000_000,
          advance_paise: 300_000,
          balance_paise: 700_000,
          policy_snapshot: [{ min_hours_before: 0, refund_pct: 0 }],
          idempotency_key: crypto.randomUUID(),
        })
        .select('id')
        .single(),
    ) as { id: string }
  ).id;
}

// ------------------------------------------------------------------ main

async function functionsServed(): Promise<boolean> {
  try {
    const r = await fetch(`${cfg.url}/functions/v1/health`, { signal: AbortSignal.timeout(3000) });
    await r.body?.cancel();
    return r.ok;
  } catch {
    return false;
  }
}

async function cleanup() {
  if (halls.length) {
    const { data: bs } = await svc.from('bookings').select('id').in('hall_id', halls);
    const ids = (bs ?? []).map((b: { id: string }) => b.id);
    if (ids.length) {
      await svc.from('reviews').delete().in('booking_id', ids);
      await svc.from('payment_disputes').delete().in('booking_id', ids);
      await svc.from('refunds').delete().in('booking_id', ids);
      await svc.from('payments').delete().in('booking_id', ids);
      await svc.from('bookings').delete().in('id', ids);
      for (const id of ids) {
        const { data: objs } = await svc.storage.from('payment-proofs').list(`bookings/${id}`);
        if (objs?.length) {
          await svc.storage
            .from('payment-proofs')
            .remove(objs.map((o) => `bookings/${id}/${o.name}`));
        }
      }
    }
    await svc.from('hall_blocks').delete().in('hall_id', halls);
    for (const h of halls) {
      for (const bucket of ['payment-qr', 'hall-photos']) {
        const { data: objs } = await svc.storage.from(bucket).list(`halls/${h}`);
        if (objs?.length)
          await svc.storage.from(bucket).remove(objs.map((o) => `halls/${h}/${o.name}`));
      }
    }
    await svc.from('halls').delete().in('id', halls);
  }
  for (const id of users) {
    await svc.storage.from('private').remove([`${id}/receipt.pdf`]);
    await svc.storage.from('avatars').remove([`${id}/a.png`]);
    await svc.auth.admin.deleteUser(id);
  }
  if (users.length) await svc.from('profiles').delete().in('id', users);
}

async function main() {
  // ---- cast
  const custA = await user('victim'); // the victim customer
  victimId = custA.id;
  const custB = await user('attacker'); // attacker customer
  const mgr1 = await user('mgr1'); // victim hall manager
  const mgr2 = await user('mgr2'); // attacker manager
  const adminU = await user('admin');
  must(
    await svc
      .from('profiles')
      .update({ is_admin: true, phone: '+919777777777' })
      .eq('id', adminU.id),
  );
  must(await svc.from('profiles').update({ phone: '+919811111111' }).eq('id', custA.id));
  const admin2 = { ...adminU, c: as(await mint(adminU.id, { aal: 'aal2' })) };
  const unverified = await user('unverified', { confirmed: false });
  const doomed = await user('disabled');

  const H1 = await hall(mgr1);
  const H2 = await hall(mgr2);
  const HA = await hall(mgr1, { requires_approval: true });
  const HD = await hall(mgr1, { status: 'draft' });
  const h1 = must(
    await svc.from('halls').select('upi_id, upi_payee_name').eq('id', H1.id).single(),
  ) as {
    upi_id: string;
    upi_payee_name: string;
  };

  // QR uploaded by the manager through Storage RLS.
  must(
    await mgr1.c.storage
      .from('payment-qr')
      .upload(`halls/${H1.id}/qr.png`, PNG, { contentType: 'image/png' }),
  );
  must(
    await svc.storage
      .from('private')
      .upload(`${custA.id}/receipt.pdf`, PNG, { contentType: 'application/pdf' }),
  );

  // Victim's data.
  const bA1 = await book(custA, H1, 30); // payment submitted
  const pA1 = await pay(custA, bA1);
  const bA2 = await book(custA, H1, 31); // held, advance due
  const bA3 = must(
    await custA.c.rpc('create_booking', bookArgs(HA, 32, { p_contact_phone: VICTIM_PHONE })),
  ) as Booking; // pending_approval
  const bConf = await book(custA, H1, 40); // confirmed -> cancelled with refund
  const pConf = await pay(custA, bConf);
  must(await mgr1.c.rpc('confirm_payment', { p_payment_id: pConf.payment }));
  const bDone = await pastBooking(H1, custA, 5);
  const review = must(
    await svc
      .from('reviews')
      .insert({
        booking_id: bDone,
        hall_id: H1.id,
        customer_id: custA.id,
        rating: 2,
        comment: `PRIVATE-${tag}`,
      })
      .select('id')
      .single(),
  ) as { id: string };
  must(
    await svc
      .from('notifications')
      .insert({ user_id: custA.id, type: 'test', title: 'x', body: `NOTIF-${tag}` }),
  );
  must(
    await svc.from('push_tokens').insert({ token: `ExponentPushToken[${tag}]`, user_id: custA.id }),
  );

  // Attacker's own booking.
  const bB1 = await book(custB, H1, 33); // stays held
  const bB2 = await book(custB, H1, 34); // gets a proof

  // =============================================================== 1. data exposure
  const victimRows = [
    custA.id,
    bA1.id,
    bA2.id,
    bA1.code,
    `PRIVATE-${tag}`,
    `NOTIF-${tag}`,
    VICTIM_PHONE,
    '+919811111111',
  ];

  for (const t of [
    'bookings',
    'payments',
    'refunds',
    'payment_disputes',
    'notifications',
    'push_tokens',
    'profiles',
    'reviews',
    'review_versions',
    'review_reports',
    'audit_log',
    'rate_limits',
    'booking_events',
    'hall_blocks',
    'manager_bookings_v',
  ]) {
    await attempt(`anon reads ${t}`, anon.from(t).select('*').limit(5), nothing);
    await attempt(
      `customer B reads victim rows in ${t}`,
      custB.c.from(t).select('*').limit(1000),
      hides(...victimRows),
    );
    await attempt(
      `manager 2 reads victim rows in ${t}`,
      mgr2.c.from(t).select('*').limit(1000),
      hides(...victimRows),
    );
  }
  await attempt(
    'customer B reads other profiles',
    custB.c.from('profiles').select('id, phone').neq('id', custB.id),
    nothing,
  );
  await attempt(
    'phished aal1 admin reads audit_log',
    adminU.c.from('audit_log').select('id').limit(5),
    nothing,
  );
  await attempt(
    'phished aal1 admin reads other profiles',
    adminU.c.from('profiles').select('id, phone').neq('id', adminU.id),
    nothing,
  );

  for (const col of ['upi_id', 'upi_payee_name', 'upi_qr_path', 'admin_note', '*']) {
    await attempt(
      `anon reads halls.${col}`,
      anon.from('halls').select(col).eq('id', H1.id),
      fails(),
    );
    await attempt(
      `customer A (payer) reads halls.${col}`,
      custA.c.from('halls').select(col).eq('id', H1.id),
      fails(),
    );
  }
  const embeds: [string, SupabaseClient, string, string][] = [
    ['anon halls->bookings', anon, 'halls', 'id, bookings(id, customer_id)'],
    ['customer B halls->bookings', custB.c, 'halls', 'id, bookings(id, customer_id, contact_name)'],
    ['customer B halls->reviews', custB.c, 'halls', 'id, reviews(rating, comment)'],
    ['customer A bookings->halls.upi_id', custA.c, 'bookings', 'id, halls(upi_id, upi_payee_name)'],
    ['customer B hall_photos->halls.admin_note', custB.c, 'hall_photos', 'id, halls(admin_note)'],
    [
      'customer B slot_rules->halls->bookings',
      custB.c,
      'slot_rules',
      'id, halls(id, bookings(id, contact_name))',
    ],
    ['customer B bookings->payments', custB.c, 'bookings', 'id, payments(utr, screenshot_path)'],
    ['manager 2 payments->bookings', mgr2.c, 'payments', 'id, utr, bookings(id, contact_name)'],
    ['manager 1 bookings.contact_phone (held)', mgr1.c, 'bookings', 'id, contact_phone'],
    ['customer B reviews->review_versions', custB.c, 'reviews', 'id, review_versions(comment)'],
    ['anon hall_photos->halls(*)', anon, 'hall_photos', 'id, halls(*)'],
  ];
  for (const [name, c, t, sel] of embeds) {
    await attempt(`embedded select: ${name}`, c.from(t).select(sel).limit(1000), (r) =>
      r.error ? null : hides(...victimRows, h1.upi_id, `NOTE-${tag}`)(r),
    );
  }
  await attempt(
    'manager 1 sees no phone on a held booking (view)',
    mgr1.c.from('manager_bookings_v').select('contact_phone').eq('id', bA2.id),
    hides(VICTIM_PHONE),
  );
  await attempt(
    'rpc booking_contact_phone as customer B',
    custB.c.rpc('booking_contact_phone', { p_booking_id: bA2.id }),
    hides(VICTIM_PHONE),
  );
  await attempt(
    'rpc booking_contact_phone as manager 1 (held)',
    mgr1.c.rpc('booking_contact_phone', { p_booking_id: bA2.id }),
    hides(VICTIM_PHONE),
  );

  const secrets = [
    h1.upi_id,
    h1.upi_payee_name,
    `NOTE-${tag}`,
    'upi_qr_path',
    'admin_note',
    custA.id,
  ];
  await attempt(
    'search_halls leaks private hall fields',
    anon.rpc('search_halls', { p_q: 'Sec Hall' }),
    hides(...secrets),
  );
  await attempt(
    'get_hall_detail leaks private hall fields',
    anon.rpc('get_hall_detail', { p_hall_id: H1.id }),
    hides(...secrets),
  );
  await attempt(
    'get_hall_detail on a draft hall (anon)',
    anon.rpc('get_hall_detail', { p_hall_id: HD.id }),
    (r) => (r.error || r.data == null ? null : `returned ${show(r.data)}`),
  );
  await attempt(
    'get_availability on a draft hall (anon)',
    anon.rpc('get_availability', {
      p_hall_id: HD.id,
      p_from: istIso(1, '00:00').slice(0, 10),
      p_to: istIso(5, '00:00').slice(0, 10),
    }),
    fails('HALL_NOT_BOOKABLE'),
  );
  await attempt(
    'get_availability leaks bookings',
    anon.rpc('get_availability', {
      p_hall_id: H1.id,
      p_from: istIso(29, '00:00').slice(0, 10),
      p_to: istIso(41, '00:00').slice(0, 10),
    }),
    hides(...victimRows),
  );
  await attempt(
    'get_public_reviews leaks private 1-3 star review / ids',
    anon.rpc('get_public_reviews', { p_hall_id: H1.id }),
    hides(`PRIVATE-${tag}`, review.id, custA.id, bDone),
  );
  await attempt(
    'get_payment_details of victim booking (customer B)',
    custB.c.rpc('get_payment_details', { p_booking_id: bA2.id }),
    fails('BOOKING_NOT_FOUND'),
  );
  await attempt(
    'get_payment_details as the hall manager',
    mgr1.c.rpc('get_payment_details', { p_booking_id: bA2.id }),
    fails('BOOKING_NOT_FOUND'),
  );
  await attempt(
    'get_hall_private of another hall (manager 2)',
    mgr2.c.rpc('get_hall_private', { p_hall_id: H1.id }),
    fails('NOT_ALLOWED'),
  );
  await attempt(
    'get_hall_private as phished aal1 admin',
    adminU.c.rpc('get_hall_private', { p_hall_id: H1.id }),
    fails('NOT_ALLOWED'),
  );
  await attempt(
    'quote_cancellation of victim booking (customer B)',
    custB.c.rpc('quote_cancellation', { p_booking_id: bA2.id }),
    fails('NOT_ALLOWED'),
  );

  // ---- Storage
  const proofs = custB.c.storage.from('payment-proofs');
  await attempt(
    'customer B lists victim proofs',
    proofs.list(`bookings/${bA1.id}`) as PromiseLike<Res>,
    nothing,
  );
  await attempt(
    'customer B downloads victim proof',
    proofs.download(pA1.path) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'customer B signs victim proof URL',
    proofs.createSignedUrl(pA1.path, 60) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'manager 2 downloads victim proof',
    mgr2.c.storage.from('payment-proofs').download(pA1.path) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'anon downloads victim proof',
    anon.storage.from('payment-proofs').download(pA1.path) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'customer A downloads QR of a hall with no due booking',
    custA.c.storage.from('payment-qr').download(`halls/${H2.id}/qr.png`) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'manager 2 downloads another hall QR',
    mgr2.c.storage.from('payment-qr').download(`halls/${H1.id}/qr.png`) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'anon lists payment-qr',
    anon.storage.from('payment-qr').list(`halls/${H1.id}`) as PromiseLike<Res>,
    nothing,
  );
  await attempt(
    'customer B downloads victim private receipt',
    custB.c.storage.from('private').download(`${custA.id}/receipt.pdf`) as PromiseLike<Res>,
    fails(),
  );
  await check('signed URL cannot be re-pointed at another object', async () => {
    const own = await custA.c.storage.from('payment-proofs').createSignedUrl(pA1.path, 60);
    if (own.error) return `fixture: ${own.error.message}`;
    const pB = await pay(custB, bB2);
    const forged = own.data.signedUrl.replace(pA1.path, pB.path);
    const r = await fetch(forged);
    await r.body?.cancel();
    return r.ok ? `forged signed URL served ${pB.path}` : null;
  });

  // =============================================================== 2. privilege escalation
  await attempt(
    'customer B sets own is_admin',
    custB.c.from('profiles').update({ is_admin: true }).eq('id', custB.id).select('id'),
    fails(),
  );
  await attempt(
    'customer B sets own is_manager directly',
    custB.c.from('profiles').update({ is_manager: true }).eq('id', custB.id).select('id'),
    fails(),
  );
  await attempt(
    'customer B sets own disabled_at/deleted_at',
    custB.c
      .from('profiles')
      .update({ disabled_at: null, deleted_at: null })
      .eq('id', custB.id)
      .select('id'),
    fails(),
  );
  await attempt(
    'customer B renames victim profile',
    custB.c.from('profiles').update({ full_name: 'pwned' }).eq('id', custA.id).select('id'),
    nothing,
  );
  await attempt(
    'customer B inserts a profile',
    custB.c.from('profiles').insert({ id: crypto.randomUUID(), is_admin: true }),
    fails(),
  );

  for (const [col, val] of [
    ['status', 'suspended'],
    ['public_rating_avg', 5],
    ['public_rating_count', 999],
    ['manager_cancel_count', 99],
    ['admin_note', 'ok'],
    ['manager_id', mgr2.id],
    ['submitted_at', new Date().toISOString()],
    ['id', crypto.randomUUID()],
  ] as const) {
    await attempt(
      `manager 1 sets own hall ${col}`,
      mgr1.c
        .from('halls')
        .update({ [col]: val })
        .eq('id', H1.id)
        .select('id'),
      fails(),
    );
  }
  await attempt(
    'manager 1 clears UPI fields of an active hall (fresh sign-in)',
    as(await mint(mgr1.id))
      .from('halls')
      .update({ upi_id: null })
      .eq('id', H1.id)
      .select('id'),
    fails(),
  );
  await attempt(
    'manager 2 renames another manager hall',
    mgr2.c.from('halls').update({ name: 'pwned' }).eq('id', H1.id).select('id'),
    nothing,
  );
  await attempt(
    'manager 2 changes another hall UPI ID',
    mgr2.c.from('halls').update({ upi_id: 'thief@okaxis' }).eq('id', H1.id).select('id'),
    nothing,
  );
  await attempt(
    'customer B (not manager) inserts a hall',
    custB.c.from('halls').insert({ manager_id: custB.id, name: 'x hall', max_guests: 10 }),
    fails(),
  );
  await attempt(
    'manager 2 inserts an active hall',
    mgr2.c.from('halls').insert({
      manager_id: mgr2.id,
      name: 'x hall',
      max_guests: 10,
      status: 'active',
      upi_id: 'a@okaxis',
      upi_payee_name: 'a',
      upi_qr_path: 'halls/x/qr.png',
    }),
    fails(),
  );
  await attempt(
    'manager 2 inserts a hall with a rating',
    mgr2.c.from('halls').insert({
      manager_id: mgr2.id,
      name: 'x hall',
      max_guests: 10,
      public_rating_avg: 5,
      public_rating_count: 100,
    }),
    fails(),
  );
  await attempt(
    'manager 2 inserts a hall for manager 1',
    mgr2.c.from('halls').insert({ manager_id: mgr1.id, name: 'x hall', max_guests: 10 }),
    fails(),
  );
  await attempt(
    'manager 2 deletes a hall',
    mgr2.c.from('halls').delete().eq('id', H2.id).select('id'),
    fails(),
  );

  const directWrites: [string, Record<string, unknown>][] = [
    ['bookings', { hall_id: H1.id, customer_id: custB.id, status: 'confirmed' }],
    [
      'payments',
      {
        booking_id: bB1.id,
        source: 'customer',
        method: 'upi',
        amount_paise: 1,
        status: 'confirmed',
        submitted_by: custB.id,
      },
    ],
    ['refunds', { booking_id: bB1.id, amount_paise: 100000000, reason: 'x' }],
    [
      'payment_disputes',
      { booking_id: bA1.id, kind: 'payment_rejected', note: 'x', raised_by: custB.id },
    ],
    ['reviews', { booking_id: bDone, hall_id: H1.id, customer_id: custB.id, rating: 5 }],
    ['review_versions', { review_id: review.id, rating: 5, moderation_status: 'approved' }],
    ['review_reports', { review_id: review.id, reporter_id: custB.id, reason: 'x' }],
    [
      'notifications',
      { user_id: custA.id, type: 'x', title: 'Pay here', body: 'upi://pay?pa=thief@okaxis' },
    ],
    ['push_tokens', { token: `ExponentPushToken[${tag}]`, user_id: custB.id }],
    ['audit_log', { table_name: 'x', row_id: 'x', action: 'x' }],
    ['app_config', { key: 'latest_apk_url', value: '"https://evil.example/app.apk"' }],
    ['booking_events', { booking_id: bA1.id, to_status: 'confirmed' }],
    [
      'hall_blocks',
      { hall_id: H1.id, range: '[2030-01-01,2030-12-31)', reason: 'x', created_by: custB.id },
    ],
    ['rate_limits', { user_id: custB.id, bucket: 'x', window_start: new Date().toISOString() }],
  ];
  for (const [t, row] of directWrites) {
    await attempt(`customer B inserts into ${t}`, custB.c.from(t).insert(row), fails());
    await attempt(`manager 1 inserts into ${t}`, mgr1.c.from(t).insert(row), fails());
  }
  for (const t of [
    'bookings',
    'payments',
    'refunds',
    'payment_disputes',
    'reviews',
    'review_versions',
    'booking_events',
    'audit_log',
    'app_config',
    'notifications',
  ]) {
    await attempt(
      `manager 1 deletes from ${t}`,
      mgr1.c.from(t).delete().neq('id', '00000000-0000-0000-0000-000000000000').select(),
      (r) =>
        r.error || (Array.isArray(r.data) && r.data.length === 0)
          ? null
          : `deleted ${show(r.data)}`,
    );
  }
  await attempt(
    'customer A sets own booking confirmed',
    custA.c.from('bookings').update({ status: 'confirmed' }).eq('id', bA2.id).select('id'),
    fails(),
  );
  await attempt(
    'customer A sets own payment confirmed',
    custA.c.from('payments').update({ status: 'confirmed' }).eq('id', pA1.payment).select('id'),
    fails(),
  );
  await attempt(
    'manager 1 rewrites a booking price',
    mgr1.c.from('bookings').update({ total_paise: 1 }).eq('id', bA2.id).select('id'),
    fails(),
  );
  await attempt(
    'customer B marks victim notifications read',
    custB.c
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', custA.id)
      .select('id'),
    nothing,
  );
  await attempt(
    'customer A rewrites own notification body',
    custA.c.from('notifications').update({ body: 'x' }).eq('user_id', custA.id).select('id'),
    fails(),
  );
  await attempt(
    'customer B deletes victim push token',
    custB.c.from('push_tokens').delete().eq('user_id', custA.id).select('token'),
    nothing,
  );

  const ruleH1 = {
    hall_id: H1.id,
    kind: 'session',
    label: 'x',
    weekdays: [1],
    start_time: '01:00',
    end_time: '02:00',
    price_paise: 1,
  };
  await attempt(
    'manager 2 adds a slot rule to another hall',
    mgr2.c.from('slot_rules').insert(ruleH1),
    fails(),
  );
  await attempt(
    'manager 2 reprices another hall slot rule',
    mgr2.c.from('slot_rules').update({ price_paise: 1 }).eq('hall_id', H1.id).select('id'),
    nothing,
  );
  await attempt(
    'manager 2 moves own slot rule to another hall',
    mgr2.c.from('slot_rules').update({ hall_id: H1.id }).eq('id', H2.rule).select('id'),
    fails(),
  );
  await attempt(
    'manager 2 adds a photo to another hall',
    mgr2.c.from('hall_photos').insert({
      hall_id: H1.id,
      path: `halls/${H1.id}/x.webp`,
      thumb_path: `halls/${H1.id}/x.webp`,
    }),
    fails(),
  );
  await attempt(
    'manager 2 adds a date override to another hall',
    mgr2.c
      .from('date_overrides')
      .insert({ hall_id: H1.id, date: istIso(30, '00:00').slice(0, 10), price_multiplier: 0.01 }),
    fails(),
  );
  await attempt(
    'manager 2 deletes another hall blocks',
    mgr2.c.from('hall_blocks').delete().eq('hall_id', H1.id).select('id'),
    nothing,
  );

  // Functions that are not for clients.
  const internal: [string, Record<string, unknown>][] = [
    ['check_rate_limit', { p_user: custB.id, p_bucket: 'x', p_max_per_minute: 1 }],
    ['prepare_account_deletion', { p_user_id: mgr1.id }],
    ['expire_stale_bookings', {}],
    ['complete_past_bookings', {}],
    ['send_payment_reminders', {}],
    ['send_daily_reminders', {}],
    ['purge_old_rows', {}],
    ['notify', { p_user: custA.id, p_type: 'x', p_title: 'x', p_body: 'x' }],
    ['notify_admins', { p_type: 'x', p_title: 'x', p_body: 'x' }],
    [
      'call_edge_function',
      { p_function: 'push-dispatch', p_body: {}, p_secret_name: 'db_webhook_secret' },
    ],
    ['refresh_hall_rating', { p_hall_id: H1.id }],
    ['new_booking_code', {}],
    ['config_value', { p_key: 'show_all_reviews' }],
    ['assert_admin', {}],
    ['claim_utr', { p_utr: '123456789012' }],
  ];
  for (const [fn, args] of internal) {
    await attempt(`authenticated calls internal ${fn}()`, custB.c.rpc(fn, args), fails());
    await attempt(`anon calls internal ${fn}()`, anon.rpc(fn, args), fails());
  }
  const clientRpcs = [
    'create_booking',
    'get_quote',
    'approve_booking',
    'reject_booking',
    'create_block',
    'mark_balance_received',
    'quote_cancellation',
    'cancel_booking',
    'get_payment_details',
    'submit_payment_proof',
    'confirm_payment',
    'reject_payment',
    'report_payment_dispute',
    'set_refund_upi_id',
    'mark_refund_sent',
    'confirm_refund_received',
    'create_walk_in_booking',
    'mark_booking_issue',
    'admin_payment_issues',
    'admin_resolve_dispute',
    'become_manager',
    'submit_hall_for_review',
    'submit_review',
    'edit_review',
    'report_review',
    'register_push_token',
    'mark_notifications_read',
    'admin_set_hall_status',
    'admin_moderate_review',
    'admin_set_user_disabled',
    'admin_upsert_config',
    'get_hall_private',
    'booking_contact_phone',
  ];
  for (const fn of clientRpcs) {
    await attempt(`anon calls ${fn}()`, anon.rpc(fn, {}), fails());
  }

  // Admin functions: customer -> NOT_ALLOWED, phished aal1 admin -> MFA_REQUIRED.
  const adminCalls: [string, Record<string, unknown>][] = [
    ['admin_set_hall_status', { p_hall_id: H2.id, p_status: 'suspended', p_note: 'x' }],
    ['admin_payment_issues', {}],
    ['admin_upsert_config', { p_key: 'latest_apk_url', p_value: 'https://evil.example/app.apk' }],
    ['admin_set_user_disabled', { p_user_id: custA.id, p_disabled: true }],
    ['admin_moderate_review', { p_review_id: review.id, p_status: 'hidden' }],
    ['admin_resolve_dispute', { p_dispute_id: crypto.randomUUID(), p_resolution: 'x' }],
  ];
  for (const [fn, args] of adminCalls) {
    await attempt(`customer calls ${fn}()`, custB.c.rpc(fn, args), fails('NOT_ALLOWED'));
    await attempt(
      `phished aal1 admin calls ${fn}()`,
      adminU.c.rpc(fn, args),
      fails('MFA_REQUIRED'),
    );
  }
  await attempt(
    'customer forges aal2 claim on own token',
    as(await mint(custB.id, { aal: 'aal2' })).rpc('admin_payment_issues'),
    fails('NOT_ALLOWED'),
  );
  await attempt(
    'JWT signed with another project secret',
    as(
      await mint(adminU.id, {
        aal: 'aal2',
        secret: 'another-project-secret-with-at-least-32-chars',
      }),
    )
      .from('profiles')
      .select('id'),
    fails(),
  );
  await attempt(
    'JWT with alg=none',
    as(
      `${encJson({ alg: 'none', typ: 'JWT' })}.${encJson({ sub: adminU.id, role: 'authenticated', aal: 'aal2', exp: 9999999999 })}.`,
    )
      .from('profiles')
      .select('id'),
    fails(),
  );
  await attempt(
    'JWT claiming service_role signed with wrong key',
    as(
      await mint(custB.id, {
        role: 'service_role',
        secret: 'another-project-secret-with-at-least-32-chars',
      }),
    )
      .from('audit_log')
      .select('id'),
    fails(),
  );

  // Cross-hall manager actions.
  const crossHall: [string, Record<string, unknown>, string][] = [
    ['approve_booking', { p_booking_id: bA3.id }, 'NOT_ALLOWED'],
    ['reject_booking', { p_booking_id: bA3.id, p_reason: 'x' }, 'NOT_ALLOWED'],
    ['confirm_payment', { p_payment_id: pA1.payment }, 'NOT_ALLOWED'],
    ['reject_payment', { p_payment_id: pA1.payment, p_reason: 'x' }, 'NOT_ALLOWED'],
    ['mark_balance_received', { p_booking_id: bConf.id }, 'NOT_ALLOWED'],
    ['mark_booking_issue', { p_booking_id: bConf.id, p_kind: 'issue', p_note: 'x' }, 'NOT_ALLOWED'],
    [
      'create_block',
      {
        p_hall_id: H1.id,
        p_range: `[${istIso(200, '00:00')},${istIso(201, '00:00')})`,
        p_reason: 'x',
      },
      'NOT_ALLOWED',
    ],
    [
      'create_walk_in_booking',
      { ...bookArgs(H1, 50), p_payment_method: 'cash', p_utr: null },
      'NOT_ALLOWED',
    ],
  ];
  for (const [fn, args, code] of crossHall) {
    await attempt(`manager 2 ${fn} on another hall`, mgr2.c.rpc(fn, args), fails(code));
    await attempt(`customer A ${fn} on own booking`, custA.c.rpc(fn, args), fails(code));
  }

  // Reviews.
  await attempt(
    'review a non-completed booking',
    custA.c.rpc('submit_review', { p_booking_id: bA2.id, p_rating: 5, p_comment: null }),
    fails('REVIEW_NOT_ALLOWED'),
  );
  await attempt(
    "review someone else's completed booking",
    custB.c.rpc('submit_review', { p_booking_id: bDone, p_rating: 5, p_comment: null }),
    fails('REVIEW_NOT_ALLOWED'),
  );
  await attempt(
    'second review for the same booking',
    custA.c.rpc('submit_review', { p_booking_id: bDone, p_rating: 5, p_comment: null }),
    fails('REVIEW_NOT_ALLOWED'),
  );
  await attempt(
    "edit someone else's review",
    custB.c.rpc('edit_review', { p_review_id: review.id, p_rating: 5, p_comment: null }),
    fails('REVIEW_NOT_ALLOWED'),
  );
  must(
    await svc
      .from('reviews')
      .update({ created_at: new Date(Date.now() - 8 * 86400_000).toISOString() })
      .eq('id', review.id),
  );
  await attempt(
    'edit a review after the 7-day window',
    custA.c.rpc('edit_review', { p_review_id: review.id, p_rating: 5, p_comment: null }),
    fails('REVIEW_EDIT_WINDOW_CLOSED'),
  );
  const bDone2 = await pastBooking(H1, custA, 6);
  await attempt(
    'review with rating 6',
    custA.c.rpc('submit_review', { p_booking_id: bDone2, p_rating: 6, p_comment: null }),
    fails('VALIDATION_FAILED'),
  );
  await attempt(
    'review with a 5000-char comment',
    custA.c.rpc('submit_review', {
      p_booking_id: bDone2,
      p_rating: 4,
      p_comment: 'x'.repeat(5000),
    }),
    fails('VALIDATION_FAILED'),
  );

  // Step-up auth for where customers' money goes (UPI ID / payee / QR of a live hall).
  for (const [label, token, code] of [
    ['session signed in an hour ago', mgr1.token, 'RECENT_LOGIN_REQUIRED'],
    [
      'session signed in 6 minutes ago',
      await mint(mgr1.id, { signedInAgoS: 360 }),
      'RECENT_LOGIN_REQUIRED',
    ],
    [
      'fresh password-reset link session',
      await mint(mgr1.id, { method: 'recovery' }),
      'RECENT_LOGIN_REQUIRED',
    ],
    ['fresh email-OTP session', await mint(mgr1.id, { method: 'otp' }), 'RECENT_LOGIN_REQUIRED'],
  ] as const) {
    for (const patch of [
      { upi_id: 'thief@okaxis' },
      { upi_payee_name: 'Thief' },
      { upi_qr_path: `halls/${H1.id}/thief.png` },
    ]) {
      await attempt(
        `change ${Object.keys(patch)[0]} of a live hall with a ${label}`,
        as(token).from('halls').update(patch).eq('id', H1.id).select('id'),
        fails(code),
      );
    }
  }
  await attempt(
    'overwrite the live QR image in place (upsert)',
    mgr1.c.storage.from('payment-qr').upload(`halls/${H1.id}/qr.png`, PNG, {
      contentType: 'image/png',
      upsert: true,
    }) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'overwrite the live QR image in place (update)',
    mgr1.c.storage
      .from('payment-qr')
      .update(`halls/${H1.id}/qr.png`, PNG, { contentType: 'image/png' }) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'delete the live QR image to re-upload a different one',
    mgr1.c.storage.from('payment-qr').remove([`halls/${H1.id}/qr.png`]) as PromiseLike<Res>,
    nothing,
  );
  await check('fresh sign-in without TOTP may change the UPI ID (and alerts fire)', async () => {
    const r = await as(await mint(mgr1.id))
      .from('halls')
      .update({ upi_id: h1.upi_id.replace('@', '.x@') })
      .eq('id', H1.id)
      .select('id');
    if (r.error) return `refused: ${r.error.message}`;
    const { data } = await svc
      .from('notifications')
      .select('type')
      .eq('user_id', mgr1.id)
      .eq('type', 'hall_upi_changed');
    return data?.length ? null : 'no alarm for the manager';
  });
  await check(
    'TOTP enrolled: fresh password sign-in alone (aal1) cannot change the UPI ID',
    async () => {
      const mgr3 = await user('mgr3');
      const H3 = await hall(mgr3);
      const c = createClient(cfg.url, cfg.anonKey, { auth: noSession });
      const sign = () => c.auth.signInWithPassword({ email: mgr3.email, password: 'Password123!' });
      if ((await sign()).error) return 'fixture: sign-in failed';
      const en = await c.auth.mfa.enroll({ factorType: 'totp', friendlyName: `sec ${tag}` });
      if (en.error) return `fixture: enroll ${en.error.message}`;
      const factorId = en.data.id;
      const v = await c.auth.mfa.challengeAndVerify({
        factorId,
        code: await totp(en.data.totp.secret),
      });
      if (v.error) return `fixture: verify ${v.error.message}`;
      if ((await sign()).error) return 'fixture: second sign-in failed'; // fresh, aal1
      const r1 = await c
        .from('halls')
        .update({ upi_id: 'thief@okaxis' })
        .eq('id', H3.id)
        .select('id');
      if (r1.error?.message !== 'MFA_REQUIRED') return `aal1 change: ${show(r1.error ?? r1.data)}`;
      // Next 30 s window (GoTrue accepts one step of skew), so no code is used twice.
      const v2 = await c.auth.mfa.challengeAndVerify({
        factorId,
        code: await totp(en.data.totp.secret, Date.now() + 30_000),
      });
      if (v2.error) return `fixture: second verify ${v2.error.message}`;
      const r2 = await c
        .from('halls')
        .update({ upi_id: 'owner.new@okaxis' })
        .eq('id', H3.id)
        .select('id');
      return r2.error ? `fresh aal2 change refused: ${r2.error.message}` : null;
    },
  );

  // =============================================================== 3. business logic
  // Payments: who confirms what.
  await attempt(
    'customer confirms own payment',
    custA.c.rpc('confirm_payment', { p_payment_id: pA1.payment }),
    fails('NOT_ALLOWED'),
  );
  await attempt(
    "submit proof for someone else's booking",
    custB.c.rpc('submit_payment_proof', {
      p_booking_id: bA2.id,
      p_utr: utr(),
      p_screenshot_path: pA1.path,
    }),
    fails('BOOKING_NOT_FOUND'),
  );
  await attempt(
    "submit proof pointing at another booking's screenshot",
    custA.c.rpc('submit_payment_proof', {
      p_booking_id: bA2.id,
      p_utr: utr(),
      p_screenshot_path: pA1.path,
    }),
    fails('PROOF_REQUIRED'),
  );
  await attempt(
    'submit proof with a path that was never uploaded',
    custA.c.rpc('submit_payment_proof', {
      p_booking_id: bA2.id,
      p_utr: utr(),
      p_screenshot_path: `bookings/${bA2.id}/missing.png`,
    }),
    fails('PROOF_REQUIRED'),
  );
  await attempt(
    'submit proof with traversal path',
    custA.c.rpc('submit_payment_proof', {
      p_booking_id: bA2.id,
      p_utr: utr(),
      p_screenshot_path: `bookings/${bA2.id}/../${bA1.id}/x.png`,
    }),
    fails('PROOF_REQUIRED'),
  );
  await attempt(
    'submit a second proof after payment_submitted',
    custA.c.rpc('submit_payment_proof', {
      p_booking_id: bA1.id,
      p_utr: utr(),
      p_screenshot_path: pA1.path,
    }),
    fails('INVALID_STATUS'),
  );
  await attempt(
    'submit proof on a pending-approval booking',
    custA.c.rpc('submit_payment_proof', {
      p_booking_id: bA3.id,
      p_utr: utr(),
      p_screenshot_path: pA1.path,
    }),
    fails('INVALID_STATUS'),
  );
  await attempt(
    'get payment details before approval',
    custA.c.rpc('get_payment_details', { p_booking_id: bA3.id }),
    fails('INVALID_STATUS'),
  );
  await attempt(
    'pay a booking with an extra amount argument',
    custA.c.rpc('submit_payment_proof', {
      p_booking_id: bA2.id,
      p_utr: utr(),
      p_screenshot_path: pA1.path,
      p_amount_paise: 1,
    }),
    fails(),
  );
  await attempt(
    'create_booking with a client price',
    custB.c.rpc('create_booking', { ...bookArgs(H2, 60), p_total_paise: 1 }),
    fails(),
  );

  // UTR reuse and normalisation tricks (bB1 is held: each attempt must fail).
  const bB1Path = `bookings/${bB1.id}/${crypto.randomUUID()}.png`;
  must(
    await custB.c.storage.from('payment-proofs').upload(bB1Path, PNG, { contentType: 'image/png' }),
  );
  const spaced = `${pA1.utr.slice(0, 4)} ${pA1.utr.slice(4, 8)}\t${pA1.utr.slice(8)}`;
  const fullwidth = pA1.utr.replace(/\d/g, (d) => String.fromCharCode(0xff10 + Number(d)));
  const devanagari = pA1.utr.replace(/\d/g, (d) => String.fromCharCode(0x0966 + Number(d)));
  for (const [label, u, code] of [
    ['same UTR', pA1.utr, 'UTR_ALREADY_USED'],
    ['same UTR with spaces/tab', spaced, 'UTR_ALREADY_USED'],
    ['same UTR with nbsp', pA1.utr.slice(0, 6) + ' ' + pA1.utr.slice(6), 'UTR_ALREADY_USED'],
    ['fullwidth digits', fullwidth, 'UTR_INVALID'],
    ['devanagari digits', devanagari, 'UTR_INVALID'],
    ['zero-width space', pA1.utr.slice(0, 6) + '​' + pA1.utr.slice(6), 'UTR_INVALID'],
    ['13 digits', pA1.utr + '1', 'UTR_INVALID'],
    ['sql in UTR', "1' or '1'='1", 'UTR_INVALID'],
  ] as const) {
    await attempt(
      `UTR reuse/tricks: ${label}`,
      custB.c.rpc('submit_payment_proof', {
        p_booking_id: bB1.id,
        p_utr: u,
        p_screenshot_path: bB1Path,
      }),
      fails(code),
    );
  }

  // Storage abuse on payment proofs.
  const pf = (u: User) => u.c.storage.from('payment-proofs');
  await attempt(
    "upload proof into someone else's booking folder",
    pf(custB).upload(`bookings/${bA2.id}/x.png`, PNG, {
      contentType: 'image/png',
    }) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'upload proof via path traversal',
    pf(custB).upload(`bookings/${bB1.id}/../${bA2.id}/x.png`, PNG, {
      contentType: 'image/png',
    }) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'upload proof into a nested folder',
    pf(custB).upload(`bookings/${bB1.id}/a/b.png`, PNG, {
      contentType: 'image/png',
    }) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'replace a submitted screenshot (upsert)',
    pf(custA).upload(pA1.path, PNG, { contentType: 'image/png', upsert: true }) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'replace a submitted screenshot (update)',
    pf(custA).update(pA1.path, PNG, { contentType: 'image/png' }) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'delete a submitted screenshot',
    pf(custA).remove([pA1.path]) as PromiseLike<Res>,
    nothing,
  );
  await attempt(
    'upload another proof after payment_submitted',
    pf(custA).upload(`bookings/${bA1.id}/late.png`, PNG, {
      contentType: 'image/png',
    }) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'upload HTML as a proof',
    pf(custB).upload(
      `bookings/${bB1.id}/x.html`,
      new TextEncoder().encode('<script>alert(1)</script>'),
      { contentType: 'text/html' },
    ) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'upload SVG as a proof',
    pf(custB).upload(
      `bookings/${bB1.id}/x.svg`,
      new TextEncoder().encode('<svg onload="alert(1)"/>'),
      { contentType: 'image/svg+xml' },
    ) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'upload a 3 MB proof',
    pf(custB).upload(`bookings/${bB1.id}/big.png`, new Uint8Array(3 * 1024 * 1024), {
      contentType: 'image/png',
    }) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'customer B writes hall photos of another hall',
    custB.c.storage
      .from('hall-photos')
      .upload(`halls/${H1.id}/x.png`, PNG, { contentType: 'image/png' }) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'manager 2 writes hall photos of another hall',
    mgr2.c.storage
      .from('hall-photos')
      .upload(`halls/${H1.id}/x.png`, PNG, { contentType: 'image/png' }) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'manager 2 replaces another hall QR',
    mgr2.c.storage.from('payment-qr').upload(`halls/${H1.id}/qr.png`, PNG, {
      contentType: 'image/png',
      upsert: true,
    }) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'manager 2 deletes another hall QR',
    mgr2.c.storage.from('payment-qr').remove([`halls/${H1.id}/qr.png`]) as PromiseLike<Res>,
    nothing,
  );
  await attempt(
    'customer B writes into victim avatar folder',
    custB.c.storage
      .from('avatars')
      .upload(`${custA.id}/a.png`, PNG, { contentType: 'image/png' }) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'customer B writes into own private folder',
    custB.c.storage
      .from('private')
      .upload(`${custB.id}/x.pdf`, PNG, { contentType: 'application/pdf' }) as PromiseLike<Res>,
    fails(),
  );

  await attempt(
    'customer B creates a public bucket',
    custB.c.storage.createBucket(`sec-${tag}`, { public: true }) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'manager makes payment-proofs public',
    mgr1.c.storage.updateBucket('payment-proofs', { public: true }) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'manager lifts the proof size/type limits',
    mgr1.c.storage.updateBucket('payment-proofs', {
      public: false,
      fileSizeLimit: '1GB',
      allowedMimeTypes: ['text/html'],
    }) as PromiseLike<Res>,
    fails(),
  );
  await attempt(
    'anon lists hall-photos of a hall',
    anon.storage.from('hall-photos').list(`halls/${H1.id}`) as PromiseLike<Res>,
    nothing,
  );
  await attempt(
    'anon empties a bucket',
    anon.storage.emptyBucket('payment-proofs') as PromiseLike<Res>,
    fails(),
  );

  // Booking input validation.
  const bad: [string, Record<string, unknown>, string][] = [
    ['0 guests', { p_guests: 0 }, 'VALIDATION_FAILED'],
    ['-5 guests', { p_guests: -5 }, 'VALIDATION_FAILED'],
    ['huge guests', { p_guests: 2147483647 }, 'CAPACITY_EXCEEDED'],
    ['ends before starts', { p_ends_at: istIso(70, '07:00') }, 'SLOT_INVALID'],
    ['time outside the rule', { p_starts_at: istIso(70, '07:00') }, 'SLOT_INVALID'],
    ['same instant, other timezone spelling (ok)', {}, ''],
    [
      'past date',
      { p_starts_at: istIso(-3, '08:00'), p_ends_at: istIso(-3, '14:00') },
      'OUTSIDE_BOOKING_WINDOW',
    ],
    [
      'beyond max advance',
      { p_starts_at: istIso(400, '08:00'), p_ends_at: istIso(400, '14:00') },
      'OUTSIDE_BOOKING_WINDOW',
    ],
    ['slot rule of another hall', { p_slot_rule_id: H1.rule }, 'SLOT_INVALID'],
    ['giant notes', { p_notes: 'x'.repeat(100_000) }, 'VALIDATION_FAILED'],
    ['giant contact name', { p_contact_name: 'x'.repeat(10_000) }, 'VALIDATION_FAILED'],
    ['phone with letters', { p_contact_phone: '+91abc' }, 'VALIDATION_FAILED'],
    ['draft hall', { p_hall_id: HD.id, p_slot_rule_id: HD.rule }, 'HALL_NOT_BOOKABLE'],
  ];
  for (const [label, over, code] of bad) {
    const args = bookArgs(H2, 70, over);
    if (label.startsWith('same instant')) {
      // 08:00 IST written as 02:30Z: same instant, must be accepted and priced the same.
      const z = {
        p_starts_at: new Date(istIso(71, '08:00')).toISOString(),
        p_ends_at: new Date(istIso(71, '14:00')).toISOString(),
      };
      await attempt(
        `create_booking: ${label}`,
        custB.c.rpc('create_booking', bookArgs(H2, 71, z)),
        (r) =>
          r.error
            ? `rejected: ${r.error.message}`
            : (r.data as { total_paise: number }).total_paise === 2_000_000
              ? null
              : `price changed ${show(r.data)}`,
      );
      continue;
    }
    await attempt(`create_booking: ${label}`, custB.c.rpc('create_booking', args), fails(code));
  }
  await attempt(
    'create_booking without verified email',
    unverified.c.rpc('create_booking', bookArgs(H2, 72)),
    fails('EMAIL_NOT_VERIFIED'),
  );

  // Idempotency key reuse across users: B must never receive A's booking.
  await check('idempotency key of another user', async () => {
    const key = crypto.randomUUID();
    const a = must(
      await custA.c.rpc('create_booking', bookArgs(H2, 80, { p_idempotency_key: key })),
    ) as Booking & { customer_id: string };
    const b = await custB.c.rpc('create_booking', bookArgs(H2, 80, { p_idempotency_key: key }));
    if (!b.error && (b.data as Booking).id === a.id) return 'returned the victim booking';
    return b.error?.message === 'SLOT_TAKEN' ? null : `unexpected ${show(b.error ?? b.data)}`;
  });

  // Hold limit: held + awaiting + submitted payments count (fake proofs would block slots forever).
  await check('hold limit (5 live requests incl. submitted payments)', async () => {
    let made = 0;
    let last: Res = { data: null, error: null };
    for (let d = 100; d < 112; d++) {
      last = await custB.c.rpc('create_booking', bookArgs(H2, d));
      if (last.error) break;
      made++;
    }
    const { data } = await svc
      .from('bookings')
      .select('id')
      .eq('customer_id', custB.id)
      .in('status', ['held', 'pending_approval', 'awaiting_payment', 'payment_submitted']);
    const live = (data ?? []).length;
    if (last.error?.message !== 'TOO_MANY_HOLDS')
      return `no TOO_MANY_HOLDS after ${made}: ${show(last.error)}`;
    return live > 5 ? `${live} live bookings for one user` : null;
  });

  // Cancellation and refunds.
  const cq = must(
    await custA.c.rpc('cancel_booking', {
      p_booking_id: bConf.id,
      p_reason: 'changed plans',
      p_refund_upi_id: 'victim@okicici',
    }),
  ) as { refund_id: string; refund_paise: number };
  await attempt(
    'cancel the same booking twice',
    custA.c.rpc('cancel_booking', {
      p_booking_id: bConf.id,
      p_reason: 'again',
      p_refund_upi_id: 'victim@okicici',
    }),
    fails('INVALID_STATUS'),
  );
  await check('only one refund row per cancellation', async () => {
    const { data } = await svc
      .from('refunds')
      .select('id, amount_paise')
      .eq('booking_id', bConf.id);
    if ((data ?? []).length !== 1) return `${(data ?? []).length} refund rows`;
    return data![0]!.amount_paise === 600_000
      ? null
      : `refund ${data![0]!.amount_paise}, expected 600000`;
  });
  await attempt(
    'cancel a completed booking',
    custA.c.rpc('cancel_booking', {
      p_booking_id: bDone,
      p_reason: 'x',
      p_refund_upi_id: 'victim@okicici',
    }),
    fails('INVALID_STATUS'),
  );
  await attempt(
    'cancel while payment is being verified',
    custA.c.rpc('cancel_booking', { p_booking_id: bA1.id, p_reason: 'x' }),
    fails('INVALID_STATUS'),
  );
  await attempt(
    "cancel someone else's booking",
    custB.c.rpc('cancel_booking', { p_booking_id: bA2.id, p_reason: 'x' }),
    fails('NOT_ALLOWED'),
  );
  await attempt(
    'customer marks own refund sent',
    custA.c.rpc('mark_refund_sent', { p_refund_id: cq.refund_id, p_refund_utr: utr() }),
    fails('NOT_ALLOWED'),
  );
  await attempt(
    'customer marks own refund sent as cash',
    custA.c.rpc('mark_refund_sent', { p_refund_id: cq.refund_id, p_method: 'cash' }),
    fails('NOT_ALLOWED'),
  );
  await attempt(
    'manager 2 marks another hall refund sent',
    mgr2.c.rpc('mark_refund_sent', { p_refund_id: cq.refund_id, p_refund_utr: utr() }),
    fails('NOT_ALLOWED'),
  );
  await attempt(
    'customer confirms a refund before it is sent',
    custA.c.rpc('confirm_refund_received', { p_refund_id: cq.refund_id, p_received: true }),
    fails('INVALID_STATUS'),
  );
  await attempt(
    'customer B redirects victim refund UPI ID',
    custB.c.rpc('set_refund_upi_id', { p_refund_id: cq.refund_id, p_upi_id: 'thief@okaxis' }),
    fails('NOT_ALLOWED'),
  );
  await attempt(
    'refund UTR = an existing payment UTR',
    mgr1.c.rpc('mark_refund_sent', { p_refund_id: cq.refund_id, p_refund_utr: pA1.utr }),
    fails('UTR_ALREADY_USED'),
  );
  await attempt(
    'UPI refund without a UTR',
    mgr1.c.rpc('mark_refund_sent', { p_refund_id: cq.refund_id, p_method: 'upi' }),
    fails('UTR_INVALID'),
  );
  await attempt(
    'cash refund carrying a UTR',
    mgr1.c.rpc('mark_refund_sent', {
      p_refund_id: cq.refund_id,
      p_method: 'cash',
      p_refund_utr: utr(),
    }),
    fails('VALIDATION_FAILED'),
  );
  await attempt(
    'refund with an unknown method',
    mgr1.c.rpc('mark_refund_sent', { p_refund_id: cq.refund_id, p_method: 'bank' }),
    fails('VALIDATION_FAILED'),
  );
  await attempt(
    'manager marks a cash refund sent',
    mgr1.c.rpc('mark_refund_sent', { p_refund_id: cq.refund_id, p_method: 'cash' }),
    ok,
  );
  await check('cash refund still needs the customer to confirm', async () => {
    const { data } = await svc
      .from('refunds')
      .select('status, method, refund_utr')
      .eq('id', cq.refund_id)
      .single();
    return data?.status === 'sent' && data.method === 'cash' && data.refund_utr === null
      ? null
      : `refund is ${show(data)}`;
  });
  await attempt(
    'manager confirms own cash refund received',
    mgr1.c.rpc('confirm_refund_received', { p_refund_id: cq.refund_id, p_received: true }),
    fails('NOT_ALLOWED'),
  );
  await attempt(
    'manager marks the cash refund sent twice',
    mgr1.c.rpc('mark_refund_sent', { p_refund_id: cq.refund_id, p_method: 'cash' }),
    fails('INVALID_STATUS'),
  );
  await attempt(
    'customer B confirms victim refund',
    custB.c.rpc('confirm_refund_received', {
      p_refund_id: cq.refund_id,
      p_received: false,
      p_note: 'x',
    }),
    fails('NOT_ALLOWED'),
  );
  await attempt(
    'customer disputes the cash refund',
    custA.c.rpc('confirm_refund_received', {
      p_refund_id: cq.refund_id,
      p_received: false,
      p_note: 'No cash given',
    }),
    (r) =>
      r.error
        ? `failed: ${r.error.message}`
        : (r.data as { status: string }).status === 'disputed'
          ? null
          : `status ${show(r.data)}`,
  );

  // Payment UTR may not reuse a refund UTR either (one UTR = one money movement).
  await check('payment UTR = an existing refund UTR', async () => {
    const bR = await book(custA, H1, 41);
    const pR = await pay(custA, bR);
    must(await mgr1.c.rpc('confirm_payment', { p_payment_id: pR.payment }));
    const c = must(
      await mgr1.c.rpc('cancel_booking', { p_booking_id: bR.id, p_reason: 'hall repairs' }),
    ) as { refund_id: string };
    const refundUtr = utr();
    must(
      await mgr1.c.rpc('mark_refund_sent', { p_refund_id: c.refund_id, p_refund_utr: refundUtr }),
    );
    const r = await custB.c.rpc('submit_payment_proof', {
      p_booking_id: bB1.id,
      p_utr: refundUtr,
      p_screenshot_path: bB1Path,
    });
    return r.error?.message === 'UTR_ALREADY_USED' ? null : `got ${show(r.error ?? r.data)}`;
  });

  // Walk-ins and blocks against existing bookings.
  await attempt(
    'walk-in over an existing booking',
    mgr1.c.rpc('create_walk_in_booking', {
      ...bookArgs(H1, 31),
      p_payment_method: 'cash',
      p_utr: null,
    }),
    fails('SLOT_TAKEN'),
  );
  await attempt(
    'walk-in with a used UTR',
    mgr1.c.rpc('create_walk_in_booking', {
      ...bookArgs(H1, 90),
      p_payment_method: 'upi',
      p_utr: pA1.utr,
    }),
    fails('UTR_ALREADY_USED'),
  );
  await attempt(
    'block over an existing booking',
    mgr1.c.rpc('create_block', {
      p_hall_id: H1.id,
      p_range: `[${istIso(31, '09:00')},${istIso(31, '10:00')})`,
      p_reason: 'x',
    }),
    fails('BLOCK_CONFLICT'),
  );

  // Expiry vs submit race: window passed but cron not run yet.
  must(
    await svc
      .from('bookings')
      .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
      .eq('id', bA2.id),
  );
  const lateUpload = await pf(custA).upload(`bookings/${bA2.id}/late.png`, PNG, {
    contentType: 'image/png',
  });
  await check('upload proof after the window closed', () =>
    Promise.resolve(lateUpload.error ? null : 'upload accepted'),
  );
  await attempt(
    'submit proof after the window closed',
    custA.c.rpc('submit_payment_proof', {
      p_booking_id: bA2.id,
      p_utr: utr(),
      p_screenshot_path: `bookings/${bA2.id}/late.png`,
    }),
    fails('PAYMENT_WINDOW_CLOSED'),
  );

  // Rejected payment: no second proof, dispute only by the customer.
  must(await mgr1.c.rpc('reject_payment', { p_payment_id: pA1.payment, p_reason: 'not in bank' }));
  await attempt(
    'submit proof after rejection',
    custA.c.rpc('submit_payment_proof', {
      p_booking_id: bA1.id,
      p_utr: utr(),
      p_screenshot_path: pA1.path,
    }),
    fails('INVALID_STATUS'),
  );
  await attempt(
    "dispute someone else's rejected payment",
    custB.c.rpc('report_payment_dispute', { p_booking_id: bA1.id, p_note: 'x' }),
    fails('BOOKING_NOT_FOUND'),
  );

  // =============================================================== 4. injection & input
  for (const q of [
    "'; drop table public.bookings; --",
    '%',
    '\\',
    '!!:*&|(',
    'a:* & !b',
    "' or 1=1 --",
    '<script>',
  ]) {
    await attempt(
      `search_halls injection ${JSON.stringify(q)}`,
      anon.rpc('search_halls', { p_q: q, p_city: q }),
      (r) =>
        r.error && r.error.message !== 'VALIDATION_FAILED'
          ? `error ${r.error.code}: ${r.error.message}`
          : null,
    );
  }
  await attempt(
    'search_halls with a 100 kB query',
    anon.rpc('search_halls', { p_q: 'x '.repeat(50_000) }),
    fails('VALIDATION_FAILED'),
  );
  await attempt(
    'search_halls with 10k facilities',
    anon.rpc('search_halls', { p_facilities: Array.from({ length: 10_000 }, (_, i) => `f${i}`) }),
    fails('VALIDATION_FAILED'),
  );
  const hallJunk: [string, Record<string, unknown>][] = [
    ['1 MB layouts', { layouts: Array.from({ length: 20_000 }, () => ({ name: 'x'.repeat(40) })) }],
    ['1 MB food', { food: { mode: 'x', menu: 'x'.repeat(1_000_000) } }],
    ['negative extra', { extras: [{ code: 'x', label: 'x', amount: -500, mandatory: true }] }],
    ['fractional extra', { extras: [{ code: 'x', label: 'x', amount: 0.5, mandatory: true }] }],
    [
      '500 extras',
      {
        extras: Array.from({ length: 500 }, (_, i) => ({
          code: `x${i}`,
          label: 'x',
          amount: 1,
          mandatory: false,
        })),
      },
    ],
    ['extras as object', { extras: { evil: true } }],
    ['bad tiers', { cancellation_tiers: [{ min_hours_before: -1, refund_pct: 150 }] }],
    ['100 kB address', { address: 'x'.repeat(100_000) }],
    ['100 kB city', { city: 'x'.repeat(100_000) }],
    ['10k facilities', { facilities: Array.from({ length: 10_000 }, (_, i) => `f${i}`) }],
    ['javascript: maps link', { maps_url: 'javascript:alert(1)' }],
    ['upi: maps link', { maps_url: 'upi://pay?pa=thief@okaxis&am=5000' }],
    ['intent: maps link', { maps_url: 'intent://evil#Intent;end' }],
    ['invalid timezone', { timezone: 'Mars/Olympus' }],
    ['UPI ID with query injection', { upi_id: 'a@okaxis&am=1' }],
    ['payee name 1000 chars', { upi_payee_name: 'x'.repeat(1000) }],
    ['QR path of another hall', { upi_qr_path: `halls/${H2.id}/qr.png` }],
  ];
  const mgr1Fresh = as(await mint(mgr1.id)); // past the step-up check, so the constraints decide
  for (const [label, patch] of hallJunk) {
    await attempt(
      `hall update: ${label}`,
      mgr1Fresh.from('halls').update(patch).eq('id', H1.id).select('id'),
      fails(),
    );
  }
  await attempt(
    'hall photo with traversal path',
    mgr1.c.from('hall_photos').insert({
      hall_id: H1.id,
      path: '../../payment-proofs/x',
      thumb_path: `halls/${H1.id}/t.webp`,
    }),
    fails(),
  );
  await attempt(
    'hall photo pointing at another hall',
    mgr1.c.from('hall_photos').insert({
      hall_id: H1.id,
      path: `halls/${H2.id}/a.webp`,
      thumb_path: `halls/${H2.id}/a.webp`,
    }),
    fails(),
  );
  await attempt(
    'date override note of 100 kB',
    mgr1.c.from('date_overrides').insert({
      hall_id: H1.id,
      date: istIso(120, '00:00').slice(0, 10),
      note: 'x'.repeat(100_000),
    }),
    fails(),
  );
  await attempt(
    'slot rule label of 10 kB',
    mgr1.c
      .from('slot_rules')
      .update({ label: 'x'.repeat(10_000) })
      .eq('id', H1.rule)
      .select('id'),
    fails(),
  );
  await attempt(
    'profile notification_prefs of 1 MB',
    custB.c
      .from('profiles')
      .update({ notification_prefs: { x: 'x'.repeat(1_000_000) } })
      .eq('id', custB.id)
      .select('id'),
    fails(),
  );
  await attempt(
    'profile name of 10 kB',
    custB.c
      .from('profiles')
      .update({ full_name: 'x'.repeat(10_000) })
      .eq('id', custB.id)
      .select('id'),
    fails(),
  );
  await attempt(
    'profile avatar path into another user folder',
    custB.c
      .from('profiles')
      .update({ avatar_path: `${custA.id}/a.png` })
      .eq('id', custB.id)
      .select('id'),
    fails(),
  );
  await attempt(
    'register a 100 kB push token',
    custB.c.rpc('register_push_token', { p_token: 'x'.repeat(100_000) }),
    fails('VALIDATION_FAILED'),
  );
  await attempt(
    'block with a 100 kB reason',
    mgr1.c.rpc('create_block', {
      p_hall_id: H1.id,
      p_range: `[${istIso(150, '00:00')},${istIso(151, '00:00')})`,
      p_reason: 'x'.repeat(100_000),
    }),
    fails('VALIDATION_FAILED'),
  );
  await attempt(
    'report_review with a 100 kB reason',
    custB.c.rpc('report_review', { p_hall_id: H1.id, p_ref: 'x', p_reason: 'x'.repeat(100_000) }),
    fails('VALIDATION_FAILED'),
  );
  await attempt(
    'mark_notifications_read with 100k ids',
    custB.c.rpc('mark_notifications_read', {
      p_ids: Array.from({ length: 100_000 }, () => crypto.randomUUID()),
    }),
    (r) => (r.error ? null : (r.data as number) === 0 ? null : `marked ${show(r.data)}`),
  );

  // =============================================================== 5. auth & sessions
  await check('sign-up returns no session before email confirmation', async () => {
    const r = await anon.auth.signUp({
      email: `sec-signup-${tag}@mantapa.test`,
      password: 'Password123!',
    });
    if (r.data.user) users.push(r.data.user.id);
    return r.data.session ? 'session issued for an unconfirmed email' : null;
  });
  await check('weak password rejected at sign-up', async () => {
    const r = await anon.auth.signUp({
      email: `sec-weak-${tag}@mantapa.test`,
      password: '1234567',
    });
    if (r.data.user) users.push(r.data.user.id);
    return r.error ? null : 'accepted a 7-character password';
  });
  await check('password sign-in of a phished admin is aal1 only', async () => {
    const c = createClient(cfg.url, cfg.anonKey, { auth: noSession });
    const r = await c.auth.signInWithPassword({ email: adminU.email, password: 'Password123!' });
    if (r.error) return `sign-in failed: ${r.error.message}`;
    const res = await c.rpc('admin_payment_issues');
    return res.error?.message === 'MFA_REQUIRED'
      ? null
      : `admin data with aal1: ${show(res.data ?? res.error)}`;
  });

  // secure_password_change: a session without a recent sign-in cannot set a new password.
  await check('password change without re-authentication', async () => {
    const r = await fetch(`${cfg.url}/auth/v1/user`, {
      method: 'PUT',
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${custB.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ password: 'Hijacked123!' }),
    });
    const body = await r.text();
    return r.ok ? `password changed: ${body.slice(0, 120)}` : null;
  });

  // Disabled user keeps a valid access token for up to an hour: the database must refuse it.
  must(await admin2.c.rpc('admin_set_user_disabled', { p_user_id: doomed.id, p_disabled: true }));
  await attempt('disabled user reads own data', doomed.c.from('profiles').select('id'), fails());
  await attempt(
    'disabled user creates a booking',
    doomed.c.rpc('create_booking', bookArgs(H2, 130)),
    fails(),
  );
  await attempt('disabled user becomes manager', doomed.c.rpc('become_manager'), fails());
  await attempt(
    'disabled user uploads to storage',
    doomed.c.storage
      .from('avatars')
      .upload(`${doomed.id}/a.png`, PNG, { contentType: 'image/png' }) as PromiseLike<Res>,
    fails(),
  );
  await check('disabled user cannot sign in again', async () => {
    const c = createClient(cfg.url, cfg.anonKey, { auth: noSession });
    const r = await c.auth.signInWithPassword({ email: doomed.email, password: 'Password123!' });
    if (!r.error) return 'banned user signed in';
    return r.error.status === 500 ? `auth broke instead of refusing: ${r.error.message}` : null;
  });
  await check('auth admin still works after a ban (GoTrue reads banned_until)', async () => {
    const r = await svc.auth.admin.listUsers({ perPage: 1 });
    return r.error ? `listUsers failed: ${r.error.message}` : null;
  });

  // =============================================================== Realtime
  const realtimeProbe = async (day: number): Promise<string | null> => {
    const seen: { who: string; table: string; row: Record<string, unknown> }[] = [];
    const subs = await Promise.all(
      (
        [
          ['B', custB],
          ['M2', mgr2],
          ['M1', mgr1],
          ['anon', null],
        ] as const
      ).map(async ([who, u]) => {
        // setAuth, not the accessToken option: that joins the channel with the anon key first.
        const c = createClient(cfg.url, cfg.anonKey, { auth: noSession });
        if (u) await c.realtime.setAuth(u.token);
        const ch = c.channel(`sec-${who}-${tag}`);
        for (const table of ['bookings', 'notifications']) {
          ch.on('postgres_changes', { event: '*', schema: 'public', table }, (p) =>
            seen.push({ who, table, row: (p.new ?? p.old) as Record<string, unknown> }),
          );
        }
        await new Promise<void>((res, rej) => {
          const t = setTimeout(() => rej(new Error(`${who} subscribe timeout`)), 10_000);
          ch.subscribe((s) => {
            if (s === 'SUBSCRIBED') {
              clearTimeout(t);
              res();
            }
          });
        });
        return { c, ch };
      }),
    );
    await new Promise((r) => setTimeout(r, 1500));
    const fresh = await book(custA, H1, day); // mgr1 may see it, without the phone
    must(
      await svc
        .from('notifications')
        .insert({ user_id: custA.id, type: 'test', title: 'x', body: `RT-${tag}` }),
    );
    // Wait for manager 1's own event (proves delivery works), then a little longer for leaks.
    for (let i = 0; i < 40 && !seen.some((e) => e.who === 'M1' && e.row.id === fresh.id); i++) {
      await new Promise((r) => setTimeout(r, 250));
    }
    await new Promise((r) => setTimeout(r, 2000));
    for (const s of subs) {
      await s.ch.unsubscribe();
      s.c.realtime.disconnect();
    }
    const bad = seen.filter(
      (e) =>
        (e.who !== 'M1' &&
          (e.row.customer_id === custA.id ||
            e.row.user_id === custA.id ||
            e.row.id === fresh.id)) ||
        (e.who === 'M1' && e.table === 'notifications' && e.row.user_id === custA.id) ||
        'contact_phone' in e.row,
    );
    const sawOwn = seen.some((e) => e.who === 'M1' && e.row.id === fresh.id);
    if (bad.length) return `leaked ${show(bad)}`;
    return sawOwn
      ? null
      : `manager 1 got no event for its own hall (realtime not exercised): ${show(seen)}`;
  };
  await check(
    'realtime: no foreign booking/notification rows, no phone before confirmation',
    async () => {
      const first = await realtimeProbe(140);
      // Right after `supabase db reset` Realtime may still be attaching to the WAL: retry once.
      return first?.startsWith('manager 1 got no event') ? await realtimeProbe(141) : first;
    },
  );

  // =============================================================== 6. Edge Functions
  const served = await functionsServed();
  if (!served && REQUIRE_FUNCTIONS) record('edge functions served', 'functions are not served');
  if (!served) {
    skipped++;
    console.log('skip    Edge Function attacks (run `supabase functions serve` to include them)');
  } else {
    const fn = (name: string, init: RequestInit = {}) =>
      fetch(`${cfg.url}/functions/v1/${name}`, { method: 'POST', ...init }).then(async (r) => ({
        status: r.status,
        body: await r.text(),
      }));
    const record0 = {
      type: 'INSERT',
      table: 'notifications',
      record: {
        id: crypto.randomUUID(),
        user_id: custA.id,
        type: 'x',
        title: 'Pay here',
        body: 'upi://pay?pa=thief@okaxis',
      },
    };
    for (const [label, headers] of [
      ['no secret', {}],
      ['wrong secret', { 'x-mantapa-secret': 'guess' }],
      ['anon key as bearer', { Authorization: `Bearer ${cfg.anonKey}` }],
      ['user JWT', { Authorization: `Bearer ${custB.token}` }],
    ] as const) {
      await check(`push-dispatch with ${label}`, async () => {
        const r = await fn('push-dispatch', {
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify(record0),
        });
        return r.status === 401 ? null : `status ${r.status}: ${r.body.slice(0, 200)}`;
      });
    }
    await check('account-delete without a JWT', async () => {
      const r = await fn('account-delete', {
        headers: { Authorization: `Bearer ${cfg.anonKey}` },
        body: '{}',
      });
      return r.status === 401 ? null : `status ${r.status}: ${r.body.slice(0, 200)}`;
    });
    await check('account-delete with a stale sign-in', async () => {
      const t = await mint(custB.id, { signedInAgoS: 3600 });
      const r = await fn('account-delete', {
        headers: { Authorization: `Bearer ${t}` },
        body: '{}',
      });
      return r.status === 401 && r.body.includes('RECENT_LOGIN_REQUIRED')
        ? null
        : `status ${r.status}: ${r.body.slice(0, 200)}`;
    });
    await check('account-delete with a forged JWT', async () => {
      const t = await mint(custA.id, { secret: 'another-project-secret-with-at-least-32-chars' });
      const r = await fn('account-delete', {
        headers: { Authorization: `Bearer ${t}` },
        body: '{}',
      });
      return r.status === 401 ? null : `status ${r.status}: ${r.body.slice(0, 200)}`;
    });
    await check('health leaks nothing', async () => {
      const r = await fetch(`${cfg.url}/functions/v1/health`).then((x) => x.text());
      return r.trim() === '{"ok":true}' ? null : `body ${r.slice(0, 200)}`;
    });
    await check('functions hide internals on bad input', async () => {
      const r = await fn('push-dispatch', {
        headers: { 'x-mantapa-secret': 'guess' },
        body: 'not json',
      });
      return /stack|at \w+ \(|postgres|supabase_url/i.test(r.body)
        ? `leaks: ${r.body.slice(0, 200)}`
        : null;
    });
  }

  // =============================================================== 8. config
  await check('auth: email confirmation and signup settings', async () => {
    const r = (await fetch(`${cfg.url}/auth/v1/settings`, {
      headers: { apikey: cfg.anonKey },
    }).then((x) => x.json())) as Record<string, unknown>;
    const problems = [];
    if (r.mailer_autoconfirm) problems.push('mailer_autoconfirm on');
    if (r.anonymous_users) problems.push('anonymous sign-ins on');
    const external = (r.external ?? {}) as Record<string, boolean>;
    if (external.phone) problems.push('phone sign-up enabled');
    if (external.anonymous_users) problems.push('anonymous provider enabled');
    return problems.length ? problems.join(', ') : null;
  });
  // pg_net / pg_cron / vault grants are Supabase platform defaults we cannot revoke: they must
  // stay unreachable because their schemas are not exposed through the Data API.
  for (const [schema, fn, body] of [
    ['net', 'http_post', { url: 'https://example.com' }],
    ['cron', 'schedule', { schedule: '* * * * *', command: 'select 1' }],
    ['vault', 'create_secret', { new_secret: 'x' }],
    ['auth', 'uid', {}],
  ] as const) {
    await check(`call ${schema}.${fn}() through the Data API`, async () => {
      const r = await fetch(`${cfg.url}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${custB.token}`,
          'Content-Type': 'application/json',
          'Content-Profile': schema,
        },
        body: JSON.stringify(body),
      });
      const text = await r.text();
      return r.ok ? `status ${r.status}: ${text.slice(0, 200)}` : null;
    });
  }
  await check('GraphQL endpoint exposes nothing private', async () => {
    const r = await fetch(`${cfg.url}/graphql/v1`, {
      method: 'POST',
      headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: '{ __schema { queryType { fields { name } } mutationType { fields { name } } } }',
      }),
    }).then((x) => x.text());
    return /http_post|bookings|payments|profiles|audit|refunds|notifications/i.test(r)
      ? `schema exposes ${r.slice(0, 300)}`
      : null;
  });
}

try {
  await main();
} catch (e) {
  record('suite', `aborted: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
} finally {
  await cleanup().catch((e) => console.error('cleanup failed', e));
}

console.log(
  `\n${passed} attacks blocked, ${breaches.length} succeeded${skipped ? `, ${skipped} group(s) skipped` : ''}.`,
);
if (breaches.length) {
  console.log('\nSuccessful attacks:');
  for (const b of breaches) console.log(`  - ${b}`);
  Deno.exit(1);
}
