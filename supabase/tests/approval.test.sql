-- Approval mode (request -> approve -> pay, F7), expiry, and hall verification flow.
begin;
\ir _helpers.psql
select plan(26);

select tests.create_user('mgr@t.test') as m \gset
select tests.create_user('mgr2@t.test') as m2 \gset
select tests.create_user('cust@t.test') as c \gset
select tests.create_user('cust2@t.test') as c2 \gset
select tests.create_user('admin@t.test') as ad \gset
update public.profiles set is_admin = true where id = :'ad';
select tests.make_hall(:'m', true) as h \gset

-- ------------------------------------------------------------- request
select (tests.book(:'c', :'h', 'Morning', 20)).id as b1 \gset
reset role;
select is((select status::text from public.bookings where id = :'b1'), 'pending_approval', 'approval hall creates a request');
select is((select expires_at from public.bookings where id = :'b1'), now() + interval '24 hours', 'manager has 24 h to reply');
select is((select count(*)::int from public.notifications where user_id = :'c' and type = 'booking_request_sent'), 1, 'customer: request sent');
select is((select count(*)::int from public.notifications where user_id = :'m' and type = 'booking_request_received'), 1, 'manager: request received');
select throws_ok($$select tests.book('$$ || :'c2' || $$', '$$ || :'h' || $$', 'Full day', 20)$$, 'P0001', 'SLOT_TAKEN',
                 'a pending request blocks the calendar');
reset role;
select tests.login(:'m');
select throws_ok(format($$select public.create_block(%L, tstzrange(%L, %L), 'Repair')$$, :'h', tests.ts(20, '09:00'), tests.ts(20, '10:00')),
                 'P0001', 'BLOCK_CONFLICT', 'cannot block over a pending request');

-- ------------------------------------------------------------- approve
select tests.login(:'m2');
select throws_ok(format($$select public.approve_booking(%L)$$, :'b1'), 'P0001', 'NOT_ALLOWED', 'other managers cannot approve');
select tests.login(:'c');
select throws_ok(format($$select public.approve_booking(%L)$$, :'b1'), 'P0001', 'NOT_ALLOWED', 'customers cannot approve');
select tests.login(:'m');
select is(public.approve_booking(:'b1')->>'status', 'awaiting_payment', 'manager approves');
select throws_ok(format($$select public.approve_booking(%L)$$, :'b1'), 'P0001', 'INVALID_STATUS', 'cannot approve twice');
reset role;
select is((select expires_at from public.bookings where id = :'b1'), now() + interval '12 hours', 'payment window starts');
select is((select count(*)::int from public.notifications where user_id = :'c' and type = 'booking_approved'), 1, 'customer told to pay');
select is((select array_agg(to_status::text order by id) from public.booking_events where booking_id = :'b1'),
          array['pending_approval','awaiting_payment'], 'transitions recorded');

-- payment window expiry
update public.bookings set expires_at = now() - interval '1 second' where id = :'b1';
select is(public.expire_stale_bookings(), 1, 'cron sweep expires the unpaid approval');
select is((select count(*)::int from public.notifications where user_id = :'c' and type = 'payment_window_expired'), 1,
          'customer told the payment window closed');

-- ------------------------------------------------------------- reject
select (tests.book(:'c', :'h', 'Evening', 21)).id as b2 \gset
select tests.login(:'m');
select throws_ok(format($$select public.reject_booking(%L, '')$$, :'b2'), 'P0001', 'VALIDATION_FAILED', 'reject needs a reason');
select is(public.reject_booking(:'b2', 'Hall under renovation')->>'status', 'rejected', 'manager rejects');
reset role;
select ok((select body like '%Hall under renovation%' from public.notifications where user_id = :'c' and type = 'booking_rejected'),
          'customer sees the reason');
select lives_ok($$select tests.book('$$ || :'c2' || $$', '$$ || :'h' || $$', 'Evening', 21)$$, 'rejected slot is free again');
reset role;

-- ------------------------------------------------------------- no reply in 24 h
select (tests.book(:'c', :'h', 'Morning', 22)).id as b3 \gset
reset role;
update public.bookings set expires_at = now() - interval '1 second' where id = :'b3';
select tests.login(:'m');
select throws_ok(format($$select public.approve_booking(%L)$$, :'b3'), 'P0001', 'HOLD_EXPIRED', 'late approval is rejected');
reset role;
select public.expire_stale_bookings();
select is((select status::text from public.bookings where id = :'b3'), 'expired', 'request expires');
select is((select count(*)::int from public.notifications where user_id = :'c' and type = 'request_expired'), 1, 'customer notified');

-- ------------------------------------------------------------- hall verification
select tests.login(:'m');
insert into public.halls (manager_id, name, city, address, contact_phone, max_guests)
values (auth.uid(), 'New Draft Hall', 'Udupi', 'Temple Road', '+919000000001', 200) returning id as hd \gset
select throws_ok(format($$select public.submit_hall_for_review(%L)$$, :'hd'), 'P0001', 'HALL_INCOMPLETE', 'needs photos and slots');
insert into public.hall_photos (hall_id, path, thumb_path, position)
select :'hd', 'halls/' || :'hd' || '/' || n || '.webp', 'halls/' || :'hd' || '/' || n || '_thumb.webp', n from generate_series(1, 3) n;
insert into public.slot_rules (hall_id, kind, label, weekdays, start_time, end_time, price_paise)
values (:'hd', 'session', 'Full day', '{1,2,3,4,5,6,7}', '08:00', '22:00', 1500000);
update public.halls set upi_id = 'newhall@okaxis', upi_payee_name = 'New Owner', upi_qr_path = 'halls/' || :'hd' || '/qr.webp'
 where id = :'hd';
select is(public.submit_hall_for_review(:'hd')->>'status', 'pending_review', 'complete hall goes to review');
select tests.login(:'ad', 'aal2');
select is(public.admin_set_hall_status(:'hd', 'active', null)->>'status', 'active', 'admin approves');
reset role;
select is((select count(*)::int from public.notifications where user_id = :'m' and type = 'hall_approved'), 1, 'manager told the hall is live');

select * from finish();
rollback;
