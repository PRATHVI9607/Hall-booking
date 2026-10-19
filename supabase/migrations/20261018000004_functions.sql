-- Mantapa: business logic (PRD §5, §6, §7, §10.5).
--
-- Conventions
-- * Errors: `raise exception '<CODE>'` with a bare code from packages/shared (SLOT_TAKEN, ...).
-- * Money: integer paise. Rounding (documented once, here):
--     - hourly rent        = round(price_per_hour * minutes / 60)            to the paise, half up
--       (minutes = real elapsed time, so a DST day is charged for the hours actually used;
--        the optional day cap applies before the date multiplier)
--     - date multiplier    = round(rent * multiplier)                         to the paise, half up
--     - tax                = round(subtotal * tax_percent / 100)              to the paise, half up
--     - advance (percent)  = round(total * pct / 100) to the WHOLE RUPEE, half up, capped at total
--     - advance (fixed)    = least(advance_value, total)
--     - refunds            = floor(paid * refund_pct / 100)                   to the paise (never over-refund)
--     - UPI amounts        = paise / 100 with exactly 2 decimals (app side, upi:// link)
--   numeric round() rounds half away from zero, i.e. half up for these non-negative amounts.
-- * Time: slot rules are local wall-clock times; (date + time) at time zone halls.timezone gives
--   the instant, which is DST-safe. Calendar dates are always the hall's local dates.
-- * Every security definer function sets search_path = '' and fully qualifies names.

-- ======================================================================== small helpers

create function public.local_ts(p_date date, p_time time, p_tz text) returns timestamptz
language sql stable set search_path = '' as $$
  select (p_date + p_time) at time zone p_tz
$$;

-- '7950' -> '₹7,950'; '795050' paise -> '₹7,950.50' (Indian digit grouping).
create function public.fmt_inr(p_paise bigint) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_rupees text := (abs(p_paise) / 100)::text;
  v_frac int := abs(p_paise) % 100;
  v_head text;
begin
  if length(v_rupees) > 3 then
    v_head := regexp_replace(left(v_rupees, length(v_rupees) - 3), '(\d)(?=(\d\d)+$)', '\1,', 'g');
    v_rupees := v_head || ',' || right(v_rupees, 3);
  end if;
  return case when p_paise < 0 then '-' else '' end || '₹' || v_rupees
      || case when v_frac > 0 then '.' || lpad(v_frac::text, 2, '0') else '' end;
end $$;

-- 'Sat, 14 Nov 2026' in the hall's timezone.
create function public.fmt_local_date(p_ts timestamptz, p_tz text) returns text
language sql stable set search_path = '' as $$
  select to_char(p_ts at time zone p_tz, 'Dy, FMDD Mon YYYY')
$$;

create function public.config_value(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select value from public.app_config where key = p_key
$$;

create function public.hall_lock(p_hall_id uuid) returns void
language sql volatile set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended(p_hall_id::text, 0))
$$;

create function public.notify(p_user uuid, p_type text, p_title text, p_body text, p_data jsonb default '{}')
returns void language sql volatile security definer set search_path = '' as $$
  insert into public.notifications (user_id, type, title, body, data)
  values (p_user, p_type, p_title, p_body, coalesce(p_data, '{}'))
$$;

create function public.notify_admins(p_type text, p_title text, p_body text, p_data jsonb default '{}')
returns void language sql volatile security definer set search_path = '' as $$
  insert into public.notifications (user_id, type, title, body, data)
  select p.id, p_type, p_title, p_body, coalesce(p_data, '{}')
    from public.profiles p where p.is_admin and p.disabled_at is null
$$;

-- Raises AUTH_REQUIRED / NOT_ALLOWED / MFA_REQUIRED unless the caller is an aal2 admin.
create function public.assert_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not coalesce((select p.is_admin and p.disabled_at is null
                     from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'NOT_ALLOWED';
  end if;
  if coalesce(auth.jwt()->>'aal', '') <> 'aal2' then raise exception 'MFA_REQUIRED'; end if;
end $$;

-- 'Asha Rao Kumar' -> 'Asha K.'; deleted/empty -> 'Guest'.
create function public.public_name(p_full_name text) returns text
language sql immutable set search_path = '' as $$
  select case
           when coalesce(btrim(p_full_name), '') = '' then 'Guest'
           when array_length(regexp_split_to_array(btrim(p_full_name), '\s+'), 1) = 1 then btrim(p_full_name)
           else (regexp_split_to_array(btrim(p_full_name), '\s+'))[1] || ' '
             || upper(left((regexp_split_to_array(btrim(p_full_name), '\s+'))[
                  array_length(regexp_split_to_array(btrim(p_full_name), '\s+'), 1)], 1)) || '.'
         end
$$;

-- ======================================================================== availability (§5.2)

-- One local day of one hall. Statuses: available | held | pending | booked | closed | past.
-- Hourly rules return free [start,end) local intervals that fit min_hours.
create function public.hall_day(p_hall public.halls, p_date date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz text := p_hall.timezone;
  v_today date := (now() at time zone p_hall.timezone)::date;
  v_buf interval := make_interval(mins => p_hall.buffer_minutes);
  v_earliest timestamptz := now() + make_interval(hours => p_hall.min_lead_hours);
  v_beyond boolean := p_date > (now() at time zone p_hall.timezone)::date + p_hall.max_advance_days;
  v_closed boolean := false;
  v_mult numeric := 1;
  r public.slot_rules;
  v_s timestamptz; v_e timestamptz; v_ws timestamptz;
  v_status text;
  v_free_iv jsonb;
  v_sessions jsonb := '[]'::jsonb;
  v_hourly jsonb := '[]'::jsonb;
  v_free int := 0;
  v_total int := 0;
begin
  select o.closed, o.price_multiplier into v_closed, v_mult
    from public.date_overrides o where o.hall_id = p_hall.id and o.date = p_date;
  v_closed := coalesce(v_closed, false);
  v_mult := coalesce(v_mult, 1);

  for r in
    select * from public.slot_rules sr
     where sr.hall_id = p_hall.id and sr.active
       and extract(isodow from p_date)::int = any (sr.weekdays)
     order by sr.kind, sr.start_time, sr.end_time
  loop
    v_total := v_total + 1;
    v_s := public.local_ts(p_date, r.start_time, v_tz);
    v_e := public.local_ts(p_date, r.end_time, v_tz);

    if r.kind = 'session' then
      v_status := case
        when p_date < v_today or v_s < v_earliest then 'past'
        when v_closed or v_beyond then 'closed'
        when exists (select 1 from public.hall_blocks hb
                      where hb.hall_id = p_hall.id and hb.range && tstzrange(v_s, v_e + v_buf)) then 'closed'
        else coalesce((
          select case max(case b.status when 'confirmed' then 3 when 'held' then 1 else 2 end)
                   when 3 then 'booked' when 2 then 'pending' when 1 then 'held' end
            from public.bookings b
           where b.hall_id = p_hall.id
             and b.status in ('held','pending_approval','awaiting_payment','payment_submitted','confirmed')
             and (b.expires_at is null or b.expires_at > now())
             and b.block_range && tstzrange(v_s, v_e + v_buf)), 'available')
      end;
      if v_status = 'available' then v_free := v_free + 1; end if;
      v_sessions := v_sessions || jsonb_build_object('rule', r.id, 'status', v_status);
    else
      v_ws := greatest(v_s, v_earliest);
      v_free_iv := '[]'::jsonb;
      if not (v_closed or v_beyond or p_date < v_today or v_ws >= v_e) then
        -- A booking [s,e) is free iff [s, e+buffer) misses every occupied range, i.e. [s,e)
        -- misses every occupied range stretched backwards by the buffer.
        select coalesce(jsonb_agg(jsonb_build_array(
                 to_char(lower(f) at time zone v_tz, 'HH24:MI'),
                 case when (upper(f) at time zone v_tz)::date > p_date then '24:00'
                      else to_char(upper(f) at time zone v_tz, 'HH24:MI') end) order by lower(f)), '[]')
          into v_free_iv
          from unnest(
                 tstzmultirange(tstzrange(v_ws, v_e))
                 - coalesce((
                     select range_agg(tstzrange(lower(x.rg) - v_buf, upper(x.rg)))
                       from (select b.block_range as rg from public.bookings b
                              where b.hall_id = p_hall.id
                                and b.status in ('held','pending_approval','awaiting_payment','payment_submitted','confirmed')
                                and (b.expires_at is null or b.expires_at > now())
                                and b.block_range && tstzrange(v_ws, v_e + v_buf)
                             union all
                             select hb.range from public.hall_blocks hb
                              where hb.hall_id = p_hall.id and hb.range && tstzrange(v_ws, v_e + v_buf)) x),
                   '{}'::tstzmultirange)) f
         where upper(f) - lower(f) >= make_interval(hours => r.min_hours);
      end if;
      if jsonb_array_length(v_free_iv) > 0 then v_free := v_free + 1; end if;
      v_hourly := v_hourly || jsonb_build_object('rule', r.id, 'free', v_free_iv);
    end if;
  end loop;

  return jsonb_build_object(
    'date', p_date, 'free', v_free, 'total', v_total,
    'closed', v_closed or v_total = 0, 'mult', v_mult,
    'sessions', v_sessions, 'hourly', v_hourly);
end $$;

create function public.get_availability(p_hall_id uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_hall public.halls;
  v_days jsonb := '[]'::jsonb;
  d date;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception 'VALIDATION_FAILED';
  end if;
  select * into v_hall from public.halls h where h.id = p_hall_id;
  -- coalesce: for anon auth.uid() is null, and `not (false or null)` is null, i.e. not raised.
  if not found or not (v_hall.status = 'active' or coalesce(v_hall.manager_id = auth.uid(), false) or public.is_admin()) then
    raise exception 'HALL_NOT_BOOKABLE';
  end if;
  for d in select g::date from generate_series(p_from, p_to, interval '1 day') g loop
    v_days := v_days || public.hall_day(v_hall, d);
  end loop;
  return jsonb_build_object(
    'hall_id', v_hall.id,
    'timezone', v_hall.timezone,
    'buffer_minutes', v_hall.buffer_minutes,
    'rules', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', sr.id, 'kind', sr.kind, 'label', sr.label,
               'start', to_char(sr.start_time, 'HH24:MI'),
               'end', case when sr.end_time = '24:00' then '24:00' else to_char(sr.end_time, 'HH24:MI') end,
               'price_paise', sr.price_paise, 'price_per_hour_paise', sr.price_per_hour_paise,
               'min_hours', sr.min_hours, 'step_minutes', sr.step_minutes,
               'day_cap_paise', sr.day_cap_paise, 'guest_cap', sr.guest_cap)
             order by sr.kind, sr.start_time, sr.end_time)
        from public.slot_rules sr where sr.hall_id = v_hall.id and sr.active), '[]'),
    'days', v_days);
end $$;

-- First local date (today .. today+60) with >= 1 free slot. Capped at 60 days to keep search cheap.
create function public.next_free_date(p_hall public.halls) returns date
language plpgsql stable security definer set search_path = '' as $$
declare
  d date := (now() at time zone p_hall.timezone)::date;
  v_last date := (now() at time zone p_hall.timezone)::date + least(60, p_hall.max_advance_days);
begin
  while d <= v_last loop
    if (public.hall_day(p_hall, d)->>'free')::int > 0 then return d; end if;
    d := d + 1;
  end loop;
  return null;
end $$;

-- ======================================================================== validation & pricing

-- Validates a requested slot against the hall's rules (not against other bookings: the
-- exclusion constraint does that). Returns the slot rule. Walk-ins (manager at the counter) skip
-- min_lead_hours but still cannot start in the past.
create function public.assert_slot_valid(p_hall public.halls, p_slot_rule_id uuid,
  p_starts_at timestamptz, p_ends_at timestamptz, p_guests int, p_walk_in boolean default false)
