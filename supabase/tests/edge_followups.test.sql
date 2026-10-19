-- Zero-advance approval, hall UPI setup and private fields, account deletion pre-check
-- (migrations 04 + 08).
begin;
\ir _helpers.psql
select plan(43);

select tests.create_user('mgr@t.test', 'Manager One') as m \gset
select tests.create_user('mgr2@t.test') as m2 \gset
select tests.create_user('cust@t.test') as c \gset
select tests.create_user('admin@t.test') as ad \gset
update public.profiles set is_admin = true where id = :'ad';

-- Instant hall (no approval) whose 'Cheap' session (₹40) at 1 % advance rounds to ₹0 advance.
select tests.make_hall(:'m') as h \gset
update public.halls set advance_type = 'percent', advance_value = 1 where id = :'h';
insert into public.slot_rules (hall_id, kind, label, weekdays, start_time, end_time, price_paise)
values (:'h', 'session', 'Cheap', '{1,2,3,4,5,6,7}', '06:00', '07:00', 4000);

-- ------------------------------------------------------------- 1. zero advance -> approval
select tests.login(:'c');
select public.get_quote(:'h', tests.rule(:'h', 'Cheap'), tests.ts(20, '06:00'), tests.ts(20, '07:00'), 50) as q \gset
select is((:'q'::jsonb->>'advance')::int, 0, 'quote: advance rounds to 0');
select is((:'q'::jsonb->>'requires_approval')::boolean, true, 'quote: zero advance needs approval');
select ok(not (:'q'::jsonb ? 'balance_mode'), 'quote: no balance mode (balance is always paid at the hall)');

select (tests.book(:'c', :'h', 'Cheap', 20)).id as bz \gset
reset role;
select is((select status::text from public.bookings where id = :'bz'), 'pending_approval',
          'instant hall + zero advance -> pending_approval');
select is((select expires_at from public.bookings where id = :'bz'), now() + interval '24 hours',
          'manager has the approval window to reply');
select is((select count(*)::int from public.notifications where user_id = :'m' and type = 'booking_request_received'
             and data->>'booking_id' = :'bz'), 1, 'manager: request received');
select tests.login(:'c');
select throws_ok(format($$select public.get_payment_details(%L)$$, :'bz'), 'P0001', 'INVALID_STATUS',
                 'nothing to pay for a zero-advance booking');

select tests.login(:'m');
select is(public.approve_booking(:'bz')->>'status', 'confirmed', 'approve -> confirmed (no payment step)');
reset role;
select is((select expires_at from public.bookings where id = :'bz'), null, 'confirmed booking has no expiry');
select is((select count(*)::int from public.payments where booking_id = :'bz'), 0, 'no payment row');
select ok((select title = 'Request approved' and body like '%confirmed. Booking ID%Pay ₹40 at the hall.'
             from public.notifications where user_id = :'c' and type = 'booking_confirmed' and data->>'booking_id' = :'bz'),
          'customer: approved + confirmed, balance at the hall');
select is((select count(*)::int from public.notifications where user_id = :'c' and type = 'booking_approved'
             and data->>'booking_id' = :'bz'), 0, 'no "pay the advance" message');

-- non-zero paths
select (tests.book(:'c', :'h', 'Morning', 21)).id as bn \gset
reset role;
select is((select expires_at from public.bookings where id = :'bn'), now() + interval '30 minutes',
          'instant hall: 30 minutes to pay and submit');
select tests.make_hall(:'m', true) as ha \gset
select (tests.book(:'c', :'ha', 'Morning', 22)).id as ba \gset
select tests.login(:'m');
select is(public.approve_booking(:'ba')->>'status', 'awaiting_payment', 'approval hall + non-zero advance -> awaiting_payment');
reset role;
select is((select expires_at from public.bookings where id = :'ba'), now() + interval '12 hours', 'payment window (12 h)');
select tests.submit(:'ba');
reset role;
select is((select status::text from public.bookings where id = :'ba'), 'payment_submitted',
          'approved request: customer submits the proof');

-- ------------------------------------------------------------- 2. UPI setup
select throws_ok(format($$update public.halls set upi_id = 'no-handle' where id = %L$$, :'h'), '23514', null,
                 'UPI ID must look like name@bank');
select throws_ok(format($$update public.halls set upi_id = 'a@okhdfc' where id = %L$$, :'h'), '23514', null,
                 'UPI ID handle needs 2+ characters');
select lives_ok(format($$update public.halls set upi_id = 'Asha.Rao-1_x@okicici' where id = %L$$, :'h'),
                'dots, dashes, underscores and mixed case are fine');
select throws_ok(format($$update public.halls set upi_id = repeat('a', 257) || '@okhdfc' where id = %L$$, :'h'), '23514', null,
                 'UPI ID handle is at most 256 characters');
select throws_ok(format($$update public.halls set upi_qr_path = 'halls/%s/qr.webp' where id = %L$$, :'ha', :'h'), '23514', null,
                 'the QR must live under the hall''s own folder');
select throws_ok(format($$update public.halls set upi_id = null where id = %L$$, :'h'), '23514', null,
                 'an active hall cannot drop its UPI ID');

