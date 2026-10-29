-- Event Ease: product renamed from Mantapa. Replaces user-visible text in three functions and
-- switches the prefix of NEW booking codes from MNT- to EVE-. Existing MNT- codes stay valid.
-- create or replace keeps existing grants.

create or replace function public.new_booking_code() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_alpha constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_bytes bytea;
  v_code text;
begin
  loop
    v_bytes := extensions.gen_random_bytes(6);
    v_code := 'EVE-';
    for i in 0..5 loop
      if i = 4 then v_code := v_code || '-'; end if;
      v_code := v_code || substr(v_alpha, 1 + get_byte(v_bytes, i) % 32, 1);
    end loop;
    exit when not exists (select 1 from public.bookings where code = v_code);
  end loop;
  return v_code;
end $$;

create or replace function public.confirm_refund_received(p_refund_id uuid, p_received boolean, p_note text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_r public.refunds;
  v_b public.bookings;
  v_dispute uuid;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select r.* into v_r from public.refunds r join public.bookings b on b.id = r.booking_id
   where r.id = p_refund_id and b.customer_id = auth.uid() for update of r;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  if v_r.status <> 'sent' or p_received is null then raise exception 'INVALID_STATUS'; end if;
  p_note := nullif(btrim(coalesce(p_note, '')), '');
  if (not p_received and p_note is null) or char_length(p_note) > 1000 then raise exception 'VALIDATION_FAILED'; end if;
  select * into v_b from public.bookings where id = v_r.booking_id;

  if p_received then
    update public.refunds set status = 'received', received_at = now() where id = v_r.id returning * into v_r;
  else
    update public.refunds set status = 'disputed' where id = v_r.id returning * into v_r;
    insert into public.payment_disputes (booking_id, kind, note, raised_by)
    values (v_b.id, 'refund_not_received', p_note, auth.uid())
    on conflict do nothing returning id into v_dispute;
    perform public.notify_admins('admin_refund_dispute', 'Refund not received',
      format('Booking %s: the customer says the %s refund (%s) never arrived.', v_b.code,
             public.fmt_inr(v_r.amount_paise), coalesce('UTR ' || v_r.refund_utr, 'cash')),
      jsonb_build_object('booking_id', v_b.id, 'refund_id', v_r.id, 'dispute_id', v_dispute));
    perform public.notify((select h.manager_id from public.halls h where h.id = v_b.hall_id), 'refund_disputed',
      'Refund not received', format('The customer of %s says the %s refund (%s) has not arrived. The Event Ease team will contact you.',
             v_b.code, public.fmt_inr(v_r.amount_paise), coalesce('UTR ' || v_r.refund_utr, 'cash')),
      jsonb_build_object('booking_id', v_b.id, 'booking_code', v_b.code, 'refund_id', v_r.id));
  end if;
  return jsonb_build_object('refund_id', v_r.id, 'status', v_r.status);
end $$;

create or replace function public.notify_upi_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify(new.manager_id, 'hall_upi_changed', 'UPI details changed',
    format('Customers of %s now pay %s (%s). If you did not make this change, change your password and contact Event Ease now.',
           new.name, new.upi_id, new.upi_payee_name),
    jsonb_build_object('hall_id', new.id));
  perform public.notify_admins('admin_hall_upi_changed', 'Hall UPI details changed',
    format('%s (%s) now takes payments at %s, payee %s. Check the payee still matches the hall.',
           new.name, coalesce(new.city, ''), new.upi_id, new.upi_payee_name),
    jsonb_build_object('hall_id', new.id));
  return null;
end $$;
revoke all on function public.notify_upi_change() from public, anon, authenticated;
