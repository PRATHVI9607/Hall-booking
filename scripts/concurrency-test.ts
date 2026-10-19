/**
 * Concurrency test for the no-double-booking guarantee (PRD §5.4, §18.1).
 *
 * Fires 50 parallel `create_booking` RPCs from 50 distinct users for the same slot and
 * asserts exactly 1 success and 49 `SLOT_TAKEN`. Exits non-zero otherwise.
 *
 * Run against the LOCAL stack (needs `supabase start` first), from the repo root:
 *   deno run -A scripts/concurrency-test.ts
 *
 * scripts/deno.json must stay: it stops Deno 2 from treating the root package.json +
 * pnpm-workspace.yaml as its config (Deno would rewrite package.json and resolve npm: from
 * node_modules).
 *
 * Config: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_JWT_SECRET from the
 * environment, else read from `supabase status -o env` (binary: $SUPABASE_BIN, `supabase` on PATH
 * or ~/.local/bin/supabase).
 *
 * What it does:
 *   1. Ensures 50 confirmed users concurrency-NN@mantapa.test exist (admin API, idempotent).
 *   2. Mints a short-lived user JWT per user with the local JWT secret (avoids the auth
 *      sign-in rate limit of 30 / 5 min / IP; the tokens are equivalent to a password sign-in).
 *   3. Creates a throwaway active hall with one "Morning" session, races 50 bookings for it
 *      30 days out, then deletes the hall and its bookings.
 */
// deno-lint-ignore no-import-prefix -- standalone script, intentionally no deno.json/package.json
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const N = 50;

async function statusEnv(): Promise<Record<string, string>> {
  const home = Deno.env.get('HOME') ?? '';
  const candidates = [
    Deno.env.get('SUPABASE_BIN'),
    'supabase',
    `${home}/.local/bin/supabase`,
  ].filter((c): c is string => !!c);
  for (const bin of candidates) {
    try {
      const out = await new Deno.Command(bin, {
        args: ['status', '-o', 'env'],
        stderr: 'null',
      }).output();
      if (!out.success) continue;
      const env: Record<string, string> = {};
      for (const line of new TextDecoder().decode(out.stdout).split('\n')) {
        const m = line.match(/^([A-Z_]+)="?(.*?)"?$/);
        if (m) env[m[1]] = m[2];
      }
      return env;
    } catch {
      // try next candidate
    }
  }
  return {};
}

async function config() {
  const need = [
    'SUPABASE_URL',
    'SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'SUPABASE_JWT_SECRET',
  ];
  const fromEnv = Object.fromEntries(need.map((k) => [k, Deno.env.get(k)]));
  const st = need.every((k) => fromEnv[k]) ? {} : await statusEnv();
  const cfg = {
    url: fromEnv.SUPABASE_URL ?? st.API_URL,
    anonKey: fromEnv.SUPABASE_ANON_KEY ?? st.ANON_KEY,
    serviceKey: fromEnv.SUPABASE_SERVICE_ROLE_KEY ?? st.SERVICE_ROLE_KEY,
    jwtSecret: fromEnv.SUPABASE_JWT_SECRET ?? st.JWT_SECRET,
  };
  for (const [k, v] of Object.entries(cfg)) {
    if (!v) throw new Error(`missing config: ${k} (is the local stack running?)`);
  }
  return cfg as Record<keyof typeof cfg, string>;
}

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
const enc = (obj: unknown) => b64url(new TextEncoder().encode(JSON.stringify(obj)));

/** HS256 user access token, same claims shape GoTrue issues. */
async function userToken(secret: string, id: string, email: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const now = Math.floor(Date.now() / 1000);
  const body = `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({
    sub: id,
    email,
    role: 'authenticated',
    aud: 'authenticated',
    aal: 'aal1',
    iat: now,
    exp: now + 600,
  })}`;
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
  return `${body}.${b64url(sig)}`;
}

