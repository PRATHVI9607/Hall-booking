-- Mantapa: triggers (PRD §10.6).

-- ---------------------------------------------------------------- updated_at
create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger touch_updated_at before update on public.profiles   for each row execute function public.touch_updated_at();
create trigger touch_updated_at before update on public.halls      for each row execute function public.touch_updated_at();
create trigger touch_updated_at before update on public.slot_rules for each row execute function public.touch_updated_at();
create trigger touch_updated_at before update on public.bookings   for each row execute function public.touch_updated_at();
create trigger touch_updated_at before update on public.payments   for each row execute function public.touch_updated_at();
create trigger touch_updated_at before update on public.refunds    for each row execute function public.touch_updated_at();
create trigger touch_updated_at before update on public.app_config for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- guard_hall_columns
-- Direct client writes (role anon/authenticated) may not touch status, ratings or admin fields
-- (the UPI fields are the manager's to edit; checks + halls_upi_required validate them); only definer RPCs (submit_hall_for_review, admin_*) and the service role can.
-- Invoker rights on purpose: current_user is the client role for direct writes and the
-- function owner inside security definer RPCs.
create function public.guard_hall_columns() returns trigger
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
  elsif new.status is distinct from old.status
     or new.manager_id is distinct from old.manager_id
     or new.public_rating_avg is distinct from old.public_rating_avg
     or new.public_rating_count is distinct from old.public_rating_count
     or new.manager_cancel_count is distinct from old.manager_cancel_count
     or new.admin_note is distinct from old.admin_note
     or new.submitted_at is distinct from old.submitted_at then
    raise exception 'NOT_ALLOWED';
  end if;
  return new;
end $$;

create trigger guard_hall_columns before insert or update on public.halls
  for each row execute function public.guard_hall_columns();

-- ---------------------------------------------------------------- audit_row
-- Stores only the changed keys. Housekeeping columns are ignored.
create function public.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_ignore text[] := array['updated_at','search','public_rating_avg','public_rating_count'];
  k text;
begin
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(v_new) loop
      if k = any (v_ignore) or v_new->k is not distinct from v_old->k then
        v_new := v_new - k;
        v_old := v_old - k;
      end if;
    end loop;
    if v_new = '{}'::jsonb then return null; end if;
  end if;
  insert into public.audit_log (table_name, row_id, action, actor, old_data, new_data)
  values (tg_table_name,
          coalesce(v_row->>'id', v_row->>'key', (v_row->>'hall_id') || ':' || (v_row->>'date')),
          lower(tg_op), auth.uid(), v_old, v_new);
  return null;
end $$;

create trigger audit_row after insert or update or delete on public.halls          for each row execute function public.audit_row();
create trigger audit_row after insert or update or delete on public.slot_rules     for each row execute function public.audit_row();
create trigger audit_row after insert or update or delete on public.date_overrides for each row execute function public.audit_row();
create trigger audit_row after insert or update or delete on public.hall_blocks    for each row execute function public.audit_row();
create trigger audit_row after insert or update or delete on public.payments       for each row execute function public.audit_row();
create trigger audit_row after insert or update or delete on public.refunds        for each row execute function public.audit_row();
create trigger audit_row after insert or update or delete on public.payment_disputes for each row execute function public.audit_row();
create trigger audit_row after insert or update of status, starts_at, ends_at, total_paise, advance_paise,
  balance_paise, price_snapshot, balance_paid, cancel_reason, issue_kind, issue_note on public.bookings
  for each row execute function public.audit_row();
create trigger audit_row after update of moderation_status on public.reviews
  for each row execute function public.audit_row();
create trigger audit_row after update of is_manager, is_admin, disabled_at on public.profiles
  for each row execute function public.audit_row();
create trigger audit_row after insert or update or delete on public.app_config     for each row execute function public.audit_row();

-- ---------------------------------------------------------------- booking events (§5.3)
create function public.log_booking_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.status = old.status then return null; end if;
  insert into public.booking_events (booking_id, from_status, to_status, actor, reason)
  -- Service-role callers (apply_cancellation) have no auth.uid(); cancelled_by names the actor.
  values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status,
          coalesce(auth.uid(), case when new.status in ('cancelled','rejected') then new.cancelled_by end),
          case when new.status in ('cancelled','rejected') then new.cancel_reason
               when new.status = 'expired' then 'expired' end);
  return null;
