# Eventora: the whole project explained

This document is for the Eventora team (Prasad, Nihal, Sagar, Preetham) and for any developer joining later. You do not need to be an expert. Terms are explained the first time they appear, and there is a glossary at the end.

The product spec is `PRD.md` (it wins any argument). This file is a guided tour of what exists in the code today.

---

## 1. What Eventora is

### The problem

Booking a community hall in India is mostly phone calls, WhatsApp messages and paper registers. Customers cannot see which dates are free. Managers double-book by mistake. Advances are paid in ways nobody can prove later. Cancellations and refunds become arguments.

### The solution

Eventora is a mobile app (Android first) where:

- **Customers** find a hall, see a month calendar of free slots, pick one, review the exact price and pay the advance by UPI.
- **Hall managers** list their hall, set slots and prices, confirm payments and run their calendar.
- **Admins** (the Eventora team) verify halls before they go public and handle problems.

Eventora **never holds money**. The customer pays the advance straight to the manager's own UPI ID. The balance is paid at the hall. There is no commission in v1.

### Who uses it

| Role     | How they get it                  | Can do                                                                                 |
| -------- | -------------------------------- | -------------------------------------------------------------------------------------- |
| Customer | Everyone signs up as a customer  | Browse, book, pay the advance, cancel, review                                          |
| Manager  | A customer taps "List your hall" | Everything a customer can, plus run their own halls                                    |
| Admin    | Set by hand in the database      | Verify halls, moderate reviews, resolve payment problems, change app config. Needs 2FA |

### Current status

- The app is built and tested (see section 7).
- The database and Edge Functions are deployed to two Supabase projects, **staging** and **prod**, both in the Mumbai region.
- A test APK, **v0.2.0**, exists for testers. A git tag `v0.2.0` exists, and staging-pointed APKs sit in `dist-apk/`.
- It is **not on the Play Store**. Releases are APK files on GitHub Releases.
- Legal pages (Terms, Privacy) are hosted on a small GitHub Pages site. They are drafts that still need a lawyer.

---

## 2. How it works for each role

### 2.1 Customer: from search to confirmed booking

1. **Browse and search.** The Explore tab lists halls with a cover photo, area, capacity, "from ₹X", rating and "Next free" date. Filters: date (a month-style calendar picker), guests, budget, food, facilities, event type. Sort by relevance, price, capacity or nearest. "Nearest" uses the phone's location only in memory. Nothing about location is saved on the server.
2. **Hall page.** Photo gallery, price summary first, then availability, capacity, facilities, food, timings, rules, the cancellation tier table and reviews.
3. **Month calendar.** The signature screen. Each day shows small bars coloured by status: available, few left, held, pending, booked, closed. Status is never shown by colour alone.
4. **Pick a slot.** Either a fixed session (Morning, Evening, Full day) or an hourly range, depending on how the manager set the hall up. Only available slots can be tapped.
5. **Event details.** Event type, number of guests (checked against capacity), contact name and phone, notes.
6. **Review price.** An itemised list: rent, extras, tax, discount, total, **advance due now** and **balance**. The customer must tick that they read the cancellation policy. The numbers come from the database (`compute_quote`), not from the phone.
7. **Pay the advance.** For an instant-booking hall, tapping "Pay ₹X advance" creates a **hold**: the slot is reserved for 30 minutes by default while you pay. The pay screen shows:
   - a big "Pay ₹X via UPI" button (a `upi://pay` deep link that opens GPay, PhonePe, Paytm and so on),
   - the hall's **QR code** (for paying from another phone) with the **amount shown under the QR**,
   - copy buttons for the UPI ID, exact amount and booking code (put the code in the payment note).
