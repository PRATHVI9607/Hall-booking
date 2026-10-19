-- Mantapa: core tables, constraints and indexes (PRD §10.2).
-- Money is integer paise everywhere. Times are timestamptz; local times (slot rules) are
-- interpreted in halls.timezone.

-- profiles.id intentionally has no FK to auth.users: when an account is deleted (DPDP, §14.2)
-- the profile stays as an anonymised tombstone so financial records (bookings, payments)
-- keep a valid customer_id. See handle_deleted_user().
create table public.profiles (
  id uuid primary key,
  full_name text not null default '' check (char_length(full_name) <= 120),
  phone text check (phone is null or phone ~ '^\+?[0-9]{10,15}$'),
  avatar_path text check (avatar_path is null or char_length(avatar_path) <= 300),
  is_manager boolean not null default false,
  is_admin boolean not null default false,
  notification_prefs jsonb not null default '{}'::jsonb check (jsonb_typeof(notification_prefs) = 'object'),
  disabled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.halls (
  id uuid primary key default gen_random_uuid(),
  manager_id uuid not null references public.profiles(id),
  status public.hall_status not null default 'draft',
  name text not null check (char_length(name) between 2 and 120),
  slug text unique check (slug is null or slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  hall_type text,
  description text check (char_length(description) <= 4000),
  contact_phone text check (contact_phone is null or contact_phone ~ '^\+?[0-9]{10,15}$'),
  address text, locality text, city text, pincode text check (pincode is null or pincode ~ '^[1-9][0-9]{5}$'),
  -- lat/lng instead of PostGIS geography: haversine is enough for "Nearest" sort and keeps
  -- PostGIS (and its lint noise) out of the project.
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  maps_url text,
  timezone text not null default 'Asia/Kolkata',
  min_guests int check (min_guests is null or min_guests > 0),
  max_guests int not null check (max_guests > 0),
  layouts jsonb not null default '[]' check (jsonb_typeof(layouts) = 'array'),
  facilities text[] not null default '{}',
  food jsonb not null default '{}' check (jsonb_typeof(food) = 'object'),
  rules text check (char_length(rules) <= 4000),
  allowed_event_types text[] not null default '{}',
  requires_approval boolean not null default false,
  approval_response_hours int not null default 24 check (approval_response_hours between 1 and 168),
  payment_window_hours int not null default 12 check (payment_window_hours between 1 and 72),
  -- Instant halls: minutes the customer has to pay by UPI and submit the proof.
  hold_minutes int not null default 30 check (hold_minutes between 15 and 120),
  -- Hours the manager has to confirm or reject a submitted payment (reminder at half, admins after).
  payment_review_hours int not null default 24 check (payment_review_hours between 6 and 72),
  buffer_minutes int not null default 60 check (buffer_minutes between 0 and 1440),
  min_lead_hours int not null default 24 check (min_lead_hours between 0 and 2160),
  max_advance_days int not null default 365 check (max_advance_days between 1 and 730),
  advance_type text not null default 'percent' check (advance_type in ('percent','fixed')),
  advance_value int not null default 30 check (advance_value > 0),   -- % (1..100) or paise
  deposit_paise int not null default 0 check (deposit_paise >= 0),
  deposit_collect text not null default 'at_hall' check (deposit_collect in ('at_hall','none')),
  balance_due_days_before int not null default 7 check (balance_due_days_before between 0 and 365),
  extras jsonb not null default '[]' check (public.valid_extras(extras)),
  tax_percent numeric(5,2) not null default 0 check (tax_percent between 0 and 100),
  cancellation_tiers jsonb not null default
    '[{"min_hours_before":720,"refund_pct":100},{"min_hours_before":168,"refund_pct":50},{"min_hours_before":0,"refund_pct":0}]'
    check (public.valid_cancellation_tiers(cancellation_tiers)),
  public_rating_avg numeric(3,2),
  public_rating_count int not null default 0,
  -- Direct UPI (PRD §6): customers pay the advance to this VPA. Private: not granted to clients,
  -- read through get_hall_private() / get_payment_details(). The QR lives in the private
  -- payment-qr bucket under halls/{id}/.
  upi_id text check (upi_id is null or public.valid_upi_id(upi_id)),
  upi_payee_name text check (upi_payee_name is null or char_length(btrim(upi_payee_name)) between 1 and 100),
  upi_qr_path text check (upi_qr_path is null or upi_qr_path ~ ('^halls/' || id::text || '/[^/]+$')),
  manager_cancel_count int not null default 0,     -- reliability stat (§6.7)
  admin_note text,                                 -- last verification/suspension note
  submitted_at timestamptz,
  search tsvector generated always as (
    to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(locality,'') || ' ' || coalesce(city,''))) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (advance_type = 'fixed' or advance_value <= 100),
  check (min_guests is null or min_guests <= max_guests),
  check ((lat is null) = (lng is null)),
  -- A hall in review or taking bookings can always be paid (upi ready).
  constraint halls_upi_required check (status not in ('pending_review','active')
    or (upi_id is not null and upi_payee_name is not null and upi_qr_path is not null))
);
create index halls_search_idx on public.halls using gin (search);
create index halls_name_trgm_idx on public.halls using gin (name extensions.gin_trgm_ops);
create index halls_status_city_idx on public.halls (status, city);
create index halls_manager_idx on public.halls (manager_id);

create table public.hall_photos (
  id uuid primary key default gen_random_uuid(),
  hall_id uuid not null references public.halls on delete cascade,
  path text not null, thumb_path text not null, blurhash text,
  width int, height int,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index hall_photos_hall_idx on public.hall_photos (hall_id, position);

create table public.slot_rules (
  id uuid primary key default gen_random_uuid(),
  hall_id uuid not null references public.halls on delete cascade,
  kind public.slot_kind not null,
  label text check (char_length(label) <= 40),       -- 'Morning', 'Evening', 'Full day'
  weekdays int[] not null check (cardinality(weekdays) > 0 and weekdays <@ '{1,2,3,4,5,6,7}'),  -- ISO
  start_time time not null,
  end_time time not null,                            -- local; use '24:00' for midnight
  price_paise int check (price_paise >= 0),          -- session price
  price_per_hour_paise int check (price_per_hour_paise >= 0),
  min_hours int check (min_hours between 1 and 24),
  step_minutes int not null default 60 check (step_minutes in (30, 60)),
  day_cap_paise int check (day_cap_paise >= 0),      -- hourly: optional full-day price cap
  guest_cap int check (guest_cap > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time),
  check ((kind = 'session' and price_paise is not null)
      or (kind = 'hourly' and price_per_hour_paise is not null and min_hours is not null))
);
create index slot_rules_hall_idx on public.slot_rules (hall_id) where active;

create table public.date_overrides (
  hall_id uuid not null references public.halls on delete cascade,
  date date not null,
  closed boolean not null default false,
  price_multiplier numeric(4,2) not null default 1.0 check (price_multiplier > 0),
  note text,
  primary key (hall_id, date)
);

create table public.hall_blocks (
  id uuid primary key default gen_random_uuid(),
  hall_id uuid not null references public.halls on delete cascade,
  range tstzrange not null check (not isempty(range) and not lower_inf(range) and not upper_inf(range)),
  reason text not null check (char_length(reason) between 1 and 300),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint hall_blocks_no_overlap exclude using gist (hall_id with =, range with &&)
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,                         -- human booking ID, e.g. MNT-7KQ2-9F
  hall_id uuid not null references public.halls,
  customer_id uuid not null references public.profiles(id),
  slot_rule_id uuid references public.slot_rules on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  block_range tstzrange not null,                    -- [starts_at, ends_at + buffer)
  status public.booking_status not null,
  expires_at timestamptz,
  event_type text not null check (char_length(event_type) between 1 and 60),
  guest_count int not null check (guest_count > 0),
  contact_name text not null check (char_length(contact_name) between 1 and 120),
  contact_phone text not null,
  notes text check (char_length(notes) <= 1000),
  price_snapshot jsonb not null,
  total_paise int not null check (total_paise >= 0),
  advance_paise int not null check (advance_paise >= 0),
  balance_paise int not null check (balance_paise >= 0),
  balance_due_at timestamptz,
  balance_paid boolean not null default false,
  balance_paid_at timestamptz,
  policy_snapshot jsonb not null,
  idempotency_key uuid not null,
  cancelled_by uuid,
  cancel_reason text check (char_length(cancel_reason) <= 500),   -- also holds the rejection reason
  walk_in boolean not null default false,           -- created by the manager (create_walk_in_booking)
  issue_kind text check (issue_kind in ('no_show','issue')),   -- mark_booking_issue
  issue_note text check (char_length(issue_note) <= 500),
  issue_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (customer_id, idempotency_key),
  check (advance_paise + balance_paise = total_paise),
  check (lower(block_range) = starts_at and upper(block_range) >= ends_at),
  constraint no_overlap exclude using gist (hall_id with =, block_range with &&)
    where (status in ('held','pending_approval','awaiting_payment','payment_submitted','confirmed'))
);
create index bookings_customer_idx on public.bookings (customer_id, starts_at desc);
create index bookings_hall_idx on public.bookings (hall_id, starts_at);
create index bookings_expiry_idx on public.bookings (status, expires_at) where expires_at is not null;

create table public.booking_events (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.bookings on delete cascade,
  from_status public.booking_status,
  to_status public.booking_status not null,
  actor uuid,
  reason text,
  at timestamptz not null default now()
);
create index booking_events_booking_idx on public.booking_events (booking_id, at);

-- Advance payments, paid by UPI straight to the hall manager (PRD §6). A customer row is a proof
-- (UTR + screenshot) that the manager confirms or rejects after checking the bank app; a manager
-- row records a walk-in payment (cash, or UPI with an optional UTR).
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings,
  source text not null check (source in ('customer','manager')),
  method text not null check (method in ('upi','cash')),
  amount_paise int not null check (amount_paise > 0),
  -- normalize_utr()d; one UTR can back one payment only, ever (including rejected ones).
  utr text unique check (utr ~ '^[0-9]{12}$'),
  screenshot_path text check (screenshot_path ~ ('^bookings/' || booking_id::text || '/[^/]+$')),
  status public.payment_status not null,
  submitted_by uuid not null references public.profiles(id),
  review_due_at timestamptz,                         -- submitted_at + hall.payment_review_hours
  reminder_sent_at timestamptz,                      -- manager reminded at half the window
  escalated_at timestamptz,                          -- admins alerted once the window passed
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  reject_reason text check (char_length(reject_reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (method = 'upi' or utr is null),
  check (source = 'manager' or (method = 'upi' and utr is not null and screenshot_path is not null
                                and review_due_at is not null)),
  check ((status = 'rejected') = (reject_reason is not null)),
  check ((status = 'submitted') = (reviewed_at is null))
);
create index payments_booking_idx on public.payments (booking_id);
-- At most one live (submitted or confirmed) payment per booking.
create unique index payments_one_live_idx on public.payments (booking_id) where status in ('submitted','confirmed');
create index payments_review_idx on public.payments (review_due_at) where status = 'submitted';

-- Refunds the manager owes after a cancellation, sent by UPI (marked with the refund UTR) or paid
-- in cash at the hall (no UTR). due -> sent -> received | disputed (customer says it never arrived).
create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings,
  amount_paise int not null check (amount_paise > 0),
  reason text not null,
  customer_upi_id text check (customer_upi_id is null or public.valid_upi_id(customer_upi_id)),
  status text not null default 'due' check (status in ('due','sent','received','disputed')),
  method text check (method in ('upi','cash')),      -- set when marked sent
  due_by timestamptz not null default now() + interval '7 days',   -- overdue after this
  refund_utr text unique check (refund_utr ~ '^[0-9]{12}$'),
  sent_by uuid references public.profiles(id),
  sent_at timestamptz,
  received_at timestamptz,
  escalated_at timestamptz,                          -- admins alerted once overdue
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- due: nothing sent yet; sent by UPI: 12-digit UTR; sent in cash: no UTR.
  check ((status = 'due') = (method is null)),
  check ((method = 'upi') = (refund_utr is not null))
);
create index refunds_open_idx on public.refunds (due_by) where status in ('due','disputed');

-- "I paid but it was rejected" / "refund not received": the admin Payment issues list.
create table public.payment_disputes (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings,
  kind text not null check (kind in ('payment_rejected','refund_not_received')),
  note text not null check (char_length(note) between 1 and 1000),
  raised_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id),
  resolution text check (char_length(resolution) <= 1000),
  check ((resolved_at is null) = (resolution is null))
);
create unique index payment_disputes_open_idx on public.payment_disputes (booking_id, kind) where resolved_at is null;

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid unique not null references public.bookings,
  hall_id uuid not null references public.halls,
  customer_id uuid not null references public.profiles(id),
  rating smallint not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 1000),
  is_public_eligible boolean generated always as (rating >= 4) stored,
  moderation_status public.moderation not null default 'approved',
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index reviews_hall_idx on public.reviews (hall_id, created_at desc);

