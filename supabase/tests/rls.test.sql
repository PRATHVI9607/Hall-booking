-- RLS, grants and role-based access (PRD §3, §10.4, §14.1, §18.2).
begin;
\ir _helpers.psql
select plan(65);

-- every public table has RLS enabled
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity),
  0, 'RLS is enabled on every public table');

-- every security definer function pins search_path
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and not coalesce(p.proconfig::text[] @> array['search_path=""'], false)),
  0, 'every security definer function sets search_path = ''''');

-- fixtures
select tests.create_user('m1@t.test', 'Manager One') as m1 \gset
select tests.create_user('m2@t.test', 'Manager Two') as m2 \gset
select tests.create_user('c1@t.test', 'Cust One') as c1 \gset
select tests.create_user('c2@t.test', 'Cust Two') as c2 \gset
select tests.create_user('ad@t.test', 'Admin Person') as ad \gset
update public.profiles set is_admin = true where id = :'ad';
select tests.make_hall(:'m1') as h1 \gset
select tests.make_hall(:'m2') as h2 \gset
select tests.make_hall(:'m1', false, 'draft') as hdraft \gset

select (tests.book(:'c2', :'h1', 'Morning', 30)).id as b2 \gset
reset role;
select tests.raw_booking(:'h1', :'c1', tests.ts(-10, '08:00'), tests.ts(-10, '14:00'), 'completed') as done1 \gset
insert into public.reviews (booking_id, hall_id, customer_id, rating, comment)
values (:'done1', :'h1', :'c1', 2, 'Private feedback');

-- ---------------------------------------------------------------- anon
select tests.as_anon();
select throws_ok('select count(*) from public.reviews',  '42501', null, 'anon cannot read reviews');
select throws_ok('select count(*) from public.bookings', '42501', null, 'anon cannot read bookings');
select throws_ok('select count(*) from public.payments', '42501', null, 'anon cannot read payments');
select throws_ok('select count(*) from public.profiles', '42501', null, 'anon cannot read profiles');
select is((select count(*)::int from public.halls where id in (:'h1', :'hdraft')), 1,
          'anon sees the active hall but not the draft');
select isnt_empty($$select * from public.slot_rules where hall_id = '$$ || :'h1' || $$'$$, 'anon can read slot rules of an active hall');
select throws_ok($$select public.create_booking(null, null, null, null, null, null, null, null, null, null)$$,
                 '42501', null, 'anon cannot call create_booking');
select lives_ok($$select public.get_availability('$$ || :'h1' || $$', current_date + 1, current_date + 2)$$,
                'anon can call get_availability');
select lives_ok($$select public.search_halls()$$, 'anon can call search_halls');
select lives_ok($$select * from public.app_config$$,
                'anon can read app_config');

-- ---------------------------------------------------------------- customer
reset role;
select tests.login(:'c1');
select is((select count(*)::int from public.bookings where id = :'b2'), 0, 'customer cannot read another customer''s booking');
select is((select count(*)::int from public.manager_bookings_v where id = :'b2'), 0, 'nor through manager_bookings_v');
select throws_ok('select contact_phone from public.bookings', '42501', null, 'contact_phone column is not readable directly');
select throws_ok($$insert into public.bookings (id) values (gen_random_uuid())$$, '42501', null, 'customer cannot insert bookings directly');
select throws_ok($$update public.profiles set is_admin = true where id = auth.uid()$$, '42501', null, 'customer cannot self-promote to admin');
select lives_ok($$update public.profiles set full_name = 'Renamed' where id = auth.uid()$$, 'customer can edit own name');
update public.halls set name = 'Hacked' where id = :'h1';
select is((select count(*)::int from public.reviews), 1, 'customer sees only own review');
select throws_ok($$select public.send_payment_reminders()$$, '42501', null, 'customer cannot run the payment cron');
select throws_ok($$select public.prepare_account_deletion(auth.uid())$$, '42501', null, 'customer cannot call prepare_account_deletion');
select is((select count(*)::int from public.audit_log), 0, 'customer sees no audit_log rows');
reset role;
select is((select name from public.halls where id = :'h1') like 'Test Hall%', true, 'customer update of someone else''s hall changed nothing');

-- ---------------------------------------------------------------- managers
select tests.login(:'m1');
select is((select contact_phone from public.manager_bookings_v where id = :'b2'), null,
          'manager does not see phone of a held booking');
select is((select count(*)::int from public.reviews where hall_id = :'h1'), 1, 'manager sees private review of own hall');
-- Not granted (column grants); guard_hall_columns() is the second line (security.test.sql).
select throws_ok($$update public.halls set status = 'active' where id = '$$ || :'hdraft' || $$'$$, '42501', null,
                 'manager cannot change hall status directly');
select throws_ok($$update public.halls set public_rating_count = 99 where id = '$$ || :'hdraft' || $$'$$, '42501', null,
                 'manager cannot edit rating aggregates');
select ok(public.can_write_hall_photo('halls/' || :'h1' || '/1.webp'), 'manager may write photos of own hall');
select ok(not public.can_write_hall_photo('halls/' || :'h2' || '/1.webp'), 'manager may not write photos of another hall');
select ok(not public.can_write_hall_photo('halls/not-a-uuid/1.webp'), 'malformed photo path is rejected');
reset role;
update public.bookings set status = 'confirmed', expires_at = null where id = :'b2';
select tests.login(:'m1');
select is((select contact_phone from public.manager_bookings_v where id = :'b2'), '+919812345678',
          'manager sees phone once confirmed');
select tests.login(:'m2');
select is((select count(*)::int from public.reviews where hall_id = :'h1'), 0, 'manager cannot read another hall''s private reviews');
select is((select count(*)::int from public.bookings where hall_id = :'h1'), 0, 'manager cannot read another hall''s bookings');

-- ---------------------------------------------------------------- admin needs aal2
select tests.login(:'ad', 'aal1');
select throws_ok($$select public.admin_set_hall_status('$$ || :'hdraft' || $$', 'active', null)$$,
                 'P0001', 'MFA_REQUIRED', 'admin action without 2FA is denied');
select is((select count(*)::int from public.audit_log), 0, 'aal1 admin sees no audit rows');
select tests.login(:'ad', 'aal2');
select lives_ok($$select public.admin_set_hall_status('$$ || :'hdraft' || $$', 'active', null)$$, 'aal2 admin can set hall status');
select ok((select count(*) from public.audit_log) > 0, 'aal2 admin reads the audit log');

-- ---------------------------------------------------------------- privilege matrix (F22)
reset role;
select is(array(select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'public' and c.relkind in ('r','v')
                   and has_any_column_privilege('anon', c.oid, 'select') order by 1),
          array['app_config','date_overrides','hall_photos','halls','slot_rules'],
          'anon can read only public catalogue tables');
select is(array(select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'public' and c.relkind in ('r','v')
                   and has_any_column_privilege('anon', c.oid, 'insert,update,references')
                    or (n.nspname = 'public' and c.relkind in ('r','v')
                        and has_table_privilege('anon', c.oid, 'delete,truncate,trigger')) order by 1),
          '{}'::text[], 'anon can write nothing');
select is(array(select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'public' and c.relkind in ('r','v')
                   and (has_any_column_privilege('authenticated', c.oid, 'insert,update')
                        or has_table_privilege('authenticated', c.oid, 'delete')) order by 1),
          array['date_overrides','hall_blocks','hall_photos','halls','notifications','profiles','push_tokens','slot_rules'],
          'authenticated writes only owner-scoped tables (money/status via RPCs)');
select is(array(select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'public' and c.relkind in ('r','v')
                   and has_table_privilege('authenticated', c.oid, 'truncate,trigger,references') order by 1),
          '{}'::text[], 'authenticated has no truncate/trigger/references');
select is(array(select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') order by 1),
          array['account_active','check_request','fmt_inr','get_availability','get_hall_detail',
                'get_public_reviews','is_admin','manages_hall','search_halls','valid_cancellation_tiers',
                'valid_extras','valid_upi_id'],
          'anon can execute only the public read RPCs');
select is(array(select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute')
                   and p.proname in ('send_payment_reminders','prepare_account_deletion','assert_payment_due',
                                     'check_rate_limit','expire_stale_bookings','complete_past_bookings','send_daily_reminders',
                                     'call_edge_function','notify','notify_admins','compute_quote','assert_slot_valid',
                                     'cancellation_terms','refresh_hall_rating','purge_old_rows','hall_day')),
          '{}'::text[], 'service-only and internal functions are not callable by clients');

-- ---------------------------------------------------------------- cross-user denial on every private table
select tests.raw_booking(:'h1', :'c1', tests.ts(40, '08:00'), tests.ts(40, '14:00'), 'confirmed') as bc1 \gset
select tests.add_payment(:'bc1', 'confirmed') as pc1 \gset
insert into public.refunds (booking_id, amount_paise, reason) values (:'bc1', 100, 'test');
insert into public.payment_disputes (booking_id, kind, note, raised_by) values (:'bc1', 'payment_rejected', 'x', :'c1');
select public.notify(:'c1', 'test', 'Private', 'Only for c1');
insert into public.push_tokens (token, user_id) values ('tok-c1', :'c1');
insert into public.review_reports (review_id, reporter_id, reason)
select id, :'c1', 'spam' from public.reviews where booking_id = :'done1';
insert into public.rate_limits (user_id, bucket, window_start, count) values (:'c1', 'x', now(), 1);
insert into public.hall_blocks (hall_id, range, reason, created_by)
values (:'h1', tstzrange(tests.ts(90, '08:00'), tests.ts(90, '10:00')), 'Private reason', :'m1');

select tests.login(:'c2');
select is((select count(*)::int from public.bookings where id = :'bc1'), 0, 'c2: no access to c1 booking');
select is((select count(*)::int from public.booking_events where booking_id = :'bc1'), 0, 'c2: no access to c1 booking events');
select is((select count(*)::int from public.payments where id = :'pc1'), 0, 'c2: no access to c1 payments');
select is((select count(*)::int from public.refunds where booking_id = :'bc1'), 0, 'c2: no access to c1 refunds');
select is((select count(*)::int from public.notifications where body = 'Only for c1'), 0, 'c2: no access to c1 notifications');
select is((select count(*)::int from public.push_tokens where token = 'tok-c1'), 0, 'c2: no access to c1 push tokens');
select is((select count(*)::int from public.review_reports), 0, 'c2: no access to others'' reports');
select is((select count(*)::int from public.review_versions), 0, 'c2: no access to others'' review versions');
select is((select count(*)::int from public.payment_disputes), 0, 'c2: no access to c1 disputes');
select throws_ok('select upi_id from public.halls', '42501', null, 'c2: hall UPI IDs are private');
select is((select count(*)::int from public.hall_blocks), 0, 'c2: block reasons are private');
select is((select count(*)::int from public.profiles where id <> auth.uid()), 0, 'c2: no other profiles');
select throws_ok('select count(*) from public.rate_limits', '42501', null, 'c2: rate_limits not readable');
select is(public.booking_contact_phone(:'bc1'), null, 'c2: contact phone helper returns nothing for others');
delete from public.push_tokens where token = 'tok-c1';
delete from public.hall_blocks where hall_id = :'h1';
select tests.login(:'m2');
select is(public.booking_contact_phone(:'bc1'), null, 'other manager: no phone even for a confirmed booking');
select is((select count(*)::int from public.payments where id = :'pc1'), 0, 'other manager: no access to payments');
select is((select count(*)::int from public.payment_disputes), 0, 'other manager: no access to disputes');
select is((select count(*)::int from public.hall_blocks), 0, 'other manager: no access to blocks');
select throws_ok(format($$insert into public.hall_blocks (hall_id, range, reason, created_by) values (%L, tstzrange(now(), now() + interval '1 hour'), 'x', auth.uid())$$, :'h2'),
                 '42501', null, 'blocks are created only through create_block');
select tests.login(:'m1');
select is((select count(*)::int from public.payments where id = :'pc1'), 1, 'manager sees payments of own hall');
select is((select count(*)::int from public.hall_blocks), 1, 'manager sees own blocks');
reset role;
select is((select count(*)::int from public.push_tokens where token = 'tok-c1'), 1, 'c2 could not delete c1''s push token');

select * from finish();
rollback;