select tests.login(:'m');
insert into public.halls (manager_id, name, city, address, contact_phone, max_guests, allowed_event_types)
values (auth.uid(), 'Draft Hall', 'Udupi', 'Temple Road', '+919000000001', 200, '{Wedding}') returning id as hd \gset
insert into public.hall_photos (hall_id, path, thumb_path, position)
select :'hd', 'halls/' || :'hd' || '/' || n || '.webp', 'halls/' || :'hd' || '/' || n || '_thumb.webp', n from generate_series(1, 3) n;
insert into public.slot_rules (hall_id, kind, label, weekdays, start_time, end_time, price_paise)
values (:'hd', 'session', 'Full day', '{1,2,3,4,5,6,7}', '08:00', '22:00', 1500000);
select throws_ok(format($$select public.submit_hall_for_review(%L)$$, :'hd'), 'P0001', 'HALL_INCOMPLETE',
                 'no review without UPI ID + QR');
update public.halls set upi_id = 'draft@oksbi', upi_payee_name = 'Draft Owner' where id = :'hd';
select throws_ok(format($$select public.submit_hall_for_review(%L)$$, :'hd'), 'P0001', 'HALL_INCOMPLETE',
                 'no review without the QR either');
update public.halls set upi_qr_path = 'halls/' || :'hd' || '/qr.webp' where id = :'hd';
select is(public.submit_hall_for_review(:'hd')->>'status', 'pending_review', 'complete hall with UPI goes to review');
reset role;

-- ------------------------------------------------------------- 3. private hall fields
update public.halls set admin_note = 'secret note' where id = :'h';
select tests.as_anon();
select throws_ok($$select admin_note from public.halls$$, '42501', null, 'anon cannot read admin_note');
select throws_ok($$select upi_id from public.halls$$, '42501', null, 'anon cannot read the UPI ID');
select throws_ok($$select * from public.halls$$, '42501', null, 'select * on halls is refused (explicit columns only)');
select ok(not (public.get_hall_detail(:'h')->'hall' ?| array['admin_note','upi_id','upi_payee_name','upi_qr_path']),
          'get_hall_detail hides admin_note and UPI fields');
select is(public.get_hall_detail(:'h')->'hall'->>'id', :'h', 'get_hall_detail still works for anon');
select throws_ok(format($$select public.get_hall_private(%L)$$, :'h'), '42501', null, 'anon cannot call get_hall_private');
select tests.login(:'c');
select throws_ok($$select upi_qr_path from public.halls$$, '42501', null, 'customers cannot read UPI fields');
select throws_ok(format($$select public.get_hall_private(%L)$$, :'h'), 'P0001', 'NOT_ALLOWED', 'customer: no private fields');
select tests.login(:'m2');
select throws_ok(format($$select public.get_hall_private(%L)$$, :'h'), 'P0001', 'NOT_ALLOWED', 'other manager: no private fields');
select tests.login(:'m');
select is(public.get_hall_private(:'h')->>'admin_note', 'secret note', 'manager reads own admin_note');
select is(public.get_hall_private(:'h')->>'upi_id', 'Asha.Rao-1_x@okicici', 'manager reads own UPI ID');
select is((public.get_hall_private(:'h')->>'upi_ready')::boolean, true, 'derived upi_ready');
select tests.login(:'ad', 'aal2');
select is(public.get_hall_private(:'h')->>'manager_name', 'Manager One', 'admin sees UPI details and the manager name to verify');

-- ------------------------------------------------------------- 4. account deletion pre-check
reset role;
select tests.as_service();
select throws_ok(format($$select public.prepare_account_deletion(%L)$$, :'m'), 'P0001', 'INVALID_STATUS',
                 'manager with live bookings cannot delete the account');
select throws_ok(format($$select public.prepare_account_deletion(%L)$$, :'c'), 'P0001', 'INVALID_STATUS',
                 'customer with a payment being checked cannot delete the account');
reset role;
-- m2: a past, cancelled booking with a refund still due blocks deletion too.
select tests.make_hall(:'m2') as h2 \gset
select tests.raw_booking(:'h2', :'c', tests.ts(-5, '08:00'), tests.ts(-5, '14:00'), 'cancelled') as bx \gset
insert into public.refunds (booking_id, amount_paise, reason) values (:'bx', 1000, 'cancelled_by_manager');
select tests.as_service();
select throws_ok(format($$select public.prepare_account_deletion(%L)$$, :'m2'), 'P0001', 'INVALID_STATUS',
                 'an unpaid refund blocks deletion');
reset role;
update public.refunds set status = 'received', method = 'upi', refund_utr = '121212121212' where booking_id = :'bx';
select tests.as_service();
select is(public.prepare_account_deletion(:'m2')->'qr_paths', jsonb_build_array('halls/' || :'h2' || '/qr.webp'),
          'returns the QR objects to delete');
reset role;
select is((select status::text || ':' || coalesce(upi_id, '-') || ':' || coalesce(upi_qr_path, '-') from public.halls where id = :'h2'),
          'suspended:-:-', 'hall suspended and UPI details removed');

select * from finish();
rollback;
