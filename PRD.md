# PRD — Community Hall Booking & Management (codename **Eventora**, formerly Event Ease)

> Mobile-first, production-grade hall booking marketplace for India.
> Stack: **Expo (React Native, TypeScript) · Supabase (Postgres + Auth + Edge Functions + Storage) · UPI paid directly to the hall**.
> Distribution v1: **signed APK on GitHub Releases** (Play Store later).
> Source specs: *Community Hall Booking & Management — App Builder Guide* and *Written Build Instructions* (both PDFs). Every requirement in them is covered here; where this PRD goes further, it says so.

---

## Decision log

- **2026-10-18 — Razorpay replaced by direct UPI payments to the hall manager.** The customer pays only the advance by UPI to the manager's own UPI ID (deep link or QR), then submits the 12-digit UTR and a screenshot; the manager matches the UTR in their bank app and confirms or rejects. The balance is always paid at the hall. Why: a payment gateway needs business KYC, Route activation and webhooks before a single real booking, charges fees on every payment and refund, and makes the platform hold other people's money. Direct UPI costs nothing, works with every Indian bank app today and keeps Eventora out of the money flow (no commission in v1). Trade-off: confirmation depends on the manager checking their bank app (screenshots can be faked), so the database enforces unique UTRs, windows, reminders, admin escalation and disputes instead of signature checks. Earlier PRD text that described Razorpay checkout, webhooks, Route payouts and reconciliation is superseded by §6.
- **2026-10-19 — Refunds may also be paid in cash at the hall.** The manager marks a refund sent by UPI (with the 12-digit refund UTR) or in cash (no UTR). Either way the customer still confirms "received" or "not received"; "not received" opens a dispute for admins, exactly as for UPI. Why: many refunds are settled at the counter. Security hardening (docs/security.md) landed the same day.
- **2026-10-22 — Renamed Mantapa → Event Ease.** User-visible name, copy, legal docs and release titles changed. Internal identifiers kept: Android package `com.mantapa.app`, URL scheme `mantapa://`, npm workspace names `@mantapa/*`, MMKV id, Supabase project refs. New booking codes use the `EVE-` prefix (migration `20261022000001`); existing `MNT-` codes stay valid.
- **2026-10-29 — Renamed Event Ease → Eventora.** User-visible name, copy, legal docs, notifications (migration `20261029000001`) and release APK names (`eventora-$TAG-*.apk`) changed. Kept: Expo slug `event-ease` (linked to the EAS project; changing it breaks push), package `com.mantapa.app`, scheme `mantapa://`, `@mantapa/*`, `EVE-` booking prefix. Supabase projects renamed to eventora-staging / eventora-prod.

---

## Table of contents

0. TL;DR and locked decisions
1. Product summary, goals, non-goals
2. Idea v1, its flaws, and the fixed v2
3. Roles and permissions
4. Screens and flows
5. Booking engine (slots, availability, holds, state machine)
6. Payments (direct UPI)
7. Reviews and rating visibility
8. Notifications
9. System architecture
10. Database schema, RLS, functions, cron
11. Edge Functions (API contracts)
12. Mobile app architecture and performance budget
13. Design system (Eventora brand)
14. Security, privacy, compliance
15. Environment setup: downloads, accounts, VS Code, env vars
16. Repository structure and conventions
17. Build plan (phases, tasks, exit criteria)
18. Testing strategy and test matrix
19. CI/CD and releasing to GitHub Releases
20. Operations: monitoring, backups, free-tier survival
21. Acceptance checklist (definition of done)
22. Skills to learn and how to use Claude Code on this project
23. Roadmap after v1
24. Open risks and decisions to revisit

---

## 0. TL;DR and locked decisions

| Area | Decision | Why |
|---|---|---|
| Purpose | Real launch, APK via GitHub Releases | Production rigor without Play Store review for now |
| Mobile | Expo SDK (latest stable, 56+), React Native New Architecture, Hermes, Expo Router, TypeScript strict | Best UI quality per hour of work, VS Code friendly, one codebase for Android, iOS and later web |
| Styling | NativeWind (Tailwind for RN) + own component kit (copy-in, shadcn-style) | Tailwind IntelliSense in VS Code, tiny runtime, full control of look |
| Backend | Supabase: Postgres, Auth, RLS, Storage, Edge Functions (Deno), pg_cron, pg_net | No separate API server; DB-level guarantees for no double booking; free tier |
| Auth | Email + password, Google sign-in; optional TOTP 2FA (authenticator app); 2FA mandatory for admins | Free (no SMS cost), familiar |
| Payments | Direct UPI to the hall manager (deep link / QR); customer submits UTR + screenshot; manager confirms in the app after checking the bank app. Advance only; balance at the hall. No gateway, no commission in v1 | Zero cost, no KYC or gateway activation, platform never holds money (Decision log) |
| Booking confirmation | Configurable per hall: instant-on-payment or manager approval | From questionnaire |
| Slots | Manager-defined: fixed sessions (Morning/Evening/Full day) and/or hourly ranges, per weekday, with buffers and blackout dates | Flexible, matches how Indian halls rent |
| Marketplace | Open: anyone can list a hall; admin verifies before it goes public | From questionnaire |
| Admin | Inside the same app (extra tab when `is_admin`) | One codebase |
| v1 extras | Push notifications (Expo push via FCM), offline read cache, dark mode | From questionnaire |
| Design | Calm, professional, quiet: Eventora brand system, colours from the logo (section 13) | From questionnaire |
| Language | English v1, i18n plumbing ready (Kannada next) | Cheap to add later if prepared now |

---

## 1. Product summary, goals, non-goals

### 1.1 Problem
People must call hall managers one by one to ask about dates, rent, food, timings and rules. This wastes time and causes confusion and double bookings. Managers juggle paper diaries and WhatsApp.

### 1.2 Solution
A mobile app where customers discover halls, compare facilities and full prices, see real availability, reserve by paying an advance, and track the booking. Managers run their hall's profile, calendar, bookings, payments and private feedback from the same app.

### 1.3 Goals (measurable)
- G1: A customer can go from app open to confirmed booking in **under 2 minutes** and **under 8 taps after choosing a hall**.
- G2: **Zero** overlapping confirmed bookings, enforced by the database (not by app code).
- G3: **Zero** bookings with an advance confirmed without the hall manager confirming that UPI payment (UTR + amount checked in their bank app), recorded in the database.
- G4: App feels instant on a ₹10k Android phone: cold start < 2 s, 60 fps scroll, arm64 APK ≤ 25 MB.
- G5: Every price the customer pays is shown, itemised, before payment.

### 1.4 Non-goals for v1
- Play Store / App Store publishing (planned later).
- Web and desktop apps (architecture keeps the door open, section 23).
- In-app chat between customer and manager (use call/WhatsApp deep link).
- Catering marketplace, decorator marketplace, dynamic pricing.
- Multi-currency. INR only.

---

## 2. Idea v1, its flaws, and the fixed v2

### 2.1 Idea v1 (the naive build)
"An Expo app that talks straight to Supabase tables. The app reads slots, checks if a slot is free, computes the price, opens a payment app, and when the user says "paid" updates the booking to confirmed. Reviews table filtered with `rating >= 4` for the public. Hall photos uploaded as-is. Calendar via a big calendar library, map via Google Maps SDK. Run on Supabase free tier forever, build with EAS cloud, test in Expo Go."

### 2.2 Flaws, weaknesses and cons found

| # | Flaw in v1 | Consequence | Fix in v2 |
|---|---|---|---|
| F1 | Availability checked in the app, then insert | Two users pass the check at once → double booking | Postgres **exclusion constraint** on `(hall_id, time range)` for blocking statuses + per-hall advisory lock inside a single RPC |
| F2 | Booking confirmed on the app's "I paid" tap | Faked payments → false confirmations | Confirmation only by the hall manager via `confirm_payment()` after checking the UTR + amount in their bank app; UTRs unique forever; customer can never set a status or amount |
| F3 | Price computed in the app | Tampered price, stale price | `compute_quote()` in SQL; booking stores an immutable `price_snapshot` |
| F4 | Holds never expire if app is killed | Calendar blocked forever | `expires_at` on holds, lazy expiry inside the booking RPC + pg_cron sweep every minute |
| F5 | Customer pays but the hold expires while the manager is still checking | Paid, no hall | Once the proof is submitted the booking is `payment_submitted`: it blocks the slot and never expires; reminders at 12 h, admin alert at 24 h |
| F6 | Platform collects all money | Platform holds other people's money; payouts; compliance risk | **Direct UPI**: the customer pays the manager's own UPI ID; Eventora records proofs only |
| F7 | Approval mode with "pay first, then manager approves" | Rejections need refunds | Approval mode is **request → approve → pay** with a payment window |
| F8 | Public reviews via a filtered table | One wrong RLS rule leaks private 1–3★ comments | Reviews table has **no public SELECT**; public data only via a `security definer` RPC returning approved 4–5★ rows with first name only |
| F9 | Hiding 1–3★ reviews silently | Misleading to customers; possible consumer-protection exposure | Spec rule kept, plus **mandatory** disclosure line on hall page and on the review form; rating labelled "Public rating (4–5★ reviews)" with count |
| F10 | Raw photo uploads (5–12 MB each) | Slow lists, storage and egress blow past free tier | On-device resize to 1600 px WebP (~250 KB) + 480 px thumbnail (~30 KB); `expo-image` disk cache with blurhash placeholders |
| F11 | Google Maps SDK + heavy calendar lib | +10–15 MB APK, slower start | No map SDK: lat/lng + "Open in Maps" deep link; **custom** lightweight calendar (~300 lines) |
| F12 | Supabase free tier pauses after 7 days idle; limited backups | App dies quietly; data loss risk | GitHub Actions keep-alive ping + nightly encrypted `pg_dump`; plan move to Pro when real money flows |
| F13 | Expo Go | MMKV, Google sign-in don't run in Expo Go | Use a **development build** from day one |
| F14 | EAS cloud builds only | Free monthly build quota runs out | Local release builds + GitHub Actions builds the APK on tag |
| F15 | Sideloaded APK has no auto-update | Users stuck on buggy versions | `expo-updates` OTA for JS fixes + in-app "new version" check against GitHub Releases API for native updates; `min_supported_version` kill-switch in DB |
| F16 | Roles as a single enum on the user | A manager can't also book halls as a customer | Capability flags: `is_manager`, `is_admin` on `profiles`; everyone is a customer |
| F17 | Times stored as local strings | DST/timezone bugs, ambiguous dates | `timestamptz` everywhere; `halls.timezone` (default `Asia/Kolkata`); UI always shows full dates ("Sat, 14 Nov 2026") |
| F18 | Manager edits price → existing bookings change | Disputes | Price snapshot per booking (spec test case covered) |
| F19 | Sending push from the client | Spoofable, token leaks | Notifications are DB rows inserted by SQL functions; a DB webhook triggers the `push-dispatch` Edge Function |
| F20 | Admin account takeover = whole platform | Severe | Admin requires TOTP 2FA (AAL2 checked in RLS) |
| F21 | Customer contact shown to managers for every request | Privacy leak | Phone visible to the manager only for `confirmed`/`completed` bookings |
| F22 | New Supabase projects need explicit Data API grants (rollout in 2026) | "permission denied" surprises | Every migration writes explicit `GRANT`s next to RLS policies |

