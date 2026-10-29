# Eventora

Mobile-first app to find and book community halls (the advance is paid by UPI straight to the
hall manager), and for hall managers to run their
calendar. Expo (React Native) app on a Supabase backend; money, availability and access rules live
in Postgres. Spec: [`PRD.md`](PRD.md).

## Layout

```
apps/mobile/       Expo app (Expo Router, NativeWind)
packages/shared/   error codes, money/date utils, zod schemas, DB types (app + Edge Functions)
supabase/          migrations, pgTAP tests, seed, Edge Functions
```

## Prerequisites

Node.js (LTS or newer), pnpm, JDK 17, Android SDK + an emulator, Docker (local Supabase),
Supabase CLI, Deno. See PRD §15.1. Set `JAVA_HOME` and `ANDROID_HOME`, and put
`$ANDROID_HOME/platform-tools` and `$ANDROID_HOME/emulator` on `PATH`.

## Setup

```bash
pnpm install
cp apps/mobile/.env.example apps/mobile/.env   # fill in values (never commit .env)
supabase start                                 # local Postgres/Auth/Storage in Docker
supabase db reset                              # apply migrations + seed
deno run -A scripts/seed-photos.ts             # optional: placeholder hall photos (needs ImageMagick `magick`)
pnpm db:types                                  # regenerate packages/shared/src/db.types.ts
```

`seed-photos.ts` generates 12 calm abstract placeholders (about 200 KB full, 30 KB thumb WebP, with
blurhash) into `scripts/.seed-photos/` (gitignored, regenerated on every run), uploads them to the
local `hall-photos` bucket and fills in the `hall_photos` rows from `supabase/seed.sql`. Re-run it
after every `supabase db reset` (a reset empties the storage metadata). Local stack only.

`supabase start` prints the local API URL and anon key for `apps/mobile/.env`.

### Env files

`apps/mobile/.env` (from `.env.example`): `EXPO_PUBLIC_SUPABASE_URL`,
`EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_SENTRY_DSN`,
`EXPO_PUBLIC_APP_ENV`. The app only ever holds public values (Supabase URL + anon key); all
secrets are Edge Function secrets (PRD §11). Sentry events are scrubbed before sending
(`src/lib/sentry-scrub.ts`: no names, emails, phones, UPI IDs, UTRs or request bodies).

App behaviour that depends on config:

- "Continue with Google" is hidden until `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is set (and the
  Google provider is enabled in Supabase Auth).
- Password-reset and sign-up emails link back to `mantapa://reset-password` / `mantapa://sign-in`.
  Local `supabase/config.toml` already allows `mantapa://**` and `exp+mantapa://**` (dev client)
  in `additional_redirect_urls`. A hosted project needs the same two entries under Auth > URL
  Configuration > Redirect URLs, or the links fall back to `site_url`.
- Push tokens register only with an EAS project id (`extra.eas.projectId`) and
  `google-services.json`; without them the in-app inbox still works and push is skipped.
- Terms, Privacy and the grievance email are placeholders marked TODO (`src/i18n/en.json`
  `legal.*`, `app/account/help.tsx`).

## Payments: direct UPI (PRD §6)

- Customer: Review & pay creates the hold (30 min by default) and opens
  `app/booking/[id]/pay.tsx`: "Pay ₹X via UPI" (`upi://pay` deep link built by
  `packages/shared/src/upi.ts`), the hall's QR (5-minute signed URL), copy buttons for UPI ID,
  amount and booking code, then the 12-digit UTR + a screenshot (compressed on the device,
  private bucket). The screen then waits for the hall (Realtime + 30 s polling). Booking detail
  shows payments, refunds (add refund UPI ID, "I received it" / "Not received") and "I paid,
  report a problem" after a rejection.
- Manager: wizard step "UPI payments" (UPI ID, payee name, QR upload, payment timers). Requests
  and Today list payments to verify (amount, UTR, screenshot with pinch zoom, Confirm / Reject;
  every confirm says to check the bank app) and refunds to send ("Mark refund sent" with the
  refund UTR, overdue after 7 days). Walk-in bookings: `app/manage/walk-in.tsx`; no-show /
  issue marks on the booking detail.
- Admin: Payment issues (`app/(admin)/payments.tsx`): payments not verified in time, disputes,
  overdue refunds. Hall verification shows the UPI details with a "payee name matches" check.

## Manager and admin (app)

- **List your hall** (`app/manage/hall/new/[step].tsx`): seven steps, each a react-hook-form + zod
  form (`src/features/manage/schemas.ts`). The first save creates a `draft` hall row; drafts then
  autosave 1.5 s after the last valid change. Live halls save only on "Save changes" (every hall
  change is audited). Sections are edited with the same forms at
  `app/manage/hall/[id]/edit/[section].tsx`; `app/manage/hall/[id]` shows status, the admin note
  and the submit checklist.
- **Location**: paste a Google Maps link (full or `maps.app.goo.gl` short link, resolved with one
  GET) or tap "Use my current location" (`expo-location`, foreground only, asked on tap). Only the
  hall's own lat/lng is saved. Explore's "Nearest" sort uses the device position in memory only;
  searches with a position are never written to the offline cache.