8. **Submit proof.** The customer types the 12-digit **UTR** (the bank's unique transaction reference) and uploads a screenshot. The photo is compressed on the phone and goes to a private bucket. The booking becomes `payment_submitted`. The slot stays blocked and this status never expires, because the customer may really have paid.
9. **Manager confirms.** The manager finds the UTR and amount in their own bank app and taps Confirm. The booking becomes `confirmed`. The customer sees the update live (Realtime plus a 30-second poll) and gets a push notification. If the manager rejects, the slot is freed and the customer sees the reason. If the money did leave their account, they tap "I paid, report a problem" and admins step in.

**Approval-mode halls.** Some halls want to approve every request first. The customer taps "Send request" and the booking is `pending_approval` (the manager has 24 hours). After approval it becomes `awaiting_payment` and the customer has 12 hours (default) to pay and send proof. Then the flow continues as above.

**Zero-advance halls.** If the advance works out to ₹0, the booking always needs manager approval and becomes `confirmed` the moment it is approved. There is no payment step. The balance is paid at the hall.

**The balance.** Always paid at the hall. The customer gets reminders 3 and 1 days before the due date, and the manager taps "Mark balance received".

**Cancellation and refunds.**

- Each hall has refund tiers, for example 100% if cancelled 30+ days before, 50% if 7+ days, 0% after. The tiers are copied onto the booking when it is made, so later edits cannot change them.
- The cancel sheet shows the exact refund before the customer confirms. Refund = `floor(confirmed paid × tier %)`. A customer cancelling a paid booking gives a UPI ID to be refunded to.
- A manager cancelling always gives 100%, with a reason. The customer adds their refund UPI ID afterwards.
- A refund row is created as `due` with a 7-day deadline. The manager marks it **sent**, either by UPI (with the refund's own 12-digit UTR) or **cash** at the hall (no UTR). The customer then confirms "I received it" or "Not received". "Not received" opens a dispute for admins.
- A booking whose payment is still being verified cannot be cancelled.

**Reviews.** After a booking is completed, the customer can rate 1 to 5 stars. One review per booking, editable for 7 days. Ratings of **4 and 5** may appear publicly after basic moderation. Ratings of **1 to 3** are private and go only to the hall's management. The app says this before submitting and on the hall page (a disclosure line). Admins can set `show_all_reviews` later without a code change.

**Notifications.** An in-app inbox (always) plus push notifications (when allowed). They cover requests, payments, approvals, confirmation, cancellation, refunds, balance reminders, a reminder the day before the event (09:00 hall time) and feedback invites. Users can turn categories off in Profile.

**Other customer features.** Booking receipts as a PDF, "add to calendar", dark mode, language choice, in-app account deletion.

### 2.2 Manager

**"List your hall" wizard.** Seven short steps: the hall's basics, then **UPI payments**, then photos.

1. Basics (name, type, description, contact phone)
2. Location (address, plus a pasted Google Maps link or "use my current location")
3. Capacity and layouts
4. Facilities and food
5. Slots and pricing (sessions or hourly, weekday templates, buffers, lead time, advance, deposit, extras, tax, cancellation tiers, instant or approval)
6. UPI payments (UPI ID, payee name, QR image, and the timers)
7. Photos and rules (3 to 20 photos, resized on the phone)

The first save creates a draft, and drafts autosave 1.5 seconds after you stop typing. A hall cannot be submitted for review without UPI ID, payee name and QR. Live halls save only on "Save changes", and every change is audited.

**Manager PIN.** When a person switches into manager mode they must enter a 4 to 6 digit PIN, set on first use. It re-locks when they leave manager mode, or after 5 minutes in the background. Five wrong tries lock it for 60 seconds. It is a **device-side privacy lock only**: it stops someone holding an unlocked phone from opening manager tools. The PIN never reaches the server, and the real protection is still the database rules.

**Manager tabs.**

| Tab      | What it shows                                                                              |
| -------- | ------------------------------------------------------------------------------------------ |
| Today    | Today and next 7 days, payments to verify, refunds to send, walk-ins                       |
| Calendar | Month or week view. Long-press a day to **block** it (maintenance, holiday, private)       |
| Requests | Payments to verify first, then approval requests. Accept, or Reject with a required reason |
| Halls    | Own halls with status badges (Draft, In review, Active, Suspended) and edit sections       |
| Feedback | All 1 to 5 star ratings, monthly trend, a way to report abusive comments                   |

**Verifying a payment.** The screen shows amount, UTR and the screenshot (pinch to zoom). Every confirm screen reminds the manager to check the bank app, because screenshots can be faked.

**Walk-ins and no-shows.** A walk-in booking (customer standing at the counter) goes through the same overlap rules and is confirmed at once, with the advance recorded as none, cash or UPI. After the event the manager can mark a booking as a **no-show** or **issue** (an audited note).

### 2.3 Admin

Admins get an extra tab in manager mode. Because every admin action needs 2FA, the app first asks for the authenticator code if the session is not yet verified.

| Screen             | Purpose                                                                                      |
| ------------------ | -------------------------------------------------------------------------------------------- |
| Verification queue | Approve or reject halls. Checklist includes "UPI payee name matches the hall or its manager" |
| Reported reviews   | Hide a comment's text (the rating stays)                                                     |
| Payment issues     | Payments nobody verified in time, disputes, refunds overdue after 7 days                     |
| Users              | Search, disable accounts                                                                     |
| Audit log          | Who changed what, filterable                                                                 |
| App config         | `min_supported_version`, `latest_version`, APK link, maintenance banner, `show_all_reviews`  |

The **version gate** is a kill switch. If the installed app is older than `min_supported_version`, the user sees a blocking "update required" screen with the APK link. If it is older than `latest_version`, they see a dismissible banner.

---

## 3. Tech stack

| Piece                                        | What it does                                                                                      | Why chosen                                                            |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Expo (SDK 58), React Native 0.88, TypeScript | The app itself, one codebase                                                                      | Fast to build, works in VS Code, can reach iOS later                  |
| Hermes                                       | JavaScript engine in the app                                                                      | Fast start, small bundles                                             |
| Expo Router                                  | Screens from files in `app/`; deep links                                                          | File-based and typed routes                                           |
| NativeWind (Tailwind)                        | Styling with class names                                                                          | Small runtime, design tokens in one place                             |
| TanStack Query + MMKV                        | Server data cache, saved to the phone for offline reading                                         | Offline cache for halls, bookings and notifications (7 days)          |
| Zustand                                      | Small UI state (mode, theme, language, booking draft)                                             | Tiny, no boilerplate                                                  |
| react-hook-form + zod                        | Forms and validation, schemas shared with the server code                                         | One set of rules                                                      |
| date-fns + @date-fns/tz                      | Dates and hall-timezone display                                                                   | Small, no moment                                                      |
| i18next                                      | Translations: English, Kannada, Hindi                                                             | Languages from the questionnaire                                      |
| expo-image, FlashList                        | Cached images with blurhash placeholders; fast lists                                              | 60 fps lists on cheap phones                                          |
| Supabase Postgres                            | The database, where the rules live                                                                | Constraints, RLS and RPCs give real guarantees                        |
| Supabase Auth                                | Email and password, Google sign-in, TOTP 2FA                                                      | No SMS cost                                                           |
| Supabase Storage                             | Photos (public), payment proofs and QR (private)                                                  | Policies in SQL                                                       |
| Edge Functions (Deno)                        | Three small server programs: `push-dispatch`, `account-delete`, `health`                          | Only for things that need secrets                                     |
| pg_cron, pg_net, Vault                       | Scheduled jobs; database-to-function calls; stored secrets                                        | No separate server                                                    |
| Expo Push + FCM                              | Push notifications to Android                                                                     | Free, simple                                                          |
| Google sign-in                               | `@react-native-google-signin/google-signin`                                                       | Familiar login                                                        |
| Gmail SMTP                                   | Sign-up, reset and invite emails from mantapa.app@gmail.com as "Eventora" (set on staging + prod) | Free custom sender                                                    |
| GitHub Actions                               | CI, signed APK releases, keep-alive, nightly backups                                              | Free for this size                                                    |
| GitHub Pages                                 | Hosts the public Terms and Privacy pages                                                          | Free, stable `https://` URL                                           |
| Sentry                                       | Crash reporting, with personal data scrubbed                                                      | Installed but **optional and not configured** (empty DSN disables it) |

**Razorpay was removed.** The decision log (2026-10-18) says why: a payment gateway needs business KYC, activation and webhooks before a single real booking, charges fees on every payment and refund, and makes the platform hold other people's money. Direct UPI costs nothing, works with every bank app and keeps Eventora out of the money flow. The trade-off is that confirmation depends on the manager checking their bank app.

Not allowed without asking: any dependency outside PRD section 12.1. Banned for bloat: moment, full lodash, axios, map SDKs, UI mega-kits, Redux.

---

## 4. Architecture

### The picture

```
 ┌───────────────── Android phone: Eventora app ─────────────────┐
 │ Screens (Expo Router) · TanStack Query ⇄ encrypted MMKV cache │
 │ supabase-js · UPI deep link · push · Google sign-in           │
 └──────┬───────────────────┬─────────────────────┬──────────────┘
        │ HTTPS (reads, RPCs)│ HTTPS (functions)   │ Realtime
 ┌──────▼───────────────────▼─────────────────────▼──────────────┐
 │ SUPABASE (Mumbai)                                             │
 │ Auth · Storage · Postgres (tables, RLS, RPCs, cron)           │
 │ DB trigger ─pg_net─▶ Edge Functions (push-dispatch, ...)      │
 └──────┬───────────────────┬──────────────────────┬─────────────┘
        │                   │                      │
   Expo Push ─▶ FCM    Gmail SMTP (auth mails)   Google (sign-in)

 Money itself moves outside Eventora:
 customer's UPI app ──UPI──▶ manager's bank account
```

GitHub sits beside this: Actions build the APK, ping the servers and take backups.

### The golden rule

> **The app never decides money, availability or visibility. Postgres does.**

The phone can be modified by anyone. So the phone only asks. Prices, advance amounts, whether a slot is free, who may see a phone number, and every status change are decided by database functions. The app reads through RLS-protected selects and writes through RPCs.

### How double booking is impossible

Three layers, all in the database:

1. **Exclusion constraint** (`btree_gist`). Postgres itself refuses two blocking bookings with overlapping time ranges for the same hall. The range includes the cleanup buffer after the event.
2. **Advisory lock per hall.** `create_booking`, `create_walk_in_booking`, `create_block` and `cancel_booking` take a lock on the hall first, so racing requests line up one by one.
3. **Lazy expiry.** Before inserting, the function expires stale holds for that hall. An abandoned hold never blocks a real customer even if the cron job is late.

`scripts/concurrency-test.ts` fires 50 bookings for the same slot in parallel. Exactly 1 wins and 49 get `SLOT_TAKEN`. CI runs this on every change.

### Money and time

- **All money is integer paise** (₹1 = 100 paise). No decimals, no floating point. The advance is rounded by documented rules and refunds use `floor`.
- All times are `timestamptz` (a point in time, timezone-safe). They are shown in the **hall's timezone**. Slot rules are written as hall wall-clock times and converted in SQL.
- A payment's amount comes from the booking's **price snapshot**. No RPC accepts an amount from the client.

### Booking state machine

```mermaid
stateDiagram-v2
    [*] --> held: create_booking (instant hall)
    [*] --> pending_approval: create_booking (approval or zero advance)
    held --> payment_submitted: customer sends UTR + screenshot
    held --> expired: hold time ran out
    pending_approval --> awaiting_payment: manager approves
    pending_approval --> confirmed: approve with zero advance
    pending_approval --> rejected: manager rejects
    pending_approval --> expired: 24 h passed
    awaiting_payment --> payment_submitted: proof sent
    awaiting_payment --> expired: payment window closed
    payment_submitted --> confirmed: manager confirms
    payment_submitted --> rejected: manager rejects (slot freed)
    confirmed --> completed: event is over
    confirmed --> cancelled: cancel (refund may be due)
```

The nine statuses are `held`, `pending_approval`, `awaiting_payment`, `payment_submitted`, `confirmed`, `completed`, `cancelled`, `expired`, `rejected`. The first five **block the calendar**. Every change writes a row to `booking_events` (from, to, who, why, when).

Scheduled jobs (pg_cron): expire stale holds every minute, payment reminders and completion every 15 minutes, daily reminders at 09:00 IST, and nightly clean-up of old rows. Reminders never cancel anything. They only nudge the manager and alert admins.

---

## 5. Repository map

```
HALL/
├── apps/mobile/            The Expo app
│   ├── app/                Screens = routes (Expo Router)
│   │   ├── (auth)/         welcome, sign-in, sign-up, forgot, mfa, verify-email
│   │   ├── (customer)/     tabs: explore, bookings, inbox, profile
│   │   ├── (manager)/      tabs: today, calendar, requests, halls, feedback, admin
│   │   ├── (admin)/        verify, reports, payments, users, audit, config
│   │   ├── hall/[id]/      hall page and the booking steps (slot, details, review)
│   │   ├── booking/[id]/   booking detail, pay, review
│   │   ├── manage/         hall wizard, hall edit, manager booking detail, walk-in
│   │   └── account/ legal/ reset-password.tsx
│   ├── src/
│   │   ├── features/       one folder per feature (api, hooks, tests)
│   │   ├── components/     ui/ (buttons, inputs...), domain/ (hall card, availability month...), brand/
│   │   ├── lib/            supabase client, query cache, storage, errors, formatting
│   │   ├── stores/         Zustand: auth, mode, theme, language, booking-draft
│   │   ├── theme/          tokens.ts (colours, radius, type)
│   │   └── i18n/           en.json, kn.json, hi.json
│   ├── app.config.ts       Native build config
│   └── plugins/            Small Expo config plugin (ABI splits)
├── packages/shared/src/    Code used by both the app and Edge Functions:
│                           errors.ts, money.ts, dates.ts, upi.ts, schemas.ts,
│                           statuses.ts, notifications.ts, semver.ts, db.types.ts
├── supabase/
│   ├── migrations/         12 SQL files, append-only
│   ├── functions/          push-dispatch, account-delete, health, _shared, _tests
│   ├── tests/              pgTAP SQL tests (12 files)
│   ├── seed.sql            Local test data (never run on a hosted project)
│   └── config.toml         Local stack config
├── scripts/                security-attack.ts, concurrency-test.ts, seed-photos.ts
├── e2e/                    Maestro flows (maestro/), setup SQL, run/reset scripts
├── docs/                   release.md, security.md, runbooks/, legal/
├── .github/                workflows (ci, release-android, backup, keepalive), scripts, dependabot
├── PRD.md                  The spec and decision log
└── README.md               Setup and daily commands
```

**Where to start reading**

| To understand             | Read                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------- |
| The whole spec            | `PRD.md` (decision log first)                                                                     |
| Booking and payment rules | `supabase/migrations/*_functions.sql`, `supabase/README.md`                                       |
| Who may do what           | `*_rls_grants.sql`, `docs/security.md`                                                            |
| Error codes               | `packages/shared/src/errors.ts` (defined once), mapped to copy in `apps/mobile/src/lib/errors.ts` |
| The booking screens       | `app/hall/[id]/book/*`, `src/features/booking/`                                                   |
| The pay screen            | `app/booking/[id]/pay.tsx`, `src/features/payments/`                                              |
| The manager PIN           | `src/features/manager-lock/`                                                                      |
| Colours                   | `src/theme/tokens.ts`                                                                             |

Rule to remember: never write a hex colour in a screen. Use tokens. Never decide a rule in the app that the database should decide.

Identifier note: after two renames (Mantapa, then Event Ease, then Eventora) some internal names are kept on purpose. The Android package is `com.mantapa.app`, the URL scheme is `mantapa://`, the npm workspaces are `@mantapa/*` and the Expo slug is `event-ease` (changing it would break push). Users only ever see "Eventora". New booking codes start with `EVE-`; old `MNT-` codes still work.

---

## 6. Security and privacy

Assume the attacker owns a phone, has the APK, and calls every API directly. So nothing is protected by the app hiding a button. Full detail: `docs/security.md`.

| Control                      | In plain words                                                                                                                                                                                                                   |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **RLS** (row-level security) | Every table has it. Postgres checks each row against the caller before returning or changing it.                                                                                                                                 |
| Explicit grants              | Clients start with no privileges. Each table, column and function is granted by name. Private columns (UPI fields, admin note, customer phone) are not granted at all.                                                           |
| **Security-definer RPCs**    | A server function that runs with owner powers so it can do a controlled thing (confirm a payment) that the caller could not do by hand. Each pins `set search_path = ''` and uses fully qualified names so nobody can hijack it. |
| Admin 2FA                    | Admin powers need an `aal2` session (password plus authenticator code). A phished password gets `MFA_REQUIRED`.                                                                                                                  |
| Step-up for UPI changes      | Changing a live hall's UPI ID, payee name or QR needs a fresh sign-in within 5 minutes and 2FA if enrolled. It also alerts the manager and admins. This stops a phished manager redirecting payments.                            |
| Secure password change       | The current password is required to change it. Reset links use PKCE so a crafted link cannot sign a victim into an attacker's account.                                                                                           |
| Manager PIN                  | A device lock only (see 2.2). Not a server control.                                                                                                                                                                              |
| Disabled accounts            | Refused on every request, not just when the token expires.                                                                                                                                                                       |
| Signed URLs                  | Proof screenshots and QR images live in private buckets and are shown through 5-minute signed links. They are never saved on the phone.                                                                                          |
| What the APK contains        | Only the Supabase URL and the anon key, both public by design. CI scans the built bundle and fails on service-role keys or Edge Function secret names. Secrets live only as Edge Function secrets.                               |
| App hardening                | Encrypted local cache, cache cleared on sign-out, `allowBackup=false`, no cleartext HTTP in release, no microphone or overlay permissions, Sentry scrubs names, emails, phones, UPI IDs and UTRs.                                |
| One UTR, one movement        | A UTR can back one payment or refund ever, checked under a lock.                                                                                                                                                                 |
| Slot squatting limit         | Max 5 live requests per user, including payments awaiting verification.                                                                                                                                                          |

**The attack suite.** `scripts/security-attack.ts` runs real attacks over HTTP and WebSocket against the local stack as anonymous users, another customer, a rival manager, a phished admin, a disabled user and more. `docs/security.md` says "~400"; the team's last count was **429 attacks**. I did not re-run it for this document. Non-zero exit means a breach. A separate pgTAP file, `security.test.sql`, fails on any drift in grants, policies or function permissions, so adding an RPC without updating the allow-list breaks CI. An audit on 2026-10-19 found and fixed 14 issues (for example anonymous reads of draft halls, and disabled users keeping access).

**Privacy (India DPDP Act aligned).** Minimal data: name, email, phone, optional avatar. No location stored on the server. Managers see a customer's phone only for confirmed or completed bookings. Private 1-3 star reviews never reach customers or other managers. In-app account deletion removes personal data. Financial records are kept for the legal period. A grievance email is shown in Help.

**Residual risks (cannot be fixed in code).**

- **Fake screenshots and UTRs.** The database cannot see a bank account. The mitigation is process: the manager must find the UTR and amount in their own bank app, and every confirm screen says so.
- A phished manager account can act as that manager, softened by step-up, alarms, audit log and suspension.
- A stolen admin 2FA device means full admin power. Keep admins few.
- Tampered APKs: harmless to the server, but users should only install from the official Releases page.

---

## 7. Testing and quality

| Layer          | Tool                          | Where                        | Result when I ran it (2026-10-31)                                                                                                      |
| -------------- | ----------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Database       | pgTAP (SQL assertions)        | `supabase/tests/*.test.sql`  | **525 tests, 12 files, PASS** on the local stack                                                                                       |
| Edge Functions | Deno test                     | `supabase/functions/_tests/` | **10 passed, 0 failed, 3 skipped** (the "served" tests skip when functions are not being served)                                       |
| App            | Jest (jest-expo)              | `apps/mobile`                | **273 tests in 37 suites, passed**                                                                                                     |
| Shared package | Vitest                        | `packages/shared`            | **67 tests in 7 files, passed**                                                                                                        |
| Security       | `scripts/security-attack.ts`  | local stack                  | Not re-run. Team count 429, docs say ~400                                                                                              |
| Concurrency    | `scripts/concurrency-test.ts` | local stack                  | Not re-run. 50 parallel bookings, 1 winner                                                                                             |
| End to end     | Maestro flows                 | `e2e/maestro/`               | Not re-run (needs an emulator). 7 flows: `browse`, `book_instant`, `book_approval`, `cancel`, `review`, `manager_edit`, `version_gate` |

Tests also cover money paths (prices, refunds, rounding), dates and time zones, the colour contrast of every text pair (4.5:1 minimum), translation key parity, and that the generated legal text is not stale.

**CI** (`.github/workflows/ci.yml`, on every push to `main` and every PR) has three jobs:

1. **App:** lint, typecheck, tests, then a bundle scan for secrets.
2. **Database:** reset, pgTAP, `supabase db lint`, security advisors.
3. **Functions:** Deno lint, format and type check, function tests, the full attack suite and the 50-way booking race.

---

## 8. Environments and deployment

| Environment | What                                                                         | How the app points at it                                             |
| ----------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Local       | Docker Supabase (`supabase start`), seeded test data                         | `apps/mobile/.env` (Android emulator uses `http://10.0.2.2:54321`)   |
| Staging     | Hosted Supabase project `eventora-staging`, Mumbai                           | `apps/mobile/.env.staging`                                           |
| Production  | Hosted Supabase project `eventora-prod` (ref `efgsidrxckhidulsqodv`), Mumbai | `apps/mobile/.env.production`, and GitHub secrets for release builds |

All three env files are gitignored. They hold only the public URL and anon key (plus the Google client id and optional Sentry DSN). The staging project ref is in your local `supabase/.temp/project-ref`.

**Deploying the backend** (full runbook in `supabase/README.md`):

1. `supabase link --project-ref <ref>`
2. `supabase db push --yes` applies migrations. Never run `seed.sql` on a hosted project.
3. Set `app_config` defaults and Vault secrets, then `supabase secrets set ...`.
4. `supabase functions deploy --project-ref <ref> --use-api`
5. Check `curl https://<ref>.supabase.co/functions/v1/health` returns `{"ok":true}`.

Careful: the CLI is left linked to **staging**. Before any prod command, link to prod explicitly and re-link afterwards.

**Releasing the app** (`docs/release.md`):

1. Make sure `main` is green.
2. `git tag vX.Y.Z && git push origin vX.Y.Z`
3. GitHub Actions (`release-android.yml`) builds, signs with the upload keystore from GitHub Secrets, checks the arm64 APK is 25 MB or less, and publishes a GitHub Release with the arm64 APK, a universal APK, `SHA256SUMS` and a changelog. It then updates the prod `latest_version` and `latest_apk_url`.
4. Smoke test on a real phone.

Sideloaded APKs cannot be downgraded. To roll back, tag a new patch release from the last good commit, and use `min_supported_version` as the emergency kill switch.

**Other automation.**

- `keepalive.yml` pings the `health` function on staging and prod every 2 days so the free tier does not pause them.
- `backup.yml` runs nightly (02:00 IST): an encrypted `pg_dump` plus an encrypted archive of the private payment buckets, kept 14 days as an artifact. Encryption uses `age`; the private key is held offline and never in GitHub. Restore drill monthly (`docs/runbooks/restore-backup.md`).
- Dependabot bumps npm and Actions weekly.

**OTA updates** (over-the-air JavaScript fixes without a new APK) are **not wired**. `expo-updates` is installed and `runtimeVersion` is set, but there is no updates URL or channel yet. Native changes always need a new APK.

Version note: `app.config.ts` still says `version: '0.1.0'`. The Gradle build takes the version from the git tag, but `runtimeVersion` reads `app.config.ts`, so keep them equal when OTA is turned on (`docs/release.md`).

---

## 9. Day-to-day commands

All of these exist in `package.json` or `README.md`. Run from the repo root unless noted.

**Run locally**

```bash
pnpm install
cp apps/mobile/.env.example apps/mobile/.env   # fill in public values
supabase start                                 # local Postgres, Auth, Storage
supabase db reset                              # migrations + seed
pnpm --filter @mantapa/mobile android          # build dev client on the emulator, start Metro
pnpm --filter @mantapa/mobile start            # Metro only, once the dev client is installed
```

Seed logins (local only): `customer@`, `manager@`, `admin@mantapa.test`. The password is in `supabase/README.md`.

**Checks and tests**

```bash
pnpm lint
pnpm typecheck
pnpm test                       # app (Jest) and shared (Vitest)
pnpm format
supabase test db                # pgTAP
supabase db lint
deno test --config supabase/functions/deno.json --allow-all supabase/functions
deno run -A scripts/security-attack.ts
deno run -A scripts/concurrency-test.ts
e2e/run.sh                      # Maestro flows (needs emulator and dev client)
pnpm db:types                   # regenerate packages/shared/src/db.types.ts
pnpm --filter @mantapa/mobile gen:legal   # after editing docs/legal/*.md
```

**Build an APK:** tag a release (section 8). There is no local release script. Local debug builds come from `pnpm --filter @mantapa/mobile android`.

**Deploy:** `supabase db push --yes` and `supabase functions deploy --project-ref <ref> --use-api` (see section 8).

---

## 10. Design system

Calm, quiet, professional. Colours are sampled from the Eventora logo and live in `apps/mobile/src/theme/tokens.ts` (mirrored in `tailwind.config.js`; a test keeps them in sync).

| Token                      | Light                    | Dark             | Use                                       |
| -------------------------- | ------------------------ | ---------------- | ----------------------------------------- |
| `bg`                       | `#F6F7FD`                | `#0B1030`        | Background                                |
| `surface`                  | `#FFFFFF`                | `#131A40`        | Cards, sheets                             |
| `ink`                      | `#0A1650` (navy)         | `#E8EBFA`        | Main text                                 |
| `ink-muted`                | `#515985`                | `#A3AAD0`        | Secondary text                            |
| `accent`                   | `#3238C8` (royal indigo) | `#97A3FF`        | Buttons, selection                        |
| `highlight`                | `#F58A0B` (orange)       | `#FFA040`        | Small accents and badges only, never text |
| `info` / `warn` / `danger` | teal / amber / red       | lighter versions | Pending / held / errors                   |
| `booked`                   | `#9AA0BC`                | `#46507F`        | Booked slots                              |

There is no green. The blue-to-violet gradient appears only in the logo, never on buttons.

- **Font:** Figtree, two weights only (Regular 400, SemiBold 600), to keep the APK small.
- **Shape:** radius by hierarchy (sheets 24, cards 16, inputs 12, badges 8). 4-point spacing grid, 16 dp gutters.
- **Accessibility:** every touchable has a label and role, touch targets are at least 48 dp, text pairs meet 4.5:1 contrast (tested), status is never colour alone (icon plus label), text scales up to 1.3x, motion respects "Reduce motion".
- **Copy:** plain active verbs ("Pay ₹7,950 advance"), Indian money grouping (`₹1,23,450`), dates like "Sat, 14 Nov 2026", sentence case.
- **Languages:** English, Kannada (`kn`) and Hindi (`hi`). Chosen on Welcome or in Profile, defaulting to the device language. A test checks that all three files have the same keys.

---

## 11. Known limits and next steps

- **Notification language is not per user yet.** Push and inbox text is generated by the database, so it is not translated per recipient. Planned: a per-user language.
- **Kannada and Hindi translations need a native-speaker check** before wide release.
- **Supabase Pro** is needed once real payments flow: free-tier projects have no platform backups (our nightly job is the only copy), can pause, and leaked-password protection requires Pro.
- **Real-phone performance check** is still pending: APK size (25 MB), cold start (under 2 s) and 60 fps lists on a roughly ₹10k phone.
- **Lawyer review** of the Terms and Privacy drafts, plus GST wording. Placeholders in the legal text must be filled.
- **Hosted auth settings** differ from local `config.toml`. The pre-launch checklist in `docs/security.md` (secure password change, custom SMTP with SPF/DKIM, network restrictions, a rehearsed restore) should be ticked before launch.
- **Sentry** is not configured (no DSN), so crashes are not reported yet.
- **OTA updates** are not wired (section 8).
- **Play Store** release comes later, with Play App Signing. Until then Play Protect warns on sideloading, which is expected.
- **Google sign-in nonce:** fine on Android today. If iOS is added, the app must send a nonce (see `docs/security.md`).

---

## 12. Glossary

| Term                     | Meaning                                                                                  |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| **APK**                  | Android app file you install directly, without the Play Store                            |
| **Advisory lock**        | A Postgres lock you name yourself; used to make bookings for one hall go one at a time   |
| **aal1 / aal2**          | Auth assurance level. aal1 is password only; aal2 adds the authenticator code            |
| **Anon key**             | Supabase's public key for the app. Safe to ship because RLS limits what it can do        |
| **Audit log**            | Permanent record of important changes                                                    |
| **Deep link**            | A link that opens another app, like `upi://pay?...`                                      |
| **DPDP Act**             | India's Digital Personal Data Protection Act 2023                                        |
| **Edge Function**        | A small server program on Supabase (Deno/TypeScript)                                     |
| **Exclusion constraint** | A Postgres rule that rejects overlapping rows; our double-booking guard                  |
| **FCM**                  | Firebase Cloud Messaging, Google's push delivery for Android                             |
| **Hermes**               | The JavaScript engine used by the app                                                    |
| **Hold**                 | A temporary reservation while the customer pays                                          |
| **Idempotency key**      | An id that makes a retried request count once                                            |
| **JWT**                  | The signed token proving who the caller is                                               |
| **Maestro**              | The tool that taps through the real app for end-to-end tests                             |
| **Migration**            | A SQL file that changes the database. Append-only: never edit old ones                   |
| **MMKV**                 | A fast key-value store on the phone, used for the encrypted cache                        |
| **OTA**                  | Over-the-air update: new JavaScript without reinstalling the APK                         |
| **paise**                | 1/100 of a rupee; all money is stored as whole paise                                     |
| **pg_cron / pg_net**     | Postgres extensions for scheduled jobs and outgoing HTTP calls                           |
| **pgTAP**                | A way to write database tests in SQL                                                     |
| **PKCE**                 | A login-flow protection so a link works only on the phone that asked for it              |
| **PostgREST**            | The layer that turns Postgres tables and functions into an HTTP API                      |
| **Realtime**             | Supabase's live updates over a WebSocket                                                 |
| **RLS**                  | Row-level security: per-row access rules inside Postgres                                 |
| **RPC**                  | Remote procedure call: the app calls a named database function, such as `create_booking` |
| **Security definer**     | A function that runs with its owner's rights, not the caller's                           |
| **Service-role key**     | Supabase's all-powerful secret key. Never in the app                                     |
| **Signed URL**           | A temporary link to a private file                                                       |
| **TOTP**                 | Time-based one-time password from an authenticator app (2FA)                             |
| **UPI / VPA**            | India's instant payment system; a VPA is the `name@bank` address                         |
| **UTR**                  | The 12-digit unique reference of a UPI transaction                                       |
| **Vault**                | Supabase's encrypted store for secrets used inside the database                          |
| **Version gate**         | The app-config switch that forces or suggests updating                                   |
