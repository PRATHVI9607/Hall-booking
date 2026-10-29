# Eventora security

How Eventora is attacked, what stops each attack, how to prove it still does, and what code
cannot fix. Source of truth for rules: PRD §3, §6, §10, §14. Everything here is enforced in
Postgres, Storage policies or Edge Functions; the app only hides things.

## Threat model

The attacker:

- **Owns their phone and the APK.** Decompiling it gives the Supabase URL and anon key (both public
  by design). Any client-side check can be skipped; any request can be replayed or forged.
- **Calls every API directly** with any payload: PostgREST tables, views and RPCs (including
  embedded selects like `select=*,other(*)`), Storage, Realtime and Edge Functions, as `anon` or as
  any account they sign up for: a customer, or a manager via `become_manager()`.
- **May phish an admin's password** (an `aal1` session) but not their TOTP device.
- **May phish a manager's password.** That account can do what its owner can (see residual risks).

Out of scope for code: a stolen admin TOTP device, a compromised Supabase project or GitHub
account, a malicious Supabase/Expo/Google insider.

Assets: money flow (UPI advance, refunds), availability (no double booking, no slot squatting),
private data (phones, emails, payment proofs, UPI details, 1–3★ reviews, audit log), admin powers.

## Controls

| Layer          | Control                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Where                                                             |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Privileges     | Clients start with **nothing**: all table/sequence/function privileges revoked, default privileges revoked (incl. Postgres' EXECUTE-to-PUBLIC). Every grant is explicit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `*_rls_grants.sql`, `*_functions.sql` grants block                |
| Privileges     | `halls` writes are **column-granted** (manager-editable fields only); status, ratings, admin note, owner, timestamps change only in definer RPCs. `guard_hall_columns()` is a second line.                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `*_security_hardening.sql`                                        |
| Privileges     | Private columns are not granted at all: `halls.upi_*`, `halls.admin_note`, `bookings.contact_phone`. Read via `get_hall_private()`, `get_payment_details()` (paying customer, while due), `manager_bookings_v` / `booking_contact_phone()` (manager only once confirmed). Realtime honours column privileges, so the phone is never streamed.                                                                                                                                                                                                                                                                                                             | `*_rls_grants.sql`, `*_edge_followups.sql`                        |
| RLS            | Every table has RLS. Money, status and visibility tables have **no client write privilege**; writes go through `security definer` RPCs with `set search_path = ''` and fully qualified names.                                                                                                                                                                                                                                                                                                                                                                                                                                                             | all migrations                                                    |
| Admin          | `is_admin()` / `assert_admin()` need the profile flag **and** an `aal2` JWT. A phished password (aal1) gets `MFA_REQUIRED`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `*_rls_grants.sql`, `*_functions.sql`                             |
| Accounts       | Disabled or deleted accounts are refused on **every** request, not when their token expires: PostgREST runs `check_request()` before each request (`pgrst.db_pre_request`), Storage has a restrictive `active_accounts_only` policy, and disabling revokes refresh sessions.                                                                                                                                                                                                                                                                                                                                                                              | `*_security_hardening.sql`                                        |
| Money          | Amounts come only from the booking's price snapshot (no RPC takes an amount). One UTR = one money movement ever (`claim_utr()`: payments **and** refunds, per-UTR lock). Proof screenshots must be the caller's own upload in that booking's folder; proofs can never be replaced or deleted by clients. Refunds are recomputed server-side, one row per booking. Cash refunds carry no UTR and still need the customer's "received"; "not received" opens an admin dispute.                                                                                                                                                                              | `*_functions.sql`, `*_storage.sql`                                |
| Availability   | Exclusion constraint + per-hall advisory lock + lazy expiry (PRD §5.4). At most **5 live requests per user, including payments waiting for verification** (`payment_submitted` never expires, so fake proofs could otherwise squat slots).                                                                                                                                                                                                                                                                                                                                                                                                                | `create_booking`                                                  |
| Visibility     | Hall reads use RLS / explicit status checks; anon `auth.uid()` is NULL, so checks use `coalesce(...)` (a bare `not (... or null)` lets drafts through). Public reviews only via `get_public_reviews()` (4–5★, approved, no ids).                                                                                                                                                                                                                                                                                                                                                                                                                          | `get_availability`, `get_quote`                                   |
| Input          | Length/shape limits on every client-writable column (names, addresses, jsonb layouts/food/extras, arrays, notes, prefs); `search_halls` caps its inputs; city is compared, never used as a LIKE pattern. `maps_url` must be `http(s)://` or `geo:` (the app opens it). Photo and avatar paths must stay in their own folder.                                                                                                                                                                                                                                                                                                                              | `*_security_hardening.sql`                                        |
| Alarms         | Changing the UPI ID / payee / QR of a live hall notifies the manager (takeover alarm) and admins (re-check the payee). Every money/status/role change is in `audit_log`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `notify_upi_change`, `audit_row`                                  |
| Step-up auth   | Changing a hall's UPI ID, payee or QR once it has left draft needs a **fresh sign-in within 5 minutes** (password or Google; the signed JWT `amr` timestamp, which survives refreshes, so a modified client cannot fake it; reset-link and email-OTP sessions do not count) and, with TOTP enrolled, an **aal2** session (`assert_step_up()` in the `halls` guard trigger). QR objects are immutable in Storage (no update, the live one cannot be deleted), so the image cannot be swapped behind the check. Password change: `secure_password_change` on; the app asks for the current password (and TOTP code) and signs in again before `updateUser`. | `*_security_hardening.sql`, `step-up.tsx`, `account/security.tsx` |
| Storage        | Private buckets (`payment-qr`, `payment-proofs`, `private`), images only, 2 MB. Signed URLs are bound to one object path. Buckets cannot be created or changed by clients.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `*_storage.sql`                                                   |
| Edge Functions | `push-dispatch`: shared secret, constant-time compare, fails closed; the payload is only a pointer, the notification is re-read from the DB (a leaked secret cannot push arbitrary text). `account-delete`: user JWT verified by Auth, sign-in within 10 min, rate-limited. Errors never include internals.                                                                                                                                                                                                                                                                                                                                               | `supabase/functions`                                              |
| Auth           | Email confirmation required before booking (checked in SQL too). Password reset uses **PKCE**: a `mantapa://reset-password` link only works on the phone that asked for it, so a crafted link cannot sign a victim into the attacker's account. Bans use a finite date GoTrue can read.                                                                                                                                                                                                                                                                                                                                                                   | `apps/mobile/src/lib/supabase.ts`, `recovery.ts`                  |
| API surface    | Only `public` is exposed through the Data API (GraphQL off). `net`, `cron`, `vault`, `auth` RPCs are unreachable.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `supabase/config.toml`                                            |
| App            | Only the Supabase URL and anon key ship (CI greps the bundle). Session + query cache in MMKV encrypted with a Keystore key; cache cleared on sign-out; proofs/QRs never persisted. Sentry scrubs names, emails, phones, UPI IDs, UTRs. `allowBackup=false`, no cleartext in release, no microphone/overlay permissions. Links from the server are filtered before `Linking.openURL`. Receipt HTML escapes every field; `upi://` parameters are URL-encoded.                                                                                                                                                                                               | `apps/mobile`                                                     |

## Proving it: the test suites

| Suite                              | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Run                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `supabase/tests/security.test.sql` | Allow-list sweep that fails on drift: functions executable by anon/authenticated, nothing executable by PUBLIC, every function pins `search_path`, RLS everywhere, no definer views, exact client table privileges, writable tables/columns, private columns, sequences, bucket flags, Realtime publication, pre-request hook, storage policies. Plus a regression test for every finding below.                                                                                                                          | `supabase test db`                        |
| `scripts/security-attack.ts`       | ~400 real attacks over HTTP/WebSocket against the local stack as anon, a second customer, a rival manager, a phished aal1 admin, a disabled user and an unverified user: table/view/RPC reads, embedded selects, Realtime subscriptions, Storage reads/writes/traversal/mime/size/bucket admin, privilege escalation, cross-hall actions, admin RPCs, forged JWTs, UTR tricks, refund abuse (incl. cash), hold limits, input bombs, Edge Function auth. Exits 1 if any attack succeeds or an expected error code changes. | see below                                 |
| `scripts/concurrency-test.ts`      | 50 parallel bookings for one slot: exactly 1 wins.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `deno run -A scripts/concurrency-test.ts` |
| CI                                 | All of the above, `supabase db lint`, `supabase db advisors --type security`, and a bundle scan for secrets.                                                                                                                                                                                                                                                                                                                                                                                                              | `.github/workflows/ci.yml`                |

```bash
supabase start && supabase db reset
supabase functions serve --env-file supabase/functions/_tests/test.env &   # optional locally
deno run -A scripts/security-attack.ts                 # VERBOSE=1 prints every attack
SECURITY_REQUIRE_FUNCTIONS=1 deno run -A scripts/security-attack.ts   # CI: functions must be up
```

The attack suite uses the local service-role key and JWT secret to build fixtures and mint
tokens. **Never point it at a hosted project.** Add a new attack whenever you add an RPC, table,
bucket or Edge Function, and add the object to the allow-lists in `security.test.sql`.

## Findings fixed (audit of 2026-10-19)

| Sev    | Finding                                                                                                                                                                        | Fix                                                                                                    | Test                                                           |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| High   | `get_availability` let anon read draft/suspended halls (slot rules, prices, bookings pattern): `not (false or NULL)` is NULL, so the check never raised.                       | `coalesce` in `get_availability`/`get_quote`                                                           | security.test F1, attack "get_availability on a draft hall"    |
| High   | Disabled/deleted users kept full API and Storage access until their access token expired; refresh sessions survived.                                                           | `check_request()` pre-request hook, `active_accounts_only` storage policy, sessions revoked on disable | F2, attacks "disabled user …"                                  |
| High   | `admin_set_user_disabled` stored `banned_until = 'infinity'`; GoTrue cannot read it, so admin user listing, the user's sign-in and deletion returned 500.                      | finite ban date                                                                                        | ops.test, attack "auth admin still works after a ban"          |
| Medium | Slot squatting: `payment_submitted` never expires and was not counted in the 5-hold limit, so one account could block unlimited slots with fake UTRs.                          | counted in the limit                                                                                   | F6, attack "hold limit"                                        |
| Medium | A refund UTR could be reused as a payment UTR (and for walk-ins): uniqueness was per table.                                                                                    | `claim_utr()` across payments and refunds, per-UTR lock                                                | F7, attack "payment UTR = an existing refund UTR"              |
| Medium | Login CSRF: `mantapa://reset-password#access_token=…&refresh_token=…` from any app/site signed the victim into the attacker's account.                                         | PKCE flow, code exchange only                                                                          | `recovery.test.ts`                                             |
| Medium | `halls.maps_url` was free text opened with `Linking.openURL`: `upi://pay?pa=thief@…`, `intent:`, `mantapa://` links.                                                           | DB check + app filter                                                                                  | F4, `format.test.ts`, attack "hall update: upi: maps link"     |
| Medium | A live hall's UPI ID could be switched after admin verification with no alert (phished manager redirects payments).                                                            | step-up auth (fresh sign-in ≤ 5 min + aal2 with TOTP), immutable QR objects, alarm to manager + admins | F9, F10, attacks "change upi_id … with a …", "TOTP enrolled …" |
| Medium | Unbounded inputs: 100 kB search text crashed `search_halls` (stack depth), 1 MB jsonb/text fields on halls, profiles, overrides.                                               | size/shape constraints, search caps                                                                    | F4, F5, attack "input bombs"                                   |
| Low    | `p_city` used as a raw ILIKE pattern (wildcards, `\` error).                                                                                                                   | case-insensitive equality                                                                              | F5                                                             |
| Low    | Photo/avatar paths could point at other halls'/users' objects.                                                                                                                 | path constraints                                                                                       | F4                                                             |
| Low    | `halls` INSERT/UPDATE granted on all columns, guarded only by a trigger (which ignored `id`).                                                                                  | column grants; trigger checks `id`                                                                     | F3, allow-list sweep                                           |
| Low    | `push-dispatch` trusted the webhook payload text.                                                                                                                              | re-reads the row by id                                                                                 | `ops.test.ts`                                                  |
| Low    | Persisted query cache key survived sign-out until the next write; Android shipped microphone/overlay permissions; cleartext not explicitly off; GraphQL exposed though unused. | explicit removal, `blockedPermissions`, `usesCleartextTraffic: false`, `schemas = ["public"]`          | bundle/CI checks                                               |

Verified secure without changes: RLS and grants on every table, embedded selects, view
`security_invoker`, function ACLs, Realtime column filtering, proof immutability, signed URL
binding, aal2 for admin, forged/alg-none/foreign-secret JWTs, service-only RPCs, receipt HTML
escaping, UPI link encoding, Sentry scrubbing, encrypted MMKV, `allowBackup=false`, bundle
secrets, Edge Function secret handling and CORS (no cookies, bearer tokens only).

## Residual risks (cannot be fixed in code)

- **Fake UPI screenshots and UTRs.** The database cannot see a bank account. A booking is
  confirmed only when the manager finds the UTR and amount in their own bank app; every confirm
  screen says so. Unique UTRs, the hold limit, review windows and disputes limit the damage.
- **Phished manager account.** It can confirm/reject payments, cancel bookings and change the
  hall's UPI ID (future customers would pay the attacker): the password is exactly what step-up
  asks for. With TOTP enrolled the phisher also needs the code (aal2). Mitigations: step-up auth,
  the UPI-change alarm to the manager and admins, the audit log, admin suspension. Managers are
  prompted to enable TOTP (PRD §14.1).
- **Phished admin with a stolen TOTP device**: full admin powers. Keep admins few, TOTP on a
  separate device, audit log reviewed.
- **Modified APKs.** Irrelevant to the server: every rule is enforced server-side. Users who
  sideload a tampered APK can be phished; distribute only from the official GitHub Releases page.
- **Signed URL lifetime** is chosen by the client (Supabase Storage limitation): anyone allowed to
  read a proof or QR can mint a long-lived link to that one object.
- **Image content is not inspected**: Storage checks the declared MIME type and size, not the
  bytes. A polyglot file stays in a private bucket and is only ever rendered as an image.
- **No per-user API rate limit** beyond Auth's limits, the hold limit and the Edge Function
  counter. Abuse at scale needs an edge rate limit (Supabase/Cloudflare) or the paid add-ons.
- **Disabled users' open Realtime sockets** may keep receiving their own rows until the access
  token expires (≤ 1 h); no foreign data.
- **Platform default grants on `pg_net`/`pg_cron`** to `anon`/`authenticated` cannot be revoked
  by the project owner; they are unreachable because those schemas are not exposed (tested).
- **Push token rebinding**: `register_push_token` moves a token to the caller (device hand-over).
  Someone who learns another device's Expo token could stop that device's pushes (not read them).
- **Google sign-in** (hosted staging and prod): `external_google_skip_nonce_check` stays **off**.
  Android native sign-in sends no nonce and the ID token has no nonce claim, which Auth accepts
  (it only rejects a nonce present on one side). An ID token is replayable within its short
  lifetime. If iOS is added (Google puts a nonce in iOS tokens) the app must send a nonce, or this
  flag must be turned on and this trade-off accepted. Local `supabase/config.toml` still skips it.
- **Password change with a stolen session**: with `secure_password_change`, Supabase Auth still
  allows `updateUser({ password })` without a nonce when the session was created in the last
  24 hours (GoTrue rule, not configurable). The app always asks for the current password, but a
  stolen session younger than a day can call the API directly.
- `get_hall_detail` returns the hall's `manager_id` (a UUID; profiles are not readable).

## Pre-launch checklist (hosted project)

Auth

- [ ] Email confirmations on; anonymous and phone sign-ups off; Site URL is the legal site
      `https://prathvi9607.github.io/event-ease-site` (set on staging and prod 2026-10-22; must be `https://`) and the
      redirect allow-list is limited to `mantapa://**`, `exp+mantapa://**` (see supabase/README.md, TOTP QR issuer).
- [ ] Leaked-password protection on (Auth > Providers > Email, Pro plan); consider a 10+ character
      minimum. OTP/link expiry ≤ 1 h. Email resend interval ≥ 60 s.
- [ ] Custom SMTP (the built-in sender is rate-limited) with SPF/DKIM/DMARC on the sending domain.
- [ ] TOTP MFA enabled; every admin enrolled before `is_admin` is set. Review Auth rate limits.
- [ ] Turn on **Secure password change** (Auth > Providers > Email; `secure_password_change` in
      `supabase/config.toml` is local only, the hosted project needs the same setting).

Database and API

- [ ] `supabase db push`, then `supabase db advisors --linked --type security` is clean.
- [ ] `select setconfig from pg_db_role_setting` shows `pgrst.db_pre_request=public.check_request`
      for `authenticator` (run `notify pgrst, 'reload config'` if added later).
- [ ] Data API exposed schemas = `public` only; GraphQL (pg_graphql) disabled; max rows 1000.
- [ ] Network restrictions on direct database connections; SSL enforced.
- [ ] Point-in-time recovery or daily backups on; a restore rehearsed once.
- [ ] Vault secrets `functions_base_url` and `db_webhook_secret` set (see `*_cron.sql`).

Secrets

- [ ] Edge Function secrets: `DB_WEBHOOK_SECRET` (≥ 32 random bytes, same value as the Vault
      secret), `EXPO_ACCESS_TOKEN` (enable Expo push security). Never in the app or the repo.
- [ ] Use the publishable/anon key in the app only. Rotate the service-role/secret keys and the
      JWT signing key (prefer asymmetric signing keys) if they were ever shared; rotate the webhook
      secret when people with access leave.
- [ ] Sentry: only the public DSN in the app; scrubbing verified on a test crash.

Release

- [ ] Upload keystore generated offline, stored base64 in GitHub Secrets plus an encrypted offline
      backup; never committed. Release workflow runs only on protected `v*` tags; branch
      protection requires CI. Plan Play App Signing for the store release.
- [ ] Release APK built from CI; check `aapt dump permissions` shows no RECORD_AUDIO or
      SYSTEM_ALERT_WINDOW and the manifest has `allowBackup=false`, no cleartext.
- [ ] If OTA updates are enabled later, turn on expo-updates code signing.
- [ ] Dependabot/Renovate on; `pnpm audit` clean of high/critical.