### 2.3 Idea v2 (final)
A thin, fast Expo client that **never decides anything important**. All money, availability and visibility rules live in Postgres functions guarded by RLS and constraints, plus a few Edge Functions for Expo Push and account deletion. The client is a beautiful, offline-tolerant window onto that truth. Customers pay the advance straight to the manager's UPI; the manager confirms it. The app ships as a small arm64 APK with OTA updates.

---

## 3. Roles and permissions

Everyone signs up as a **customer**. A customer can tap "List your hall" to become a **manager** (gets `is_manager = true`). **Admins** are set manually in the DB.

| Capability | Customer | Manager (own halls only) | Admin |
|---|---|---|---|
| Browse/search halls, view details, calendar | ✅ | ✅ | ✅ |
| Create booking / pay / cancel own booking | ✅ | ✅ (as customer) | ✅ |
| See own bookings, receipts | ✅ | ✅ | ✅ |
| Submit review for own completed booking | ✅ | ✅ | ✅ |
| Create/edit hall profile, photos, pricing, slots, blocks | ❌ | ✅ | ✅ (support edits, audited) |
| See bookings for a hall | ❌ | ✅ | ✅ |
| Approve/reject requests, confirm/reject UPI payments, send refunds, mark balance received | ❌ | ✅ | ✅ |
| See customer phone | ❌ | Only confirmed/completed bookings of own hall | ✅ |
| See private 1–3★ feedback | ❌ | Own halls | ✅ |
| See the hall's UPI ID / QR | Only while their advance is due | Own halls | ✅ |
| See payment credentials (bank, card) | ❌ never | ❌ never | ❌ never (not stored) |
| Verify/suspend halls, moderate reviews, view audit log | ❌ | ❌ | ✅ (requires 2FA) |

Enforced by RLS + `security definer` functions. The UI only hides things; it never protects them.

---

## 4. Screens and flows

### 4.1 Navigation map

```
(auth)        Welcome → Sign in / Sign up / Forgot password → [2FA challenge if enrolled]
(customer)    Bottom tabs: Explore · Bookings · Notifications · Profile
   Explore    Search + filters → Hall list → Hall details → Pick date & slot → Event details → Review & pay → Pay by UPI (UTR + screenshot) → Waiting / Confirmed → Receipt
   Bookings   Segments: Upcoming · Pending · Past · Cancelled → Booking detail → Pay advance (UPI) / Cancel / Refund status / Review
   Profile    Edit profile · Security (password, 2FA) · Notifications prefs · Appearance (system/light/dark) · Help · Legal · Delete account · "List your hall"
(manager)     Switch via Profile → "Manager mode" (persists). Tabs: Today · Calendar · Requests · Halls · Feedback
(admin)       Extra tab in manager mode when is_admin: Verification queue · Reported reviews · Payment issues · Users · Audit log · App config
```

### 4.2 Customer screens

**Welcome / Sign in / Sign up**
- Email + password (min 8 chars, strength meter), "Continue with Google", forgot password (email link), links to Terms and Privacy. Email verification required before booking (browsing allowed).
- If TOTP enrolled: 6-digit code screen after password.

**Explore (Home)**
- Search bar (hall name or area), chips: Date, Guests, Budget, Food, Facilities, Event type. Filter sheet (bottom sheet).
- Hall card: cover photo (thumb), name, locality, capacity range, "from ₹X / session", public rating + count, "Next free: Sat, 14 Nov".
- Sort: Relevance, Price low→high, Capacity, Nearest (only if location permission granted).
- Empty state: "No halls match these filters. Clear date or widen budget." with one-tap actions.
- Offline: cached results with "Offline · showing saved results" bar.

**Hall details**
- Photo gallery (swipe, pinch-zoom, full-screen), name, locality, "Open in Maps", call/WhatsApp manager buttons.
- Sections (collapsible, in this order): Price summary card (always first) → Availability preview (next 14 days strip) → Capacity & layouts → Facilities (icon grid) → Food & catering → Timings → Rules → Cancellation policy (tier table) → Reviews (4–5★, with disclosure line) → About.
- Sticky bottom bar: "from ₹X" + **Check dates** button.

**Pick date & slot** (the signature screen, see 13.4)
- Month grid with per-day availability dots; legend: Available, Few left, Held, Pending, Booked, Closed.
- Tap a date → slot cards: sessions (label, time range, price) or hourly picker (start chip row + duration stepper, min duration enforced).
- Only available slots are tappable. Times in hall timezone with full date header.

