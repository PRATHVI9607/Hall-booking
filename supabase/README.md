# Eventora database (Supabase)

All money, availability, status and visibility rules live here (PRD §2.3, §10).

## Commands

```sh
supabase start                 # local stack (Studio http://127.0.0.1:54323, mail UI http://127.0.0.1:54334)
supabase db reset              # re-apply migrations + seed.sql
supabase test db               # pgTAP suite in supabase/tests (helpers: tests/_helpers.psql)
supabase db lint --fail-on error
deno run -A scripts/concurrency-test.ts   # 50 parallel bookings, expects 1 winner + 49 SLOT_TAKEN
supabase gen types typescript --local > packages/shared/src/db.types.ts   # = pnpm db:types
```

`scripts/deno.json` keeps `deno run` from treating the root `package.json` + `pnpm-workspace.yaml`
as Deno config. `deno check`/`lint`/`fmt` look for config from the cwd instead, so pass
`--config scripts/deno.json` (otherwise Deno 2 rewrites the root `package.json`).

## Seed users (local only, password `Password123!`)

`customer@`, `customer2@`, `manager@`, `manager2@`, `admin@mantapa.test`. Admin RPCs need a TOTP
factor (aal2). `hall_photos` rows are placeholders: upload images to
`hall-photos/halls/{hall_id}/{n}.webp` and `{n}_thumb.webp`.

## Conventions

- Errors: `raise exception '<CODE>'`; codes match `packages/shared/src/errors.ts`.
- Money: integer paise. Rounding rules are documented at the top of the functions migration.
- Slot rules are hall-local wall-clock times; `(date + time) at time zone halls.timezone`.
  Use `24:00` for midnight.
- Clients read through RLS and write money/status only via RPCs. `bookings.contact_phone` is not
  granted to clients: read bookings through `manager_bookings_v` (or list columns explicitly).
- New tables/functions get no client privileges by default: add explicit `grant`s, and add every
  new client-callable function, grant or writable column to the allow-lists in
  `tests/security.test.sql` (it fails on any drift). Threat model and controls: `docs/security.md`.
- Disabled or deleted accounts are refused on every request: PostgREST runs `check_request()`
  (`pgrst.db_pre_request`), Storage has the restrictive `active_accounts_only` policy.
- `halls` writes are column-granted (manager-editable fields only); status, ratings, admin note
  and review timestamps change only through definer RPCs.
- Step-up auth: changing `upi_id`, `upi_payee_name` or `upi_qr_path` of a hall that left draft
  needs a sign-in within 5 minutes (JWT `amr` password/Google timestamp) and aal2 when TOTP is
  enrolled (`assert_step_up()`: `RECENT_LOGIN_REQUIRED` / `MFA_REQUIRED`). The app retries after
  its "Confirm it's you" sheet (`features/auth/step-up.tsx`). `payment-qr` objects are immutable:
  upload a new object, then point the hall at it.
- `secure_password_change = true` (config.toml, local only): the hosted project needs Auth >
  Providers > Email > Secure password change turned on as well.

## Edge Function hooks

The notifications push trigger calls `push-dispatch` through `public.call_edge_function()`, which
reads Vault secrets `functions_base_url` and `db_webhook_secret` and sends the secret in the
`x-mantapa-secret` header. Without those secrets (local default) the calls are no-ops. See
`migrations/*_cron.sql` for the one-time `vault.create_secret` calls on a hosted project.
`push-dispatch` carries no JWT (`verify_jwt = false`) and checks `x-mantapa-secret` against
`DB_WEBHOOK_SECRET` (constant-time).

## Payments: direct UPI (PRD §6)

Customers pay the **advance** by UPI straight to the hall manager; the balance is paid at the
hall. Eventora never holds money and has no payment gateway. Every rule is in SQL:

