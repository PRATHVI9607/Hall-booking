-- Mantapa: security hardening (docs/security.md). Every control here is exercised by
-- supabase/tests/security.test.sql and scripts/security-attack.ts.
--
-- 1. Disabled / deleted accounts lose access at once, not when their access token expires.
-- 2. halls: clients may write only the manager-editable columns (column grants), not just
--    "everything, minus what a trigger catches".
-- 3. Size and shape limits on every client-writable text/jsonb/array column (DoS, junk data,
--    dangerous links).
-- 4. UPI details changed on a live hall: the manager (account-takeover alarm) and admins (the
--    payee was verified at approval, not after) are told at once.
-- 5. Step-up auth: changing the UPI ID / payee / QR of a hall that left draft needs a fresh
--    sign-in (password or Google, within 5 minutes) and, with TOTP enrolled, an aal2 session.
--    QR objects are immutable in Storage, so the image cannot be swapped behind the check.

-- ======================================================================== 1. disabled accounts

-- False for a signed-in user whose profile is disabled (admin) or deleted (account-delete).
create function public.account_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.profiles p
                      where p.id = auth.uid() and (p.disabled_at is not null or p.deleted_at is not null))
$$;

-- PostgREST pre-request hook: runs before every table, view and RPC request. Access tokens stay
-- valid for up to jwt_expiry after an admin disables a user (refresh tokens are revoked by
-- admin_set_user_disabled); this refuses them meanwhile.
create function public.check_request() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.account_active() then raise exception 'NOT_ALLOWED'; end if;
end $$;

revoke all on function public.account_active(), public.check_request() from public;
grant execute on function public.account_active(), public.check_request() to anon, authenticated, service_role;

alter role authenticator set pgrst.db_pre_request = 'public.check_request';
notify pgrst, 'reload config';

-- Storage does not go through PostgREST: one restrictive policy covers every bucket.
create policy active_accounts_only on storage.objects as restrictive for all to authenticated
  using (public.account_active()) with check (public.account_active());

-- ======================================================================== 5. step-up auth

-- True when this session signed in with a first factor in the last 5 minutes. The amr timestamps
-- sit in the signed JWT and survive token refreshes, so only a real new sign-in counts (a modified
-- client cannot fake it). 'recovery' (reset link) and 'otp' (email code) do not count.
create function public.recent_sign_in() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
           select max((a->>'timestamp')::numeric)
             from jsonb_array_elements(case when jsonb_typeof(auth.jwt()->'amr') = 'array'
                                            then auth.jwt()->'amr' else '[]'::jsonb end) a
            where a->>'method' in ('password','oauth','id_token','sso/saml')), 0)
         >= extract(epoch from now()) - 300
$$;

-- RECENT_LOGIN_REQUIRED without a fresh sign-in; MFA_REQUIRED when TOTP is enrolled but this
-- session is not aal2 (the code was not entered after signing in).
create function public.assert_step_up() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.recent_sign_in() then raise exception 'RECENT_LOGIN_REQUIRED'; end if;
  if exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
     and coalesce(auth.jwt()->>'aal', '') <> 'aal2' then
    raise exception 'MFA_REQUIRED';
  end if;
end $$;
revoke all on function public.recent_sign_in(), public.assert_step_up() from public, anon;
grant execute on function public.recent_sign_in(), public.assert_step_up() to authenticated, service_role;

-- ======================================================================== 2. halls column grants

-- Status, ratings, admin note, review timestamps and the owner are set only by definer RPCs
-- (guard_hall_columns stays as a second line). Keep this list in sync with new hall columns.
revoke insert, update on public.halls from authenticated;
grant update (name, slug, hall_type, description, contact_phone, address, locality, city, pincode,
              lat, lng, maps_url, timezone, min_guests, max_guests, layouts, facilities, food, rules,
              allowed_event_types, requires_approval, approval_response_hours, payment_window_hours,
              hold_minutes, payment_review_hours, buffer_minutes, min_lead_hours, max_advance_days,
              advance_type, advance_value, deposit_paise, deposit_collect, balance_due_days_before,
              extras, tax_percent, cancellation_tiers, upi_id, upi_payee_name, upi_qr_path)
  on public.halls to authenticated;
grant insert (manager_id, name, slug, hall_type, description, contact_phone, address, locality, city,
              pincode, lat, lng, maps_url, timezone, min_guests, max_guests, layouts, facilities, food,
              rules, allowed_event_types, requires_approval, approval_response_hours,
              payment_window_hours, hold_minutes, payment_review_hours, buffer_minutes, min_lead_hours,
              max_advance_days, advance_type, advance_value, deposit_paise, deposit_collect,
              balance_due_days_before, extras, tax_percent, cancellation_tiers, upi_id,
              upi_payee_name)
  on public.halls to authenticated;

