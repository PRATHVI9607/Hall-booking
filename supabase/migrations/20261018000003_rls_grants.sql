-- Mantapa: helper predicates, RLS on every table, explicit grants (PRD §10.3, §10.4, F22).
--
-- Rule: clients READ through RLS and WRITE only low-risk owner-scoped rows directly
-- (profile name/prefs, hall drafts, photos, slot rules, overrides). Everything touching money,
-- availability, status or visibility goes through security definer RPCs.

-- Start from zero: no implicit privileges for client roles, now or for future objects.
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
-- The built-in EXECUTE-to-PUBLIC default can only be removed globally, not per schema.
alter default privileges revoke execute on functions from public;

-- ---------------------------------------------------------------- helpers

-- Admin = profile flag AND a TOTP-verified session (aal2), F20.
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_admin and p.disabled_at is null
                     from public.profiles p where p.id = auth.uid()), false)
     and coalesce(auth.jwt()->>'aal', '') = 'aal2'
$$;

create function public.manages_hall(h uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.halls where id = h and manager_id = auth.uid())
$$;

create function public.is_manager() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_manager and p.disabled_at is null
                     from public.profiles p where p.id = auth.uid()), false)
$$;

-- Customer phone: the customer and admins always; the hall's manager only once the booking
-- is confirmed or completed (F21). Safe to call with any id: it enforces the rule itself.
create function public.booking_contact_phone(p_booking_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
           when b.customer_id = auth.uid() or public.is_admin()
             or (h.manager_id = auth.uid() and b.status in ('confirmed','completed'))
           then b.contact_phone
         end
    from public.bookings b
    join public.halls h on h.id = b.hall_id
   where b.id = p_booking_id
$$;

grant execute on function public.is_admin()                    to anon, authenticated, service_role;
grant execute on function public.manages_hall(uuid)            to anon, authenticated, service_role;
grant execute on function public.is_manager()                  to authenticated, service_role;
grant execute on function public.booking_contact_phone(uuid)   to authenticated, service_role;
grant execute on function public.valid_cancellation_tiers(jsonb) to anon, authenticated, service_role;
grant execute on function public.valid_extras(jsonb)             to anon, authenticated, service_role;
grant execute on function public.valid_upi_id(text)              to anon, authenticated, service_role;
grant execute on function public.normalize_utr(text)             to authenticated, service_role;

-- ---------------------------------------------------------------- enable RLS everywhere
alter table public.profiles        enable row level security;
alter table public.halls           enable row level security;
alter table public.hall_photos     enable row level security;
alter table public.slot_rules      enable row level security;
alter table public.date_overrides  enable row level security;
alter table public.hall_blocks     enable row level security;
alter table public.bookings        enable row level security;
alter table public.booking_events  enable row level security;
alter table public.payments        enable row level security;
alter table public.refunds         enable row level security;
alter table public.payment_disputes enable row level security;
alter table public.reviews         enable row level security;
alter table public.review_versions enable row level security;
alter table public.review_reports  enable row level security;
alter table public.notifications   enable row level security;
alter table public.push_tokens     enable row level security;
alter table public.audit_log       enable row level security;
alter table public.app_config      enable row level security;
alter table public.rate_limits     enable row level security;

-- service_role (Edge Functions) bypasses RLS but still needs table privileges.
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- ---------------------------------------------------------------- profiles
grant select on public.profiles to authenticated;
grant update (full_name, phone, avatar_path, notification_prefs) on public.profiles to authenticated;

create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- ---------------------------------------------------------------- halls
grant select on public.halls to anon, authenticated;
grant insert, update on public.halls to authenticated;
-- guard_hall_columns() (trigger) blocks direct changes to status, ratings, payout fields.

create policy halls_public_read on public.halls for select to anon, authenticated
  using (status = 'active' or manager_id = auth.uid() or public.is_admin());
create policy halls_owner_insert on public.halls for insert to authenticated
  with check (manager_id = auth.uid() and status = 'draft' and public.is_manager());
create policy halls_owner_update on public.halls for update to authenticated
  using (manager_id = auth.uid() or public.is_admin())
  with check (manager_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------- hall children
-- Readable whenever the parent hall is readable (subquery runs under halls RLS).
grant select on public.hall_photos, public.slot_rules, public.date_overrides to anon, authenticated;
grant insert, update, delete on public.hall_photos, public.slot_rules, public.date_overrides to authenticated;

create policy hall_photos_read on public.hall_photos for select to anon, authenticated
  using (exists (select 1 from public.halls h where h.id = hall_id));
create policy hall_photos_write on public.hall_photos for all to authenticated
  using (public.manages_hall(hall_id) or public.is_admin())
  with check (public.manages_hall(hall_id) or public.is_admin());

create policy slot_rules_read on public.slot_rules for select to anon, authenticated
  using (exists (select 1 from public.halls h where h.id = hall_id));
create policy slot_rules_write on public.slot_rules for all to authenticated
  using (public.manages_hall(hall_id) or public.is_admin())
  with check (public.manages_hall(hall_id) or public.is_admin());

create policy date_overrides_read on public.date_overrides for select to anon, authenticated
  using (exists (select 1 from public.halls h where h.id = hall_id));
create policy date_overrides_write on public.date_overrides for all to authenticated
  using (public.manages_hall(hall_id) or public.is_admin())
  with check (public.manages_hall(hall_id) or public.is_admin());

-- Blocks: reasons are private. Created only via create_block() (lock + conflict check);
-- removing a block can never create a conflict, so direct delete is allowed.
grant select, delete on public.hall_blocks to authenticated;
create policy hall_blocks_read on public.hall_blocks for select to authenticated
  using (public.manages_hall(hall_id) or public.is_admin());
create policy hall_blocks_delete on public.hall_blocks for delete to authenticated
  using (public.manages_hall(hall_id) or public.is_admin());

-- ---------------------------------------------------------------- bookings
-- No client writes. contact_phone is NOT granted: read it via manager_bookings_v (F21).
-- Keep this column list in sync when adding columns to bookings.
grant select (id, code, hall_id, customer_id, slot_rule_id, starts_at, ends_at, block_range, status,
              expires_at, event_type, guest_count, contact_name, notes, price_snapshot, total_paise,
              advance_paise, balance_paise, balance_due_at, balance_paid, balance_paid_at,
              policy_snapshot, idempotency_key, cancelled_by, cancel_reason, walk_in, issue_kind,
              issue_note, issue_at, created_at, updated_at)
  on public.bookings to authenticated;
create policy bookings_read on public.bookings for select to authenticated
  using (customer_id = auth.uid() or public.manages_hall(hall_id) or public.is_admin());

-- security_invoker: bookings RLS decides the rows; booking_contact_phone() decides the phone.
create view public.manager_bookings_v with (security_invoker = true) as
select b.id, b.code, b.hall_id, h.name as hall_name, b.customer_id, b.slot_rule_id,
       b.starts_at, b.ends_at, b.status, b.expires_at, b.event_type, b.guest_count,
       b.contact_name, public.booking_contact_phone(b.id) as contact_phone, b.notes,
       b.price_snapshot, b.total_paise, b.advance_paise, b.balance_paise, b.balance_due_at,
       b.balance_paid, b.balance_paid_at, b.policy_snapshot, b.cancelled_by, b.cancel_reason,
       b.walk_in, b.issue_kind, b.issue_note, b.issue_at, b.created_at, b.updated_at
  from public.bookings b
  left join public.halls h on h.id = b.hall_id;
revoke all on public.manager_bookings_v from anon, authenticated;
grant select on public.manager_bookings_v to authenticated, service_role;

grant select on public.booking_events to authenticated;
create policy booking_events_read on public.booking_events for select to authenticated
  using (exists (select 1 from public.bookings b where b.id = booking_id));

-- ---------------------------------------------------------------- payments / refunds / disputes
-- Readable by whoever can read the booking (its customer, the hall's manager, aal2 admins).
-- Writes only through definer RPCs (submit_payment_proof, confirm_payment, cancel_booking, ...):
-- a customer can never set a status or an amount.
grant select on public.payments, public.refunds, public.payment_disputes to authenticated;
create policy payments_read on public.payments for select to authenticated
  using (exists (select 1 from public.bookings b where b.id = booking_id));
create policy refunds_read on public.refunds for select to authenticated
  using (exists (select 1 from public.bookings b where b.id = booking_id));
create policy payment_disputes_read on public.payment_disputes for select to authenticated
  using (exists (select 1 from public.bookings b where b.id = booking_id));

-- ---------------------------------------------------------------- reviews (NO public select, F8)
grant select on public.reviews, public.review_versions, public.review_reports to authenticated;
create policy reviews_read on public.reviews for select to authenticated
  using (customer_id = auth.uid() or public.manages_hall(hall_id) or public.is_admin());
create policy review_versions_read on public.review_versions for select to authenticated
  using (exists (select 1 from public.reviews r
                  where r.id = review_id and (r.customer_id = auth.uid() or public.is_admin())));
create policy review_reports_read on public.review_reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------- notifications / push tokens
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy notifications_read on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, delete on public.push_tokens to authenticated;
create policy push_tokens_read on public.push_tokens for select to authenticated
  using (user_id = auth.uid());
create policy push_tokens_delete on public.push_tokens for delete to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------- admin-only reads
grant select on public.audit_log to authenticated;
create policy audit_log_read on public.audit_log for select to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------- app config (public read)
grant select on public.app_config to anon, authenticated;
create policy app_config_read on public.app_config for select to anon, authenticated
  using (true);

-- rate_limits: RLS on, no policies, no client grants (service role only).

-- Realtime: the app subscribes to its booking rows and notification inbox (PRD §6.2).
-- Realtime applies RLS and column privileges, so contact_phone is never streamed.
alter publication supabase_realtime add table public.bookings, public.notifications;
