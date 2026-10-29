-- Eventora local seed (runs after migrations on `supabase db reset`). NOT for production.
--
-- Test users (password for all: Password123!, email confirmed):
--   customer@mantapa.test   Priya Shetty     customer
--   customer2@mantapa.test  Rahul Kamath     customer
--   manager@mantapa.test    Suresh Bhat      manager of halls 1,2,3,5,7
--   manager2@mantapa.test   Lakshmi Nayak    manager of halls 4,6,8,9
--   admin@mantapa.test      Admin Eventora    admin (needs a TOTP factor = aal2 for admin RPCs)
--
-- Hall photos: PLACEHOLDER rows only. hall_photos rows point at
--   hall-photos/halls/{hall_id}/{n}.webp and {n}_thumb.webp
-- but no objects are uploaded here; the photo upload script must upload to exactly those paths.
-- UPI QR codes: halls.upi_qr_path points at payment-qr/halls/{hall_id}/upi-qr.webp (not uploaded;
-- the pay screen then shows the UPI ID and button without the QR image).

-- ------------------------------------------------------------------ app config
insert into public.app_config (key, value) values
  ('min_supported_version',   '"0.1.0"'),
  ('latest_version',          '"0.1.0"'),
  ('latest_apk_url',          '""'),
  ('maintenance_banner',      'null'),
  ('show_all_reviews',        'false')
on conflict (key) do update set value = excluded.value;

-- ------------------------------------------------------------------ auth users
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
       extensions.crypt('Password123!', extensions.gen_salt('bf')), now(),
       '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.name),
       now() - interval '120 days', now(), '', '', '', '', '', '', '', ''
  from (values
    ('11111111-1111-4111-8111-111111111111'::uuid, 'customer@mantapa.test',  'Priya Shetty'),
    ('11111111-1111-4111-8111-111111111112'::uuid, 'customer2@mantapa.test', 'Rahul Kamath'),
    ('22222222-2222-4222-8222-222222222221'::uuid, 'manager@mantapa.test',   'Suresh Bhat'),
    ('22222222-2222-4222-8222-222222222222'::uuid, 'manager2@mantapa.test',  'Lakshmi Nayak'),
    ('33333333-3333-4333-8333-333333333331'::uuid, 'admin@mantapa.test',     'Admin Eventora')
  ) as u(id, email, name);

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now(), now()
  from auth.users u where u.email like '%@mantapa.test';

-- profiles rows were created by handle_new_user(); set roles and phones.
update public.profiles set phone = '+919845012345' where id = '11111111-1111-4111-8111-111111111111';
update public.profiles set phone = '+919900112233' where id = '11111111-1111-4111-8111-111111111112';
update public.profiles set is_manager = true, phone = '+919448011111'
 where id in ('22222222-2222-4222-8222-222222222221', '22222222-2222-4222-8222-222222222222');
update public.profiles set is_admin = true, is_manager = true where id = '33333333-3333-4333-8333-333333333331';

-- ------------------------------------------------------------------ halls
insert into public.halls (id, manager_id, status, name, slug, hall_type, description, contact_phone,
  address, locality, city, pincode, lat, lng, min_guests, max_guests, layouts, facilities, food, rules,
  allowed_event_types, requires_approval, buffer_minutes, min_lead_hours, advance_type, advance_value,
  deposit_paise, extras, tax_percent, upi_id, upi_payee_name, upi_qr_path)