returns public.slot_rules
language plpgsql stable security definer set search_path = '' as $$
declare
  r public.slot_rules;
  v_date date;
  v_open timestamptz;
  v_close timestamptz;
  v_minutes numeric;
begin
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'SLOT_INVALID';
  end if;
  if p_guests is null or p_guests < 1 then raise exception 'VALIDATION_FAILED'; end if;

  select * into r from public.slot_rules sr
   where sr.id = p_slot_rule_id and sr.hall_id = p_hall.id and sr.active;
  if not found then raise exception 'SLOT_INVALID'; end if;

  v_date := (p_starts_at at time zone p_hall.timezone)::date;
  if not (extract(isodow from v_date)::int = any (r.weekdays)) then raise exception 'SLOT_INVALID'; end if;
  v_open := public.local_ts(v_date, r.start_time, p_hall.timezone);
  v_close := public.local_ts(v_date, r.end_time, p_hall.timezone);

  if r.kind = 'session' then
    if p_starts_at <> v_open or p_ends_at <> v_close then raise exception 'SLOT_INVALID'; end if;
  else
    v_minutes := extract(epoch from p_ends_at - p_starts_at) / 60;
    if p_starts_at < v_open or p_ends_at > v_close
       or mod(extract(epoch from p_starts_at - v_open)::numeric / 60, r.step_minutes) <> 0
       or mod(v_minutes, r.step_minutes) <> 0
       or v_minutes < r.min_hours * 60 then
      raise exception 'SLOT_INVALID';
    end if;
  end if;

  if p_starts_at < now() + make_interval(hours => p_hall.min_lead_hours * (not p_walk_in)::int)
     or v_date > (now() at time zone p_hall.timezone)::date + p_hall.max_advance_days then
    raise exception 'OUTSIDE_BOOKING_WINDOW';
  end if;

  if p_guests > p_hall.max_guests or (r.guest_cap is not null and p_guests > r.guest_cap) then
    raise exception 'CAPACITY_EXCEEDED';
  end if;

  -- Closed date or manager block: the slot is not offered (SLOT_TAKEN is reserved for races).
  if exists (select 1 from public.date_overrides o
              where o.hall_id = p_hall.id and o.date = v_date and o.closed)
     or exists (select 1 from public.hall_blocks hb
                 where hb.hall_id = p_hall.id
                   and hb.range && tstzrange(p_starts_at, p_ends_at + make_interval(mins => p_hall.buffer_minutes))) then
    raise exception 'SLOT_INVALID';
  end if;
  return r;
end $$;

-- Pure price computation (§5.5). Only mandatory extras are charged online; optional extras
-- are informational (settled at the hall). No coupons in v1, so discount is always 0.
-- The balance is always paid at the hall. A zero advance forces manager approval.
create function public.compute_quote(p_hall public.halls, p_rule public.slot_rules,
  p_starts_at timestamptz, p_ends_at timestamptz)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_mult numeric := 1;
  v_minutes numeric := extract(epoch from p_ends_at - p_starts_at) / 60;
  v_base numeric;
  v_label text;
  v_rent bigint;
  v_extras jsonb;
  v_extras_sum bigint;
  v_discount bigint := 0;
  v_sub bigint;
  v_tax bigint;
  v_total bigint;
  v_adv bigint;
  v_bal bigint;
begin
  select o.price_multiplier into v_mult from public.date_overrides o
   where o.hall_id = p_hall.id and o.date = (p_starts_at at time zone p_hall.timezone)::date;
  v_mult := coalesce(v_mult, 1);

  if p_rule.kind = 'session' then
    v_base := p_rule.price_paise;
    v_label := coalesce(nullif(p_rule.label, ''), 'Session');
  else
    v_base := round(p_rule.price_per_hour_paise::numeric * v_minutes / 60);
    if p_rule.day_cap_paise is not null then v_base := least(v_base, p_rule.day_cap_paise); end if;
    v_label := trim_scale(v_minutes / 60)::text || case when v_minutes = 60 then ' hour' else ' hours' end;
  end if;
  v_rent := round(v_base * v_mult);

  select coalesce(jsonb_agg(jsonb_build_object('code', e->>'code', 'label', e->>'label',
                                               'amount', (e->>'amount')::bigint)), '[]'),
         coalesce(sum((e->>'amount')::bigint), 0)
    into v_extras, v_extras_sum
    from jsonb_array_elements(p_hall.extras) e
   where coalesce((e->>'mandatory')::boolean, false);

  v_sub := v_rent + v_extras_sum - v_discount;
  v_tax := round(v_sub * p_hall.tax_percent / 100);
  v_total := v_sub + v_tax;
  v_adv := case p_hall.advance_type
             when 'percent' then least(v_total, round(v_total::numeric * p_hall.advance_value / 10000) * 100)
             else least(v_total, p_hall.advance_value)
           end;
  v_bal := v_total - v_adv;

  return jsonb_build_object(
    'currency', 'INR',
    'items', jsonb_build_array(jsonb_build_object('code', 'rent', 'label', v_label, 'amount', v_rent)) || v_extras,
    'discount', v_discount,
    'tax', jsonb_build_object('percent', p_hall.tax_percent, 'amount', v_tax),
    'total', v_total,
    'advance', v_adv,
    'balance', v_bal,
    'balance_due_at', case when v_bal > 0 then
        greatest(now(), p_starts_at - make_interval(days => p_hall.balance_due_days_before)) end,
    'requires_approval', p_hall.requires_approval or v_adv = 0,
    'deposit', jsonb_build_object('amount', p_hall.deposit_paise, 'collect', p_hall.deposit_collect),
    'multiplier', v_mult,
    'slot', jsonb_build_object('rule_id', p_rule.id, 'kind', p_rule.kind, 'label', p_rule.label,
                               'starts_at', p_starts_at, 'ends_at', p_ends_at),
    'hall', jsonb_build_object('id', p_hall.id, 'name', p_hall.name, 'timezone', p_hall.timezone));
end $$;

-- Price preview, same code path as create_booking (minus the availability check).
create function public.get_quote(p_hall_id uuid, p_slot_rule_id uuid,
  p_starts_at timestamptz, p_ends_at timestamptz, p_guests int)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_hall public.halls;
  r public.slot_rules;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_hall from public.halls h where h.id = p_hall_id;
  if not found or not (v_hall.status = 'active' or coalesce(v_hall.manager_id = auth.uid(), false) or public.is_admin()) then
    raise exception 'HALL_NOT_BOOKABLE';
  end if;
  r := public.assert_slot_valid(v_hall, p_slot_rule_id, p_starts_at, p_ends_at, p_guests);
  return public.compute_quote(v_hall, r, p_starts_at, p_ends_at);
end $$;

-- 'MNT-7KQ2-9F': 6 chars from a 32-char alphabet without 0/O/1/I.
create function public.new_booking_code() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_alpha constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_bytes bytea;
  v_code text;
begin
  loop
    v_bytes := extensions.gen_random_bytes(6);
    v_code := 'MNT-';
    for i in 0..5 loop
      if i = 4 then v_code := v_code || '-'; end if;
      v_code := v_code || substr(v_alpha, 1 + get_byte(v_bytes, i) % 32, 1);
    end loop;
    exit when not exists (select 1 from public.bookings where code = v_code);
  end loop;
  return v_code;
end $$;

-- ======================================================================== bookings (§5.3, §5.4)

-- Moves held / pending_approval / awaiting_payment rows past expires_at to expired.
-- Called lazily by create_booking/create_block (one hall) and every minute by cron (all halls).
create function public.expire_stale_bookings(p_hall_id uuid default null) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare v_n int;
begin
  update public.bookings
     set status = 'expired'
   where status in ('held','pending_approval','awaiting_payment')
     and expires_at <= now()
     and (p_hall_id is null or hall_id = p_hall_id);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create function public.complete_past_bookings() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare v_n int;
begin
  update public.bookings set status = 'completed'
   where status = 'confirmed' and ends_at < now();
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Approval halls and zero-advance quotes start as pending_approval; instant halls hold the slot
-- for hold_minutes while the customer pays by UPI and submits the proof.
create function public.create_booking(
  p_hall_id uuid, p_slot_rule_id uuid, p_starts_at timestamptz, p_ends_at timestamptz,
  p_event_type text, p_guests int, p_contact_name text, p_contact_phone text,
  p_notes text, p_idempotency_key uuid)
