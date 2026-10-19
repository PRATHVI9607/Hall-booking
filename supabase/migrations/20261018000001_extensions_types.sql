-- Mantapa: extensions, enum types and pure validators (PRD §10.1).

create extension if not exists btree_gist with schema extensions;
create extension if not exists pg_trgm    with schema extensions;
create extension if not exists pgcrypto   with schema extensions;
create extension if not exists pg_net     with schema extensions;
create extension if not exists pg_cron;
create extension if not exists supabase_vault with schema vault;

create type public.hall_status    as enum ('draft','pending_review','active','suspended','rejected');
-- payment_submitted: the customer paid the manager by UPI and sent the UTR + screenshot; the
-- slot stays blocked until the manager confirms or rejects (PRD §6).
create type public.booking_status as enum ('held','pending_approval','awaiting_payment','payment_submitted',
                                           'confirmed','completed','cancelled','expired','rejected');
-- A UPI payment proof (or a manager-recorded walk-in payment) and the manager's verdict.
create type public.payment_status as enum ('submitted','confirmed','rejected');
create type public.slot_kind      as enum ('session','hourly');
create type public.moderation     as enum ('approved','pending','hidden');

-- Cancellation tiers: 1..20 of {min_hours_before >= 0, refund_pct 0..100}, (PRD §6.7).
create function public.valid_cancellation_tiers(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'array'
     and jsonb_array_length(p) between 1 and 20
     and not exists (
       select 1 from jsonb_array_elements(p) t
        where jsonb_typeof(t) <> 'object'
           or jsonb_typeof(t->'min_hours_before') <> 'number'
           or jsonb_typeof(t->'refund_pct') <> 'number'
           or (t->>'min_hours_before')::numeric < 0
           or (t->>'refund_pct')::numeric not between 0 and 100
           or (t->>'refund_pct')::numeric <> trunc((t->>'refund_pct')::numeric))
$$;

-- Extras: up to 30 of {code (<= 40), label (<= 60), amount (integer paise 0..₹1 crore), mandatory boolean}.
create function public.valid_extras(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'array'
     and jsonb_array_length(p) <= 30
     and not exists (
       select 1 from jsonb_array_elements(p) e
        where jsonb_typeof(e) <> 'object'
           or coalesce(e->>'code', '') = ''
           or coalesce(e->>'label', '') = ''
           or char_length(e->>'code') > 40
           or char_length(e->>'label') > 60
           or jsonb_typeof(e->'amount') <> 'number'
           or (e->>'amount')::numeric not between 0 and 1000000000
           or (e->>'amount')::numeric <> trunc((e->>'amount')::numeric)
           or jsonb_typeof(coalesce(e->'mandatory', 'false'::jsonb)) <> 'boolean')
$$;

-- UPI virtual payment address (VPA), NPCI style: handle@bank, e.g. 'asha.rao-1@okhdfc'.
-- Case-insensitive; the same pattern lives in packages/shared (upiIdSchema).
create function public.valid_upi_id(p text) returns boolean
language sql immutable set search_path = '' as $$
  -- Postgres caps regex repeats at 255, so the 256-character limit is a separate length check.
  select coalesce(p ~ '^[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9]{1,63}$'
                  and char_length(split_part(p, '@', 1)) <= 256, false)
$$;

-- UTR (UPI transaction reference) as stored: spaces removed, upper case. Valid = 12 digits.
create function public.normalize_utr(p text) returns text
language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(p, ''), '\s', '', 'g'))
$$;