-- Every version of a review (insert + each edit/moderation change), §7.
create table public.review_versions (
  id bigint generated always as identity primary key,
  review_id uuid not null references public.reviews on delete cascade,
  rating smallint not null,
  comment text,
  moderation_status public.moderation not null,
  actor uuid,
  versioned_at timestamptz not null default now()
);
create index review_versions_review_idx on public.review_versions (review_id, versioned_at);

create table public.review_reports (
  review_id uuid not null references public.reviews on delete cascade,
  reporter_id uuid not null references public.profiles(id),
  reason text not null check (char_length(reason) between 1 and 500),
  created_at timestamptz not null default now(),
  primary key (review_id, reporter_id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  data jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.push_tokens (
  token text primary key check (char_length(token) between 1 and 255),
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text check (platform in ('android','ios','web')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);

create table public.audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id text not null,
  action text not null,
  actor uuid,
  old_data jsonb,
  new_data jsonb,
  at timestamptz not null default now()
);
create index audit_log_row_idx on public.audit_log (table_name, row_id, at desc);
create index audit_log_at_idx on public.audit_log (at desc);

-- keys: min_supported_version, latest_version, latest_apk_url, maintenance_banner, show_all_reviews
create table public.app_config (
  key text primary key,
  value jsonb not null,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

-- Per-user request counter for Edge Function rate limits (§14.1).
create table public.rate_limits (
  user_id uuid not null,
  bucket text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (user_id, bucket, window_start)
);