returns public.bookings
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_hall public.halls;
  v_rule public.slot_rules;
  v_b public.bookings;
  v_q jsonb;
  v_approval boolean;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_idempotency_key is null then raise exception 'VALIDATION_FAILED'; end if;

  select * into v_b from public.bookings
   where customer_id = v_uid and idempotency_key = p_idempotency_key;
  if found then return v_b; end if;

  if not exists (select 1 from auth.users u where u.id = v_uid and u.email_confirmed_at is not null) then
    raise exception 'EMAIL_NOT_VERIFIED';
  end if;
  if exists (select 1 from public.profiles p where p.id = v_uid and (p.disabled_at is not null or p.deleted_at is not null)) then
    raise exception 'NOT_ALLOWED';
  end if;

  p_event_type := btrim(coalesce(p_event_type, ''));
  p_contact_name := btrim(coalesce(p_contact_name, ''));
  p_contact_phone := regexp_replace(coalesce(p_contact_phone, ''), '[\s-]', '', 'g');
  p_notes := nullif(btrim(coalesce(p_notes, '')), '');
  if p_event_type = '' or char_length(p_event_type) > 60
     or p_contact_name = '' or char_length(p_contact_name) > 120
     or p_contact_phone !~ '^\+?[0-9]{10,15}$'
     or char_length(p_notes) > 1000 then
    raise exception 'VALIDATION_FAILED';
  end if;

  -- Per-user lock makes the hold limit exact; per-hall lock serialises bookings/blocks/revivals.
  -- payment_submitted counts too: it never expires, so fake proofs could otherwise block
  -- unlimited slots until a manager rejects them.
  perform pg_advisory_xact_lock(hashtextextended('user:' || v_uid::text, 0));
  if (select count(*) from public.bookings
       where customer_id = v_uid
         and (status = 'payment_submitted'
              or (status in ('held','pending_approval','awaiting_payment') and expires_at > now()))) >= 5 then
    raise exception 'TOO_MANY_HOLDS';
  end if;

  perform public.hall_lock(p_hall_id);

  -- Re-check under the lock: a concurrent retry with the same key may have just committed.
  select * into v_b from public.bookings
   where customer_id = v_uid and idempotency_key = p_idempotency_key;
  if found then return v_b; end if;

  -- Active implies upi ready (halls_upi_required): the customer can always pay the manager.
  select * into v_hall from public.halls where id = p_hall_id and status = 'active';
  if not found then raise exception 'HALL_NOT_BOOKABLE'; end if;
  if cardinality(v_hall.allowed_event_types) > 0 and not (p_event_type = any (v_hall.allowed_event_types)) then
    raise exception 'VALIDATION_FAILED';
  end if;

  perform public.expire_stale_bookings(p_hall_id);

  v_rule := public.assert_slot_valid(v_hall, p_slot_rule_id, p_starts_at, p_ends_at, p_guests);
  v_q := public.compute_quote(v_hall, v_rule, p_starts_at, p_ends_at);
  v_approval := (v_q->>'requires_approval')::boolean;

  insert into public.bookings (code, hall_id, customer_id, slot_rule_id, starts_at, ends_at, block_range,
     status, expires_at, event_type, guest_count, contact_name, contact_phone, notes,
     price_snapshot, total_paise, advance_paise, balance_paise, balance_due_at, policy_snapshot, idempotency_key)
  values (public.new_booking_code(), p_hall_id, v_uid, p_slot_rule_id, p_starts_at, p_ends_at,
     tstzrange(p_starts_at, p_ends_at + make_interval(mins => v_hall.buffer_minutes), '[)'),
     case when v_approval then 'pending_approval'::public.booking_status else 'held' end,
     now() + case when v_approval then make_interval(hours => v_hall.approval_response_hours)
                  else make_interval(mins => v_hall.hold_minutes) end,
     p_event_type, p_guests, p_contact_name, p_contact_phone, p_notes,
     v_q, (v_q->>'total')::int, (v_q->>'advance')::int, (v_q->>'balance')::int,
     (v_q->>'balance_due_at')::timestamptz, v_hall.cancellation_tiers, p_idempotency_key)
  returning * into v_b;
  return v_b;
exception when exclusion_violation then
  raise exception 'SLOT_TAKEN';
end $$;