| RPC | Who | What |
|---|---|---|
| `get_payment_details(p_booking_id)` | booking's customer, advance due | `upi_id`, `payee_name`, `qr_path`, `amount_paise`, `booking_code`, `expires_at`, `review_hours`; `PAYMENT_WINDOW_CLOSED` / `INVALID_STATUS` otherwise |
| `submit_payment_proof(p_booking_id, p_utr, p_screenshot_path)` | booking's customer, before `expires_at` | UTR normalised (`normalize_utr`: spaces removed) and must be 12 digits (`UTR_INVALID`), unique across all payments ever (`UTR_ALREADY_USED`); screenshot must be an object the caller uploaded to `payment-proofs/bookings/{booking_id}/` (`PROOF_REQUIRED`). Booking -> `payment_submitted` (blocks the slot, never expires) |
| `confirm_payment(p_payment_id)` / `reject_payment(p_payment_id, p_reason)` | hall manager / aal2 admin | -> `confirmed`, or -> `rejected` with reason (slot freed) |
| `report_payment_dispute(p_booking_id, p_note)` | booking's customer with a rejected payment | one open dispute per booking; admins notified |
| `quote_cancellation(p_booking_id)` | customer / hall manager | refund preview incl. `needs_upi` |
| `cancel_booking(p_booking_id, p_reason, p_refund_upi_id = null)` | customer / hall manager | refund = floor(confirmed paid × tier %) (manager: 100 %); records a refund `due` within 7 days; a customer cancelling a paid booking must give a valid UPI ID (`UPI_ID_INVALID`); manager must give a reason; not allowed while `payment_submitted` |
| `set_refund_upi_id(p_refund_id, p_upi_id)` | booking's customer, refund due | where to send a manager-cancel refund |
| `mark_refund_sent(p_refund_id, p_refund_utr = null, p_method = 'upi')` | hall manager / aal2 admin | due -> sent. `upi`: 12-digit UTR, unique across all payments and refunds (`UTR_INVALID` / `UTR_ALREADY_USED`); `cash`: paid at the hall, no UTR (`VALIDATION_FAILED` if one is given). Either way the customer still confirms received / not received |
| `confirm_refund_received(p_refund_id, p_received, p_note)` | booking's customer | sent -> received, or -> disputed (note required, admin dispute) |
| `create_walk_in_booking(p_hall_id, p_slot_rule_id, p_starts_at, p_ends_at, p_event_type, p_guests, p_contact_name, p_contact_phone, p_notes, p_payment_method 'none'\|'cash'\|'upi', p_utr, p_idempotency_key)` | hall manager | confirmed booking (`walk_in`, customer_id = manager), same lock + exclusion constraint, no min lead time; records the advance as cash/UPI |
| `mark_booking_issue(p_booking_id, p_kind 'no_show'\|'issue', p_note)` | hall manager / aal2 admin | audited note on a confirmed/completed booking |
| `admin_payment_issues()` / `admin_resolve_dispute(p_dispute_id, p_resolution)` | aal2 admin | overdue verifications, open disputes, refunds past `due_by` |
| `send_payment_reminders()` | cron, every 15 min | manager reminder at half the review window (12 h), admin alert after it (24 h), refunds overdue after 7 days; never cancels anything |

Statuses: `booking_status` adds `payment_submitted` (blocking); `payment_status` is
`submitted | confirmed | rejected`; `refunds.status` is `due | sent | received | disputed` and
`refunds.method` (`upi | cash`) is set when it is marked sent (UPI rows carry the UTR, cash rows none).
One UTR backs one money movement ever: `claim_utr()` checks payments and refunds under a per-UTR lock.
Hall settings: `hold_minutes` (15–120, default 30), `payment_window_hours` (1–72, default 12),
`payment_review_hours` (6–72, default 24).

Storage (private, 2 MB, images only, 5-minute signed URLs from the app):
- `payment-qr/halls/{hall_id}/…`: written by the hall's manager; readable by the manager, aal2
  admins and the customer of a booking at that hall whose advance is due (current QR only).
- `payment-proofs/bookings/{booking_id}/…`: uploaded by the booking's customer only while the
  advance is due; never changed by clients; readable by that customer, the hall's manager, admins.

### Private hall fields

`halls.admin_note`, `upi_id`, `upi_payee_name` and `upi_qr_path` are not granted to
`anon`/`authenticated` (column grants), so clients must select explicit hall columns (`select=*`
fails with 42501). Managers and aal2 admins read them through `get_hall_private()` (also
`upi_ready` and `manager_name`); the paying customer gets them from `get_payment_details()`.
Keep the column list in `*_edge_followups.sql` in sync when adding hall columns. A hall in review
or active must have all three UPI fields (`halls_upi_required`); `submit_hall_for_review` checks
them (`HALL_INCOMPLETE`).

### Zero-advance bookings

A quote whose advance is 0 paise sets `requires_approval: true`. `create_booking` makes it
`pending_approval` even on instant halls, and `approve_booking` moves it straight to `confirmed`;
the balance is collected at the hall.

## RPCs for Edge Functions (service role only)

| Function | Use |
|---|---|
| `check_rate_limit(p_user uuid, p_bucket text, p_max_per_minute int) -> boolean` | false = respond `RATE_LIMITED` |
| `prepare_account_deletion(p_user_id uuid) -> {halls_suspended, qr_paths[]}` | account-delete: `INVALID_STATUS` while bookings are live, a payment is being verified or a refund is due/disputed (as customer or manager); suspends the user's halls and clears their UPI fields; the function then deletes `qr_paths` from storage |

## Edge Functions (`supabase/functions`)

Shared code in `_shared/` (CORS + error contract, service-role client, JWT/secret checks, rate
limit). Error codes come from `packages/shared/src/errors.ts` via the `@mantapa/shared/` import
map entry in `functions/deno.json`. Every error is `{ "error": { "code", "message" } }`.