end $$;

create trigger log_booking_event after insert or update of status on public.bookings
  for each row execute function public.log_booking_event();

-- ---------------------------------------------------------------- notifications (§8)
create function public.notify_on_booking_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_h public.halls;
  v_when text;
  v_data jsonb := jsonb_build_object('booking_id', new.id, 'booking_code', new.code, 'hall_id', new.hall_id);
  v_by_manager boolean;
begin
  if tg_op = 'UPDATE' and new.status = old.status then return null; end if;
  select * into v_h from public.halls where id = new.hall_id;
  v_when := public.fmt_local_date(new.starts_at, v_h.timezone);

  -- Walk-ins (created confirmed by the manager) notify nobody.
  if tg_op = 'INSERT' then
    if new.status = 'pending_approval' then
      perform public.notify(new.customer_id, 'booking_request_sent', 'Request sent',
        format('Your request for %s on %s was sent. The manager replies within %s h.', v_h.name, v_when, v_h.approval_response_hours), v_data);
      perform public.notify(v_h.manager_id, 'booking_request_received', 'New booking request',
        format('%s wants %s on %s for %s guests.', new.contact_name, v_h.name, v_when, new.guest_count), v_data);
    end if;
    return null;
  end if;

  case new.status
    when 'awaiting_payment' then
      perform public.notify(new.customer_id, 'booking_approved', 'Request approved',
        format('%s approved your request for %s. Pay the %s advance by UPI and submit the UTR within %s h to confirm.',
               v_h.name, v_when, public.fmt_inr(new.advance_paise), v_h.payment_window_hours), v_data);
    when 'payment_submitted' then
      perform public.notify(new.customer_id, 'payment_submitted', 'Payment sent for checking',
        format('%s checks your %s payment in their bank app, usually within %s h. Your slot stays blocked meanwhile.',
               v_h.name, public.fmt_inr(new.advance_paise), v_h.payment_review_hours), v_data);
      perform public.notify(v_h.manager_id, 'payment_to_verify', 'Payment to verify',
        format('%s says they paid %s for %s on %s. Check the UTR and amount in your bank app, then confirm or reject.',
               new.contact_name, public.fmt_inr(new.advance_paise), new.code, v_when), v_data);
    when 'confirmed' then
      if new.advance_paise = 0 then
        -- Zero advance: approval confirms directly (no payment step).
        perform public.notify(new.customer_id, 'booking_confirmed', 'Request approved',
          format('%s approved your request for %s. Your booking is confirmed. Booking ID %s.%s', v_h.name, v_when, new.code,
                 case when new.balance_paise > 0 then format(' Pay %s at the hall.', public.fmt_inr(new.balance_paise)) else '' end),
          v_data);
        perform public.notify(v_h.manager_id, 'booking_confirmed', 'New confirmed booking',
          format('%s: %s on %s. %s', new.code, v_h.name, v_when,
                 case when new.balance_paise > 0 then format('No advance; %s due at the hall.', public.fmt_inr(new.balance_paise))
                      else 'No payment due.' end),
          v_data);
      else
        perform public.notify(new.customer_id, 'booking_confirmed', 'Booking confirmed',
          format('%s confirmed your payment. %s on %s is booked. Booking ID %s.', v_h.name, v_h.name, v_when, new.code), v_data);
        perform public.notify(v_h.manager_id, 'booking_confirmed', 'New confirmed booking',
          format('%s: %s on %s. Advance %s received.', new.code, v_h.name, v_when, public.fmt_inr(new.advance_paise)), v_data);
      end if;
    when 'rejected' then
      if old.status = 'payment_submitted' then
        perform public.notify(new.customer_id, 'payment_rejected', 'Payment not found',
          format('%s could not find your %s payment for %s: %s. The slot is released. If you did pay, open the booking and report it.',
                 v_h.name, public.fmt_inr(new.advance_paise), new.code, coalesce(new.cancel_reason, '')), v_data);
      else
        perform public.notify(new.customer_id, 'booking_rejected', 'Request declined',
          format('%s declined your request for %s: %s', v_h.name, v_when, coalesce(new.cancel_reason, '')), v_data);
      end if;
    when 'expired' then
      if old.status = 'held' then
        perform public.notify(new.customer_id, 'hold_expired', 'Hold expired',
          format('Your hold on %s for %s expired before a payment was submitted. The slot is free again.', v_h.name, v_when), v_data);
      elsif old.status = 'pending_approval' then
        perform public.notify(new.customer_id, 'request_expired', 'Request expired',
          format('%s did not reply in time for %s. Try another date or hall.', v_h.name, v_when), v_data);
        perform public.notify(v_h.manager_id, 'request_expired', 'Request expired',
          format('The request for %s on %s expired without a reply.', v_h.name, v_when), v_data);
      elsif old.status = 'awaiting_payment' then
        perform public.notify(new.customer_id, 'payment_window_expired', 'Payment window closed',
          format('The advance for %s on %s was not submitted in time. The slot is released.', v_h.name, v_when), v_data);
      end if;
    when 'cancelled' then
      v_by_manager := new.cancelled_by is not null and new.cancelled_by = v_h.manager_id
                      and new.cancelled_by <> new.customer_id;
      if not new.walk_in then
        perform public.notify(new.customer_id, 'booking_cancelled', 'Booking cancelled',
          case when v_by_manager
               then format('%s cancelled your booking for %s: %s. Anything you paid is refunded in full.', v_h.name, v_when, coalesce(new.cancel_reason, ''))
               else format('Your booking %s at %s on %s is cancelled.', new.code, v_h.name, v_when) end, v_data);
        perform public.notify(v_h.manager_id, 'booking_cancelled', 'Booking cancelled',
          format('%s for %s on %s was cancelled%s.', new.code, v_h.name, v_when,
                 case when v_by_manager then ' by you' else ' by the customer' end), v_data);
      end if;
    when 'completed' then
      if not new.walk_in then
        perform public.notify(new.customer_id, 'feedback_invite', 'How was your event?',
          format('Rate %s. It takes 20 seconds and helps others choose.', v_h.name), v_data);
      end if;
    else null;
  end case;
  return null;