-- Approval: pending_approval -> awaiting_payment (payment window starts now), or straight to
-- confirmed when no advance is due.
create function public.approve_booking(p_booking_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_b public.bookings;
  v_window int;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_b from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;
  if not (public.manages_hall(v_b.hall_id) or public.is_admin()) then raise exception 'NOT_ALLOWED'; end if;
  if v_b.status <> 'pending_approval' then raise exception 'INVALID_STATUS'; end if;
  if v_b.expires_at <= now() then raise exception 'HOLD_EXPIRED'; end if;

  if v_b.advance_paise = 0 then
    update public.bookings set status = 'confirmed', expires_at = null
     where id = p_booking_id
    returning * into v_b;
  else
    select payment_window_hours into v_window from public.halls where id = v_b.hall_id;
    update public.bookings
       set status = 'awaiting_payment', expires_at = now() + make_interval(hours => v_window)
     where id = p_booking_id
    returning * into v_b;
  end if;
  return jsonb_build_object('id', v_b.id, 'code', v_b.code, 'status', v_b.status, 'expires_at', v_b.expires_at);
end $$;

create function public.reject_booking(p_booking_id uuid, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_b public.bookings;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  p_reason := btrim(coalesce(p_reason, ''));
  if p_reason = '' or char_length(p_reason) > 500 then raise exception 'VALIDATION_FAILED'; end if;
  select * into v_b from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;
  if not (public.manages_hall(v_b.hall_id) or public.is_admin()) then raise exception 'NOT_ALLOWED'; end if;
  if v_b.status <> 'pending_approval' then raise exception 'INVALID_STATUS'; end if;

  update public.bookings
     set status = 'rejected', expires_at = null, cancelled_by = auth.uid(), cancel_reason = p_reason
   where id = p_booking_id
  returning * into v_b;
  return jsonb_build_object('id', v_b.id, 'code', v_b.code, 'status', v_b.status);
end $$;

-- Manager closes a time range. Rejected if it overlaps a live booking (incl. buffer).
create function public.create_block(p_hall_id uuid, p_range tstzrange, p_reason text)
returns public.hall_blocks
language plpgsql volatile security definer set search_path = '' as $$
declare v_blk public.hall_blocks;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not (public.manages_hall(p_hall_id) or public.is_admin()) then raise exception 'NOT_ALLOWED'; end if;
  p_reason := btrim(coalesce(p_reason, ''));
  if p_reason = '' or char_length(p_reason) > 300 or p_range is null or isempty(p_range)
     or lower_inf(p_range) or upper_inf(p_range) then
    raise exception 'VALIDATION_FAILED';
  end if;

  perform public.hall_lock(p_hall_id);
  perform public.expire_stale_bookings(p_hall_id);
  if exists (select 1 from public.bookings b
              where b.hall_id = p_hall_id
                and b.status in ('held','pending_approval','awaiting_payment','payment_submitted','confirmed')
                and b.block_range && p_range) then
    raise exception 'BLOCK_CONFLICT';
  end if;

  insert into public.hall_blocks (hall_id, range, reason, created_by)
  values (p_hall_id, p_range, p_reason, auth.uid())
  returning * into v_blk;
  return v_blk;
exception when exclusion_violation then
  raise exception 'BLOCK_CONFLICT';
end $$;

create function public.mark_balance_received(p_booking_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_b public.bookings;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_b from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;
  if not (public.manages_hall(v_b.hall_id) or public.is_admin()) then raise exception 'NOT_ALLOWED'; end if;
  if v_b.status not in ('confirmed','completed') or v_b.balance_paid or v_b.balance_paise = 0 then
    raise exception 'INVALID_STATUS';
  end if;
  update public.bookings set balance_paid = true, balance_paid_at = now()
   where id = p_booking_id returning * into v_b;
  return jsonb_build_object('id', v_b.id, 'balance_paid', v_b.balance_paid, 'balance_paid_at', v_b.balance_paid_at);
end $$;

-- ======================================================================== payments: direct UPI (§6)
--
-- The customer pays the advance by UPI straight to the hall manager, then submits the 12-digit
-- UTR and a screenshot. The manager matches the UTR in their bank app and confirms or rejects.
-- Mantapa never holds money; it only records proofs and decisions. Screenshots can be faked:
-- only the manager's bank app decides.

-- One UTR = one money movement, ever: across customer payments, walk-in UPI payments and refunds.
-- The per-UTR lock makes the cross-table check race-free (the unique indexes only cover one table).
create function public.claim_utr(p_utr text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('utr:' || p_utr, 0));
  if exists (select 1 from public.payments where utr = p_utr)
     or exists (select 1 from public.refunds where refund_utr = p_utr) then
    raise exception 'UTR_ALREADY_USED';
  end if;
end $$;

-- Shared by get_payment_details / submit_payment_proof: raises unless the advance is payable now.
create function public.assert_payment_due(p_b public.bookings) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_b.status = 'expired'
     or (p_b.status in ('held','awaiting_payment') and p_b.expires_at <= now()) then
    raise exception 'PAYMENT_WINDOW_CLOSED';
  end if;
  if p_b.status not in ('held','awaiting_payment') or p_b.advance_paise = 0 then
    raise exception 'INVALID_STATUS';
  end if;
end $$;

-- What the customer needs to pay: the manager's UPI ID, payee name, QR object path (the app gets
-- a short-lived signed URL; storage RLS allows it only now), exact amount and booking code.
-- Booking's customer only, only while the advance is due.
create function public.get_payment_details(p_booking_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_b public.bookings;
  v_h public.halls;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_b from public.bookings where id = p_booking_id and customer_id = auth.uid() and not walk_in;
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;
  perform public.assert_payment_due(v_b);
  select * into v_h from public.halls where id = v_b.hall_id;
  return jsonb_build_object(
    'booking_id', v_b.id, 'booking_code', v_b.code, 'status', v_b.status,
    'amount_paise', v_b.advance_paise, 'expires_at', v_b.expires_at,
    'hall_name', v_h.name, 'upi_id', v_h.upi_id, 'payee_name', v_h.upi_payee_name,
    'qr_path', v_h.upi_qr_path, 'review_hours', v_h.payment_review_hours);
end $$;

-- Customer: "I paid". p_screenshot_path must be an object the caller uploaded to
-- payment-proofs/bookings/{booking_id}/. held/awaiting_payment -> payment_submitted; the slot
-- stays blocked and never expires until the manager decides.
create function public.submit_payment_proof(p_booking_id uuid, p_utr text, p_screenshot_path text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_b public.bookings;
  v_h public.halls;
  v_p public.payments;
  v_utr text := public.normalize_utr(p_utr);
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  -- Row lock: the expiry sweep and a double tap wait here, then see the new status.
  select * into v_b from public.bookings
   where id = p_booking_id and customer_id = auth.uid() and not walk_in for update;
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;
  perform public.assert_payment_due(v_b);
  if v_utr !~ '^[0-9]{12}$' then raise exception 'UTR_INVALID'; end if;
  if coalesce(p_screenshot_path, '') !~ ('^bookings/' || v_b.id::text || '/[^/]+$')
     or not exists (select 1 from storage.objects o
                     where o.bucket_id = 'payment-proofs' and o.name = p_screenshot_path
                       and o.owner_id = auth.uid()::text) then
    raise exception 'PROOF_REQUIRED';
  end if;
  perform public.claim_utr(v_utr);

  select * into v_h from public.halls where id = v_b.hall_id;
  insert into public.payments (booking_id, source, method, amount_paise, utr, screenshot_path, status,
                               submitted_by, review_due_at)
  values (v_b.id, 'customer', 'upi', v_b.advance_paise, v_utr, p_screenshot_path, 'submitted',
          auth.uid(), now() + make_interval(hours => v_h.payment_review_hours))
  returning * into v_p;
  update public.bookings set status = 'payment_submitted', expires_at = null where id = v_b.id;
  return jsonb_build_object('payment_id', v_p.id, 'booking_id', v_b.id, 'status', 'payment_submitted',
                            'review_due_at', v_p.review_due_at);
exception when unique_violation then
  raise exception 'UTR_ALREADY_USED';   -- a concurrent submission took the UTR first
end $$;

-- Manager (own hall) or aal2 admin, after finding the UTR and amount in their bank app.
create function public.confirm_payment(p_payment_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_p public.payments;
  v_b public.bookings;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_p from public.payments where id = p_payment_id;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  -- Lock order everywhere: booking row, then payment row.
  select * into v_b from public.bookings where id = v_p.booking_id for update;
  if not (public.manages_hall(v_b.hall_id) or public.is_admin()) then raise exception 'NOT_ALLOWED'; end if;
  select * into v_p from public.payments where id = p_payment_id for update;
  if v_p.status <> 'submitted' or v_b.status <> 'payment_submitted' then raise exception 'INVALID_STATUS'; end if;

  update public.payments set status = 'confirmed', reviewed_by = auth.uid(), reviewed_at = now()
   where id = v_p.id;
  update public.bookings set status = 'confirmed' where id = v_b.id;
  return jsonb_build_object('payment_id', v_p.id, 'booking_id', v_b.id, 'status', 'confirmed');
end $$;

-- Manager (own hall) or aal2 admin: the UTR/amount is not in the bank account. The booking is
-- rejected and the slot freed; the customer sees the reason and can raise a dispute.
create function public.reject_payment(p_payment_id uuid, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_p public.payments;
  v_b public.bookings;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  p_reason := btrim(coalesce(p_reason, ''));
  select * into v_p from public.payments where id = p_payment_id;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  select * into v_b from public.bookings where id = v_p.booking_id for update;
  if not (public.manages_hall(v_b.hall_id) or public.is_admin()) then raise exception 'NOT_ALLOWED'; end if;
  if p_reason = '' or char_length(p_reason) > 500 then raise exception 'VALIDATION_FAILED'; end if;
  select * into v_p from public.payments where id = p_payment_id for update;
  if v_p.status <> 'submitted' or v_b.status <> 'payment_submitted' then raise exception 'INVALID_STATUS'; end if;

  update public.payments
     set status = 'rejected', reject_reason = p_reason, reviewed_by = auth.uid(), reviewed_at = now()
   where id = v_p.id;
  update public.bookings
     set status = 'rejected', cancelled_by = auth.uid(), cancel_reason = p_reason
   where id = v_b.id;
  return jsonb_build_object('payment_id', v_p.id, 'booking_id', v_b.id, 'status', 'rejected');
end $$;

-- Customer: "I paid but it was rejected". One open dispute per booking; admins are alerted.
create function public.report_payment_dispute(p_booking_id uuid, p_note text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_b public.bookings;
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  p_note := btrim(coalesce(p_note, ''));
  if p_note = '' or char_length(p_note) > 1000 then raise exception 'VALIDATION_FAILED'; end if;
  select * into v_b from public.bookings where id = p_booking_id and customer_id = auth.uid();
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;
  if not exists (select 1 from public.payments where booking_id = v_b.id and status = 'rejected') then
    raise exception 'INVALID_STATUS';
  end if;
  insert into public.payment_disputes (booking_id, kind, note, raised_by)
  values (v_b.id, 'payment_rejected', p_note, auth.uid())
  on conflict do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.payment_disputes
     where booking_id = v_b.id and kind = 'payment_rejected' and resolved_at is null;
  else
    perform public.notify_admins('admin_payment_dispute', 'Payment dispute',
      format('Booking %s: the customer says they paid but the manager rejected it.', v_b.code),
      jsonb_build_object('booking_id', v_b.id, 'dispute_id', v_id));
  end if;
  return jsonb_build_object('dispute_id', v_id, 'booking_id', v_b.id);
end $$;

-- ======================================================================== cancellation & refunds (§6.7)

-- Refund terms for p_actor cancelling booking b. Customer: tier from the booking's policy
-- snapshot; hall manager: always 100%. refund = floor(confirmed paid * pct / 100).
create function public.cancellation_terms(p_b public.bookings, p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role text;
  v_paid bigint;
  v_hours numeric := extract(epoch from p_b.starts_at - now()) / 3600;
  v_pct int;
  v_refund bigint;
begin
  v_role := case
    when p_b.customer_id = p_actor and not p_b.walk_in then 'customer'
    when exists (select 1 from public.halls h where h.id = p_b.hall_id and h.manager_id = p_actor) then 'manager'
  end;
  if v_role is null then raise exception 'NOT_ALLOWED'; end if;

  select coalesce(sum(p.amount_paise), 0) into v_paid
    from public.payments p where p.booking_id = p_b.id and p.status = 'confirmed';

  v_pct := case when v_role = 'manager' then 100 else coalesce((
             select (t->>'refund_pct')::int from jsonb_array_elements(p_b.policy_snapshot) t
              where (t->>'min_hours_before')::numeric <= v_hours
              order by (t->>'min_hours_before')::numeric desc limit 1), 0) end;
  v_refund := floor(v_paid * v_pct / 100.0)::bigint;

  return jsonb_build_object(
    'booking_id', p_b.id,
    'actor_role', v_role,
    -- payment_submitted is not cancellable: the manager must confirm or reject first.
    'cancellable', p_b.status in ('held','pending_approval','awaiting_payment')
                   or (p_b.status = 'confirmed' and p_b.starts_at > now()),
    'hours_before', round(v_hours, 1),
    'paid_paise', v_paid,
    'refund_pct', v_pct,
    'refund_paise', v_refund,
    -- The customer names the UPI ID to refund to, only when a refund is actually due.
    'needs_upi', v_role = 'customer' and v_refund > 0);
end $$;

-- Exact refund preview for the caller (customer or hall manager).
create function public.quote_cancellation(p_booking_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_b public.bookings;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_b from public.bookings where id = p_booking_id;
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;
  return public.cancellation_terms(v_b, auth.uid());
end $$;

-- Customer or hall manager. Recomputes the refund (same terms as the quote) and, when money is
-- owed, records a refund the manager must send by UPI within 7 days. A customer cancelling a
-- paid booking must give a valid UPI ID for the refund; a manager must give a reason.
-- Walk-in refunds are settled at the counter (no refund row).
create function public.cancel_booking(p_booking_id uuid, p_reason text, p_refund_upi_id text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_b public.bookings;
  v_h public.halls;
  v_terms jsonb;
  v_role text;
  v_refund bigint;
  v_r public.refunds;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_b from public.bookings where id = p_booking_id;
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;
  perform public.hall_lock(v_b.hall_id);
  select * into v_b from public.bookings where id = p_booking_id for update;
  v_terms := public.cancellation_terms(v_b, v_uid);
  v_role := v_terms->>'actor_role';
  if not (v_terms->>'cancellable')::boolean then raise exception 'INVALID_STATUS'; end if;
  p_reason := nullif(btrim(coalesce(p_reason, '')), '');
  if (v_role = 'manager' and p_reason is null) or char_length(p_reason) > 500 then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_refund := (v_terms->>'refund_paise')::bigint;
  p_refund_upi_id := nullif(btrim(coalesce(p_refund_upi_id, '')), '');
  if (v_terms->>'needs_upi')::boolean and not public.valid_upi_id(p_refund_upi_id) then
    raise exception 'UPI_ID_INVALID';
  end if;

  update public.bookings
     set status = 'cancelled', expires_at = null, cancelled_by = v_uid, cancel_reason = p_reason
   where id = v_b.id;
  select * into v_h from public.halls where id = v_b.hall_id;
  if v_role = 'manager' and not v_b.walk_in then
    update public.halls set manager_cancel_count = manager_cancel_count + 1 where id = v_b.hall_id;
  end if;

  if v_refund > 0 and not v_b.walk_in then
    insert into public.refunds (booking_id, amount_paise, reason, customer_upi_id)
    values (v_b.id, v_refund, 'cancelled_by_' || v_role,
            case when v_role = 'customer' then lower(p_refund_upi_id) end)
    returning * into v_r;
    perform public.notify(v_b.customer_id, 'refund_due', 'Refund on its way',
      format('%s owes you a refund of %s for %s. The manager sends it by UPI by %s.%s',
             v_h.name, public.fmt_inr(v_r.amount_paise), v_b.code, public.fmt_local_date(v_r.due_by, v_h.timezone),
             case when v_r.customer_upi_id is null then ' Add your UPI ID in the booking so they know where to send it.' else '' end),
      jsonb_build_object('booking_id', v_b.id, 'booking_code', v_b.code, 'refund_id', v_r.id));
    perform public.notify(v_h.manager_id, 'refund_due', 'Refund to send',
      format('Send %s to %s for cancelled booking %s by %s, then mark it sent with the UTR.',
             public.fmt_inr(v_r.amount_paise), coalesce(v_r.customer_upi_id, 'the customer (UPI ID to follow)'),
             v_b.code, public.fmt_local_date(v_r.due_by, v_h.timezone)),
      jsonb_build_object('booking_id', v_b.id, 'booking_code', v_b.code, 'refund_id', v_r.id));
  end if;

  return jsonb_build_object('booking_id', v_b.id, 'status', 'cancelled', 'actor_role', v_role,
                            'refund_pct', (v_terms->>'refund_pct')::int, 'refund_paise', v_refund,
                            'refund_id', v_r.id);
end $$;

-- Customer: where to send a refund that was created without one (manager cancellations).
create function public.set_refund_upi_id(p_refund_id uuid, p_upi_id text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_r public.refunds;
  v_b public.bookings;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select r.* into v_r from public.refunds r join public.bookings b on b.id = r.booking_id
   where r.id = p_refund_id and b.customer_id = auth.uid() for update of r;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  if v_r.status <> 'due' then raise exception 'INVALID_STATUS'; end if;
  p_upi_id := btrim(coalesce(p_upi_id, ''));
  if not public.valid_upi_id(p_upi_id) then raise exception 'UPI_ID_INVALID'; end if;
  update public.refunds set customer_upi_id = lower(p_upi_id) where id = v_r.id returning * into v_r;
  select * into v_b from public.bookings where id = v_r.booking_id;
  perform public.notify((select h.manager_id from public.halls h where h.id = v_b.hall_id), 'refund_upi_added',
    'Refund UPI ID added', format('Send the %s refund for %s to %s.', public.fmt_inr(v_r.amount_paise), v_b.code, v_r.customer_upi_id),
    jsonb_build_object('booking_id', v_b.id, 'booking_code', v_b.code, 'refund_id', v_r.id));
  return jsonb_build_object('refund_id', v_r.id, 'customer_upi_id', v_r.customer_upi_id);
end $$;

-- Manager (own hall) or aal2 admin: the refund went out, by UPI (p_refund_utr = its 12-digit
-- UTR) or in cash at the hall (no UTR). Either way it only becomes 'sent': the customer still
-- confirms received / not received (confirm_refund_received), and "not received" goes to admins.
create function public.mark_refund_sent(p_refund_id uuid, p_refund_utr text default null,
  p_method text default 'upi')
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_r public.refunds;
  v_b public.bookings;
  v_utr text := nullif(public.normalize_utr(p_refund_utr), '');
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_r from public.refunds where id = p_refund_id for update;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  select * into v_b from public.bookings where id = v_r.booking_id;
  if not (public.manages_hall(v_b.hall_id) or public.is_admin()) then raise exception 'NOT_ALLOWED'; end if;
  if v_r.status <> 'due' then raise exception 'INVALID_STATUS'; end if;
  if p_method is null or p_method not in ('upi','cash') or (p_method = 'cash' and v_utr is not null) then
    raise exception 'VALIDATION_FAILED';
  end if;
  if p_method = 'upi' then
    if coalesce(v_utr, '') !~ '^[0-9]{12}$' then raise exception 'UTR_INVALID'; end if;
    perform public.claim_utr(v_utr);
  end if;
  update public.refunds
     set status = 'sent', method = p_method, refund_utr = v_utr, sent_by = auth.uid(), sent_at = now()
   where id = v_r.id returning * into v_r;
  perform public.notify(v_b.customer_id, 'refund_sent', 'Refund sent',
    case p_method
      when 'cash' then format('%s says they paid your refund of %s for %s in cash. Open the booking to confirm you received it.',
             (select h.name from public.halls h where h.id = v_b.hall_id), public.fmt_inr(v_r.amount_paise), v_b.code)
      else format('%s sent your refund of %s for %s by UPI (UTR %s). Open the booking to confirm you received it.',
             (select h.name from public.halls h where h.id = v_b.hall_id), public.fmt_inr(v_r.amount_paise), v_b.code, v_utr)
    end,
    jsonb_build_object('booking_id', v_b.id, 'booking_code', v_b.code, 'refund_id', v_r.id));
  return jsonb_build_object('refund_id', v_r.id, 'status', v_r.status, 'method', v_r.method,
                            'refund_utr', v_r.refund_utr);
exception when unique_violation then
  raise exception 'UTR_ALREADY_USED';
end $$;

-- Customer: the sent refund arrived (received) or did not (disputed, admins step in).
create function public.confirm_refund_received(p_refund_id uuid, p_received boolean, p_note text default null)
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
      'Refund not received', format('The customer of %s says the %s refund (%s) has not arrived. The Mantapa team will contact you.',
             v_b.code, public.fmt_inr(v_r.amount_paise), coalesce('UTR ' || v_r.refund_utr, 'cash')),
      jsonb_build_object('booking_id', v_b.id, 'booking_code', v_b.code, 'refund_id', v_r.id));
  end if;
  return jsonb_build_object('refund_id', v_r.id, 'status', v_r.status);
end $$;

-- ======================================================================== manager: walk-ins, issues

-- Manager books a walk-in at their own hall: confirmed at once, same slot rules, advisory lock
-- and exclusion constraint as create_booking (minus the lead time). The customer has no
-- account: customer_id is the manager, contact details are the walk-in's. p_payment_method
-- 'cash' / 'upi' records the advance as received (UPI with an optional UTR); 'none' records nothing.
create function public.create_walk_in_booking(
  p_hall_id uuid, p_slot_rule_id uuid, p_starts_at timestamptz, p_ends_at timestamptz,
  p_event_type text, p_guests int, p_contact_name text, p_contact_phone text, p_notes text,
  p_payment_method text, p_utr text, p_idempotency_key uuid)
returns public.bookings
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_hall public.halls;
  v_rule public.slot_rules;
  v_b public.bookings;
  v_q jsonb;
  v_utr text := nullif(public.normalize_utr(p_utr), '');
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_idempotency_key is null or p_payment_method is null
     or p_payment_method not in ('none','cash','upi') then
    raise exception 'VALIDATION_FAILED';
  end if;
  select * into v_b from public.bookings where customer_id = v_uid and idempotency_key = p_idempotency_key;
  if found then return v_b; end if;
  if not public.manages_hall(p_hall_id) then raise exception 'NOT_ALLOWED'; end if;

  p_event_type := btrim(coalesce(p_event_type, ''));
  p_contact_name := btrim(coalesce(p_contact_name, ''));
  p_contact_phone := regexp_replace(coalesce(p_contact_phone, ''), '[\s-]', '', 'g');
  p_notes := nullif(btrim(coalesce(p_notes, '')), '');
  if p_event_type = '' or char_length(p_event_type) > 60
     or p_contact_name = '' or char_length(p_contact_name) > 120
     or p_contact_phone !~ '^\+?[0-9]{10,15}$'
     or char_length(p_notes) > 1000 then
    raise exception 'VALIDATION_FAILED';
  end if;
  if v_utr is not null and (p_payment_method <> 'upi' or v_utr !~ '^[0-9]{12}$') then
    raise exception 'UTR_INVALID';
  end if;
  if v_utr is not null then perform public.claim_utr(v_utr); end if;

  perform public.hall_lock(p_hall_id);
  select * into v_b from public.bookings where customer_id = v_uid and idempotency_key = p_idempotency_key;
  if found then return v_b; end if;
  select * into v_hall from public.halls where id = p_hall_id and status = 'active';
  if not found then raise exception 'HALL_NOT_BOOKABLE'; end if;
  perform public.expire_stale_bookings(p_hall_id);
  v_rule := public.assert_slot_valid(v_hall, p_slot_rule_id, p_starts_at, p_ends_at, p_guests, true);
  v_q := public.compute_quote(v_hall, v_rule, p_starts_at, p_ends_at);

  insert into public.bookings (code, hall_id, customer_id, slot_rule_id, starts_at, ends_at, block_range,
     status, expires_at, event_type, guest_count, contact_name, contact_phone, notes,
     price_snapshot, total_paise, advance_paise, balance_paise, balance_due_at, policy_snapshot,
     idempotency_key, walk_in)
  values (public.new_booking_code(), p_hall_id, v_uid, p_slot_rule_id, p_starts_at, p_ends_at,
     tstzrange(p_starts_at, p_ends_at + make_interval(mins => v_hall.buffer_minutes), '[)'),
     'confirmed', null, p_event_type, p_guests, p_contact_name, p_contact_phone, p_notes,
     v_q, (v_q->>'total')::int, (v_q->>'advance')::int, (v_q->>'balance')::int,
     (v_q->>'balance_due_at')::timestamptz, v_hall.cancellation_tiers, p_idempotency_key, true)
  returning * into v_b;

  if p_payment_method <> 'none' and v_b.advance_paise > 0 then
    insert into public.payments (booking_id, source, method, amount_paise, utr, status, submitted_by,
                                 reviewed_by, reviewed_at)
    values (v_b.id, 'manager', p_payment_method, v_b.advance_paise, v_utr, 'confirmed', v_uid, v_uid, now());
  end if;
  return v_b;
exception
  when exclusion_violation then raise exception 'SLOT_TAKEN';
  when unique_violation then raise exception 'UTR_ALREADY_USED';
end $$;

-- Manager (own hall) or aal2 admin: record a no-show or another issue on a confirmed/completed
-- booking. Audited (audit_row on bookings). A note is required for 'issue'.
create function public.mark_booking_issue(p_booking_id uuid, p_kind text, p_note text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_b public.bookings;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_b from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;
  if not (public.manages_hall(v_b.hall_id) or public.is_admin()) then raise exception 'NOT_ALLOWED'; end if;
  p_note := nullif(btrim(coalesce(p_note, '')), '');
  if p_kind is null or p_kind not in ('no_show','issue') or (p_kind = 'issue' and p_note is null)
     or char_length(p_note) > 500 then
    raise exception 'VALIDATION_FAILED';
  end if;
  if v_b.status not in ('confirmed','completed') or (p_kind = 'no_show' and v_b.starts_at > now()) then
    raise exception 'INVALID_STATUS';
  end if;
  update public.bookings set issue_kind = p_kind, issue_note = p_note, issue_at = now()
   where id = v_b.id returning * into v_b;
  return jsonb_build_object('id', v_b.id, 'issue_kind', v_b.issue_kind, 'issue_note', v_b.issue_note,
                            'issue_at', v_b.issue_at);
end $$;

-- ======================================================================== payment timers & admin issues

-- Cron (every 15 min). Never cancels anything (the customer may have paid):
-- * submitted payment, half the review window gone -> remind the manager (12 h by default);
-- * review window over (24 h by default) -> alert admins once, remind the manager again;
-- * refund still due after due_by (7 days) -> alert admins and the manager once.
create function public.send_payment_reminders() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  r record;
  v_n int := 0;
begin
  for r in
    select p.id, p.amount_paise, p.utr, p.created_at, p.review_due_at, p.reminder_sent_at, p.escalated_at,
           b.id as booking_id, b.code, h.name as hall_name, h.manager_id
      from public.payments p
      join public.bookings b on b.id = p.booking_id
      join public.halls h on h.id = b.hall_id
     where p.status = 'submitted'
       and ((p.escalated_at is null and p.review_due_at <= now())
         or (p.reminder_sent_at is null and p.created_at + (p.review_due_at - p.created_at) / 2 <= now()))
  loop
    if r.escalated_at is null and r.review_due_at <= now() then
      perform public.notify_admins('admin_payment_overdue', 'Payment not verified in time',
        format('%s at %s: %s (UTR %s) waits for the manager since %s.', r.code, r.hall_name,
               public.fmt_inr(r.amount_paise), r.utr, to_char(r.created_at at time zone 'Asia/Kolkata', 'DD Mon HH24:MI')),
        jsonb_build_object('booking_id', r.booking_id, 'payment_id', r.id));
      perform public.notify(r.manager_id, 'payment_review_overdue', 'Payment still waiting for you',
        format('%s: check UTR %s for %s in your bank app and confirm or reject. Our team has been told.',
               r.code, r.utr, public.fmt_inr(r.amount_paise)),
        jsonb_build_object('booking_id', r.booking_id, 'booking_code', r.code, 'payment_id', r.id));
      update public.payments set escalated_at = now(), reminder_sent_at = coalesce(reminder_sent_at, now())
       where id = r.id;
    else
      perform public.notify(r.manager_id, 'payment_review_reminder', 'Payment waiting for you',
        format('%s: check UTR %s for %s in your bank app, then confirm or reject.',
               r.code, r.utr, public.fmt_inr(r.amount_paise)),
        jsonb_build_object('booking_id', r.booking_id, 'booking_code', r.code, 'payment_id', r.id));
      update public.payments set reminder_sent_at = now() where id = r.id;
    end if;
    v_n := v_n + 1;
  end loop;

  for r in
    select f.id, f.amount_paise, b.id as booking_id, b.code, h.name as hall_name, h.manager_id
      from public.refunds f
      join public.bookings b on b.id = f.booking_id
      join public.halls h on h.id = b.hall_id
     where f.status = 'due' and f.due_by <= now() and f.escalated_at is null
  loop
    perform public.notify_admins('admin_refund_overdue', 'Refund overdue',
      format('%s at %s: refund of %s is past its 7-day deadline.', r.code, r.hall_name, public.fmt_inr(r.amount_paise)),
      jsonb_build_object('booking_id', r.booking_id, 'refund_id', r.id));
    perform public.notify(r.manager_id, 'refund_overdue', 'Refund overdue',
      format('The %s refund for %s is overdue. Send it by UPI and mark it sent.', public.fmt_inr(r.amount_paise), r.code),
      jsonb_build_object('booking_id', r.booking_id, 'booking_code', r.code, 'refund_id', r.id));
    update public.refunds set escalated_at = now() where id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- Admin Payment issues (aal2): payments past their review window, open disputes, overdue refunds.
create function public.admin_payment_issues() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return jsonb_build_object(
    'overdue', coalesce((
      select jsonb_agg(jsonb_build_object(
               'payment_id', p.id, 'booking_id', b.id, 'booking_code', b.code, 'hall_id', h.id,
               'hall_name', h.name, 'amount_paise', p.amount_paise, 'utr', p.utr,
               'submitted_at', p.created_at, 'review_due_at', p.review_due_at,
               'customer_name', b.contact_name) order by p.review_due_at)
        from (select * from public.payments where status = 'submitted' and review_due_at <= now()
               order by review_due_at limit 200) p
        join public.bookings b on b.id = p.booking_id
        join public.halls h on h.id = b.hall_id), '[]'),
    'disputes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', d.id, 'kind', d.kind, 'note', d.note, 'created_at', d.created_at,
               'booking_id', b.id, 'booking_code', b.code, 'hall_id', h.id, 'hall_name', h.name,
               'customer_name', b.contact_name) order by d.created_at)
        from (select * from public.payment_disputes where resolved_at is null
               order by created_at limit 200) d
        join public.bookings b on b.id = d.booking_id
        join public.halls h on h.id = b.hall_id), '[]'),
    'refunds', coalesce((
      select jsonb_agg(jsonb_build_object(
               'refund_id', f.id, 'booking_id', b.id, 'booking_code', b.code, 'hall_id', h.id,
               'hall_name', h.name, 'amount_paise', f.amount_paise, 'due_by', f.due_by,
               'customer_upi_id', f.customer_upi_id) order by f.due_by)
        from (select * from public.refunds where status = 'due' and due_by <= now()
               order by due_by limit 200) f
        join public.bookings b on b.id = f.booking_id
        join public.halls h on h.id = b.hall_id), '[]'));
end $$;

-- Admin closes a dispute after sorting it out with both sides (outside the app).
create function public.admin_resolve_dispute(p_dispute_id uuid, p_resolution text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  p_resolution := btrim(coalesce(p_resolution, ''));
  if p_resolution = '' or char_length(p_resolution) > 1000 then raise exception 'VALIDATION_FAILED'; end if;
  update public.payment_disputes
     set resolved_at = now(), resolved_by = auth.uid(), resolution = p_resolution
   where id = p_dispute_id and resolved_at is null;
  if not found then raise exception 'INVALID_STATUS'; end if;
  return jsonb_build_object('id', p_dispute_id, 'resolved', true);
end $$;

-- ======================================================================== halls (manager / admin)

create function public.become_manager() returns public.profiles
language plpgsql volatile security definer set search_path = '' as $$
declare v_p public.profiles;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  update public.profiles set is_manager = true
   where id = auth.uid() and disabled_at is null and deleted_at is null
  returning * into v_p;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  return v_p;
end $$;

create function public.submit_hall_for_review(p_hall_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_h public.halls;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_h from public.halls where id = p_hall_id for update;
  if not found or v_h.manager_id <> auth.uid() then raise exception 'NOT_ALLOWED'; end if;
  if v_h.status not in ('draft','rejected') then raise exception 'INVALID_STATUS'; end if;
  if coalesce(btrim(v_h.address), '') = '' or coalesce(btrim(v_h.city), '') = ''
     or v_h.contact_phone is null
     or (select count(*) from public.hall_photos where hall_id = p_hall_id) < 3
     or not exists (select 1 from public.slot_rules where hall_id = p_hall_id and active)
     or not public.valid_cancellation_tiers(v_h.cancellation_tiers)
     or v_h.upi_id is null or v_h.upi_payee_name is null or v_h.upi_qr_path is null then
    raise exception 'HALL_INCOMPLETE';
  end if;
  update public.halls set status = 'pending_review', submitted_at = now() where id = p_hall_id;
  perform public.notify_admins('admin_hall_review', 'Hall waiting for verification',
    format('%s (%s) was submitted for review.', v_h.name, v_h.city), jsonb_build_object('hall_id', v_h.id));
  return jsonb_build_object('id', v_h.id, 'status', 'pending_review');
end $$;

create function public.admin_set_hall_status(p_hall_id uuid, p_status public.hall_status, p_note text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_h public.halls;
begin
  perform public.assert_admin();
  p_note := nullif(btrim(coalesce(p_note, '')), '');
  if p_status not in ('active','suspended','rejected')
     or (p_status in ('suspended','rejected') and p_note is null) then
    raise exception 'VALIDATION_FAILED';
  end if;
  select * into v_h from public.halls where id = p_hall_id for update;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  update public.halls set status = p_status, admin_note = p_note where id = p_hall_id;
  perform public.notify(v_h.manager_id,
    case p_status when 'active' then 'hall_approved' when 'rejected' then 'hall_rejected' else 'hall_suspended' end,
    case p_status when 'active' then 'Hall approved' when 'rejected' then 'Hall not approved' else 'Hall suspended' end,
    case p_status when 'active' then format('%s is now live for bookings.', v_h.name)
                  else format('%s: %s', v_h.name, p_note) end,
    jsonb_build_object('hall_id', v_h.id));
  return jsonb_build_object('id', v_h.id, 'status', p_status);
end $$;

-- ======================================================================== reviews (§7)

create function public.refresh_hall_rating(p_hall_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_all boolean := coalesce((public.config_value('show_all_reviews') #>> '{}')::boolean, false);
begin
  -- 'hidden' only hides the comment text; the rating still counts (§7).
  update public.halls h
     set public_rating_avg = s.avg, public_rating_count = s.cnt
    from (select round(avg(r.rating)::numeric, 2) as avg, count(*)::int as cnt
            from public.reviews r
           where r.hall_id = p_hall_id and r.moderation_status in ('approved','hidden')
             and (v_all or r.is_public_eligible)) s
   where h.id = p_hall_id;
end $$;

-- shortcut: tiny regex screen (phone numbers, emails, a few slurs); swap for a real
-- moderation service when volume grows.
create function public.auto_moderation(p_comment text) returns public.moderation
language sql immutable set search_path = '' as $$
  select case
    when p_comment is null then 'approved'::public.moderation
    when p_comment ~ '(\+?\d[\d\s-]{8,}\d)'
      or p_comment ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}'
      or p_comment ~* '\m(fuck|shit|bastard|bitch|chutiya|madarchod|bhenchod|randi)\M'
      then 'pending'
    else 'approved'
  end
$$;

create function public.submit_review(p_booking_id uuid, p_rating int, p_comment text)
returns public.reviews
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_b public.bookings;
  v_r public.reviews;
  v_hall public.halls;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_b from public.bookings where id = p_booking_id and customer_id = auth.uid();
  if not found or v_b.status <> 'completed' or v_b.walk_in
     or exists (select 1 from public.reviews where booking_id = p_booking_id) then
    raise exception 'REVIEW_NOT_ALLOWED';
  end if;
  p_comment := nullif(btrim(coalesce(p_comment, '')), '');
  if p_rating is null or p_rating not between 1 and 5 or char_length(p_comment) > 1000 then
    raise exception 'VALIDATION_FAILED';
  end if;
  insert into public.reviews (booking_id, hall_id, customer_id, rating, comment, moderation_status)
  values (p_booking_id, v_b.hall_id, auth.uid(), p_rating, p_comment, public.auto_moderation(p_comment))
  returning * into v_r;

  select * into v_hall from public.halls where id = v_b.hall_id;
  perform public.notify(v_hall.manager_id, 'new_feedback', 'New feedback',
    format('%s★ for %s (booking %s).', p_rating, v_hall.name, v_b.code),
    jsonb_build_object('booking_id', v_b.id, 'booking_code', v_b.code, 'review_id', v_r.id));
  return v_r;
end $$;

create function public.edit_review(p_review_id uuid, p_rating int, p_comment text)
returns public.reviews
language plpgsql volatile security definer set search_path = '' as $$
declare v_r public.reviews;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_r from public.reviews where id = p_review_id and customer_id = auth.uid() for update;
  if not found then raise exception 'REVIEW_NOT_ALLOWED'; end if;
  if v_r.created_at + interval '7 days' <= now() then raise exception 'REVIEW_EDIT_WINDOW_CLOSED'; end if;
  p_comment := nullif(btrim(coalesce(p_comment, '')), '');
  if p_rating is null or p_rating not between 1 and 5 or char_length(p_comment) > 1000 then
    raise exception 'VALIDATION_FAILED';
  end if;
  update public.reviews
     set rating = p_rating, comment = p_comment, edited_at = now(),
         moderation_status = case when moderation_status = 'hidden' then 'hidden'
                                  else public.auto_moderation(p_comment) end
   where id = p_review_id
  returning * into v_r;
  return v_r;
end $$;

-- Public review feed (F8): approved reviews, 4-5★ only unless app_config.show_all_reviews.
-- No ids: each item carries an opaque `ref` (for reporting) and the cursor is opaque too.
create function public.get_public_reviews(p_hall_id uuid, p_cursor text default null, p_limit int default 20)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_all boolean := coalesce((public.config_value('show_all_reviews') #>> '{}')::boolean, false);
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_c_at timestamptz;
  v_c_ref text;
  v_items jsonb;
  v_last jsonb;
  v_tz text;
begin
  select h.timezone into v_tz from public.halls h where h.id = p_hall_id and h.status = 'active';
  if v_tz is null then
    return jsonb_build_object('items', '[]'::jsonb, 'next_cursor', null, 'show_all', v_all);
  end if;
  if p_cursor is not null then
    begin
      v_c_at := split_part(p_cursor, '|', 1)::timestamptz;
      v_c_ref := split_part(p_cursor, '|', 2);
    exception when others then
      raise exception 'VALIDATION_FAILED';
    end;
  end if;

  with page as (
    select md5(r.id::text) as ref, r.rating, r.created_at,
           case when r.moderation_status = 'approved' then r.comment end as comment,
           public.public_name(case when p.deleted_at is null then p.full_name end) as reviewer
      from public.reviews r
      left join public.profiles p on p.id = r.customer_id
     where r.hall_id = p_hall_id
       and r.moderation_status in ('approved','hidden')
       and (v_all or r.is_public_eligible)
       and (v_c_at is null or (r.created_at, md5(r.id::text)) < (v_c_at, v_c_ref))
     order by r.created_at desc, md5(r.id::text) desc
     limit v_limit + 1
  )
  select jsonb_agg(jsonb_build_object(
           'ref', ref, 'rating', rating, 'comment', comment, 'reviewer', reviewer,
           'month', to_char(created_at at time zone v_tz, 'FMMonth YYYY'), '_at', created_at)
         order by created_at desc, ref desc)
    into v_items from page;
  v_items := coalesce(v_items, '[]');

  if jsonb_array_length(v_items) > v_limit then
    v_items := v_items - v_limit;
    v_last := v_items -> (v_limit - 1);
    return jsonb_build_object(
      'items', (select jsonb_agg(e - '_at') from jsonb_array_elements(v_items) e),
      'next_cursor', (v_last->>'_at') || '|' || (v_last->>'ref'),
      'show_all', v_all);
  end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(e - '_at') from jsonb_array_elements(v_items) e), '[]'),
    'next_cursor', null, 'show_all', v_all);
end $$;

create function public.report_review(p_hall_id uuid, p_ref text, p_reason text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  p_reason := btrim(coalesce(p_reason, ''));
  if p_reason = '' or char_length(p_reason) > 500 then raise exception 'VALIDATION_FAILED'; end if;
  select r.id into v_id from public.reviews r where r.hall_id = p_hall_id and md5(r.id::text) = p_ref;
  if v_id is null then raise exception 'VALIDATION_FAILED'; end if;
  insert into public.review_reports (review_id, reporter_id, reason)
  values (v_id, auth.uid(), p_reason) on conflict do nothing;
end $$;

-- Admin moderation: 'hidden' hides only the comment text; the rating never changes.
create function public.admin_moderate_review(p_review_id uuid, p_status public.moderation) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  update public.reviews set moderation_status = p_status where id = p_review_id;
  if not found then raise exception 'VALIDATION_FAILED'; end if;
  return jsonb_build_object('id', p_review_id, 'moderation_status', p_status);
end $$;

-- ======================================================================== admin: users, config

create function public.admin_set_user_disabled(p_user_id uuid, p_disabled boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  if p_user_id = auth.uid() or p_disabled is null then raise exception 'NOT_ALLOWED'; end if;
  update public.profiles set disabled_at = case when p_disabled then now() end where id = p_user_id;
  if not found then raise exception 'VALIDATION_FAILED'; end if;
  -- Finite date: GoTrue cannot read 'infinity' (every admin user listing would fail).
  update auth.users set banned_until = case when p_disabled then now() + interval '100 years' end where id = p_user_id;
  -- Revoke refresh tokens now; live access tokens are refused by check_request() / storage RLS.
  if p_disabled then delete from auth.sessions where user_id = p_user_id; end if;
  return jsonb_build_object('id', p_user_id, 'disabled', p_disabled);
end $$;

create function public.admin_upsert_config(p_key text, p_value jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_h uuid;
begin
  perform public.assert_admin();
  if p_value is null or not (case p_key
       when 'min_supported_version' then jsonb_typeof(p_value) = 'string' and p_value #>> '{}' ~ '^\d+\.\d+\.\d+$'
       when 'latest_version'        then jsonb_typeof(p_value) = 'string' and p_value #>> '{}' ~ '^\d+\.\d+\.\d+$'
       when 'latest_apk_url'        then jsonb_typeof(p_value) = 'string' and (p_value #>> '{}' = '' or p_value #>> '{}' ~ '^https://')
       when 'maintenance_banner'    then jsonb_typeof(p_value) in ('string','null')
       when 'show_all_reviews'      then jsonb_typeof(p_value) = 'boolean'
       else false
     end) then
    raise exception 'VALIDATION_FAILED';
  end if;
  insert into public.app_config (key, value, updated_by) values (p_key, p_value, auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  if p_key = 'show_all_reviews' then
    for v_h in select id from public.halls loop perform public.refresh_hall_rating(v_h); end loop;
  end if;
  return jsonb_build_object('key', p_key, 'value', p_value);
end $$;

-- ======================================================================== notifications / push

create function public.register_push_token(p_token text, p_platform text default 'android') returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if coalesce(p_token, '') = '' or char_length(p_token) > 255
     or (p_platform is not null and p_platform not in ('android','ios','web')) then
    raise exception 'VALIDATION_FAILED';
  end if;
  insert into public.push_tokens (token, user_id, platform) values (p_token, auth.uid(), p_platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end $$;

-- Marks the given notifications (or all when null) of the caller as read. Returns count.
create function public.mark_notifications_read(p_ids uuid[] default null) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare v_n int;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  update public.notifications set read_at = now()
   where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ======================================================================== search & hall detail

-- Great-circle distance in metres.
create function public.haversine_m(p_lat1 double precision, p_lng1 double precision,
  p_lat2 double precision, p_lng2 double precision) returns double precision
language sql immutable set search_path = '' as $$
  select 2 * 6371000 * asin(sqrt(
           power(sin(radians(p_lat2 - p_lat1) / 2), 2)
           + cos(radians(p_lat1)) * cos(radians(p_lat2)) * power(sin(radians(p_lng2 - p_lng1) / 2), 2)))
$$;

-- Keyset-paginated hall search (20/page). Sorts: relevance (default), price_asc,
-- capacity (ascending: closest fit first), nearest (needs p_lat/p_lng).
-- Cursor is opaque: '<sort key>|<hall id>'.
create function public.search_halls(
  p_q text default null, p_city text default null, p_date date default null,
  p_guests int default null, p_budget_max int default null, p_facilities text[] default null,
  p_food_mode text default null, p_sort text default 'relevance', p_cursor text default null,
  p_lat double precision default null, p_lng double precision default null,
  p_event_type text default null, p_limit int default 20)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_sort text := coalesce(nullif(p_sort, ''), 'relevance');
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_q text := nullif(btrim(coalesce(p_q, '')), '');
  v_like text;
  v_tsq tsquery;
  v_c_key numeric;
  v_c_id uuid;
  v_rows jsonb;
  v_n int;
  v_last jsonb;
begin
  -- Size caps: websearch_to_tsquery recurses per term (a 100 kB query exhausts the stack).
  if v_sort not in ('relevance','price_asc','capacity','nearest')
     or char_length(v_q) > 200 or char_length(p_city) > 100 or char_length(p_food_mode) > 40
     or char_length(p_event_type) > 60 or cardinality(p_facilities) > 50
     or (v_sort = 'nearest' and (p_lat is null or p_lng is null))
     or (p_lat is not null and (p_lat not between -90 and 90 or p_lng not between -180 and 180)) then
    raise exception 'VALIDATION_FAILED';
  end if;
  if p_cursor is not null then
    begin
      v_c_key := split_part(p_cursor, '|', 1)::numeric;
      v_c_id := split_part(p_cursor, '|', 2)::uuid;
    exception when others then
      raise exception 'VALIDATION_FAILED';
    end;
  end if;
  if v_q is not null then
    v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
    v_tsq := websearch_to_tsquery('simple', v_q);
  end if;

  with base as (
    select h.*,
           (select min(sr.price_paise) from public.slot_rules sr
             where sr.hall_id = h.id and sr.active and sr.kind = 'session') as session_from,
           (select min(sr.price_per_hour_paise) from public.slot_rules sr
             where sr.hall_id = h.id and sr.active and sr.kind = 'hourly') as hourly_from,
           case when p_lat is not null and h.lat is not null
                then public.haversine_m(p_lat, p_lng, h.lat, h.lng) end as dist_m
      from public.halls h
     where h.status = 'active'
       and (p_city is null or lower(h.city) = lower(btrim(p_city)))
       and (p_guests is null or h.max_guests >= p_guests)
       and (p_facilities is null or h.facilities @> p_facilities)
       and (p_food_mode is null or h.food->>'mode' = p_food_mode)
       and (p_event_type is null or cardinality(h.allowed_event_types) = 0 or p_event_type = any (h.allowed_event_types))
       and (v_q is null or h.search @@ v_tsq or h.name ilike v_like or h.locality ilike v_like)
  ), keyed as (
    select b.*,
           coalesce(b.session_from, b.hourly_from) as from_price,
           -- normalised ascending sort key
           case v_sort
             when 'price_asc' then coalesce(b.session_from, b.hourly_from, 2147483647)::numeric
             when 'capacity'  then b.max_guests::numeric
             when 'nearest'   then round(coalesce(b.dist_m, 1e9)::numeric, 1)
             else -round((case when v_tsq is not null then ts_rank(b.search, v_tsq) * 10 else 0 end
                          + coalesce(b.public_rating_avg, 0) * ln(2 + b.public_rating_count))::numeric, 6)
           end as sk
      from base b
     where (p_budget_max is null or coalesce(b.session_from, b.hourly_from) <= p_budget_max)
  ), filtered as (
    select k.* from keyed k
     where (v_c_key is null or (k.sk, k.id) > (v_c_key, v_c_id))
       -- shortcut: date filter evaluates availability per candidate hall; fine for hundreds
       -- of halls, move to a precomputed per-day table when the catalogue grows.
       and (p_date is null or (public.hall_day((select h2 from public.halls h2 where h2.id = k.id), p_date)->>'free')::int > 0)
     order by k.sk, k.id
     limit v_limit + 1
  )
  select jsonb_agg(jsonb_build_object(
           'id', f.id, 'slug', f.slug, 'name', f.name, 'locality', f.locality, 'city', f.city,
           'min_guests', f.min_guests, 'max_guests', f.max_guests,
           'from_price_paise', f.from_price,
           'price_unit', case when f.session_from is not null then 'session' else 'hour' end,
           'rating_avg', f.public_rating_avg, 'rating_count', f.public_rating_count,
           'requires_approval', f.requires_approval,
           'cover', (select jsonb_build_object('thumb_path', ph.thumb_path, 'path', ph.path, 'blurhash', ph.blurhash)
                       from public.hall_photos ph where ph.hall_id = f.id order by ph.position, ph.id limit 1),
           'distance_km', case when f.dist_m is not null then round((f.dist_m / 1000)::numeric, 1) end,
           '_sk', f.sk) order by f.sk, f.id)
    into v_rows
    from filtered f;

  v_rows := coalesce(v_rows, '[]');
  v_n := jsonb_array_length(v_rows);
  if v_n > v_limit then v_rows := v_rows - v_limit; end if;
  v_last := v_rows -> (least(v_n, v_limit) - 1);

  -- next_free_date only for the returned page (bounded work).
  select coalesce(jsonb_agg((e - '_sk') || jsonb_build_object('next_free_date',
           public.next_free_date(h)) order by ord), '[]')
    into v_rows
    from jsonb_array_elements(v_rows) with ordinality as t(e, ord)
    join public.halls h on h.id = (e->>'id')::uuid;

  return jsonb_build_object(
    'items', v_rows,
    'next_cursor', case when v_n > v_limit then (v_last->>'_sk') || '|' || (v_last->>'id') end);
end $$;

-- Hall page payload in one round trip. Invoker rights (halls RLS decides visibility), explicit
-- public columns: admin_note and the UPI fields are not granted to clients.
create function public.get_hall_detail(p_hall_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'hall', to_jsonb(h),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('path', ph.path, 'thumb_path', ph.thumb_path,
                         'blurhash', ph.blurhash, 'width', ph.width, 'height', ph.height)
                         order by ph.position, ph.id)
                         from public.hall_photos ph where ph.hall_id = h.id), '[]'),
    'slot_rules', coalesce((select jsonb_agg(to_jsonb(sr) - 'hall_id' order by sr.kind, sr.start_time)
                             from public.slot_rules sr where sr.hall_id = h.id and sr.active), '[]'),
    'date_overrides', coalesce((select jsonb_agg(jsonb_build_object('date', o.date, 'closed', o.closed,
                                 'price_multiplier', o.price_multiplier) order by o.date)
                                 from public.date_overrides o
                                where o.hall_id = h.id and o.date >= (now() at time zone h.timezone)::date), '[]'))
  from (select x.id, x.manager_id, x.status, x.name, x.slug, x.hall_type, x.description, x.contact_phone,
               x.address, x.locality, x.city, x.pincode, x.lat, x.lng, x.maps_url, x.timezone, x.min_guests,
               x.max_guests, x.layouts, x.facilities, x.food, x.rules, x.allowed_event_types,
               x.requires_approval, x.approval_response_hours, x.payment_window_hours, x.hold_minutes,
               x.payment_review_hours, x.buffer_minutes, x.min_lead_hours, x.max_advance_days, x.advance_type,
               x.advance_value, x.deposit_paise, x.deposit_collect, x.balance_due_days_before, x.extras,
               x.tax_percent, x.cancellation_tiers, x.public_rating_avg, x.public_rating_count,
               x.manager_cancel_count, x.submitted_at, x.created_at, x.updated_at
          from public.halls x where x.id = p_hall_id) h
$$;

-- ======================================================================== ops: cron, rate limits, edge calls

-- Edge Function rate limit (§14.1): returns true while the user is within p_max_per_minute.
create function public.check_rate_limit(p_user uuid, p_bucket text, p_max_per_minute int) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare v_count int;
begin
  insert into public.rate_limits as rl (user_id, bucket, window_start, count)
  values (p_user, p_bucket, date_trunc('minute', now()), 1)
  on conflict (user_id, bucket, window_start) do update set count = rl.count + 1
  returning rl.count into v_count;
  return v_count <= p_max_per_minute;
end $$;

-- POST to an Edge Function with a shared secret header. Base URL and secret come from Vault
-- (functions_base_url, cron_secret, db_webhook_secret); missing secrets make this a no-op.
create function public.call_edge_function(p_function text, p_body jsonb, p_secret_name text) returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_base text;
  v_secret text;
begin
  select decrypted_secret into v_base from vault.decrypted_secrets where name = 'functions_base_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = p_secret_name;
  if coalesce(v_base, '') = '' or coalesce(v_secret, '') = '' then return null; end if;
  return net.http_post(
    url := rtrim(v_base, '/') || '/' || p_function,
    body := coalesce(p_body, '{}'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-mantapa-secret', v_secret),
    timeout_milliseconds := 5000);
end $$;

-- Daily (09:00 IST): event reminders for tomorrow, balance reminders 3 and 1 days before due.
create function public.send_daily_reminders() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  r record;
  v_n int := 0;
begin
  for r in
    select b.*, h.name as hall_name, h.timezone, h.manager_id
      from public.bookings b join public.halls h on h.id = b.hall_id
     where b.status = 'confirmed'
       and (b.starts_at at time zone h.timezone)::date = (now() at time zone h.timezone)::date + 1
       and not exists (select 1 from public.notifications n
                        where n.user_id = b.customer_id and n.type = 'event_reminder'
                          and n.data->>'booking_id' = b.id::text)
  loop
    if not r.walk_in then
      perform public.notify(r.customer_id, 'event_reminder', 'Your event is tomorrow',
        format('%s, %s. Booking ID %s.', r.hall_name, public.fmt_local_date(r.starts_at, r.timezone), r.code),
        jsonb_build_object('booking_id', r.id, 'booking_code', r.code));
    end if;
    perform public.notify(r.manager_id, 'event_reminder', 'Event tomorrow',
      format('%s: %s for %s guests (%s).', r.hall_name, r.event_type, r.guest_count, r.code),
      jsonb_build_object('booking_id', r.id, 'booking_code', r.code));
    v_n := v_n + 1;
  end loop;

  for r in
    select b.*, h.name as hall_name, h.timezone,
           (b.balance_due_at at time zone h.timezone)::date - (now() at time zone h.timezone)::date as days_left
      from public.bookings b join public.halls h on h.id = b.hall_id
     where b.status = 'confirmed' and not b.walk_in and not b.balance_paid and b.balance_paise > 0
       and (b.balance_due_at at time zone h.timezone)::date - (now() at time zone h.timezone)::date in (1, 3)
       and not exists (select 1 from public.notifications n
                        where n.user_id = b.customer_id and n.type = 'balance_due'
                          and n.data->>'booking_id' = b.id::text and n.created_at > now() - interval '20 hours')
  loop
    perform public.notify(r.customer_id, 'balance_due', 'Balance due soon',
      format('%s balance for %s is due %s. Pay it at the hall.', public.fmt_inr(r.balance_paise), r.hall_name,
             case r.days_left when 1 then 'tomorrow' else 'in 3 days' end),
      jsonb_build_object('booking_id', r.id, 'booking_code', r.code));
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create function public.purge_old_rows() returns void
language sql volatile security definer set search_path = '' as $$
  delete from public.notifications  where created_at < now() - interval '180 days';
  delete from public.rate_limits    where window_start < now() - interval '1 day';
$$;

-- ======================================================================== grants
-- Belt and braces on top of the default privileges: nothing is callable unless granted below.
revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_admin()                      to anon, authenticated, service_role;
grant execute on function public.manages_hall(uuid)              to anon, authenticated, service_role;
grant execute on function public.is_manager()                    to authenticated, service_role;
grant execute on function public.booking_contact_phone(uuid)     to authenticated, service_role;
grant execute on function public.valid_cancellation_tiers(jsonb) to anon, authenticated, service_role;
grant execute on function public.valid_extras(jsonb)             to anon, authenticated, service_role;
grant execute on function public.valid_upi_id(text)              to anon, authenticated, service_role;
grant execute on function public.normalize_utr(text)             to authenticated, service_role;

grant execute on function public.get_availability(uuid, date, date)        to anon, authenticated;
grant execute on function public.search_halls(text, text, date, int, int, text[], text, text, text,
                                              double precision, double precision, text, int) to anon, authenticated;
grant execute on function public.get_public_reviews(uuid, text, int)       to anon, authenticated;
grant execute on function public.get_hall_detail(uuid)                     to anon, authenticated;
grant execute on function public.fmt_inr(bigint)                           to anon, authenticated;

grant execute on function public.get_quote(uuid, uuid, timestamptz, timestamptz, int) to authenticated;
grant execute on function public.create_booking(uuid, uuid, timestamptz, timestamptz, text, int, text, text, text, uuid) to authenticated;
grant execute on function public.approve_booking(uuid)                     to authenticated;
grant execute on function public.reject_booking(uuid, text)                to authenticated;
grant execute on function public.create_block(uuid, tstzrange, text)       to authenticated;
grant execute on function public.mark_balance_received(uuid)               to authenticated;
grant execute on function public.quote_cancellation(uuid)                  to authenticated;
grant execute on function public.cancel_booking(uuid, text, text)          to authenticated;
grant execute on function public.get_payment_details(uuid)                 to authenticated;
grant execute on function public.submit_payment_proof(uuid, text, text)    to authenticated;
grant execute on function public.confirm_payment(uuid)                     to authenticated;
grant execute on function public.reject_payment(uuid, text)                to authenticated;
grant execute on function public.report_payment_dispute(uuid, text)        to authenticated;
grant execute on function public.set_refund_upi_id(uuid, text)             to authenticated;
grant execute on function public.mark_refund_sent(uuid, text, text)        to authenticated;
grant execute on function public.confirm_refund_received(uuid, boolean, text) to authenticated;
grant execute on function public.create_walk_in_booking(uuid, uuid, timestamptz, timestamptz, text, int, text, text,
                                                        text, text, text, uuid) to authenticated;
grant execute on function public.mark_booking_issue(uuid, text, text)      to authenticated;
grant execute on function public.admin_payment_issues()                    to authenticated;
grant execute on function public.admin_resolve_dispute(uuid, text)         to authenticated;
grant execute on function public.become_manager()                          to authenticated;
grant execute on function public.submit_hall_for_review(uuid)              to authenticated;
grant execute on function public.submit_review(uuid, int, text)            to authenticated;
grant execute on function public.edit_review(uuid, int, text)              to authenticated;
grant execute on function public.report_review(uuid, text, text)           to authenticated;
grant execute on function public.register_push_token(text, text)           to authenticated;
grant execute on function public.mark_notifications_read(uuid[])           to authenticated;
grant execute on function public.admin_set_hall_status(uuid, public.hall_status, text) to authenticated;
grant execute on function public.admin_moderate_review(uuid, public.moderation)        to authenticated;
grant execute on function public.admin_set_user_disabled(uuid, boolean)    to authenticated;
grant execute on function public.admin_upsert_config(text, jsonb)          to authenticated;

-- service role only (Edge Functions / cron)
grant execute on function public.send_payment_reminders()                  to service_role;
grant execute on function public.check_rate_limit(uuid, text, int)         to service_role;
grant execute on function public.expire_stale_bookings(uuid)               to service_role;
grant execute on function public.complete_past_bookings()                  to service_role;
grant execute on function public.send_daily_reminders()                    to service_role;