create or replace function public.guard_hall_columns() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'VALIDATION_FAILED';
  end if;
  if current_user not in ('anon', 'authenticated') then return new; end if;

  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.public_rating_avg is not null or new.public_rating_count <> 0
       or new.manager_cancel_count <> 0 or new.admin_note is not null or new.submitted_at is not null then
      raise exception 'NOT_ALLOWED';
    end if;
  elsif new.id is distinct from old.id
     or new.status is distinct from old.status
     or new.manager_id is distinct from old.manager_id
     or new.public_rating_avg is distinct from old.public_rating_avg
     or new.public_rating_count is distinct from old.public_rating_count
     or new.manager_cancel_count is distinct from old.manager_cancel_count
     or new.admin_note is distinct from old.admin_note
     or new.submitted_at is distinct from old.submitted_at then
    raise exception 'NOT_ALLOWED';
  end if;
  -- Where customers' money goes: step-up auth once the hall has left draft (section 5).
  if tg_op = 'UPDATE' and old.status <> 'draft'
     and (old.upi_id, old.upi_payee_name, old.upi_qr_path)
         is distinct from (new.upi_id, new.upi_payee_name, new.upi_qr_path) then
    perform public.assert_step_up();
  end if;
  return new;
end $$;

-- QR images are immutable: a new QR is a new object (then halls.upi_qr_path, step-up checked);
-- the object a hall points at cannot be overwritten or deleted, so it cannot be swapped either.
create function public.can_delete_payment_qr(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.can_write_hall_photo(p_name)
     and not exists (select 1 from public.halls h where h.upi_qr_path = p_name)
$$;
revoke all on function public.can_delete_payment_qr(text) from public, anon;
grant execute on function public.can_delete_payment_qr(text) to authenticated, service_role;

drop policy payment_qr_update on storage.objects;
drop policy payment_qr_delete on storage.objects;
create policy payment_qr_delete on storage.objects for delete to authenticated
  using (bucket_id = 'payment-qr' and public.can_delete_payment_qr(name));

-- ======================================================================== 3. size and shape limits

-- Every element of p is at most p_len characters and there are at most p_n of them.
create function public.valid_text_array(p text[], p_n int, p_len int) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(cardinality(p), 0) <= p_n
     and not exists (select 1 from unnest(p) x where char_length(x) > p_len)
$$;
revoke all on function public.valid_text_array(text[], int, int) from public;
grant execute on function public.valid_text_array(text[], int, int) to authenticated, service_role;

alter table public.halls
  add constraint halls_text_sizes check (
    char_length(hall_type) <= 60 and char_length(address) <= 300 and char_length(locality) <= 120
    and char_length(city) <= 120 and char_length(slug) <= 140),
  -- Opened with Linking.openURL: only web links and geo: pins, never upi:, intent:, mantapa: ...
  add constraint halls_maps_url check (maps_url is null
    or (char_length(maps_url) <= 500 and maps_url ~* '^(https?://[^\s]+|geo:-?[0-9][^\s]*)$')),
  add constraint halls_lists check (
    public.valid_text_array(facilities, 60, 60) and public.valid_text_array(allowed_event_types, 20, 60)),
  add constraint halls_json_sizes check (
    jsonb_array_length(layouts) <= 20 and octet_length(layouts::text) <= 4096
    and octet_length(food::text) <= 4096 and octet_length(extras::text) <= 16384);

alter table public.hall_photos
  add constraint hall_photos_paths check (
    path ~ ('^halls/' || hall_id::text || '/[^/]+$') and thumb_path ~ ('^halls/' || hall_id::text || '/[^/]+$')
    and char_length(path) <= 200 and char_length(thumb_path) <= 200
    and (blurhash is null or char_length(blurhash) <= 100));

alter table public.date_overrides
  add constraint date_overrides_note check (char_length(note) <= 300);

alter table public.profiles
  add constraint profiles_prefs_size check (octet_length(notification_prefs::text) <= 2048),
  add constraint profiles_avatar_own check (avatar_path is null or avatar_path ~ ('^' || id::text || '/[^/]+$'));

-- ======================================================================== 4. UPI change alarm

create function public.notify_upi_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify(new.manager_id, 'hall_upi_changed', 'UPI details changed',
    format('Customers of %s now pay %s (%s). If you did not make this change, change your password and contact Mantapa now.',
           new.name, new.upi_id, new.upi_payee_name),
    jsonb_build_object('hall_id', new.id));
  perform public.notify_admins('admin_hall_upi_changed', 'Hall UPI details changed',
    format('%s (%s) now takes payments at %s, payee %s. Check the payee still matches the hall.',
           new.name, coalesce(new.city, ''), new.upi_id, new.upi_payee_name),
    jsonb_build_object('hall_id', new.id));
  return null;
end $$;
revoke all on function public.notify_upi_change() from public, anon, authenticated;

create trigger notify_upi_change after update of upi_id, upi_payee_name, upi_qr_path on public.halls
  for each row
  when (new.status = 'active' and (old.upi_id, old.upi_payee_name, old.upi_qr_path)
        is distinct from (new.upi_id, new.upi_payee_name, new.upi_qr_path))
  execute function public.notify_upi_change();