- **Photos**: 3–20, resized on device to 1600 px WebP (≤ 300 KB) plus a 480 px thumb (≤ 40 KB),
  uploaded to `hall-photos/halls/{hall_id}/{uuid}.webp` / `{uuid}_thumb.webp`. A blurhash is made
  from the thumb with `expo-image` (Android and iOS); if that fails the photo has no placeholder.
- **Manager tabs**: Today (payments to verify, refunds to send, walk-ins), Calendar (month/week;
  long-press a day to block it), Requests (payments to verify, then requests; decline needs a
  reason), Halls, Feedback (all 1–5★ ratings, monthly trend, report a comment). Booking
  detail: `app/manage/booking/[id].tsx` (phone only for confirmed/completed bookings).
- **Admin** (extra tab for `is_admin`): asks for the TOTP code first when the session is aal1, since
  every admin RPC and admin read needs aal2. Screens live in `app/(admin)/`.

## Daily commands

```bash
# app on the Android emulator (dev build; needed for MMKV, Google sign-in)
emulator -avd mantapa_api36 &
pnpm --filter @mantapa/mobile android   # prebuild + build + install dev client, starts Metro
pnpm --filter @mantapa/mobile start     # Metro only, once the dev client is installed

# checks (same as CI)
pnpm lint
pnpm typecheck
pnpm test
pnpm format

# database
supabase start
supabase db reset
supabase test db                 # includes tests/security.test.sql (ACL + RLS sweep)
supabase db lint
supabase db advisors --local --type security
supabase stop

# security (docs/security.md): real attacks against the local stack, non-zero exit on any breach
supabase functions serve --env-file supabase/functions/_tests/test.env &   # include Edge Functions
deno run -A scripts/security-attack.ts        # VERBOSE=1 lists every attack
deno run -A scripts/concurrency-test.ts       # 50 racing bookings -> exactly 1 winner
# hosted project: config.toml is local only. Turn on Auth > Providers > Email > "Secure password
# change" there too, and work through the pre-launch checklist in docs/security.md.

# edge functions (supabase/functions; --config keeps Deno off the root package.json)
cp supabase/functions/.env.example supabase/functions/.env   # fill in test keys, never commit
supabase functions serve --env-file supabase/functions/.env
deno lint --config supabase/functions/deno.json supabase/functions
deno test --config supabase/functions/deno.json --allow-all supabase/functions   # needs supabase start
```

## Run E2E locally

Maestro flows in `e2e/maestro/` drive the real app on the emulator against local Supabase:
`browse`, `book_instant`, `book_approval`, `cancel`, `review`, `manager_edit`, `version_gate`.
Shared steps live in `e2e/maestro/_sub/`. Seed users: `customer@`, `manager@mantapa.test` (password
`Password123!`).

```bash
# once: Maestro (https://maestro.mobile.dev) on PATH, JDK 17, Android SDK, Docker
supabase start
# apps/mobile/.env: EXPO_PUBLIC_SUPABASE_URL=http://10.0.2.2:54321 (the emulator's alias for the host)
# and EXPO_PUBLIC_SUPABASE_ANON_KEY from `supabase status -o env` (.env is gitignored)
emulator -avd mantapa_api36 -no-window -no-audio -gpu swiftshader_indirect &
cd apps/mobile && npx expo prebuild --platform android --clean
cd android && ./gradlew assembleDebug -PreactNativeArchitectures=x86_64 && cd ..   # debug build allows cleartext http
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb reverse tcp:8081 tcp:8081 && npx expo start --dev-client &   # Metro; flows open the dev client on it

e2e/run.sh                 # all flows; each starts from a fresh DB (e2e/reset.sh, ~2 s)
e2e/run.sh cancel review   # chosen flows
```

`e2e/run.sh` resets the database to `supabase/seed.sql`, puts a test screenshot in the emulator
gallery (`e2e/prepare.sh`), applies `e2e/setup/<flow>.sql` when present (for example
`version_gate.sql` raises `min_supported_version` to 9.0.0), runs the flow, and resets again at the end.
Flows use accessibility labels and `testID`s (`input-<field>` on form inputs), never coordinates, except
the first thumbnail in the system photo picker.

## Legal copy

The in-app Terms and Privacy screens render `docs/legal/terms-of-use.md` and `privacy-policy.md`
(the draft HTML comment is stripped; `[PLACEHOLDERS]` stay visible until you fill them in). After
editing either file run `pnpm --filter @mantapa/mobile gen:legal` and commit
`apps/mobile/src/features/legal/content.generated.ts`; a jest test fails if it is stale.

## Release

Tag `vX.Y.Z` on `main`: `.github/workflows/release-android.yml` builds and signs the APKs, publishes
the GitHub Release and updates the prod version gate. One-time setup, secrets, rollback and
runbooks: [docs/release.md](docs/release.md) and [docs/runbooks/](docs/runbooks/). Nightly
encrypted backups of the database and the private Storage buckets (`backup.yml`) and a 2-day Supabase keep-alive (`keepalive.yml`) run on a schedule.

## Installing the APK (testers)

Releases are APKs on GitHub Releases. Enable "Install unknown apps" for your browser; Play
Protect may warn for sideloaded apps, which is expected until the Play Store release.

Legal site (Privacy/Terms): https://prathvi9607.github.io/event-ease-site/ (repo PRATHVI9607/event-ease-site; regenerate with `./build.sh ../HALL` there).
