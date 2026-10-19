-- Direct UPI payments (PRD §6): payment details, proof submission, UTR rules, manager
-- confirm/reject, disputes, review timers, admin Payment issues.
begin;
\ir _helpers.psql
select plan(68);

select tests.create_user('mgr@t.test', 'Manager One') as m \gset
select tests.create_user('mgr2@t.test') as m2 \gset
select tests.create_user('c1@t.test') as c1 \gset
select tests.create_user('c2@t.test') as c2 \gset
select tests.create_user('admin@t.test') as ad \gset
update public.profiles set is_admin = true where id = :'ad';
select tests.make_hall(:'m') as h \gset
select tests.make_hall(:'m2') as h2 \gset

-- ------------------------------------------------------------- payment details
select (tests.book(:'c1', :'h', 'Morning', 30)).id as b1 \gset
select public.get_payment_details(:'b1') as d \gset
select is(:'d'::jsonb->>'upi_id', 'manager@okhdfc', 'customer gets the manager''s UPI ID');
select is(:'d'::jsonb->>'payee_name', 'Test Manager', 'and the payee name');
select is((:'d'::jsonb->>'amount_paise')::int, (select advance_paise from public.bookings where id = :'b1'),
          'amount is the advance from the price snapshot');
select is(:'d'::jsonb->>'qr_path', 'halls/' || :'h' || '/qr.webp', 'QR object path for a signed URL');
select is(:'d'::jsonb->>'booking_code', (select code from public.bookings where id = :'b1'), 'booking code for the UPI note');
select tests.login(:'c2');
select throws_ok(format($$select public.get_payment_details(%L)$$, :'b1'), 'P0001', 'BOOKING_NOT_FOUND',
                 'another customer gets nothing');
select tests.login(:'m');
select throws_ok(format($$select public.get_payment_details(%L)$$, :'b1'), 'P0001', 'BOOKING_NOT_FOUND',
                 'the manager does not use the pay screen');
reset role;

-- ------------------------------------------------------------- proof validation
select tests.upload_proof(:'b1', :'c1') as p1 \gset
select tests.login(:'c1');
select throws_ok(format($$select public.submit_payment_proof(%L, '12345678901', %L)$$, :'b1', :'p1'),
                 'P0001', 'UTR_INVALID', '11 digits is not a UTR');
select throws_ok(format($$select public.submit_payment_proof(%L, '12345678901A', %L)$$, :'b1', :'p1'),
                 'P0001', 'UTR_INVALID', 'letters are not a UTR');
select throws_ok(format($$select public.submit_payment_proof(%L, null, %L)$$, :'b1', :'p1'),
                 'P0001', 'UTR_INVALID', 'UTR is required');
select throws_ok(format($$select public.submit_payment_proof(%L, '111122223333', null)$$, :'b1'),
                 'P0001', 'PROOF_REQUIRED', 'screenshot is required');
select throws_ok(format($$select public.submit_payment_proof(%L, '111122223333', %L)$$, :'b1',
                        'bookings/' || :'b1' || '/not-uploaded.webp'),
                 'P0001', 'PROOF_REQUIRED', 'the screenshot must really be uploaded');
reset role;
select tests.upload_proof(:'b1', :'c2') as p_other \gset
select tests.login(:'c1');
select throws_ok(format($$select public.submit_payment_proof(%L, '111122223333', %L)$$, :'b1', :'p_other'),
                 'P0001', 'PROOF_REQUIRED', 'someone else''s upload does not count');
select tests.login(:'c2');
select throws_ok(format($$select public.submit_payment_proof(%L, '111122223333', %L)$$, :'b1', :'p1'),
                 'P0001', 'BOOKING_NOT_FOUND', 'only the booking''s customer can submit');

-- ------------------------------------------------------------- submit (UTR normalised)
select tests.login(:'c1');
select is(public.submit_payment_proof(:'b1', ' 1111 2222 3333 ', :'p1')->>'status', 'payment_submitted',
          'customer submits UTR + screenshot');
reset role;
select is((select utr from public.payments where booking_id = :'b1'), '111122223333', 'UTR stored without spaces');
select is((select amount_paise from public.payments where booking_id = :'b1'),
          (select advance_paise from public.bookings where id = :'b1'), 'amount comes from the booking, not the client');
select is((select status::text from public.bookings where id = :'b1'), 'payment_submitted', 'booking waits for the manager');
select is((select expires_at from public.bookings where id = :'b1'), null, 'no hold expiry while the manager checks');
select is((select review_due_at from public.payments where booking_id = :'b1'), now() + interval '24 hours',
          'manager has payment_review_hours to decide');
select is((select count(*)::int from public.notifications where user_id = :'c1' and type = 'payment_submitted'), 1,
          'customer told the manager is checking');
select is((select count(*)::int from public.notifications where user_id = :'m' and type = 'payment_to_verify'), 1,
          'manager asked to verify');
select tests.login(:'c1');
select throws_ok(format($$select public.submit_payment_proof(%L, '999988887777', %L)$$, :'b1', :'p1'),
                 'P0001', 'INVALID_STATUS', 'cannot submit twice');