end $$;

create trigger notify_on_booking_change after insert or update of status on public.bookings
  for each row execute function public.notify_on_booking_change();

-- Push pipeline (F19): every notification row -> push-dispatch Edge Function via pg_net.
-- Payload mirrors a Supabase Database Webhook. No-op locally when Vault secrets are absent.
create function public.dispatch_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.call_edge_function('push-dispatch',
    jsonb_build_object('type', 'INSERT', 'table', 'notifications', 'schema', 'public',
                       'record', to_jsonb(new), 'old_record', null),
    'db_webhook_secret');
  return null;
end $$;

create trigger dispatch_push after insert on public.notifications
  for each row execute function public.dispatch_push();

-- ---------------------------------------------------------------- reviews
create function public.on_review_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('INSERT','UPDATE') then perform public.refresh_hall_rating(new.hall_id); end if;
  if tg_op in ('UPDATE','DELETE') and (tg_op = 'DELETE' or old.hall_id <> new.hall_id) then
    perform public.refresh_hall_rating(old.hall_id);
  end if;
  return null;
end $$;

create trigger refresh_hall_rating after insert or update or delete on public.reviews
  for each row execute function public.on_review_change();

create function public.version_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.review_versions (review_id, rating, comment, moderation_status, actor)
  values (new.id, new.rating, new.comment, new.moderation_status, auth.uid());
  return null;
end $$;

create trigger version_review after insert or update of rating, comment, moderation_status on public.reviews
  for each row execute function public.version_review();

-- ---------------------------------------------------------------- auth.users -> profiles
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''), 120))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Account deletion (DPDP): keep an anonymised tombstone so financial records stay intact.
create function public.handle_deleted_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles
     set full_name = '', phone = null, avatar_path = null, notification_prefs = '{}',
         is_manager = false, is_admin = false, deleted_at = now()
   where id = old.id;
  delete from public.push_tokens where user_id = old.id;
  delete from public.notifications where user_id = old.id;
  return old;
end $$;

create trigger on_auth_user_deleted after delete on auth.users
  for each row execute function public.handle_deleted_user();