/** ISO timestamp for local wall-clock time in India (no DST). */
function istIso(daysAhead: number, hhmm: string): string {
  const ist = new Date(Date.now() + 5.5 * 3600_000);
  ist.setUTCDate(ist.getUTCDate() + daysAhead);
  return `${ist.toISOString().slice(0, 10)}T${hhmm}:00+05:30`;
}

async function main() {
  const cfg = await config();
  const admin = createClient(cfg.url, cfg.serviceKey, { auth: { persistSession: false } });

  // 1. users
  const emails = Array.from(
    { length: N },
    (_, i) => `concurrency-${String(i).padStart(2, '0')}@mantapa.test`,
  );
  const { data: list, error: listErr } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (listErr) throw listErr;
  const byEmail = new Map(list.users.map((u) => [u.email, u.id]));
  for (const email of emails) {
    if (byEmail.has(email)) continue;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: 'Password123!',
      email_confirm: true,
      user_metadata: { full_name: `Concurrency ${email.slice(12, 14)}` },
    });
    if (error) throw error;
    byEmail.set(email, data.user.id);
  }
  const users = emails.map((email) => ({ email, id: byEmail.get(email)! }));

  // 2. throwaway hall
  const hallId = crypto.randomUUID();
  const { data: hall, error: hallErr } = await admin
    .from('halls')
    .insert({
      id: hallId,
      manager_id: users[0].id,
      status: 'active',
      upi_id: 'concurrency@okhdfc',
      upi_payee_name: 'Concurrency Test',
      upi_qr_path: `halls/${hallId}/qr.webp`,
      name: `Concurrency Test Hall ${Date.now()}`,
      city: 'Testville',
      address: '1 Test Road',
      max_guests: 500,
    })
    .select('id')
    .single();
  if (hallErr) throw hallErr;
  const { data: rule, error: ruleErr } = await admin
    .from('slot_rules')
    .insert({
      hall_id: hall.id,
      kind: 'session',
      label: 'Morning',
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      start_time: '08:00',
      end_time: '14:00',
      price_paise: 2000000,
    })
    .select('id')
    .single();
  if (ruleErr) throw ruleErr;

  let ok = 0;
  let taken = 0;
  const other: string[] = [];
  try {
    // 3. race
    const args = {
      p_hall_id: hall.id,
      p_slot_rule_id: rule.id,
      p_starts_at: istIso(30, '08:00'),
      p_ends_at: istIso(30, '14:00'),
      p_event_type: 'Wedding',
      p_guests: 100,
      p_contact_name: 'Concurrency Tester',
      p_contact_phone: '+919812345678',
      p_notes: null,
    };
    const clients = await Promise.all(
      users.map(async (u) => {
        const token = await userToken(cfg.jwtSecret, u.id, u.email);
        return createClient(cfg.url, cfg.anonKey, {
          auth: { persistSession: false },
          global: { headers: { Authorization: `Bearer ${token}` } },
        });
      }),
    );
    const started = performance.now();
    const results = await Promise.all(
      clients.map((c) =>
        c.rpc('create_booking', { ...args, p_idempotency_key: crypto.randomUUID() }),
      ),
    );
    const ms = Math.round(performance.now() - started);
    for (const r of results) {
      if (!r.error) ok++;
      else if (r.error.message === 'SLOT_TAKEN') taken++;
      else other.push(`${r.error.code}: ${r.error.message}`);
    }
    console.log(
      `${N} parallel create_booking in ${ms} ms -> success=${ok} SLOT_TAKEN=${taken} other=${other.length}`,
    );
    if (other.length) console.log('unexpected errors:', [...new Set(other)]);
  } finally {
    // cleanup (bookings first: they reference the hall)
    await admin.from('bookings').delete().eq('hall_id', hall.id);
    await admin.from('halls').delete().eq('id', hall.id);
  }

  if (ok !== 1 || taken !== N - 1) {
    console.error(`FAIL: expected 1 success and ${N - 1} SLOT_TAKEN`);
    Deno.exit(1);
  }
  console.log('PASS: exactly one booking won the slot');
}

await main();
