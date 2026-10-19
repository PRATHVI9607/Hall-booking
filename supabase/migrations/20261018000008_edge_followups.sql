-- Mantapa: private hall fields and account deletion (PRD §6, §11, §14.2).
--
-- 1. Private hall fields: halls.admin_note and the UPI payment fields (upi_id, upi_payee_name,
--    upi_qr_path) are not readable by clients (column grants). The hall's manager and aal2
--    admins read them through get_hall_private(); the paying customer gets them from
--    get_payment_details() only while the advance is due.
-- 2. Account deletion pre-check (account-delete Edge Function).

-- ======================================================================== 1. private hall fields

-- Clients read every hall column except admin_note and upi_*. Keep this list in sync when adding
-- columns to halls (a new column is invisible to clients until it is listed here). Clients must
-- select explicit columns (select=* fails with 42501).
revoke select on public.halls from anon, authenticated;
grant select (id, manager_id, status, name, slug, hall_type, description, contact_phone, address,
              locality, city, pincode, lat, lng, maps_url, timezone, min_guests, max_guests, layouts,
              facilities, food, rules, allowed_event_types, requires_approval, approval_response_hours,
              payment_window_hours, hold_minutes, payment_review_hours, buffer_minutes, min_lead_hours,
              max_advance_days, advance_type, advance_value, deposit_paise, deposit_collect,
              balance_due_days_before, extras, tax_percent, cancellation_tiers, public_rating_avg,
              public_rating_count, manager_cancel_count, submitted_at, search, created_at, updated_at)
  on public.halls to anon, authenticated;

-- Manager (own hall) / aal2 admin view of the private hall fields. upi_ready is the derived
-- "can take payments" check (the hall is bookable once it is also active).
create function public.get_hall_private(p_hall_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_h public.halls;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_h from public.halls where id = p_hall_id;
  if not found or not (v_h.manager_id = auth.uid() or public.is_admin()) then raise exception 'NOT_ALLOWED'; end if;
  return jsonb_build_object(
    'hall_id', v_h.id,
    'admin_note', v_h.admin_note,
    'upi_id', v_h.upi_id,
    'upi_payee_name', v_h.upi_payee_name,
    'upi_qr_path', v_h.upi_qr_path,
    'upi_ready', v_h.upi_id is not null and v_h.upi_payee_name is not null and v_h.upi_qr_path is not null,
    'manager_name', (select p.full_name from public.profiles p where p.id = v_h.manager_id));
end $$;

-- ======================================================================== 2. account deletion

-- account-delete (service role), before deleting the auth user. Refuses while the user has live
-- bookings, an unverified payment or an open refund (as customer or on a hall they manage).
-- Then takes their halls off the market and removes their UPI details; returns the QR objects
-- for the Edge Function to delete from storage. Anonymising happens in handle_deleted_user().
create function public.prepare_account_deletion(p_user_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_n int;
  v_qr text[];
begin
  if exists (select 1 from public.bookings b
              where (b.customer_id = p_user_id
                     or b.hall_id in (select h.id from public.halls h where h.manager_id = p_user_id))
                and (b.status in ('held','pending_approval','awaiting_payment','payment_submitted')
                     or (b.status = 'confirmed' and b.ends_at > now())
                     or exists (select 1 from public.refunds f
                                 where f.booking_id = b.id and f.status in ('due','disputed')))) then
    raise exception 'INVALID_STATUS';
  end if;
  update public.halls set status = 'suspended', admin_note = 'Manager account deleted'
   where manager_id = p_user_id and status in ('active','pending_review');
  get diagnostics v_n = row_count;
  select coalesce(array_agg(upi_qr_path), '{}') into v_qr
    from public.halls where manager_id = p_user_id and upi_qr_path is not null;
  update public.halls set upi_id = null, upi_payee_name = null, upi_qr_path = null
   where manager_id = p_user_id and (upi_id is not null or upi_payee_name is not null or upi_qr_path is not null);
  return jsonb_build_object('user_id', p_user_id, 'halls_suspended', v_n, 'qr_paths', to_jsonb(v_qr));
end $$;

-- ======================================================================== grants
revoke all on function public.get_hall_private(uuid) from public, anon;
revoke all on function public.prepare_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.get_hall_private(uuid)         to authenticated, service_role;
grant execute on function public.prepare_account_deletion(uuid) to service_role;