| Function | Auth | Request | Response |
|---|---|---|---|
| `push-dispatch` | `x-mantapa-secret` = `DB_WEBHOOK_SECRET` | DB webhook `{type:'INSERT', table:'notifications', record}` | `{sent, pruned}` or `{sent:0, skipped}` |
| `account-delete` | user JWT, signed in within 10 min | `{}` | `{deleted:true}`; `RECENT_LOGIN_REQUIRED` (401) if the sign-in is older, `ACTIVE_BOOKINGS_EXIST` (409) while bookings/payments/refunds are open |
| `health` | none (GET) | | `{ok:true}` |

`verify_jwt = false` (config.toml) for `push-dispatch` and `health`. Push preferences:
`profiles.notification_prefs = {"<category>": false}` with categories from
`packages/shared/src/notifications.ts`.

Secrets (`supabase secrets set`, template in `functions/.env.example`): `EXPO_ACCESS_TOKEN`,
`DB_WEBHOOK_SECRET`, `SENTRY_DSN_FUNCTIONS` (reserved).

### Function tests

```sh
supabase start && supabase db reset
supabase functions serve --env-file supabase/functions/_tests/test.env   # optional: served.test.ts
deno test --config supabase/functions/deno.json --allow-all supabase/functions
```

Handlers run in-process against the local stack (real Postgres/Auth/PostgREST/Storage) with Expo
faked (`_tests/helpers.ts`). `served.test.ts` checks the real runtime and is skipped when
functions are not served. Always pass `--config supabase/functions/deno.json`.

## Deploy to a hosted project (staging runbook)

Never run `seed.sql` on a hosted project (test users with a known password). Export the DB password
as `SUPABASE_DB_PASSWORD` and the CLI token as `SUPABASE_ACCESS_TOKEN` first (values live in the
gitignored `.env.keys`).

```sh
REF=<project-ref>
supabase link --project-ref $REF
supabase db push --yes
# app_config defaults (the part of seed.sql that is safe), Vault secrets for call_edge_function()
supabase db query --linked "insert into public.app_config (key, value) values
  ('min_supported_version','\"0.1.0\"'), ('latest_version','\"0.1.0\"'), ('latest_apk_url','\"\"'),
  ('maintenance_banner','null'), ('show_all_reviews','false')
  on conflict (key) do update set value = excluded.value;
  select vault.create_secret('https://$REF.supabase.co/functions/v1','functions_base_url');
  select vault.create_secret('<DB_WEBHOOK_SECRET>','db_webhook_secret');
  select vault.create_secret('<CRON_SECRET>','cron_secret');"
# secrets: generate each with `openssl rand -hex 32`; same values as in Vault
supabase secrets set DB_WEBHOOK_SECRET=... CRON_SECRET=... [EXPO_ACCESS_TOKEN=...] --project-ref $REF
supabase functions deploy --project-ref $REF --use-api   # honours verify_jwt in config.toml
curl https://$REF.supabase.co/functions/v1/health        # {"ok":true}
supabase db lint --linked && supabase db advisors --linked
```

Auth settings (`config.toml` is local only): `PATCH https://api.supabase.com/v1/projects/$REF/config/auth`
with `uri_allow_list` `mantapa://**,exp+mantapa://**`, `security_update_password_require_reauthentication`
true, `password_min_length` 8, `mfa_totp_enroll_enabled`/`mfa_totp_verify_enabled` true,
`mailer_autoconfirm` false. `rate_limit_email_sent` and `password_hibp_enabled` are refused without custom
SMTP / the Pro plan.

**Site URL must be an `https://` URL** (staging: `https://<ref>.supabase.co`), not `mantapa://`: GoTrue
builds the TOTP QR issuer from its host, and enrollment fails ("Error generating QR Code") with a
custom-scheme Site URL. Deep links still work through the redirect allow-list.

Security checks against the hosted project (they create 50+ users; delete users, profiles,
`audit_log` and `rate_limits` rows afterwards):

```sh
export SUPABASE_URL=... SUPABASE_ANON_KEY=... SUPABASE_SERVICE_ROLE_KEY=...
export SUPABASE_JWT_SECRET=...   # legacy JWT secret: Management API GET /v1/projects/$REF/postgrest
SECURITY_REQUIRE_FUNCTIONS=1 deno run -A --config scripts/deno.json scripts/security-attack.ts
deno run -A --config scripts/deno.json scripts/concurrency-test.ts
```

App build against staging: `apps/mobile/.env.staging` (gitignored) with `EXPO_PUBLIC_SUPABASE_URL`,
`EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_APP_ENV=staging`.

### Production

Prod (`efgsidrxckhidulsqodv`) was deployed with the same runbook (own `PROD_DB_WEBHOOK_SECRET` /
`PROD_CRON_SECRET`; Site URL `https://efgsidrxckhidulsqodv.supabase.co` for now), and the attack and
concurrency scripts were run once and their fixtures deleted. `apps/mobile/.env.production` (gitignored)
holds the prod URL and anon key.

**The CLI is left linked to STAGING.** Before any prod command, link explicitly
(`supabase link --project-ref <prod-ref>`, with `SUPABASE_DB_PASSWORD` set to the prod password) and
re-link to staging afterwards. Check with `cat supabase/.temp/project-ref`.