**Event details** (step 2 of 3)
- Event type (chips from hall's allowed types), guest count (stepper, validated against capacity), contact name/phone (prefilled), notes. Data kept if user goes back.

**Review & pay** (step 3 of 3)
- Itemised: hall rent, extras (cleaning, generator, etc.), taxes (if configured), discount, **Total**; **Advance due now**, **Balance**, balance due date, refundable deposit and how it's collected.
- Cancellation tiers shown in plain words. Checkbox "I've read the cancellation and refund policy" (required).
- Instant halls: button "Pay ₹X advance" (hold of 30 min starts) → Pay screen.
- Approval halls: button "Send request"; copy explains "The manager replies within 24 h. You pay after approval."

**Pay screen** (§6.3)
- Amount, countdown, big "Pay ₹X via UPI" button (UPI deep link; graceful message if no UPI app), the hall's QR (5-minute signed URL) for paying from another phone, copyable UPI ID, exact amount and booking code for the payment note.
- "After you pay": 12-digit UTR + screenshot (compressed on device; one line asks to hide bank balance and account number) → "Waiting for the hall to confirm" (Realtime + polling) → Confirmed (booking ID, add to calendar) / Payment not found (reason, report a problem) / Window closed (pick another slot).

**Booking detail**
- Status timeline, hall summary, date/time, booking ID, payment breakdown, UPI payments (UTR, status, rejection reason, "I paid, report a problem"), refund (due/sent/received, refund UTR, "I received it" / "Not received", add refund UPI ID), receipt (share as PDF), add to calendar, "Cancel booking" (shows exact refund amount and asks for the refund UPI ID only when a refund is due), "Rate your event" (after completion).

**Notifications**: in-app inbox, unread badge, mark all read.

**Profile**: as in nav map. "Delete account" (DPDP compliance) explains what's kept (financial records retained as required by law) and what's erased.

### 4.3 Manager screens

**List your hall wizard** (7 short steps, autosaved as draft)
1. Basics: name, type, description, contact phone.
2. Location: address, locality, city, pincode, pin on map? (No map SDK: paste Google Maps link or use current location → lat/lng.)
3. Capacity & layouts: min/max guests; layouts with capacity each (theatre, dining, classroom, open floor).
4. Facilities & food: facility toggles; food: none / in-house / outside caterers allowed; menu price range; kitchen access; drinking water.
5. Slots & pricing: mode (sessions / hourly / both); weekday templates; prices; buffers; min lead time; max advance window; advance (fixed or %); deposit; extras; tax %; cancellation tiers; instant vs approval.
6. UPI payments: UPI ID, payee name, UPI QR image, payment timers (§6.2).
7. Photos & rules: 3–20 photos (cover first), rules text, allowed event types. → **Submit for verification** (needs UPI ID + QR).

Hall becomes bookable when an admin approves it (`status = active`).

**Today**: today's and next 7 days' bookings, pending requests count, advance confirmed this month, **payments to verify** (amount, UTR, screenshot with pinch zoom, Confirm / Reject), **refunds to send** (overdue after 7 days, "Mark refund sent" with UTR), balance due list, quick actions (block a date, walk-in booking).

**Calendar**: month/week view of own hall(s); tap a slot for booking details; long-press to block (maintenance/holiday/private) with reason; drag not needed.

**Requests**: payments to verify (top), then approval-mode requests with guest count, event type, notes; **Accept** / **Reject** (reason required). Response timer shown.

**Halls**: list of own halls with status badge (Draft, In review, Active, Suspended); edit any section; every save shows success/error toast; changes audited.

**Feedback**: all ratings 1–5 with comments, date, booking ref; monthly trend chart (tiny SVG); filter by rating; flag abusive comment.

**Booking detail (manager)**: customer name, phone (confirmed only), event info, UPI payments and refunds, advance confirmed, balance due; actions: confirm/reject the payment, mark refund sent, mark balance received, cancel with reason (full refund to the customer by UPI), mark no-show/issue (audited, notes).

**Walk-in booking**: hall, date, free slot, event, guests, customer name/phone, advance received (not yet / cash / UPI with optional UTR) → confirmed at once (`create_walk_in_booking`, same overlap rules).

### 4.4 Admin screens
Verification queue (approve/reject hall with notes; checklist item "UPI payee name matches the hall or its manager") · Reported reviews (hide comment text, rating stays) · Payment issues (payments not verified in time, disputes, refunds overdue after 7 days; resolve disputes) · Users (search, disable) · Audit log (filter by entity) · App config (`min_supported_version`, latest version URL, maintenance banner, show all reviews).

---

## 5. Booking engine

### 5.1 Slot model (manager-defined)

`slot_rules` per hall, each rule is one of:
- **Session**: label ("Morning"), weekdays (Mon–Sun mask), start/end time (local), price, optional per-session guest cap. Sessions may overlap (e.g., Full day overlaps Morning and Evening); overlaps are resolved naturally by the exclusion constraint.
- **Hourly**: weekdays, open/close time, price per hour, minimum hours, step (30/60 min), optional full-day cap price.

Plus:
- `buffer_minutes` per hall (setup/cleanup), applied after every booking.
- `min_lead_hours` (e.g., 24) and `max_advance_days` (e.g., 365).
- `hall_blocks`: date-time ranges closed by manager, with reason.
- `date_overrides`: special price or closed for specific dates (festival season, etc.).

### 5.2 Availability computation
`get_availability(hall_id, from_date, to_date)` (SQL, stable) returns per date:
- For sessions: each session with status `available | held | pending | booked | closed | past`.
- For hourly: list of free intervals after subtracting blocking bookings (with buffers) and blocks.
- A day summary (`free_count`, `total_count`) for the month dots.

Clients cache it for 60 s; it's recomputed on every slot screen open and re-validated server-side at booking time anyway.

### 5.3 Booking state machine

```
INSTANT MODE
  create_booking ─▶ held (expires_at = now+30m) ─proof submitted─▶ payment_submitted ─manager confirms─▶ confirmed ─end─▶ completed
                      │                                                   │                                  │
                      └─expired─▶ expired                                 └─manager rejects─▶ rejected       └─cancel─▶ cancelled (+refund due)

APPROVAL MODE
  create_booking ─▶ pending_approval (now+24h) ─approve─▶ awaiting_payment (now+12h) ─proof─▶ payment_submitted ─confirm─▶ confirmed
                      │                           (zero advance: approve ─▶ confirmed)  │
                      ├─reject─▶ rejected                                               └─expired─▶ expired
                      └─expired─▶ expired
```

Blocking statuses (occupy the calendar): `held`, `pending_approval`, `awaiting_payment`, `payment_submitted`, `confirmed`. `payment_submitted` never expires.
Every transition writes a row to `booking_events` (from, to, actor, reason, at).

### 5.4 The no-double-booking guarantee (three layers)
1. **Exclusion constraint** (`btree_gist`): no two blocking bookings for the same hall can have overlapping `block_range` (`[starts_at, ends_at + buffer)`).
2. **Advisory lock per hall** inside `create_booking`, `create_walk_in_booking`, `create_block` and `cancel_booking`, so blocks vs bookings serialize cleanly.
3. **Lazy expiry**: before inserting, the RPC expires stale holds for that hall, so an abandoned hold never blocks a real customer even if cron is late.

Concurrency test (required): fire 50 parallel `create_booking` calls for the same slot → exactly 1 succeeds, 49 get `SLOT_TAKEN`.

### 5.5 Pricing
`compute_quote(hall, slot, starts_at, ends_at, guests)` returns JSON:
```json
{ "currency":"INR",
  "items":[{"code":"rent","label":"Evening session","amount":2500000},
           {"code":"cleaning","label":"Cleaning","amount":150000}],
  "discount":0, "tax":{"percent":0,"amount":0},
  "total":2650000, "advance":795000, "balance":1855000,
  "balance_due_at":"2026-11-07T18:30:00Z",
  "deposit":{"amount":500000,"collect":"at_hall"} }
```
All money is **integer paise**. Tax % is configurable per hall (default 0; manager must confirm GST applicability with a CA). No platform commission in v1.

---

## 6. Payments (direct UPI)

### 6.1 Principles (enforced)
- **Eventora never holds money.** The customer pays the **advance** by UPI straight to the hall manager's UPI ID (VPA). The **balance** is always paid at the hall; the manager taps "Mark balance received". No payment gateway, no platform commission in v1 (the app is free).
- The app only records proofs and decisions. A booking is confirmed only when the **hall manager confirms** the payment in the database (`confirm_payment`) after finding the UTR and amount in their own bank app. Screenshots can be faked: every confirm screen says so.
- Stored per payment: amount (from the booking's price snapshot, never from the client), the 12-digit **UTR** (unique forever, normalised: spaces removed), a screenshot in private storage, status, who decided and when. No bank or card data, ever.
- Every rule lives in SQL RPCs, constraints and storage policies; the customer cannot set a status, an amount or a UTR on anything but their own payable booking.

### 6.2 Manager setup
Hall wizard step "UPI payments" (and its edit section): UPI ID (`name@bank`, validated in SQL and zod: handle of 2–256 letters/digits/`.`/`-`/`_`, bank of 2–64), payee name, and the UPI **QR code** image (compressed on the device, private bucket `payment-qr/halls/{hall_id}/…`). Plus the timers: hold minutes for instant halls (15–120, default 30), payment window for approved requests (1–72 h, default 12) and the manager's review window (6–72 h, default 24).
A hall cannot be sent for review without UPI ID, payee name and QR (`HALL_INCOMPLETE`), and a constraint keeps them set while the hall is in review or active. The hall is bookable once an admin approves it (`status = active`); "upi ready" is derived (`get_hall_private().upi_ready`). Admins check that the UPI payee name matches the hall or its manager before approving. The UPI fields are not readable by clients (column grants); the paying customer gets them only through `get_payment_details`.

### 6.3 Advance payment sequence

```
App (customer)                        Postgres                                 Manager's bank app
 │ create_booking ───────────────────▶ held (hold_minutes, default 30)  [approval halls: pending_approval → approve → awaiting_payment (12 h)]
 │ get_payment_details ──────────────▶ UPI ID, payee, amount, booking code, QR path (customer, payment due only)
 │ storage.createSignedUrl(QR, 5 min)  (storage RLS: this customer, while payment is due)
 │ "Pay ₹X via UPI" → upi://pay?pa=&pn=&am=&cu=INR&tn=<booking code> (or scan the QR from another phone)
 │ upload screenshot ────────────────▶ payment-proofs/bookings/{booking_id}/… (customer, while due)
 │ submit_payment_proof(UTR, path) ──▶ payments(submitted) ; booking → payment_submitted (slot stays blocked)
 │                                     notify manager "Payment to verify"
 │                                                                 manager checks UTR + amount ◀──┘
 │                                     confirm_payment → payment confirmed ; booking → confirmed
 │                                  or reject_payment(reason) → payment rejected ; booking → rejected (slot freed)
 │ Realtime on the booking row + 30 s polling ◀── status
```

### 6.4 Windows and timers
- Instant halls hold the slot `hold_minutes` (default 30) for the customer to pay **and** submit the proof. Approval halls give `payment_window_hours` (default 12) after approval. Past the window: `PAYMENT_WINDOW_CLOSED`; lazy expiry in `create_booking` and the minute cron expire `held` / `pending_approval` / `awaiting_payment` only.
- `payment_submitted` **never expires** (the customer may have paid). The manager has `payment_review_hours` (default 24): cron `send_payment_reminders` (every 15 min) reminds the manager at half the window (12 h) and alerts admins once the window has passed (24 h); the booking stays blocked and appears in admin **Payment issues**.
- Zero-advance bookings always need manager approval and are confirmed on approval (no payment step).

### 6.5 Reject and disputes
Reject needs a reason; the booking becomes `rejected`, the slot is freed and the customer is told why. If the money did leave their account, the customer taps "I paid, report a problem" (`report_payment_dispute`): one open dispute per booking, admins alerted, listed in **Payment issues** until an admin resolves it (`admin_resolve_dispute`).

### 6.6 Balance
Always at the hall. Reminders 3 and 1 days before the due date; the manager marks it received (`mark_balance_received`, audited). Walk-in bookings record the advance as cash or UPI (optional UTR) at creation.

### 6.7 Cancellation and refunds
- Policy stored per hall as tiers, e.g. `[{"min_hours_before":720,"refund_pct":100},{"min_hours_before":168,"refund_pct":50},{"min_hours_before":0,"refund_pct":0}]`, snapshotted on the booking.
- `cancel_booking(booking_id, reason, refund_upi_id)` (pure SQL RPC): recomputes the refund (customer: tier from the snapshot; manager: always 100 %; `floor(confirmed paid × pct / 100)`), cancels and records a refund `due` with a **7-day deadline**. A customer cancelling a paid booking must give the UPI ID to refund to (asked only when a refund is actually due); for a manager cancel the customer adds it afterwards (`set_refund_upi_id`). Payments being verified (`payment_submitted`) cannot be cancelled.
- The manager sends the refund by UPI and marks it with the refund UTR (`mark_refund_sent`, 12 digits, unique), or pays it in cash at the hall and marks it sent as cash (no UTR). The customer confirms "received" or "not received" (`confirm_refund_received`); "not received" opens a dispute for admins. A refund still due after 7 days shows as overdue to the manager, alerts admins once and appears in **Payment issues**.
- Walk-in refunds are settled at the counter (no refund row).

### 6.8 Launch prerequisites
None beyond the manager's own UPI account. Managers must use an account that accepts UPI payments; admins verify the payee name during hall verification.

---

## 7. Reviews and rating visibility

Rule (exactly as both PDFs require):

| Rating | Public | Manager |
|---|---|---|
| 5, 4 | Shown after basic moderation | Visible with comment + booking ref |
| 3, 2, 1 | Never shown publicly | Visible privately |

Implementation:
- Only the customer of a `completed` booking can review; **one per booking** (`unique(booking_id)`); rating integer 1–5 (`check`).
- Edit allowed within 7 days of submission; every version kept in `review_versions`.
- `is_public_eligible` = `rating >= 4` (generated column). Public display requires `moderation_status = 'approved'` (auto-approved unless flagged by a simple profanity/PII check or reported).
- Public reads only via `get_public_reviews(hall_id, cursor)` (security definer): returns rating, comment, reviewer first name + last initial, month/year. No user ids.
- `halls.public_rating_avg` and `public_rating_count` updated by trigger from eligible approved reviews.
- Review form shows before submit: **"Ratings of 4–5★ may appear publicly. Ratings of 1–3★ are shared privately with the hall's management to help them improve."**
- Hall page shows: **"Public reviews show 4- and 5-star ratings; lower ratings are shared privately with management."** (Made mandatory in v2 — see F9.)
- Report button on public comments → moderation queue; moderators can hide comment text but never silently change the rating.
- Manager view: all reviews, monthly trend, filters; no customer payment or contact data.

---

## 8. Notifications

Delivery: in-app inbox (always) + push (Expo push service → FCM) when permitted. Email for auth only (Supabase).

| Event | Customer | Manager |
|---|---|---|
| Booking request sent / received | ✅ | ✅ |
| Hold about to expire (2 min left, app in background) | ✅ (local notification) | |
| UPI payment submitted ("being checked") / payment to verify | ✅ | ✅ |
| Payment review reminder (half the window, 12 h) / still waiting (24 h) | | ✅ |
| Payment not found (rejected, with reason) | ✅ | |
| Approved / rejected | ✅ | |
| Confirmed (with booking ID) | ✅ | ✅ |
| Cancellation | ✅ | ✅ |
| Refund due / refund UPI ID added / refund sent (UTR) / refund overdue (7 days) / refund not received | ✅ (due, sent) | ✅ (due, UPI added, overdue, not received) |
| Admins: payment not verified in time, payment dispute, refund not received, refund overdue, hall to verify | | admins |
| Balance due reminder (3 days, 1 day before due) | ✅ | |
| Event reminder (1 day before, 9:00 hall time) | ✅ | ✅ |
| Feedback invite (after completion) | ✅ | |
| New feedback | | ✅ |
| Hall approved/rejected by admin | | ✅ |

Pipeline: SQL functions insert into `notifications` → Database Webhook (pg_net) → `push-dispatch` Edge Function → Expo Push API in batches of 100 → invalid tokens pruned from `push_tokens`. Preferences per category in `profiles.notification_prefs` (jsonb), checked in `push-dispatch`.

---

## 9. System architecture

```
┌──────────────────────── Android phone (Expo app, Hermes) ────────────────────────┐
│ Expo Router screens ─ NativeWind UI kit ─ Reanimated                              │
│ TanStack Query (server state) ──persist──▶ MMKV (offline cache, encrypted)        │
│ Zustand (UI state) · react-hook-form + zod · expo-image (disk cache)              │
│ supabase-js (session in encrypted MMKV, key in SecureStore)                       │
│ UPI deep link (Linking) · expo-notifications · Google Sign-In · Sentry            │
└───────────┬─────────────────────────────┬──────────────────────────┬─────────────┘
            │ HTTPS (PostgREST / RPC)     │ HTTPS (Functions)        │ Realtime (WS)
┌───────────▼─────────────────────────────▼──────────────────────────▼─────────────┐
│ SUPABASE                                                                          │
│ Auth (email/pw, Google, TOTP MFA)   Storage (hall-photos public; payment-qr,      │
│   payment-proofs, private: signed URLs only)                                      │
│ Postgres 15+: tables · RLS · RPCs (create_booking, compute_quote, get_availability│
│   submit_payment_proof, confirm_payment, cancel_booking…) · exclusion · audit     │
│   pg_cron (expire holds, complete bookings, reminders, payment/refund timers)     │
│   pg_net / DB webhooks ─▶ Edge Functions                                          │
│ Edge Functions (Deno): push-dispatch · account-delete · health                    │
└───────┬───────────────────────────────┬───────────────────────────┬──────────────┘
        │                               │                           │
   Customer's UPI app ──UPI──▶     Expo Push → FCM            GitHub (Actions: CI,
   manager's bank account                                      APK build, Releases,
   (outside Eventora)                                           keep-alive, backups)
```

Design rules:
- The client may **read** through RLS-protected selects and **write** only through RPCs/Edge Functions for anything involving money, availability, status or visibility. Plain table inserts/updates are allowed only for low-risk, owner-scoped data (profile name, notification prefs, draft hall fields).
- Secrets (service role key, Expo access token, DB webhook secret) exist **only** in Edge Function secrets. The app ships only the Supabase URL and anon key.

---

## 10. Database schema, RLS, functions, cron

All in `supabase/migrations/*.sql`, applied with the Supabase CLI. Abbreviated but faithful DDL below; the full migration is written in Phase 1.

### 10.1 Extensions and types
```sql
create extension if not exists btree_gist;
create extension if not exists pg_trgm;
create extension if not exists pg_cron;
create extension if not exists pg_net;
create extension if not exists postgis;   -- distance sort; optional

create type hall_status    as enum ('draft','pending_review','active','suspended','rejected');
create type booking_status as enum ('held','pending_approval','awaiting_payment','payment_submitted',
                                    'confirmed','completed','cancelled','expired','rejected');
create type payment_status as enum ('submitted','confirmed','rejected');
create type slot_kind      as enum ('session','hourly');
create type moderation     as enum ('approved','pending','hidden');
```

### 10.2 Core tables
```sql
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null default '',
  phone text,
  avatar_path text,
  is_manager boolean not null default false,
  is_admin boolean not null default false,
  notification_prefs jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.halls (
  id uuid primary key default gen_random_uuid(),
  manager_id uuid not null references public.profiles(id),
  status hall_status not null default 'draft',
  name text not null, slug text unique,
  hall_type text, description text,
  contact_phone text,
  address text, locality text, city text, pincode text,
  location geography(point), maps_url text,
  timezone text not null default 'Asia/Kolkata',
  min_guests int, max_guests int not null check (max_guests > 0),
  layouts jsonb not null default '[]',          -- [{type:'dining',capacity:300}]
  facilities text[] not null default '{}',      -- ['parking','stage','ac','generator',...]
  food jsonb not null default '{}',             -- {mode:'in_house'|'outside_allowed'|'none', menu_range:[..], kitchen:true, water:true}
  rules text, allowed_event_types text[] not null default '{}',
  requires_approval boolean not null default false,
  approval_response_hours int not null default 24,
  payment_window_hours int not null default 12,
  hold_minutes int not null default 30 check (hold_minutes between 15 and 120),
  payment_review_hours int not null default 24 check (payment_review_hours between 6 and 72),
  buffer_minutes int not null default 60,
  min_lead_hours int not null default 24,
  max_advance_days int not null default 365,
  advance_type text not null default 'percent' check (advance_type in ('percent','fixed')),
  advance_value int not null default 30,        -- % or paise
  deposit_paise int not null default 0,
  deposit_collect text not null default 'at_hall',
  balance_due_days_before int not null default 7,
  extras jsonb not null default '[]',           -- [{code,label,amount,mandatory}]
  tax_percent numeric(5,2) not null default 0,
  cancellation_tiers jsonb not null,
  public_rating_avg numeric(3,2), public_rating_count int not null default 0,
  upi_id text check (valid_upi_id(upi_id)), upi_payee_name text, upi_qr_path text,  -- private (§6.2)
  search tsvector generated always as (to_tsvector('simple', coalesce(name,'')||' '||coalesce(locality,'')||' '||coalesce(city,''))) stored,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on public.halls using gin (search);
create index on public.halls using gin (name gin_trgm_ops);
create index on public.halls (status, city);

create table public.hall_photos (
  id uuid primary key default gen_random_uuid(),
  hall_id uuid not null references public.halls on delete cascade,
  path text not null, thumb_path text not null, blurhash text,
  width int, height int, position int not null default 0
);

create table public.slot_rules (
  id uuid primary key default gen_random_uuid(),
  hall_id uuid not null references public.halls on delete cascade,
  kind slot_kind not null,
  label text,                          -- 'Morning', 'Evening', 'Full day'
  weekdays int[] not null,             -- ISO 1..7
  start_time time not null, end_time time not null,   -- local; end may be '23:59'
  price_paise int,                     -- session price
  price_per_hour_paise int, min_hours int, step_minutes int default 60,
  guest_cap int,
  active boolean not null default true,
  check ((kind='session' and price_paise is not null) or (kind='hourly' and price_per_hour_paise is not null))
);

create table public.date_overrides (
  hall_id uuid references public.halls on delete cascade,
  date date, closed boolean default false, price_multiplier numeric(4,2) default 1.0, note text,
  primary key (hall_id, date)
);

create table public.hall_blocks (
  id uuid primary key default gen_random_uuid(),
  hall_id uuid not null references public.halls on delete cascade,
  range tstzrange not null, reason text not null,
  created_by uuid not null references public.profiles(id),
  exclude using gist (hall_id with =, range with &&)
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,                    -- human booking ID e.g. EVE-7KQ2-9F
  hall_id uuid not null references public.halls,
  customer_id uuid not null references public.profiles(id),
  slot_rule_id uuid references public.slot_rules,
  starts_at timestamptz not null, ends_at timestamptz not null check (ends_at > starts_at),
  block_range tstzrange not null,               -- [starts_at, ends_at + buffer)
  status booking_status not null,
  expires_at timestamptz,
  event_type text not null, guest_count int not null check (guest_count > 0),
  contact_name text not null, contact_phone text not null, notes text,
  price_snapshot jsonb not null,
  total_paise int not null, advance_paise int not null, balance_paise int not null,
  balance_due_at timestamptz, balance_paid boolean not null default false,
  policy_snapshot jsonb not null,
  idempotency_key uuid not null,
  cancelled_by uuid, cancel_reason text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (customer_id, idempotency_key),
  constraint no_overlap exclude using gist (hall_id with =, block_range with &&)
    where (status in ('held','pending_approval','awaiting_payment','confirmed'))
);
create index on public.bookings (customer_id, starts_at desc);
create index on public.bookings (hall_id, starts_at);
create index on public.bookings (status, expires_at) where expires_at is not null;

create table public.booking_events (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.bookings on delete cascade,
  from_status booking_status, to_status booking_status not null,
  actor uuid, reason text, at timestamptz not null default now()
);

-- Advance payments by direct UPI: a customer proof (UTR + screenshot) or a manager-recorded
-- walk-in payment, and the manager's verdict (§6).
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings,
  source text not null check (source in ('customer','manager')),
  method text not null check (method in ('upi','cash')),
  amount_paise int not null check (amount_paise > 0),           -- from the booking, never the client
  utr text unique check (utr ~ '^[0-9]{12}$'),                  -- normalised; unique forever
  screenshot_path text,                                          -- payment-proofs/bookings/{booking_id}/…
  status payment_status not null,
  submitted_by uuid not null, review_due_at timestamptz,         -- + hall.payment_review_hours
  reminder_sent_at timestamptz, escalated_at timestamptz,        -- 12 h manager reminder, 24 h admin alert
  reviewed_by uuid, reviewed_at timestamptz, reject_reason text,
  created_at timestamptz not null default now()
);
create unique index on public.payments (booking_id) where status in ('submitted','confirmed');

-- Refunds the manager owes after a cancellation, sent by UPI (§6.7).
create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings,
  amount_paise int not null check (amount_paise > 0), reason text not null,
  customer_upi_id text check (valid_upi_id(customer_upi_id)),
  status text not null default 'due' check (status in ('due','sent','received','disputed')),
  due_by timestamptz not null default now() + interval '7 days',
  refund_utr text unique check (refund_utr ~ '^[0-9]{12}$'),
  sent_by uuid, sent_at timestamptz, received_at timestamptz, escalated_at timestamptz,
  created_at timestamptz not null default now()
);

-- "I paid but it was rejected" / "refund not received" (admin Payment issues).
create table public.payment_disputes (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings,
  kind text not null check (kind in ('payment_rejected','refund_not_received')),
  note text not null, raised_by uuid not null, created_at timestamptz not null default now(),
  resolved_at timestamptz, resolved_by uuid, resolution text
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid unique not null references public.bookings,
  hall_id uuid not null references public.halls,
  customer_id uuid not null references public.profiles(id),
  rating smallint not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 1000),
  is_public_eligible boolean generated always as (rating >= 4) stored,
  moderation_status moderation not null default 'approved',
  created_at timestamptz not null default now(), edited_at timestamptz
);
create table public.review_versions (like public.reviews including defaults);
create table public.review_reports (review_id uuid references public.reviews, reporter_id uuid, reason text, created_at timestamptz default now(), primary key (review_id, reporter_id));

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null, title text not null, body text not null,
  data jsonb not null default '{}', read_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.push_tokens (token text primary key, user_id uuid not null references public.profiles(id) on delete cascade, platform text, updated_at timestamptz default now());

create table public.audit_log (
  id bigint generated always as identity primary key,
  table_name text not null, row_id text not null, action text not null,
  actor uuid, old_data jsonb, new_data jsonb, at timestamptz not null default now()
);

create table public.app_config (key text primary key, value jsonb not null);
-- keys: min_supported_version, latest_version, latest_apk_url, maintenance_banner, show_all_reviews
```

### 10.3 Helper functions
```sql
create function public.is_admin() returns boolean language sql stable security definer set search_path='' as
$$ select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
          and (auth.jwt()->>'aal') = 'aal2' $$;

create function public.manages_hall(h uuid) returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.halls where id = h and manager_id = auth.uid()) $$;
```

### 10.4 RLS policies (pattern; every table has RLS enabled)
```sql
alter table public.halls enable row level security;
grant select on public.halls to anon, authenticated;              -- explicit grants (2026 Data API requirement)
grant insert, update on public.halls to authenticated;

create policy halls_public_read on public.halls for select
  using (status = 'active' or manager_id = auth.uid() or public.is_admin());
create policy halls_owner_insert on public.halls for insert to authenticated
  with check (manager_id = auth.uid() and status = 'draft');
create policy halls_owner_update on public.halls for update to authenticated
  using (manager_id = auth.uid() or public.is_admin())
  with check (manager_id = auth.uid() or public.is_admin());
-- A trigger blocks managers from changing status/ratings/admin fields directly
-- (only submit_hall_for_review() and admin functions may).

-- bookings: no direct insert/update from clients
alter table public.bookings enable row level security;
grant select on public.bookings to authenticated;
create policy bookings_read on public.bookings for select to authenticated
  using (customer_id = auth.uid() or public.manages_hall(hall_id) or public.is_admin());
-- contact_phone hidden from managers until confirmed: managers read through view
-- manager_bookings_v which nulls contact_phone unless status in ('confirmed','completed').

-- reviews: NO public select
alter table public.reviews enable row level security;
grant select on public.reviews to authenticated;
create policy reviews_read on public.reviews for select to authenticated
  using (customer_id = auth.uid() or public.manages_hall(hall_id) or public.is_admin());

-- payments/refunds: read own or own hall; writes only by service role
-- notifications: read/update(read_at) own only
-- payments/refunds/payment_disputes: readable by whoever can read the booking; writes only via RPCs
-- halls.admin_note and upi_*: not granted to clients (get_hall_private / get_payment_details)
-- audit_log: admin read only
```

### 10.5 Key RPCs (security definer, `set search_path = ''`, explicit grants)
| Function | Caller | Purpose |
|---|---|---|
| `search_halls(q, city, date, guests, budget_max, facilities[], food_mode, sort, cursor)` | anon/auth | Filtered, keyset-paginated search; `date` filter keeps halls with ≥1 free slot |
| `get_availability(hall_id, from, to)` | anon/auth | Section 5.2 |
| `get_quote(hall_id, slot_rule_id, starts_at, ends_at, guests)` | auth | Price preview (same code as booking) |
| `create_booking(hall_id, slot_rule_id, starts_at, ends_at, event_type, guests, contact, notes, idempotency_key)` | auth (email verified) | Lock, expire stale, validate, quote, insert; maps `exclusion_violation` → `SLOT_TAKEN` |
| `approve_booking(id)` / `reject_booking(id, reason)` | manager | Approval mode (zero advance → confirmed) |
| `get_payment_details(booking_id)` | booking's customer, advance due | UPI ID, payee, QR path, amount, booking code (§6.3) |
| `submit_payment_proof(booking_id, utr, screenshot_path)` | booking's customer, before the window closes | → `payment_submitted`; UTR 12 digits, unique; screenshot must be uploaded |
| `confirm_payment(payment_id)` / `reject_payment(payment_id, reason)` | hall manager / aal2 admin | → `confirmed` / `rejected` (slot freed) |
| `report_payment_dispute(booking_id, note)` | booking's customer, rejected payment | Opens a dispute for admins |
| `quote_cancellation(booking_id)` | customer/manager | Exact refund preview (+ `needs_upi`) |
| `cancel_booking(booking_id, reason, refund_upi_id)` | customer/manager | Cancels, refund `due` (7 days) |
| `set_refund_upi_id(refund_id, upi_id)` / `confirm_refund_received(refund_id, received, note)` | booking's customer | Where to refund / received or disputed |
| `mark_refund_sent(refund_id, refund_utr, method)` | hall manager / aal2 admin | Refund sent by UPI (UTR) or in cash (no UTR) |
| `create_walk_in_booking(...)` / `mark_booking_issue(booking_id, kind, note)` | hall manager | Walk-ins (same lock + constraint) / no-show or issue (audited) |
| `admin_payment_issues()` / `admin_resolve_dispute(id, resolution)` | aal2 admin | Overdue verifications, disputes, overdue refunds |
| `create_block(hall_id, range, reason)` | manager | Rejects if overlapping blocking bookings |
| `submit_hall_for_review(hall_id)` | manager | Validates completeness (≥3 photos, ≥1 slot rule, policy) |
| `admin_set_hall_status(hall_id, status, note)` | admin | Verify/suspend |
| `submit_review(booking_id, rating, comment)` / `edit_review(...)` | customer | Checks completed + ownership + 7-day edit window |
| `get_public_reviews(hall_id, cursor)` | anon/auth | 4–5★ approved only, safe columns |
| `mark_balance_received(booking_id)` | manager | Offline balance |

Sketch of the critical one:
```sql
create or replace function public.create_booking(
  p_hall_id uuid, p_slot_rule_id uuid, p_starts_at timestamptz, p_ends_at timestamptz,
  p_event_type text, p_guests int, p_contact_name text, p_contact_phone text,
  p_notes text, p_idempotency_key uuid)
returns public.bookings language plpgsql security definer set search_path = '' as $$
declare v_hall public.halls; v_b public.bookings; v_q jsonb;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_b from public.bookings where customer_id = auth.uid() and idempotency_key = p_idempotency_key;
  if found then return v_b; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_hall_id::text, 0));
  select * into v_hall from public.halls where id = p_hall_id and status = 'active';  -- active ⇒ upi ready
  if not found then raise exception 'HALL_NOT_BOOKABLE'; end if;

  update public.bookings set status = 'expired', updated_at = now()
   where hall_id = p_hall_id and status in ('held','pending_approval','awaiting_payment') and expires_at < now();

  perform public.assert_slot_valid(v_hall, p_slot_rule_id, p_starts_at, p_ends_at, p_guests); -- rules, blocks, lead time, capacity
  v_q := public.compute_quote(v_hall, p_slot_rule_id, p_starts_at, p_ends_at, p_guests);

  insert into public.bookings (code, hall_id, customer_id, slot_rule_id, starts_at, ends_at, block_range,
     status, expires_at, event_type, guest_count, contact_name, contact_phone, notes,
     price_snapshot, total_paise, advance_paise, balance_paise, balance_due_at, policy_snapshot, idempotency_key)
  values (public.new_booking_code(), p_hall_id, auth.uid(), p_slot_rule_id, p_starts_at, p_ends_at,
     tstzrange(p_starts_at, p_ends_at + make_interval(mins => v_hall.buffer_minutes), '[)'),
     case when v_hall.requires_approval then 'pending_approval' else 'held' end,
     now() + case when v_hall.requires_approval then make_interval(hours => v_hall.approval_response_hours)
                  else make_interval(mins => v_hall.hold_minutes) end,
     p_event_type, p_guests, p_contact_name, p_contact_phone, p_notes,
     v_q, (v_q->>'total')::int, (v_q->>'advance')::int, (v_q->>'balance')::int,
     (v_q->>'balance_due_at')::timestamptz, v_hall.cancellation_tiers, p_idempotency_key)
  returning * into v_b;

  insert into public.booking_events (booking_id, to_status, actor) values (v_b.id, v_b.status, auth.uid());
  return v_b;
exception when exclusion_violation then
  raise exception 'SLOT_TAKEN' using errcode = 'P0001';
end $$;
revoke all on function public.create_booking from public, anon;
grant execute on function public.create_booking to authenticated;
```

### 10.6 Triggers
- `updated_at` touch on mutable tables.
- `audit_row()` on halls, slot_rules, date_overrides, hall_blocks, bookings (status/price fields), payments, refunds, reviews (moderation), profiles (role flags).
- `guard_hall_columns()` blocks non-admin changes to `status`, `public_rating_*`, `admin_note`, `manager_cancel_count`, `submitted_at`.
- `refresh_hall_rating()` after insert/update/delete on reviews.
- `notify_on_booking_change()` inserts notifications on key transitions.
- `handle_new_user()` on `auth.users` insert → creates `profiles` row.

### 10.7 pg_cron jobs
| Schedule | Job |
|---|---|
| every minute | expire holds/approvals/payment windows past `expires_at`; send "hold expired" notification |
| every 15 min | `send_payment_reminders`: manager reminder at half the review window, admin alert after it; refunds overdue after 7 days |
| every 15 min | mark `confirmed` bookings with `ends_at < now()` as `completed`; insert feedback invites |
| daily 03:30 UTC (09:00 IST) | event reminders (T-1 day), balance due reminders |
| daily | purge notifications > 180 days, rate-limit rows > 1 day |

### 10.8 Storage
- Bucket `hall-photos` (public read; write only to `halls/{hall_id}/…` by that hall's manager via storage RLS).
- Bucket `avatars` (public read, owner write).
- Bucket `private` (receipts/exports; signed URLs only).
- Bucket `payment-qr` (private): `halls/{hall_id}/…` written by that hall's manager; readable (5-minute signed URLs) by the manager, aal2 admins and the customer of a booking at that hall whose advance is due right now (current QR only).
- Bucket `payment-proofs` (private): `bookings/{booking_id}/…` uploaded by the booking's customer only while the advance is due; never changed by clients; readable by that customer, the hall's manager and aal2 admins. Images only.
- Max upload 2 MB enforced by bucket config; client compresses before upload.

---

## 11. Edge Functions (Deno, TypeScript)

All in `supabase/functions/*`, shared code in `supabase/functions/_shared/` (CORS, Supabase admin client, zod validation, error helper). Payments, cancellations and refunds are pure SQL RPCs (§10.5); only what needs secrets or the Auth admin API is an Edge Function.

| Function | Method / auth | Input → Output | Notes |
|---|---|---|---|
| `push-dispatch` | POST, DB webhook secret | notification row → Expo Push | Respects prefs; batches; prunes `DeviceNotRegistered` |
| `account-delete` | POST, user JWT (recent login) | — | Refuses while bookings are live, a payment is being verified or a refund is due/disputed (as customer or manager); suspends the user's halls, removes their UPI ID, payee name and QR image; anonymises the profile, deletes the auth user, keeps financial records (legal retention) |
| `health` | GET | `{ok:true}` | Keep-alive ping target; touches DB |

Secrets (set with `supabase secrets set`): `EXPO_ACCESS_TOKEN`, `DB_WEBHOOK_SECRET`, `SENTRY_DSN_FUNCTIONS`.

Error contract (all functions and RPCs): `{ "error": { "code": "SLOT_TAKEN", "message": "This slot was just booked. Pick another time." } }`. The app maps codes to friendly copy in one file.

---

## 12. Mobile app architecture and performance budget

### 12.1 Libraries (each one justified)
| Need | Library | Notes |
|---|---|---|
| Framework | `expo` (latest stable), `react-native` (New Arch), Hermes | `npx create-expo-app@latest` |
| Routing | `expo-router` (typed routes) | File-based, deep links free |
| Styling | `nativewind` + `tailwindcss` | Tokens in `tailwind.config.js` |
| UI primitives | own `components/ui/*` (copy-in, shadcn-style, e.g. from react-native-reusables) | No heavy UI kit |
| Animation | `react-native-reanimated`, `react-native-gesture-handler` | Calendar, sheets, press feedback |
| Sheets | `@gorhom/bottom-sheet` | Filters, slot details |
| Lists | `@shopify/flash-list` | Hall list, bookings, notifications |
| Images | `expo-image` | Disk cache, blurhash, transitions |
| Server state | `@tanstack/react-query` + `@tanstack/query-async-storage-persister` (MMKV adapter) | Offline cache |
| Local state | `zustand` | Mode (customer/manager), booking draft |
| Storage | `react-native-mmkv` (encrypted) + `expo-secure-store` (key) | Session + cache |
| Backend | `@supabase/supabase-js` | Generated types from DB |
| Forms | `react-hook-form` + `zod` + `@hookform/resolvers` | Same zod schemas in `packages/shared` |
| Dates | `date-fns` + `@date-fns/tz` | Hall-timezone formatting |
| Payments | none: UPI deep link via `Linking`, QR via `expo-image`, `expo-clipboard` for copy buttons | No payment SDK |
| Google login | `@react-native-google-signin/google-signin` | `signInWithIdToken` |
| Push | `expo-notifications`, `expo-device` | Expo push token |
| Network | `@react-native-community/netinfo` | Offline banner, pause mutations |
| Media | `expo-image-picker`, `expo-image-manipulator` | Resize/compress before upload |
| Receipts | `expo-print`, `expo-sharing` | HTML → PDF on device |
| Icons | `lucide-react-native` + `react-native-svg` | Tree-shaken imports |
| Haptics | `expo-haptics` | Slot select, confirm |
| Updates | `expo-updates` | OTA JS fixes |
| i18n | `i18next`, `react-i18next`, `expo-localization` | English only v1 |
| Monitoring | `@sentry/react-native` | Crash + perf, free tier |
| Toasts | `sonner-native` | Save/booking feedback |

Not allowed (bloat): moment, lodash (full), axios (fetch is enough), Google Maps SDK, big calendar libs, UI megakits, Redux.

### 12.2 App folder structure
```
apps/mobile/
  app/                         # expo-router
    _layout.tsx                # providers: Query, Theme, Auth gate, Sentry, Toaster
    (auth)/welcome.tsx  sign-in.tsx  sign-up.tsx  forgot.tsx  mfa.tsx
    (customer)/(tabs)/_layout.tsx  explore/index.tsx  bookings/index.tsx  inbox.tsx  profile/index.tsx
    hall/[id]/index.tsx  hall/[id]/book/slot.tsx  details.tsx  review.tsx
    booking/[id].tsx  booking/[id]/pay.tsx  booking/[id]/review.tsx
    (manager)/(tabs)/_layout.tsx  today.tsx  calendar.tsx  requests.tsx  halls/index.tsx  feedback.tsx
    manage/hall/new/[step].tsx  manage/hall/[id]/edit/[section].tsx  manage/booking/[id].tsx  manage/walk-in.tsx
    (admin)/verify.tsx  reports.tsx  payments.tsx  users.tsx  audit.tsx  config.tsx
  src/
    components/ui/             # Button, Card, Chip, Sheet, Input, Stepper, Badge, Skeleton, EmptyState
    components/domain/         # HallCard, SlotCard, AvailabilityMonth, PriceBreakdown, StatusTimeline, ReviewItem
    features/<feature>/        # api.ts (queries/mutations), hooks.ts, schemas.ts per feature
    lib/supabase.ts  lib/query.ts  lib/storage.ts  lib/errors.ts  lib/format.ts  lib/updates.ts
    theme/tokens.ts            # mirrors tailwind tokens for Reanimated/SVG
    i18n/en.json
  assets/fonts/  assets/images/
  app.config.ts  tailwind.config.js  babel.config.js  metro.config.js
```

### 12.3 Data flow patterns
- **Queries** keyed by feature (`['halls', filters]`, `['hall', id]`, `['availability', id, month]`, `['bookings','mine']`).
- **Mutations** for money/availability call RPCs/functions; on success invalidate exact keys; the pay screen and booking detail subscribe to the booking row via Realtime and poll as fallback (3 s for the first 60 s, then every 30 s while the hall checks a payment).
- **Offline**: persisted cache for halls you've viewed, your bookings, receipts, notifications (7-day max age). Mutations disabled offline with clear copy ("You're offline. Booking needs a connection."). Never queue payments.
- **Idempotency**: booking draft gets a `uuid` when the user enters the slot screen; retries reuse it.
- **Auth gate**: unauthenticated users can browse; booking prompts sign-in and returns to the same step.
- **Version gate**: on launch, read `app_config` (cached); if `current < min_supported_version` show blocking update screen with APK link; if `< latest_version` show a dismissible banner.

### 12.4 Performance budget (enforced in review)
| Metric | Target | How |
|---|---|---|
| APK size (arm64-v8a) | ≤ 25 MB | ABI split, R8 minify + shrinkResources, no map SDK, tree-shaken icons, WebP assets, 2 font weights |
| Cold start (mid-range Android) | < 2.0 s to interactive | Hermes, minimal providers at root, defer Sentry/i18n non-critical init, splash until session restored from MMKV (sync) |
| Scroll | 60 fps | FlashList with `estimatedItemSize`, memoized cards, thumbnails only in lists |
| Hall list first paint | < 600 ms from cache, < 1.5 s network on 4G | Persisted cache + keyset pagination (20 per page), select only needed columns |
| Images | thumb ≤ 40 KB, full ≤ 300 KB | Compression on upload |
| JS heap | < 150 MB | Avoid giant arrays; paginate |
| Network payload per screen | < 100 KB JSON | Column selection, RPCs return exactly what the screen needs |

Measure with: Android Studio profiler, `adb shell am start -W` for start time, React Native DevTools performance panel, Sentry performance.

---

## 13. Design system — Eventora brand

Direction: quiet, professional, unhurried, with colours sampled from the Eventora logo: lavender-white ground, navy ink, royal-indigo accent, orange only as a small highlight. Calm comes from space, few colors, and gentle motion. One bold element only: the availability calendar. The blue-to-violet gradient appears only in the logo, never on buttons.

### 13.1 Color tokens
| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | `#F6F7FD` | `#0B1030` | App background |
| `surface` | `#FFFFFF` | `#131A40` | Cards, sheets |
| `surface-2` | `#ECEFFA` | `#1B2350` | Inputs, chips |
| `ink` | `#0A1650` (logo navy) | `#E8EBFA` | Primary text |
| `ink-muted` | `#515985` | `#A3AAD0` | Secondary text |
| `line` | `#DDE1F2` | `#29326A` | Hairlines, borders |
| `accent` | `#3238C8` (royal indigo) | `#97A3FF` | Primary buttons, selection |
| `accent-ink` | `#FFFFFF` | `#0B1030` | Text on accent |
| `highlight` | `#F58A0B` (logo orange) | `#FFA040` | Small accents and badges only; never text |
| `info` (pending) | `#0B6E86` (teal) | `#6FD3E6` | Pending approval |
| `warn` (held) | `#8F5700` | `#F0BC62` | Temporarily held, balance due |
| `danger` | `#B3261E` | `#FF9086` | Errors, cancel |
| `booked` | `#9AA0BC` | `#46507F` | Booked slots (desaturated) |

Contrast: all text pairs ≥ 4.5:1; status never encoded by color alone (icon + label too).

### 13.2 Typography
- One family: **Figtree** (variable; ship Regular 400 and SemiBold 600 only). Tabular numerals for prices and times.
- Scale (pt): 28 display / 22 title / 18 heading / 16 body / 14 secondary / 12 caption. Line height 1.4 body, 1.25 headings. Sentence case everywhere; no all-caps labels.
- Respect system font scaling up to 1.3× without layout breaks.

### 13.3 Layout, shape, motion
- 4-pt spacing grid; screen gutters 16; section gap 24.
- Radius by hierarchy: sheets 24, cards 16, inputs/chips 12, small badges 8 (not one radius for everything).
- Elevation: borders (`line`) instead of shadows in light mode; one soft shadow only on the sticky booking bar and sheets.
- Touch targets ≥ 48 dp; primary CTA full-width at the bottom (thumb zone).
- Motion: 180–240 ms ease-out; press scale 0.98; slot selection spring; shared-element photo transition from list to details. Honor "Reduce motion".
- Skeletons for loading (no spinners except payment processing).

### 13.4 Signature element: the availability month
A calm month grid where each day shows up to three tiny bars (one per session, or a fill level for hourly), colored by status. Today ringed; selected day filled with `accent`. Swiping months is a horizontal paged list. Tapping a day springs open the slot cards below. This is the one place the app is visually bold; everything else stays quiet.

### 13.5 Copy rules
- Plain, active verbs: "Pay ₹7,950 advance", "Send request", "Block this date". The toast echoes the button: "Request sent".
- Money always `₹1,23,450` (Indian grouping). Dates "Sat, 14 Nov 2026". Times "6:00 pm – 11:00 pm".
- Errors say what happened and what to do: "Payment didn't go through. You weren't charged. Try again or use another method."
- Empty states invite action.

### 13.6 Accessibility
Labels on every touchable (`accessibilityLabel`, `accessibilityRole`), focus order sane, TalkBack tested on 5 core flows, dynamic type, no color-only status, haptics optional.

---

## 14. Security, privacy, compliance

### 14.1 Security checklist
- RLS enabled on **every** table; CI runs `supabase db lint` and a pgTAP test asserting RLS is on everywhere.
- Explicit `GRANT`s; `revoke all ... from public` on functions, then grant to needed roles.
- All `security definer` functions use `set search_path = ''` and fully qualified names.
- Service role key never leaves Edge Functions. App holds anon key only.
- Machine callers (DB webhook) verified with a shared secret; constant-time compare.
- Payment proofs and UPI QR codes in private buckets; 5-minute signed URLs; screenshots and QRs kept in memory only on the device.
- Server validates every amount, date, time, role and status (spec requirement).
- Rate limits: Supabase Auth built-ins; `create_booking` limited to 5 active holds per user; Edge Functions reject >30 req/min per user (simple counter table).
- Session storage encrypted (MMKV + SecureStore key). Auto token refresh; sign-out clears cache.
- Admin requires `aal2` (TOTP). Managers prompted to enable 2FA once they have an active hall.
- Release APK signed with a keystore stored only in GitHub Secrets + offline backup; `android:allowBackup=false`.
- Dependency audit (`pnpm audit`) and Renovate/Dependabot weekly.
- Audit log for prices, availability, booking status, refunds, manager edits, role changes (spec requirement).

### 14.2 Privacy (India DPDP Act 2023 aligned)
- Collect minimum data: name, email, phone (for bookings), optional avatar. No location stored server-side (distance computed with a one-off query parameter).
- Privacy policy + terms in-app before sign-up; consent checkbox; purpose explained.
- Account deletion in-app (`account-delete`); financial records retained for statutory periods, everything else anonymised.
- Grievance contact email in Profile → Help.
- Managers see customer phone only for confirmed/completed bookings; private reviews never exposed to customers or other managers.

### 14.3 Compliance notes (not legal advice — verify with a professional)
- **Review rule**: hiding 1–3★ publicly is the client's rule; it may be viewed as at odds with India's BIS IS 19000:2022 guidance on online consumer reviews and with rules against misleading practices. Mitigation: mandatory disclosure (section 7). Keep a config flag to show all reviews later without code changes.
- **GST** on hall rentals: configurable; confirm with a CA.
- **Direct UPI**: payments go to each manager's own account; Eventora is not a payment intermediary. Terms must say so (docs/legal).

---

## 15. Environment setup

### 15.1 Downloads (install in this order)
| Tool | Version | Get it from |
|---|---|---|
| Git | latest | git-scm.com |
| Node.js | current LTS | nodejs.org (or `fnm`/`nvm`) |
| pnpm | latest | `npm i -g pnpm` (or `corepack enable`) |
| VS Code | latest | code.visualstudio.com |
| JDK 17 (Temurin) | 17 | adoptium.net |
| Android Studio | latest stable | developer.android.com/studio — install SDK Platform (API matching Expo template), Build-Tools, Platform-Tools, an emulator image (Pixel, API 34/35, x86_64) |
| Docker Desktop | latest | docker.com (needed for local Supabase) |
| Supabase CLI | latest | `pnpm add -D supabase` in repo (run via `pnpm supabase`) or scoop/brew |
| EAS CLI | latest | `npm i -g eas-cli` (for dev builds, credentials, OTA updates) |
| Deno | latest | deno.com (editor support for Edge Functions) |
| Maestro | latest | maestro.mobile.dev (E2E tests) |
| GitHub CLI | latest | cli.github.com (releases from terminal) |
| scrcpy (optional) | latest | mirror your real phone on screen |

Environment variables (Windows: System Properties → Environment Variables; macOS/Linux: shell profile):
```
JAVA_HOME = <JDK 17 path>
ANDROID_HOME = <Android SDK path>   # e.g. C:\Users\<you>\AppData\Local\Android\Sdk
PATH += %ANDROID_HOME%\platform-tools ; %ANDROID_HOME%\emulator
```

### 15.2 Accounts to create
| Account | For | Cost |
|---|---|---|
| GitHub | repo, Actions, Releases | Free |
| Supabase | two projects: `mantapa-staging`, `mantapa-prod` (free tier allows 2 active) | Free (Pro later) |
| Expo (expo.dev) | project id, push, credentials, OTA | Free tier |
| Firebase | FCM for Android push (`google-services.json`, FCM v1 service account key uploaded to Expo) | Free |
| Google Cloud | OAuth clients: Web (for Supabase) + Android (package name + SHA-1 of debug and release keystores) | Free |
| Sentry | crash reporting (app + functions) | Free tier |

### 15.3 VS Code extensions
ESLint · Prettier · Tailwind CSS IntelliSense (works with NativeWind) · Expo Tools · React Native Tools · Deno (enable only in `supabase/functions`) · PostgreSQL (Microsoft) or SQLTools + PG driver · Supabase (official, if available) · GitLens · Error Lens · Pretty TypeScript Errors · DotENV · YAML (for Maestro/Actions) · Claude Code.

`.vscode/settings.json`:
```json
{
  "editor.formatOnSave": true,
  "editor.codeActionsOnSave": { "source.fixAll.eslint": "explicit" },
  "deno.enablePaths": ["supabase/functions"],
  "tailwindCSS.experimental.classRegex": [["cn\\(([^)]*)\\)", "[\"'`]([^\"'`]*).*?[\"'`]"]],
  "typescript.tsdk": "node_modules/typescript/lib"
}
```

### 15.4 Env files
`apps/mobile/.env` (never commit; `.env.example` committed):
```
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=
EXPO_PUBLIC_SENTRY_DSN=
EXPO_PUBLIC_APP_ENV=staging
```
Edge Function secrets: section 11.

### 15.5 First-run commands
```bash
# repo
mkdir mantapa && cd mantapa && git init
pnpm init && printf "node-linker=hoisted\n" > .npmrc
# workspace: pnpm-workspace.yaml → packages: ["apps/*", "packages/*"]

# mobile app
pnpm dlx create-expo-app@latest apps/mobile --template default
cd apps/mobile
npx expo install expo-router expo-image expo-secure-store expo-notifications expo-device \
  expo-image-picker expo-image-manipulator expo-print expo-sharing expo-haptics expo-updates \
  expo-localization expo-dev-client react-native-reanimated react-native-gesture-handler \
  react-native-svg @shopify/flash-list @react-native-community/netinfo react-native-mmkv
pnpm add nativewind tailwindcss @supabase/supabase-js @tanstack/react-query \
  @tanstack/query-async-storage-persister @tanstack/react-query-persist-client zustand \
  react-hook-form zod @hookform/resolvers date-fns @date-fns/tz expo-clipboard \
  @react-native-google-signin/google-signin @gorhom/bottom-sheet lucide-react-native \
  i18next react-i18next sonner-native @sentry/react-native
cd ../..

# supabase
pnpm add -D -w supabase
pnpm supabase init
pnpm supabase start                      # local Postgres/Auth/Storage in Docker
pnpm supabase migration new init
pnpm supabase db reset                   # applies migrations + seed.sql
pnpm supabase gen types typescript --local > packages/shared/src/db.types.ts
pnpm supabase functions new push-dispatch   # ...repeat for each function
pnpm supabase functions serve --env-file supabase/.env.local

# dev build on emulator/phone (required: MMKV, Google sign-in)
cd apps/mobile
npx expo prebuild --platform android
npx expo run:android                      # installs dev client and starts Metro

# deploy to a hosted project
pnpm supabase link --project-ref <staging-ref>
pnpm supabase db push
pnpm supabase functions deploy push-dispatch account-delete health
pnpm supabase secrets set --env-file supabase/.env.staging
```

---

## 16. Repository structure and conventions

```
mantapa/
  apps/mobile/                      # Expo app (section 12.2)
  packages/shared/                  # zod schemas, db.types.ts, money/date utils, error codes (used by app + functions)
  supabase/
    config.toml
    migrations/                     # 0001_init.sql, 0002_rls.sql, 0003_functions.sql, 0004_cron.sql ...
    functions/_shared/  push-dispatch/  account-delete/  health/
    tests/                          # pgTAP: rls.test.sql, booking_overlap.test.sql, reviews.test.sql, payments.test.sql
    seed.sql                        # 8 halls across Udupi/Manipal/Mangaluru/Bengaluru, slot rules, users per role, sample bookings/reviews
  e2e/maestro/                      # flows: browse.yaml, book_instant.yaml, book_approval.yaml, cancel.yaml, review.yaml, manager_edit.yaml
  scripts/                          # concurrency-test.ts, seed-photos.ts, backup.sh
  .github/workflows/                # ci.yml, release-android.yml, keepalive.yml, backup.yml
  docs/                             # ADRs, runbooks (payment incident, restore backup)
  PRD.md  CLAUDE.md  README.md
```

Conventions: TypeScript strict; ESLint + Prettier; Conventional Commits (`feat:`, `fix:`); branch `main` (protected) + feature branches; PR checklist includes RLS/grant review for any migration; migrations are append-only; every error code defined once in `packages/shared/errors.ts`.

---

## 17. Build plan

Estimates assume one developer with Claude Code help; adjust to your pace.

### Phase 0 — Setup (2–3 days)
- Install tools (15.1), create accounts (15.2), monorepo skeleton, lint/format, CI skeleton.
- Expo app boots on emulator **as a dev build** with NativeWind and fonts.
- Local Supabase running; types generation script.
- **Exit:** CI green; dev build runs on a real Android phone.

### Phase 1 — Foundation (1 week)
- Migrations: profiles, halls, photos, slot_rules, overrides, blocks, audit, RLS + grants, storage buckets/policies.
- Auth: email/password, verification, reset, Google sign-in, TOTP enroll/challenge, auth gate, profile screen.
- Design system components + theme (light/dark), i18n scaffold.
- Manager: hall wizard (draft autosave, photo compression/upload), submit for review. Admin: verification queue.
- Customer: Explore (search RPC, filters, FlashList, cache), Hall details.
- **Exit:** Manager creates hall → admin approves → customer finds it. pgTAP RLS tests pass.

### Phase 2 — Calendar and booking (1–1.5 weeks)
- `get_availability`, `assert_slot_valid`, `compute_quote`, `create_booking`, approve/reject, blocks, expiry cron, booking_events.
- AvailabilityMonth component, slot cards, hourly picker, event details, review screen (approval mode end-to-end).
- My Bookings, Booking detail, Manager Today/Calendar/Requests.
- Concurrency test script.
- **Exit:** 50-parallel test → exactly 1 winner; holds expire; approval flow works; blocks respected.

### Phase 3 — Payments (1–1.5 weeks)
- UPI setup step, `get_payment_details`, `submit_payment_proof`, `confirm_payment` / `reject_payment`, payment timers cron, private payment buckets.
- Pay screen (UPI deep link, QR, copy buttons, UTR + screenshot), waiting state with Realtime + polling, receipt PDF.
- Cancellation quote + refunds, balance payment, manager payment views.
- Walk-in bookings, refunds by UPI, disputes, admin Payment issues.
- **Exit:** All payment scenarios in 18.2 pass, including app-killed-after-submit and reused UTRs.

### Phase 4 — Feedback (4–5 days)
- Completion cron, feedback invite, review form with disclosure, public reviews RPC, manager feedback dashboard + trend, report/moderation, rating aggregates.
- **Exit:** 4–5★ public after moderation; 1–3★ visible only to manager; tests pass.

### Phase 5 — Notifications, offline, polish (1 week)
- Push tokens, `push-dispatch`, prefs, reminders, in-app inbox.
- Offline persistence + banners; version gate; OTA updates; Sentry.
- Accessibility pass, empty/error/loading states everywhere, dark mode QA, performance budget check, APK size check.
- **Exit:** Performance table (12.4) met on a mid-range phone.

### Phase 6 — Release (3–4 days)
- Production Supabase project, secrets, webhook URLs, keystore, release workflow, privacy policy/terms pages (hosted as GitHub Pages), seed real halls.
- Beta with 5–10 real users and 2–3 real halls (test mode payments first, then live after KYC).
- **Exit:** Acceptance checklist (section 21) all ticked; `v1.0.0` on GitHub Releases.

---

## 18. Testing strategy and test matrix

### 18.1 Layers
| Layer | Tool | What |
|---|---|---|
| DB | pgTAP (`pnpm supabase test db`) | RLS on every table, policy behavior per role, overlap constraint, expiry, quote math, review visibility, refund math |
| Functions | Deno test | Secret checks, error contract, push batching, account deletion (Expo faked) |
| Unit | Jest + React Native Testing Library | Formatters (₹, dates), zod schemas, components' states |
| E2E | Maestro on emulator + real phone | Core flows (section 16 list) |
| Concurrency | `scripts/concurrency-test.ts` | 50 parallel bookings for one slot |
| Manual | Checklist | TalkBack, font scaling 1.3×, dark mode, offline, low-end device, slow 3G (emulator network throttling) |

### 18.2 Required scenarios (from both PDFs + v2 additions)
| Scenario | Expected |
|---|---|
| Two users select the same slot | One confirms; other sees "This slot was just booked" and can pick another |
| Full day vs Morning on same date | Overlap rejected by constraint |
| No UPI app on the phone | Clear message; customer scans the QR from another phone or pays the UPI ID |
| UTR not 12 digits / no screenshot | `UTR_INVALID` / `PROOF_REQUIRED`; nothing saved |
| Same UTR on a second booking (any spacing) | `UTR_ALREADY_USED`, even if the first payment was rejected |
| Proof after the hold / payment window ended | `PAYMENT_WINDOW_CLOSED`; slot released |
| Proof submitted, app closed | Booking `payment_submitted`, slot stays blocked, never expires; reopening shows "Waiting for the hall" |
| Manager confirms (after checking the bank app) | Booking confirmed; one notification each; decision audited |
| Manager rejects (reason) | Booking rejected, slot freed, customer sees the reason and can report "I paid" (admin dispute) |
| Manager does not respond | Reminder at 12 h, admin alert + Payment issues at 24 h; no auto-cancel |
| Customer tries to confirm own payment / change an amount / upload for someone else's booking | Denied by RPC, table grants and storage policies |
| Manager edits fee | New price for future bookings; existing snapshot unchanged |
| Manager edits timings | Customer page updates; existing bookings unaffected |
| Manager blocks a date with an existing booking | Rejected with clear message |
| Approval: no response in 24 h | Request expires, customer notified |
| Customer cancels 10 days before (50% tier) | Exact refund shown before confirm; refund UPI ID required; refund due within 7 days |
| Manager cancels | 100% refund due, reason shown to customer, customer adds refund UPI ID |
| Manager marks refund sent (UTR) | Customer notified; "received" closes it, "not received" opens an admin dispute |
| Refund not sent in 7 days | Overdue for the manager, admins alerted, listed in Payment issues |
| Walk-in booking over an existing hold | `SLOT_TAKEN` (same constraint + lock) |
| Review 5★/4★ | Public after moderation; manager sees it |
| Review 3★/2★/1★ | Not public; in manager dashboard only |
| Review on non-completed booking / second review | Rejected |
| Customer tries to edit another hall / view another's booking | Denied by backend |
| Manager tries to see private reviews of another hall | Denied |
| Admin action without 2FA | Denied |
| No available slots | Clear empty state |
| Offline browsing | Cached halls/bookings visible; booking disabled with message |
| Network error mid-checkout | Clear message; no duplicate booking (idempotency key) |
| App version below minimum | Blocking update screen |

---

## 19. CI/CD and releasing to GitHub Releases

### 19.1 `ci.yml` (on PR and push)
1. `pnpm install --frozen-lockfile`
2. `pnpm lint && pnpm typecheck && pnpm test`
3. Start Supabase CLI in the runner → `supabase db reset` → `supabase test db` → `supabase db lint`
4. Deno lint/test for functions

### 19.2 `release-android.yml` (on tag `v*.*.*`)
1. Checkout, setup Node/pnpm/JDK 17, cache Gradle.
2. Write `.env` from secrets (prod), decode keystore from `ANDROID_KEYSTORE_BASE64`.
3. `npx expo prebuild --platform android --clean`
4. `cd android && ./gradlew assembleRelease` with ABI splits → `app-arm64-v8a-release.apk` and universal APK.
5. Upload Sentry source maps.
6. Create GitHub Release with changelog and both APKs (`softprops/action-gh-release`).
7. Update `app_config.latest_version` and `latest_apk_url` in prod DB (service role secret).

`android/app/build.gradle` essentials (via config plugin so prebuild keeps them): `enableProguardInReleaseBuilds=true`, `shrinkResources true`, ABI `splits { abi { enable true; include "arm64-v8a","armeabi-v7a"; universalApk true } }`, `versionCode` from tag.

### 19.3 OTA updates
- `expo-updates` with channels `staging` / `production`; `eas update --channel production` for JS-only fixes. Runtime version policy `appVersion` so native changes require a new APK.

### 19.4 Install notes for users (in README and release notes)
Enable "Install unknown apps" for the browser; Play Protect may warn for sideloaded apps — expected until Play Store release.

---

## 20. Operations

- **Monitoring**: Sentry (app crashes, slow screens; function errors). Supabase logs. Daily admin digest notification: stuck payments, refund failures, holds expired count.
- **Keep-alive** (`keepalive.yml`): GitHub Actions cron every 2 days calls `health` on both projects (free tier pauses after 7 idle days).
- **Backups** (`backup.yml`): nightly `pg_dump` of prod, encrypted with `age`, stored as a private release asset or in a private bucket; keep 14 days. Monthly restore drill into staging.
- **Runbooks** in `docs/`: payment disputes (customer paid, manager rejected); refund not received; manager not verifying; Supabase paused; key rotation; restoring a backup.
- **When to upgrade**: move prod to Supabase Pro once live payments start (no pausing, daily backups, more resources).

---

## 21. Acceptance checklist (definition of done)

- [ ] Manager can register, sign in, and edit their own hall profile, photos, fees, timings, facilities and food info; changes reflect on the customer page with success/error messages.
- [ ] Admin verifies halls before they're public; admin actions require 2FA.
- [ ] Customer can browse/search/filter and sees total price and advance **before** paying.
- [ ] Calendar is accurate; two users can never hold overlapping confirmed bookings (DB-enforced, concurrency test passes).
- [ ] Holds expire and release automatically.
- [ ] Instant and approval modes both work per hall.
- [ ] Booking details, advance status, remaining balance and receipt visible to the customer and the authorised manager.
- [ ] A booking with an advance is confirmed only by the hall manager confirming the UPI payment; UTRs are unique; late, repeated or faked proofs never confirm anything on their own.
- [ ] Unverified payments are escalated (12 h reminder, 24 h admin alert) and never auto-cancelled.
- [ ] Refunds follow the published policy, are sent by UPI with a UTR within 7 days and show status (due/sent/received/disputed).
- [ ] Reviews only for completed bookings, one per booking, integers 1–5; 4–5★ public after moderation, 1–3★ manager-only; disclosure shown.
- [ ] Notifications delivered in-app and via push per preferences.
- [ ] Offline browsing of cached data works; no data loss during normal navigation.
- [ ] Light and dark mode correct; accessibility checks pass.
- [ ] Performance budget met (APK ≤ 25 MB arm64, cold start < 2 s, 60 fps lists).
- [ ] RLS on every table, explicit grants, secrets only server-side, audit log populated.
- [ ] Privacy policy, terms, account deletion live.
- [ ] Signed APK published on GitHub Releases; version gate and OTA working.

---

## 22. Skills to learn and how to use Claude Code here

### 22.1 Skills (learn in this order, just in time)
1. TypeScript (strict mode, generics, discriminated unions for status types).
2. React fundamentals + hooks; React Native layout (flexbox), Expo Router.
3. NativeWind/Tailwind utility styling; Reanimated basics (shared values, `withSpring`).
4. TanStack Query (queries, mutations, invalidation, persistence).
5. PostgreSQL: constraints (exclusion with `btree_gist`), transactions, `plpgsql`, indexes, `tstzrange`.
6. Supabase: RLS policies, `security definer` safety, Auth (MFA, idToken sign-in), Storage policies, Edge Functions, pg_cron.
7. UPI: VPAs, the `upi://pay` deep link, UTR/RRN references, how managers find a payment in their bank app.
8. Testing: pgTAP, Jest/RNTL, Maestro.
9. Android build basics: Gradle, keystores, ABI splits, R8; GitHub Actions.

### 22.2 Claude Code workflow (in VS Code)
- Keep a `CLAUDE.md` at repo root: stack, folder map, "money/availability logic lives in SQL only", error-code file location, commands (`pnpm supabase db reset`, `npx expo run:android`), and the design tokens summary.
- Work phase by phase from section 17; give Claude one vertical slice at a time ("Implement `get_availability` + pgTAP tests per PRD §5.2 and §10.5").
- Always ask for tests with each SQL function and run them before moving on.
- For UI work, ask Claude to apply the **frontend-design** skill guidance and the tokens in §13; review on a real phone with scrcpy.
- Optional: connect the Supabase MCP server to let Claude inspect schemas in staging (never prod with write access).
- Review every migration diff for RLS + grants yourself before merging.

---

## 23. Roadmap after v1
- v1.1: Kannada UI, WhatsApp notifications (via a BSP), coupons, manager analytics (occupancy, revenue by month).
- v1.2: Play Store release (AAB, data safety form), iOS build (same codebase).
- v2: Web app with Expo Router web (customer browse/booking) and manager web dashboard; desktop via the web app (PWA) or Tauri wrapper. Shared `packages/shared` already prepared.
- Later: multi-hall venues with sub-spaces, add-ons marketplace (decorators, caterers), dynamic seasonal pricing, GST invoicing.

---

## 24. Open risks and decisions to revisit
| Risk | Impact | Mitigation |
|---|---|---|
| Faked payment screenshots / slow managers | False confirmations, blocked slots | Manager must find the UTR in their bank app; unique UTRs; 12 h / 24 h escalation; disputes; consider a gateway later if volume needs automatic confirmation |
| Supabase free-tier limits (500 MB DB, 1 GB storage, 5 GB egress) | Outage at growth | Image compression (incl. payment screenshots), column selection; upgrade to Pro at launch |
| Hiding low reviews (client rule) | Trust/legal exposure | Mandatory disclosure; config flag to show all |
| Sideloaded APK trust | Lower installs | Clear install guide; Play Store in v1.2 |
| Single developer bus factor | Delays | ADRs, runbooks, CLAUDE.md, tests |
| Manager data quality (wrong prices/timings) | Disputes | Wizard validation, admin verification, price snapshot, audit log |

---
*End of PRD. Build it phase by phase; every money, availability and visibility rule lives in the database.*