reset role;

-- same UTR on another booking, any spacing/case
select (tests.book(:'c2', :'h', 'Evening', 30)).id as b2 \gset
reset role;
select tests.upload_proof(:'b2', :'c2') as p2 \gset
select tests.login(:'c2');
select throws_ok(format($$select public.submit_payment_proof(%L, '1111-2222-3333', %L)$$, :'b2', :'p2'), 'P0001',
                 'UTR_INVALID', 'dashes are not stripped (digits only)');
select throws_ok(format($$select public.submit_payment_proof(%L, '1111 22223333', %L)$$, :'b2', :'p2'),
                 'P0001', 'UTR_ALREADY_USED', 'a UTR can back one payment only');
reset role;

-- slot stays blocked; expiry never touches payment_submitted
update public.payments set created_at = now() - interval '3 days' where booking_id = :'b1';
select public.expire_stale_bookings();
select is((select status::text from public.bookings where id = :'b1'), 'payment_submitted', 'expiry sweep skips submitted payments');
select throws_ok($$select tests.book('$$ || :'c2' || $$', '$$ || :'h' || $$', 'Full day', 30)$$, 'P0001', 'SLOT_TAKEN',
                 'the slot stays blocked while the manager checks');
reset role;
select tests.as_anon();
select is((select s->>'status' from jsonb_array_elements(public.get_availability(:'h', tests.day(30), tests.day(30))->'days'->0->'sessions') s
            where s->>'rule' = tests.rule(:'h', 'Morning')::text), 'pending', 'availability shows it as pending');
reset role;

-- ------------------------------------------------------------- window closed
select (tests.book(:'c1', :'h', 'Morning', 31)).id as b3 \gset
reset role;
select tests.upload_proof(:'b3', :'c1') as p3 \gset
update public.bookings set expires_at = now() - interval '1 second' where id = :'b3';
select tests.login(:'c1');
select throws_ok(format($$select public.submit_payment_proof(%L, '444455556666', %L)$$, :'b3', :'p3'),
                 'P0001', 'PAYMENT_WINDOW_CLOSED', 'no proof after the hold ran out (even before the sweep)');
select throws_ok(format($$select public.get_payment_details(%L)$$, :'b3'), 'P0001', 'PAYMENT_WINDOW_CLOSED',
                 'no payment details after the window');
reset role;

-- ------------------------------------------------------------- customer cannot self-confirm or tamper
select id as pay1 from public.payments where booking_id = :'b1' \gset
select tests.login(:'c1');
select throws_ok(format($$select public.confirm_payment(%L)$$, :'pay1'), 'P0001', 'NOT_ALLOWED', 'customer cannot confirm own payment');
select throws_ok(format($$update public.payments set status = 'confirmed' where id = %L$$, :'pay1'), '42501', null,
                 'no direct payment updates');
select throws_ok(format($$update public.payments set amount_paise = 1 where id = %L$$, :'pay1'), '42501', null,
                 'no amount changes');
select throws_ok(format($$insert into public.payments (booking_id, source, method, amount_paise, status, submitted_by) values (%L, 'manager', 'cash', 1, 'confirmed', auth.uid())$$, :'b1'),
                 '42501', null, 'no direct payment inserts');
select throws_ok(format($$update public.bookings set status = 'confirmed' where id = %L$$, :'b1'), '42501', null,
                 'no direct booking updates');
select throws_ok(format($$insert into public.refunds (booking_id, amount_paise, reason) values (%L, 1, 'x')$$, :'b1'),
                 '42501', null, 'no direct refund inserts');

-- ------------------------------------------------------------- manager confirm
select tests.login(:'m2');
select throws_ok(format($$select public.confirm_payment(%L)$$, :'pay1'), 'P0001', 'NOT_ALLOWED', 'other managers cannot confirm');
select throws_ok(format($$select public.confirm_payment(%L)$$, gen_random_uuid()), 'P0001', 'NOT_ALLOWED', 'unknown payment');
select tests.login(:'m');
select is(public.confirm_payment(:'pay1')->>'status', 'confirmed', 'manager confirms after checking the bank app');
select throws_ok(format($$select public.confirm_payment(%L)$$, :'pay1'), 'P0001', 'INVALID_STATUS', 'cannot confirm twice');
reset role;
select is((select status::text from public.bookings where id = :'b1'), 'confirmed', 'booking confirmed');
select is((select reviewed_by from public.payments where id = :'pay1'), :'m'::uuid, 'who confirmed is recorded');
select is((select count(*)::int from public.notifications where user_id = :'c1' and type = 'booking_confirmed'), 1,
          'customer told once');
select is((select count(*)::int from public.notifications where user_id = :'m' and type = 'booking_confirmed'), 1,
          'manager told once');
select ok(exists (select 1 from public.audit_log where table_name = 'payments' and row_id = :'pay1' and action = 'update'),
          'payment decision is audited');