values
  ('44444444-4444-4444-8444-444444444401', '22222222-2222-4222-8222-222222222221', 'active',
   'Sri Krishna Convention Hall', 'sri-krishna-convention-hall-udupi', 'Convention hall',
   'Air-conditioned hall near Car Street with a large stage, bridal rooms and a 400-seat dining hall.',
   '+919448011111', '12 Car Street, near Krishna Matha', 'Car Street', 'Udupi', '576101', 13.3409, 74.7421,
   100, 800, '[{"type":"theatre","capacity":800},{"type":"dining","capacity":400}]',
   '{parking,stage,ac,generator,bridal_room,dining_hall,lift}',
   '{"mode":"in_house","menu_range":[35000,60000],"kitchen":true,"water":true}',
   'No alcohol. Music until 10:30 pm. Decorations must be removed by end of slot.',
   '{Wedding,Engagement,Reception,Naming ceremony,Birthday}', false, 60, 24, 'percent', 30,
   500000,
   '[{"code":"cleaning","label":"Cleaning","amount":150000,"mandatory":true},{"code":"generator","label":"Generator backup","amount":300000,"mandatory":false}]',
   0, 'sureshbhat@okhdfc', 'Suresh Bhat', 'halls/44444444-4444-4444-8444-444444444401/upi-qr.webp'),
  ('44444444-4444-4444-8444-444444444402', '22222222-2222-4222-8222-222222222221', 'active',
   'Manipal Lake View Banquet', 'manipal-lake-view-banquet', 'Banquet hall',
   'Banquet hall overlooking Manipal lake. Ideal for birthdays, get-togethers and small receptions.',
   '+919448011111', '4th Cross, Eshwar Nagar', 'Eshwar Nagar', 'Manipal', '576104', 13.3525, 74.7928,
   30, 250, '[{"type":"dining","capacity":150},{"type":"open_floor","capacity":250}]',
   '{parking,ac,generator,sound_system}',
   '{"mode":"outside_allowed","kitchen":true,"water":true}',
   'Outside caterers allowed with prior notice.', '{Birthday,Get-together,Reception,Corporate}',
   false, 30, 12, 'percent', 25, 200000, '[]', 18, 'sureshbhat@okhdfc', 'Suresh Bhat', 'halls/44444444-4444-4444-8444-444444444402/upi-qr.webp'),
  ('44444444-4444-4444-8444-444444444403', '22222222-2222-4222-8222-222222222221', 'active',
   'Kadri Hills Community Hall', 'kadri-hills-community-hall', 'Community hall',
   'Spacious community hall below Kadri hills temple, with ample parking.',
   '+919448011111', 'Kadri Temple Road', 'Kadri', 'Mangaluru', '575002', 12.8855, 74.8556,
   100, 500, '[{"type":"theatre","capacity":500},{"type":"dining","capacity":250}]',
   '{parking,stage,generator,dining_hall}',
   '{"mode":"outside_allowed","kitchen":true,"water":true}',
   'Approval required. Booking requests answered within 24 h.', '{Wedding,Engagement,Religious,Meeting}',
   true, 60, 48, 'percent', 30, 300000,
   '[{"code":"cleaning","label":"Cleaning","amount":100000,"mandatory":true}]', 0, 'sureshbhat@okhdfc', 'Suresh Bhat', 'halls/44444444-4444-4444-8444-444444444403/upi-qr.webp'),
  ('44444444-4444-4444-8444-444444444404', '22222222-2222-4222-8222-222222222222', 'active',
   'Kodialbail Mini Hall', 'kodialbail-mini-hall', 'Mini hall',
   'Compact AC hall in the city centre for meetings, kitty parties and small functions.',
   '+919448022222', 'Bharath Mall Road', 'Kodialbail', 'Mangaluru', '575003', 12.8760, 74.8420,
   20, 120, '[{"type":"classroom","capacity":60},{"type":"open_floor","capacity":120}]',
   '{ac,projector,wifi,lift}', '{"mode":"none","water":true}',
   'No cooking on premises.', '{Meeting,Birthday,Kitty party,Workshop}',
   true, 30, 24, 'fixed', 300000, 0, '[]', 18, 'lakshmi.nayak@oksbi', 'Lakshmi Nayak', 'halls/44444444-4444-4444-8444-444444444404/upi-qr.webp'),
  ('44444444-4444-4444-8444-444444444405', '22222222-2222-4222-8222-222222222221', 'active',
   'Malleshwaram Kalyana Mantapa', 'malleshwaram-kalyana-mantapa', 'Kalyana mantapa',
   'Traditional kalyana mantapa with mantapa stage, 600-seat dining and 12 guest rooms.',
   '+919448011111', '8th Cross, Margosa Road', 'Malleshwaram', 'Bengaluru', '560003', 13.0035, 77.5709,
   200, 1200, '[{"type":"theatre","capacity":1200},{"type":"dining","capacity":600}]',
   '{parking,stage,ac,generator,bridal_room,dining_hall,guest_rooms,lift}',
   '{"mode":"in_house","menu_range":[45000,90000],"kitchen":true,"water":true}',
   'Vegetarian food only. No fireworks.', '{Wedding,Engagement,Upanayana,Reception}',
   false, 120, 72, 'percent', 40, 1000000,
   '[{"code":"cleaning","label":"Cleaning","amount":250000,"mandatory":true},{"code":"electricity","label":"Electricity (flat)","amount":500000,"mandatory":true}]',
   18, 'sureshbhat@okhdfc', 'Suresh Bhat', 'halls/44444444-4444-4444-8444-444444444405/upi-qr.webp'),
  ('44444444-4444-4444-8444-444444444406', '22222222-2222-4222-8222-222222222222', 'active',
   'Jayanagar Party Hall', 'jayanagar-party-hall', 'Party hall',
   'Bright party hall on the 2nd floor with lift, sound system and a small pantry.',
   '+919448022222', '11th Main, 4th Block', 'Jayanagar', 'Bengaluru', '560011', 12.9250, 77.5838,
   20, 150, '[{"type":"open_floor","capacity":150}]',
   '{ac,sound_system,lift,wifi}', '{"mode":"outside_allowed","kitchen":false,"water":true}',
   'Music until 10 pm.', '{Birthday,Get-together,Baby shower,Corporate}',
   false, 30, 6, 'fixed', 500000, 0, '[]', 0, 'lakshmi.nayak@oksbi', 'Lakshmi Nayak', 'halls/44444444-4444-4444-8444-444444444406/upi-qr.webp'),
  ('44444444-4444-4444-8444-444444444407', '22222222-2222-4222-8222-222222222221', 'active',
   'Indiranagar Rooftop Studio', 'indiranagar-rooftop-studio', 'Rooftop',
   'Open-air rooftop with a covered lounge. Great for evening parties and photo shoots.',
   '+919448011111', '100 Feet Road, HAL 2nd Stage', 'Indiranagar', 'Bengaluru', '560038', 12.9719, 77.6412,
   10, 80, '[{"type":"open_floor","capacity":80}]',
   '{sound_system,wifi,lounge}', '{"mode":"outside_allowed","kitchen":false,"water":true}',
   'Approval required. No loud music after 10 pm.', '{Birthday,Photo shoot,Get-together,Corporate}',
   true, 30, 24, 'percent', 50, 0, '[]', 18, 'sureshbhat@okhdfc', 'Suresh Bhat', 'halls/44444444-4444-4444-8444-444444444407/upi-qr.webp'),
  ('44444444-4444-4444-8444-444444444408', '22222222-2222-4222-8222-222222222222', 'active',
   'Udupi Rajangana Mini Hall', 'udupi-rajangana-mini-hall', 'Mini hall',
   'Budget-friendly hall near Kunjibettu for naming ceremonies and small gatherings.',
   '+919448022222', 'Kunjibettu Main Road', 'Kunjibettu', 'Udupi', '576102', 13.3310, 74.7480,
   30, 200, '[{"type":"dining","capacity":120},{"type":"open_floor","capacity":200}]',
   '{parking,generator,dining_hall}', '{"mode":"in_house","menu_range":[25000,40000],"kitchen":true,"water":true}',
   'No alcohol.', '{Naming ceremony,Birthday,Religious,Get-together}',
   false, 60, 24, 'percent', 20, 200000, '[]', 0, 'lakshmi.nayak@oksbi', 'Lakshmi Nayak', 'halls/44444444-4444-4444-8444-444444444408/upi-qr.webp');

-- A hall waiting for admin verification (verification queue demo).
insert into public.halls (id, manager_id, status, name, slug, hall_type, description, contact_phone,
  address, locality, city, pincode, max_guests, facilities, food, allowed_event_types, submitted_at,
  upi_id, upi_payee_name, upi_qr_path)
values ('44444444-4444-4444-8444-444444444409', '22222222-2222-4222-8222-222222222222', 'pending_review',
  'Brahmavar Community Hall', 'brahmavar-community-hall', 'Community hall',
  'Village community hall on NH 66 with a large open ground.', '+919448022222',
  'NH 66, Brahmavar', 'Brahmavar', 'Udupi', '576213', 400, '{parking,stage,generator}',
  '{"mode":"outside_allowed","kitchen":true,"water":true}', '{Wedding,Religious,Meeting}', now() - interval '1 day',
  'lakshmi.nayak@oksbi', 'Lakshmi Nayak', 'halls/44444444-4444-4444-8444-444444444409/upi-qr.webp');

-- Placeholder photo rows (3 per hall; objects uploaded later by the photo script).
insert into public.hall_photos (hall_id, path, thumb_path, width, height, position)
select h.id, format('halls/%s/%s.webp', h.id, n), format('halls/%s/%s_thumb.webp', h.id, n), 1600, 1067, n - 1
  from public.halls h cross join generate_series(1, 3) n;