-- ------------------------------------------------------------- manager reject frees the slot
select tests.submit(:'b2', '777788889999') as pay2 \gset
select tests.login(:'m');
select throws_ok(format($$select public.reject_payment(%L, '  ')$$, :'pay2'), 'P0001', 'VALIDATION_FAILED', 'reject needs a reason');
select tests.login(:'c2');
select throws_ok(format($$select public.reject_payment(%L, 'x')$$, :'pay2'), 'P0001', 'NOT_ALLOWED', 'customer cannot reject');
select tests.login(:'m');
select is(public.reject_payment(:'pay2', 'No credit with this UTR')->>'status', 'rejected', 'manager rejects');
select throws_ok(format($$select public.confirm_payment(%L)$$, :'pay2'), 'P0001', 'INVALID_STATUS',
                 'a rejected payment cannot be confirmed');
reset role;
select is((select status::text from public.bookings where id = :'b2'), 'rejected', 'booking rejected');
select ok((select body like '%No credit with this UTR%' from public.notifications where user_id = :'c2' and type = 'payment_rejected'),
          'customer sees the reason');
select lives_ok($$select tests.book('$$ || :'c1' || $$', '$$ || :'h' || $$', 'Evening', 30)$$, 'rejected slot is free again');
reset role;
select id as b5 from public.bookings where customer_id = :'c1' and status = 'held' order by created_at desc limit 1 \gset
select throws_ok(format($$select tests.submit(%L, '777788889999')$$, :'b5'), 'P0001', 'UTR_ALREADY_USED',
                 'a rejected UTR stays used');
reset role;

-- ------------------------------------------------------------- disputes
select tests.login(:'c2');
select throws_ok(format($$select public.report_payment_dispute(%L, '')$$, :'b2'), 'P0001', 'VALIDATION_FAILED', 'dispute needs a note');
select public.report_payment_dispute(:'b2', 'Paid from SBI, UTR 777788889999') as dsp \gset
select is(public.report_payment_dispute(:'b2', 'again')->>'dispute_id', :'dsp'::jsonb->>'dispute_id', 'one open dispute per booking');
select tests.login(:'c1');
select throws_ok(format($$select public.report_payment_dispute(%L, 'x')$$, :'b2'), 'P0001', 'BOOKING_NOT_FOUND',
                 'only the customer can dispute');
select throws_ok(format($$select public.report_payment_dispute(%L, 'x')$$, :'b1'), 'P0001', 'INVALID_STATUS',
                 'nothing to dispute without a rejected payment');
reset role;
select is((select count(*)::int from public.notifications where user_id = :'ad' and type = 'admin_payment_dispute'), 1,
          'admins alerted once');

-- ------------------------------------------------------------- review timers
select (tests.book(:'c1', :'h2', 'Morning', 40)).id as b4 \gset
select tests.submit(:'b4') as pay4 \gset
reset role;
update public.payments set created_at = now() - interval '13 hours', review_due_at = now() + interval '11 hours' where id = :'pay4';
select public.send_payment_reminders();
select public.send_payment_reminders();
select is((select count(*)::int from public.notifications where user_id = :'m2' and type = 'payment_review_reminder'), 1,
          'manager reminded once at half the window (12 h)');
select is((select count(*)::int from public.notifications where user_id = :'ad' and type = 'admin_payment_overdue'), 0,
          'admins not alerted yet');
update public.payments set review_due_at = now() - interval '1 minute' where id = :'pay4';
select public.send_payment_reminders();
select public.send_payment_reminders();
select is((select count(*)::int from public.notifications where user_id = :'ad' and type = 'admin_payment_overdue'), 1,
          'admins alerted once after 24 h');
select is((select status::text from public.bookings where id = :'b4'), 'payment_submitted',
          'never auto-cancelled: the customer may have paid');

-- ------------------------------------------------------------- admin Payment issues
select tests.login(:'m');
select throws_ok($$select public.admin_payment_issues()$$, 'P0001', 'NOT_ALLOWED', 'managers cannot list payment issues');
select tests.login(:'ad', 'aal1');
select throws_ok($$select public.admin_payment_issues()$$, 'P0001', 'MFA_REQUIRED', 'admin needs 2FA');
select tests.login(:'ad', 'aal2');
select public.admin_payment_issues() as iss \gset
select is((select count(*)::int from jsonb_array_elements(:'iss'::jsonb->'overdue') e where e->>'payment_id' = :'pay4'), 1,
          'overdue verification listed');
select is((select count(*)::int from jsonb_array_elements(:'iss'::jsonb->'disputes') e where e->>'booking_id' = :'b2'), 1,
          'dispute listed');
select is(public.admin_resolve_dispute((:'dsp'::jsonb->>'dispute_id')::uuid, 'Manager found the payment late; rebooked')->>'resolved',
          'true', 'admin resolves the dispute');
select throws_ok(format($$select public.admin_resolve_dispute(%L, 'again')$$, :'dsp'::jsonb->>'dispute_id'), 'P0001',
                 'INVALID_STATUS', 'a resolved dispute stays resolved');

select * from finish();
rollback;