-- ------------------------------------------------------------------ slot rules (all weekdays)
insert into public.slot_rules (hall_id, kind, label, weekdays, start_time, end_time, price_paise,
  price_per_hour_paise, min_hours, step_minutes, day_cap_paise)
values
  -- 1 Sri Krishna: sessions
  ('44444444-4444-4444-8444-444444444401', 'session', 'Morning',  '{1,2,3,4,5,6,7}', '07:00', '15:00', 4500000, null, null, 60, null),
  ('44444444-4444-4444-8444-444444444401', 'session', 'Evening',  '{1,2,3,4,5,6,7}', '17:00', '23:00', 4000000, null, null, 60, null),
  ('44444444-4444-4444-8444-444444444401', 'session', 'Full day', '{1,2,3,4,5,6,7}', '07:00', '23:00', 7500000, null, null, 60, null),
  -- 2 Lake View: hourly
  ('44444444-4444-4444-8444-444444444402', 'hourly',  'Hourly',   '{1,2,3,4,5,6,7}', '09:00', '22:00', null, 350000, 3, 60, 3500000),
  -- 3 Kadri: sessions (approval)
  ('44444444-4444-4444-8444-444444444403', 'session', 'Morning',  '{1,2,3,4,5,6,7}', '08:00', '14:00', 3000000, null, null, 60, null),
  ('44444444-4444-4444-8444-444444444403', 'session', 'Evening',  '{1,2,3,4,5,6,7}', '16:00', '22:30', 2800000, null, null, 60, null),
  ('44444444-4444-4444-8444-444444444403', 'session', 'Full day', '{1,2,3,4,5,6,7}', '08:00', '22:30', 5000000, null, null, 60, null),
  -- 4 Kodialbail: hourly + weekend evening session (approval)
  ('44444444-4444-4444-8444-444444444404', 'hourly',  'Hourly',   '{1,2,3,4,5}',     '09:00', '21:00', null, 150000, 2, 30, null),
  ('44444444-4444-4444-8444-444444444404', 'session', 'Evening',  '{6,7}',           '17:00', '22:00', 800000, null, null, 60, null),
  -- 5 Malleshwaram: sessions
  ('44444444-4444-4444-8444-444444444405', 'session', 'Muhurtha (morning)', '{1,2,3,4,5,6,7}', '05:00', '14:00', 9000000, null, null, 60, null),
  ('44444444-4444-4444-8444-444444444405', 'session', 'Reception (evening)', '{1,2,3,4,5,6,7}', '17:00', '23:30', 8000000, null, null, 60, null),
  ('44444444-4444-4444-8444-444444444405', 'session', 'Full day', '{1,2,3,4,5,6,7}', '05:00', '23:30', 15000000, null, null, 60, null),
  -- 6 Jayanagar: hourly, 30-min steps
  ('44444444-4444-4444-8444-444444444406', 'hourly',  'Hourly',   '{1,2,3,4,5,6,7}', '10:00', '22:00', null, 200000, 2, 30, null),
  -- 7 Rooftop: evening session + hourly (approval)
  ('44444444-4444-4444-8444-444444444407', 'session', 'Evening',  '{1,2,3,4,5,6,7}', '18:00', '23:00', 2000000, null, null, 60, null),
  ('44444444-4444-4444-8444-444444444407', 'hourly',  'Daytime',  '{1,2,3,4,5,6,7}', '08:00', '17:00', null, 250000, 2, 60, null),
  -- 8 Rajangana: sessions
  ('44444444-4444-4444-8444-444444444408', 'session', 'Morning',  '{1,2,3,4,5,6,7}', '08:00', '15:00', 1500000, null, null, 60, null),
  ('44444444-4444-4444-8444-444444444408', 'session', 'Evening',  '{1,2,3,4,5,6,7}', '17:00', '22:00', 1200000, null, null, 60, null),
  -- 9 Brahmavar (pending review)
  ('44444444-4444-4444-8444-444444444409', 'session', 'Full day', '{1,2,3,4,5,6,7}', '07:00', '22:00', 2500000, null, null, 60, null);

-- Festival pricing and a closed day.
insert into public.date_overrides (hall_id, date, closed, price_multiplier, note) values
  ('44444444-4444-4444-8444-444444444401', (now() at time zone 'Asia/Kolkata')::date + 45, false, 1.25, 'Festival season'),
  ('44444444-4444-4444-8444-444444444405', (now() at time zone 'Asia/Kolkata')::date + 30, true,  1.0,  'Annual maintenance');

insert into public.hall_blocks (hall_id, range, reason, created_by) values
  ('44444444-4444-4444-8444-444444444408',
   tstzrange(public.local_ts((now() at time zone 'Asia/Kolkata')::date + 12, '08:00', 'Asia/Kolkata'), public.local_ts((now() at time zone 'Asia/Kolkata')::date + 12, '22:00', 'Asia/Kolkata')),
   'Private family function', '22222222-2222-4222-8222-222222222222');

-- ------------------------------------------------------------------ bookings, payments, reviews
-- Inserted directly (seed runs as postgres) with quotes from the real compute_quote().
create function pg_temp.seed_booking(p_code text, p_hall uuid, p_customer uuid, p_rule_label text,
  p_days int, p_status public.booking_status, p_paid text default null)
returns uuid language plpgsql as $$
declare
  v_h public.halls;
  v_r public.slot_rules;
  v_d date;
  v_s timestamptz;
  v_e timestamptz;
  v_q jsonb;
  v_id uuid;
  v_pay uuid;
begin
  select * into v_h from public.halls where id = p_hall;
  select * into v_r from public.slot_rules where hall_id = p_hall and label = p_rule_label;
  v_d := (now() at time zone v_h.timezone)::date + p_days;
  v_s := public.local_ts(v_d, v_r.start_time, v_h.timezone);
  v_e := case when v_r.kind = 'session' then public.local_ts(v_d, v_r.end_time, v_h.timezone)
              else v_s + make_interval(hours => v_r.min_hours + 1) end;
  v_q := public.compute_quote(v_h, v_r, v_s, v_e);
  insert into public.bookings (code, hall_id, customer_id, slot_rule_id, starts_at, ends_at, block_range, status,
    expires_at, event_type, guest_count, contact_name, contact_phone, notes, price_snapshot, total_paise,
    advance_paise, balance_paise, balance_due_at, balance_paid, policy_snapshot, idempotency_key,
    created_at, cancelled_by, cancel_reason)
  select p_code, p_hall, p_customer, v_r.id, v_s, v_e,
         tstzrange(v_s, v_e + make_interval(mins => v_h.buffer_minutes)), p_status,
         case p_status when 'pending_approval' then now() + interval '20 hours'
                       when 'awaiting_payment' then now() + interval '10 hours'
                       when 'expired' then now() - interval '1 day' end,
         v_h.allowed_event_types[1], least(v_h.max_guests, 120), p.full_name, p.phone,
         null, v_q, (v_q->>'total')::int, (v_q->>'advance')::int, (v_q->>'balance')::int,
         -- Same rule as compute_quote, relative to the backdated created_at: never before
         -- creation, never after the event (compute_quote's now() would sit after past events).
         case when (v_q->>'balance_due_at') is not null then
           least(v_s, greatest(least(now(), v_s - interval '20 days'),
                               v_s - make_interval(days => v_h.balance_due_days_before))) end,
         p_status = 'completed', v_h.cancellation_tiers,
         gen_random_uuid(), least(now(), v_s - interval '20 days'),
         case when p_status = 'cancelled' then p_customer end,
         case when p_status = 'cancelled' then 'Change of plans' end
    from public.profiles p where p.id = p_customer
  returning id into v_id;

  -- p_paid: 'confirmed' (advance verified by the manager), 'submitted' (waiting for the
  -- manager), 'refunded' (confirmed, then cancelled and refunded by UPI).
  if p_paid is not null then
    insert into public.payments (booking_id, source, method, amount_paise, utr, screenshot_path, status,
      submitted_by, review_due_at, reviewed_by, reviewed_at, created_at)
    select v_id, 'customer', 'upi', (v_q->>'advance')::int,
           lpad((abs(hashtext(p_code)) % 1000000000000)::text, 12, '0'),
           format('bookings/%s/proof.webp', v_id),
           case when p_paid = 'submitted' then 'submitted' else 'confirmed' end::public.payment_status,
           p_customer,
           case when p_paid = 'submitted' then now() + interval '20 hours' else least(now(), v_s - interval '19 days') end,
           case when p_paid <> 'submitted' then v_h.manager_id end,
           case when p_paid <> 'submitted' then least(now(), v_s - interval '19 days') end,
           case when p_paid = 'submitted' then now() - interval '4 hours' else least(now(), v_s - interval '20 days') end
    returning id into v_pay;
    if p_paid = 'refunded' then
      insert into public.refunds (booking_id, amount_paise, reason, customer_upi_id, status, method, refund_utr,
        sent_by, sent_at, received_at)
      values (v_id, (v_q->>'advance')::int, 'cancelled_by_customer', 'rahul.kamath@okaxis', 'received', 'upi',
              lpad((abs(hashtext('refund' || p_code)) % 1000000000000)::text, 12, '0'),
              v_h.manager_id, now() - interval '5 days', now() - interval '4 days');
    end if;
  end if;
  return v_id;
end $$;

create function pg_temp.seed_review(p_code text, p_rating int, p_comment text) returns void
language sql as $$
  insert into public.reviews (booking_id, hall_id, customer_id, rating, comment, moderation_status, created_at)
  select b.id, b.hall_id, b.customer_id, p_rating, p_comment, 'approved', b.ends_at + interval '1 day'
    from public.bookings b where b.code = p_code
$$;

select pg_temp.seed_booking('MNT-SEED-C1', '44444444-4444-4444-8444-444444444401', '11111111-1111-4111-8111-111111111111', 'Evening',  -40, 'completed', 'confirmed');
select pg_temp.seed_booking('MNT-SEED-C2', '44444444-4444-4444-8444-444444444401', '11111111-1111-4111-8111-111111111112', 'Morning',  -20, 'completed', 'confirmed');
select pg_temp.seed_booking('MNT-SEED-C3', '44444444-4444-4444-8444-444444444405', '11111111-1111-4111-8111-111111111111', 'Full day', -60, 'completed', 'confirmed');
select pg_temp.seed_booking('MNT-SEED-C4', '44444444-4444-4444-8444-444444444403', '11111111-1111-4111-8111-111111111112', 'Evening',  -15, 'completed', 'confirmed');
select pg_temp.seed_booking('MNT-SEED-C5', '44444444-4444-4444-8444-444444444406', '11111111-1111-4111-8111-111111111111', 'Hourly',   -10, 'completed', 'confirmed');
select pg_temp.seed_booking('MNT-SEED-C6', '44444444-4444-4444-8444-444444444402', '11111111-1111-4111-8111-111111111112', 'Hourly',   -5,  'completed', 'confirmed');
select pg_temp.seed_booking('MNT-SEED-F1', '44444444-4444-4444-8444-444444444401', '11111111-1111-4111-8111-111111111111', 'Full day', 20,  'confirmed', 'confirmed');
select pg_temp.seed_booking('MNT-SEED-F2', '44444444-4444-4444-8444-444444444406', '11111111-1111-4111-8111-111111111112', 'Hourly',   9,   'confirmed', 'confirmed');
select pg_temp.seed_booking('MNT-SEED-P1', '44444444-4444-4444-8444-444444444403', '11111111-1111-4111-8111-111111111111', 'Morning',  15,  'pending_approval');
select pg_temp.seed_booking('MNT-SEED-S1', '44444444-4444-4444-8444-444444444402', '11111111-1111-4111-8111-111111111111', 'Hourly',   14,  'payment_submitted', 'submitted');
select pg_temp.seed_booking('MNT-SEED-A1', '44444444-4444-4444-8444-444444444407', '11111111-1111-4111-8111-111111111112', 'Evening',  10,  'awaiting_payment');
select pg_temp.seed_booking('MNT-SEED-X1', '44444444-4444-4444-8444-444444444405', '11111111-1111-4111-8111-111111111112', 'Muhurtha (morning)', 40, 'cancelled', 'refunded');
select pg_temp.seed_booking('MNT-SEED-E1', '44444444-4444-4444-8444-444444444408', '11111111-1111-4111-8111-111111111111', 'Evening',  25,  'expired');

select pg_temp.seed_review('MNT-SEED-C1', 5, 'Spotless hall, the dining staff were quick and polite. Parking was easy even with 300 guests.');
select pg_temp.seed_review('MNT-SEED-C2', 4, 'Good hall and helpful manager. AC took a while to cool the hall in the afternoon.');
select pg_temp.seed_review('MNT-SEED-C3', 2, 'Generator failed twice during the reception and the guest rooms were not cleaned.');
select pg_temp.seed_review('MNT-SEED-C4', 4, 'Simple hall with lots of space. Great value for a wedding in Mangaluru.');
select pg_temp.seed_review('MNT-SEED-C5', 1, 'Lift was not working and the sound system had no mic.');
select pg_temp.seed_review('MNT-SEED-C6', 3, 'Nice view, but the hall was not ready when we arrived.');
