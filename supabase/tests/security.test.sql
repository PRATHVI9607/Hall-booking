-- Security sweep (docs/security.md). Fails when a privilege, policy or setting drifts from the
-- allow-lists below: a new function callable by clients, a table without RLS, a new writable
-- column, a definer function without search_path, a public bucket, ... Update the allow-list
-- only together with a reviewed reason. Targeted regressions for every fixed finding follow.
begin;
\ir _helpers.psql
select plan(93);

-- ======================================================================== ACL sweep

-- Functions clients may execute (Postgres grants EXECUTE to PUBLIC by default: none may slip in).
select is(
  array(select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') order by 1),
  array['account_active()', 'check_request()', 'fmt_inr(bigint)', 'get_availability(uuid,date,date)',
        'get_hall_detail(uuid)', 'get_public_reviews(uuid,text,integer)', 'is_admin()', 'manages_hall(uuid)',
        'search_halls(text,text,date,integer,integer,text[],text,text,text,double precision,double precision,text,integer)',
        'valid_cancellation_tiers(jsonb)', 'valid_extras(jsonb)', 'valid_upi_id(text)'],
  'anon can execute exactly the allow-listed functions');

select is(
  array(select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute') order by 1),
  array['account_active()', 'admin_moderate_review(uuid,moderation)', 'admin_payment_issues()',
        'admin_resolve_dispute(uuid,text)', 'admin_set_hall_status(uuid,hall_status,text)',
        'admin_set_user_disabled(uuid,boolean)', 'admin_upsert_config(text,jsonb)', 'approve_booking(uuid)',
        'assert_step_up()', 'become_manager()', 'booking_contact_phone(uuid)', 'can_delete_payment_qr(text)',
        'can_read_payment_proof(text)',
        'can_read_payment_qr(text)', 'can_write_hall_photo(text)', 'can_write_payment_proof(text)',
        'cancel_booking(uuid,text,text)', 'check_request()', 'confirm_payment(uuid)',
        'confirm_refund_received(uuid,boolean,text)', 'create_block(uuid,tstzrange,text)',
        'create_booking(uuid,uuid,timestamp with time zone,timestamp with time zone,text,integer,text,text,text,uuid)',
        'create_walk_in_booking(uuid,uuid,timestamp with time zone,timestamp with time zone,text,integer,text,text,text,text,text,uuid)',
        'edit_review(uuid,integer,text)', 'fmt_inr(bigint)', 'get_availability(uuid,date,date)',
        'get_hall_detail(uuid)', 'get_hall_private(uuid)', 'get_payment_details(uuid)',
        'get_public_reviews(uuid,text,integer)',
        'get_quote(uuid,uuid,timestamp with time zone,timestamp with time zone,integer)', 'is_admin()',
        'is_manager()', 'manages_hall(uuid)', 'mark_balance_received(uuid)', 'mark_booking_issue(uuid,text,text)',
        'mark_notifications_read(uuid[])', 'mark_refund_sent(uuid,text,text)', 'normalize_utr(text)',
        'payment_proof_booking(text)', 'quote_cancellation(uuid)', 'recent_sign_in()', 'register_push_token(text,text)',
        'reject_booking(uuid,text)', 'reject_payment(uuid,text)', 'report_payment_dispute(uuid,text)',
        'report_review(uuid,text,text)',
        'search_halls(text,text,date,integer,integer,text[],text,text,text,double precision,double precision,text,integer)',
        'set_refund_upi_id(uuid,text)', 'submit_hall_for_review(uuid)', 'submit_payment_proof(uuid,text,text)',
        'submit_review(uuid,integer,text)', 'valid_cancellation_tiers(jsonb)', 'valid_extras(jsonb)',
        'valid_text_array(text[],integer,integer)', 'valid_upi_id(text)'],
  'authenticated can execute exactly the allow-listed functions');

select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
          lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where n.nspname = 'public' and a.grantee = 0 and a.privilege_type = 'EXECUTE'),
  0, 'no public function is executable by PUBLIC');

select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and not coalesce(p.proconfig @> array['search_path=""'], false)),
  0, 'every public function pins search_path = ''''');

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity),
  0, 'RLS is enabled on every public table');

select is(
  array(select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relkind in ('v','m')
           and not coalesce(c.reloptions @> array['security_invoker=true'], false)),
  array[]::text[], 'every view runs with security_invoker (no definer views)');

-- Table-level privileges for client roles (TRUNCATE, REFERENCES, TRIGGER, writes ...).
select is(
  array(select table_name || ':' || grantee || ':' || privilege_type from information_schema.role_table_grants
         where table_schema = 'public' and grantee in ('anon','authenticated','PUBLIC') order by 1),
  array['app_config:anon:SELECT', 'app_config:authenticated:SELECT', 'audit_log:authenticated:SELECT',
        'booking_events:authenticated:SELECT', 'date_overrides:anon:SELECT', 'date_overrides:authenticated:DELETE',
        'date_overrides:authenticated:INSERT', 'date_overrides:authenticated:SELECT',
        'date_overrides:authenticated:UPDATE', 'hall_blocks:authenticated:DELETE', 'hall_blocks:authenticated:SELECT',
        'hall_photos:anon:SELECT', 'hall_photos:authenticated:DELETE', 'hall_photos:authenticated:INSERT',
        'hall_photos:authenticated:SELECT', 'hall_photos:authenticated:UPDATE',
        'manager_bookings_v:authenticated:SELECT', 'notifications:authenticated:SELECT',
        'payment_disputes:authenticated:SELECT', 'payments:authenticated:SELECT', 'profiles:authenticated:SELECT',
        'push_tokens:authenticated:DELETE', 'push_tokens:authenticated:SELECT', 'refunds:authenticated:SELECT',
        'review_reports:authenticated:SELECT', 'review_versions:authenticated:SELECT',
        'reviews:authenticated:SELECT', 'slot_rules:anon:SELECT', 'slot_rules:authenticated:DELETE',
        'slot_rules:authenticated:INSERT', 'slot_rules:authenticated:SELECT', 'slot_rules:authenticated:UPDATE'],
  'client table privileges match the allow-list');

-- Tables with any client write privilege (table- or column-level).
select is(
  array(select distinct c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
         cross join (values ('anon'), ('authenticated')) r(role)
         where n.nspname = 'public' and c.relkind in ('r','v')
           and (has_table_privilege(r.role, c.oid, 'INSERT') or has_table_privilege(r.role, c.oid, 'UPDATE')
                or has_table_privilege(r.role, c.oid, 'DELETE') or has_table_privilege(r.role, c.oid, 'TRUNCATE')
                or has_any_column_privilege(r.role, c.oid, 'INSERT') or has_any_column_privilege(r.role, c.oid, 'UPDATE'))
         order by 1),
  array['date_overrides', 'hall_blocks', 'hall_photos', 'halls', 'notifications', 'profiles', 'push_tokens', 'slot_rules'],
  'clients can write only owner-scoped tables');

select is(
  array(select a.attname::text from pg_attribute a
         where a.attrelid = 'public.halls'::regclass and a.attnum > 0 and not a.attisdropped
           and (has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE')
                or has_column_privilege('authenticated', a.attrelid, a.attnum, 'INSERT'))
           and a.attname in ('id','status','public_rating_avg','public_rating_count','manager_cancel_count',
                             'admin_note','submitted_at','search','created_at','updated_at')),
  array[]::text[], 'halls: status, ratings, admin note and timestamps are not client-writable');
select ok(not has_column_privilege('authenticated', 'public.halls', 'upi_qr_path', 'INSERT')
          and not has_column_privilege('authenticated', 'public.halls', 'manager_id', 'UPDATE'),
          'halls: owner cannot be changed, QR path only after the hall exists');
select is(
  array(select a.attname::text from pg_attribute a
         where a.attrelid = 'public.profiles'::regclass and a.attnum > 0 and not a.attisdropped
           and has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE') order by 1),
  array['avatar_path', 'full_name', 'notification_prefs', 'phone'], 'profiles: only name, phone, avatar, prefs');
select is(
  array(select a.attname::text from pg_attribute a
         where a.attrelid = 'public.notifications'::regclass and a.attnum > 0 and not a.attisdropped
           and has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE') order by 1),
  array['read_at'], 'notifications: only read_at');
select ok(not has_column_privilege('anon', 'public.halls', 'upi_id', 'SELECT')
          and not has_column_privilege('authenticated', 'public.halls', 'upi_id', 'SELECT')
          and not has_column_privilege('authenticated', 'public.halls', 'upi_payee_name', 'SELECT')
          and not has_column_privilege('authenticated', 'public.halls', 'upi_qr_path', 'SELECT')
          and not has_column_privilege('authenticated', 'public.halls', 'admin_note', 'SELECT')
          and not has_column_privilege('authenticated', 'public.bookings', 'contact_phone', 'SELECT'),
          'private columns (UPI, admin note, customer phone) are not selectable');

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'S'
      and (has_sequence_privilege('anon', c.oid, 'USAGE,SELECT,UPDATE')
           or has_sequence_privilege('authenticated', c.oid, 'USAGE,SELECT,UPDATE'))),
  0, 'no client privileges on sequences');

-- ======================================================================== platform settings

select is(
  array(select id || ':' || public || ':' || coalesce(file_size_limit, 0) || ':' || coalesce(array_to_string(allowed_mime_types, ','), '*')
         from storage.buckets order by id),
  array['avatars:true:2097152:image/webp,image/jpeg,image/png',
        'hall-photos:true:2097152:image/webp,image/jpeg,image/png',
        'payment-proofs:false:2097152:image/webp,image/jpeg,image/png',
        'payment-qr:false:2097152:image/webp,image/jpeg,image/png',
        'private:false:2097152:*'],
  'buckets: only hall photos and avatars are public; 2 MB; images only where clients upload');
select is(
  array(select tablename::text from pg_publication_tables where pubname = 'supabase_realtime' order by 1),
  array['bookings', 'notifications'], 'realtime publishes only bookings and notifications');
select ok(
  exists (select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole
           where r.rolname = 'authenticator' and s.setconfig @> array['pgrst.db_pre_request=public.check_request']),
  'PostgREST runs check_request() before every request');
select ok(
  exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
             and policyname = 'active_accounts_only' and permissive = 'RESTRICTIVE' and cmd = 'ALL'),
  'storage refuses disabled accounts (restrictive policy)');
select is(
  (select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects'
      and 'anon' = any (roles)),
  0, 'no storage policy grants anything to anon');
select is(
  (select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects'
      and policyname like 'payment_proofs_%' and cmd in ('UPDATE','DELETE')),
  0, 'payment proofs can never be replaced or deleted by clients');

-- ======================================================================== fixtures
select tests.create_user('s-m1@t.test', 'Sec Manager') as m1 \gset
select tests.create_user('s-m2@t.test', 'Sec Manager Two') as m2 \gset
select tests.create_user('s-c1@t.test', 'Sec Customer') as c1 \gset
select tests.create_user('s-c2@t.test', 'Sec Attacker') as c2 \gset
select tests.create_user('s-ad@t.test', 'Sec Admin') as ad \gset
update public.profiles set is_admin = true where id = :'ad';
select tests.make_hall(:'m1') as h1 \gset
select tests.make_hall(:'m1', false, 'draft') as hdraft \gset
select tests.make_hall(:'m1', false, 'suspended') as hsusp \gset

-- ======================================================================== F1: NULL logic in get_availability
select tests.as_anon();
select throws_ok(format($$select public.get_availability(%L, current_date, current_date + 3)$$, :'hdraft'),
                 'P0001', 'HALL_NOT_BOOKABLE', 'anon cannot read availability of a draft hall');
select throws_ok(format($$select public.get_availability(%L, current_date, current_date + 3)$$, :'hsusp'),
                 'P0001', 'HALL_NOT_BOOKABLE', 'anon cannot read availability of a suspended hall');
select lives_ok(format($$select public.get_availability(%L, current_date, current_date + 3)$$, :'h1'),
                'anon reads availability of an active hall');
reset role;
select tests.login(:'m1');
select lives_ok(format($$select public.get_availability(%L, current_date, current_date + 3)$$, :'hdraft'),
                'the manager reads availability of own draft hall');
reset role;

-- ======================================================================== F2: disabled accounts
select tests.login(:'c2');
select lives_ok('select public.check_request()', 'active user passes the pre-request check');
reset role;
insert into auth.sessions (id, user_id) values (gen_random_uuid(), :'c2');
select tests.login(:'ad', 'aal2');
select public.admin_set_user_disabled(:'c2', true);
reset role;
select is((select count(*)::int from auth.sessions where user_id = :'c2'), 0, 'disabling revokes the refresh sessions');
select tests.login(:'c2');
select throws_ok('select public.check_request()', 'P0001', 'NOT_ALLOWED', 'disabled user is refused by the pre-request check');
select ok(not public.account_active(), 'disabled user fails account_active (storage policy)');
reset role;
select tests.as_anon();
select lives_ok('select public.check_request()', 'anon passes the pre-request check');
reset role;
update public.profiles set disabled_at = null where id = :'c2';
update public.profiles set deleted_at = now() where id = :'c2';
select tests.login(:'c2');
select throws_ok('select public.check_request()', 'P0001', 'NOT_ALLOWED', 'deleted account is refused too');
reset role;
update public.profiles set deleted_at = null where id = :'c2';

-- ======================================================================== F3: hall column grants + guard
select tests.login(:'m1');
select throws_ok(format($$update public.halls set admin_note = 'ok' where id = %L$$, :'h1'), '42501', null,
                 'manager cannot write the admin note');
select throws_ok(format($$update public.halls set manager_cancel_count = 0 where id = %L$$, :'h1'), '42501', null,
                 'manager cannot reset the cancel count');
select lives_ok(format($$update public.halls set name = 'Renamed Hall' where id = %L$$, :'h1'), 'manager edits the hall name');
reset role;
-- Second line: even with a (mistaken) grant, the trigger refuses status changes by clients.
grant update (status, id) on public.halls to authenticated;
select tests.login(:'m1');
select throws_ok(format($$update public.halls set status = 'draft' where id = %L$$, :'h1'), 'P0001', 'NOT_ALLOWED',
                 'guard_hall_columns still blocks status changes');
select throws_ok(format($$update public.halls set id = gen_random_uuid() where id = %L$$, :'hdraft'), 'P0001', 'NOT_ALLOWED',
                 'guard_hall_columns blocks id changes');
reset role;
revoke update (status, id) on public.halls from authenticated;

-- ======================================================================== F4: size and shape limits
select tests.login(:'m1');
select throws_ok(format($$update public.halls set maps_url = 'upi://pay?pa=x@okaxis' where id = %L$$, :'h1'), '23514', null, 'maps_url: no upi: links');
select throws_ok(format($$update public.halls set maps_url = 'intent://x#Intent;end' where id = %L$$, :'h1'), '23514', null, 'maps_url: no intent: links');
select throws_ok(format($$update public.halls set maps_url = 'javascript:alert(1)' where id = %L$$, :'h1'), '23514', null, 'maps_url: no javascript:');
select lives_ok(format($$update public.halls set maps_url = 'https://maps.app.goo.gl/abc' where id = %L$$, :'h1'), 'maps_url: https ok');
select lives_ok(format($$update public.halls set maps_url = 'geo:13.34,74.74' where id = %L$$, :'h1'), 'maps_url: geo ok');
select throws_ok(format($$update public.halls set address = repeat('x', 301) where id = %L$$, :'h1'), '23514', null, 'address capped');
select throws_ok(format($$update public.halls set city = repeat('x', 121) where id = %L$$, :'h1'), '23514', null, 'city capped');
select throws_ok(format($$update public.halls set facilities = array(select 'f' || g from generate_series(1, 61) g) where id = %L$$, :'h1'), '23514', null, 'facilities capped');
select throws_ok(format($$update public.halls set allowed_event_types = array[repeat('x', 61)] where id = %L$$, :'h1'), '23514', null, 'event type length capped');
select throws_ok(format($$update public.halls set layouts = (select jsonb_agg(jsonb_build_object('type','theatre','capacity',1)) from generate_series(1, 21)) where id = %L$$, :'h1'), '23514', null, 'layouts capped');
select throws_ok(format($$update public.halls set food = jsonb_build_object('menu', repeat('x', 5000)) where id = %L$$, :'h1'), '23514', null, 'food capped');
select throws_ok(format($$update public.halls set extras = '[{"code":"x","label":"x","amount":1000000001,"mandatory":true}]' where id = %L$$, :'h1'), '23514', null, 'extra amount capped');
select throws_ok(format($$update public.halls set extras = (select jsonb_agg(jsonb_build_object('code','c'||g,'label','x','amount',1)) from generate_series(1, 31) g) where id = %L$$, :'h1'), '23514', null, 'extras count capped');
select throws_ok(format($$update public.halls set cancellation_tiers = (select jsonb_agg(jsonb_build_object('min_hours_before',g,'refund_pct',0)) from generate_series(0, 20) g) where id = %L$$, :'h1'), '23514', null, 'tiers count capped');
select throws_ok(format($$update public.halls set timezone = 'Mars/Olympus' where id = %L$$, :'h1'), 'P0001', 'VALIDATION_FAILED', 'unknown timezone rejected');
select throws_ok(format($$insert into public.hall_photos (hall_id, path, thumb_path) values (%L, '../../payment-proofs/x', 'x')$$, :'h1'), '23514', null, 'photo path must be in the hall folder');
select throws_ok(format($$insert into public.hall_photos (hall_id, path, thumb_path) values (%L, 'halls/%s/a.webp', 'halls/%s/a.webp')$$, :'h1', :'hdraft', :'hdraft'), '23514', null, 'photo path of another hall rejected');
select throws_ok(format($$insert into public.date_overrides (hall_id, date, note) values (%L, current_date + 200, repeat('x', 301))$$, :'h1'), '23514', null, 'override note capped');
reset role;
select tests.login(:'c1');
select throws_ok(format($$update public.profiles set avatar_path = '%s/a.png' where id = %L$$, :'c2', :'c1'), '23514', null, 'avatar path must be own folder');
select lives_ok(format($$update public.profiles set avatar_path = '%s/a.png' where id = %L$$, :'c1', :'c1'), 'own avatar path ok');
select throws_ok(format($$update public.profiles set notification_prefs = jsonb_build_object('x', repeat('x', 3000)) where id = %L$$, :'c1'), '23514', null, 'prefs capped');
reset role;

-- ======================================================================== F5: search input
select tests.as_anon();
select throws_ok($$select public.search_halls(p_q => repeat('x ', 50000))$$, 'P0001', 'VALIDATION_FAILED', 'search text capped');
select throws_ok($$select public.search_halls(p_facilities => array(select 'f' || g from generate_series(1, 51) g))$$, 'P0001', 'VALIDATION_FAILED', 'facility filter capped');
select lives_ok($$select public.search_halls(p_city => '\')$$, 'city is compared, not used as a LIKE pattern');
select is(jsonb_array_length(public.search_halls(p_city => '%')->'items'), 0, 'city wildcard matches nothing');
reset role;

-- ======================================================================== F6: hold limit counts submitted payments
select tests.make_hall(:'m2') as h2 \gset
select tests.book(:'c1', :'h2', 'Morning', 40) as bk \gset
select tests.submit((:'bk'::public.bookings).id) as pay1 \gset
select tests.book(:'c1', :'h2', 'Morning', 41) as x1 \gset
select tests.book(:'c1', :'h2', 'Morning', 42) as x2 \gset
select tests.book(:'c1', :'h2', 'Morning', 43) as x3 \gset
select tests.book(:'c1', :'h2', 'Morning', 44) as x4 \gset
select throws_ok(format($$select tests.book(%L, %L, 'Morning', 45)$$, :'c1', :'h2'), 'P0001', 'TOO_MANY_HOLDS',
                 'a submitted payment counts toward the 5 live requests');
reset role;

-- ======================================================================== F7: one UTR = one money movement
select tests.raw_booking(:'h1', :'c2', tests.ts(60, '08:00'), tests.ts(60, '14:00'), 'cancelled') as bc \gset
insert into public.refunds (booking_id, amount_paise, reason, status, method, refund_utr, sent_at)
values (:'bc', 1000, 'cancelled_by_manager', 'sent', 'upi', '444455556666', now());
select tests.book(:'c2', :'h2', 'Evening', 50) as bu \gset
reset role;
select throws_ok(format($$select tests.submit(%L, '4444 5555 6666')$$, (:'bu'::public.bookings).id), 'P0001', 'UTR_ALREADY_USED',
                 'a payment cannot reuse a refund UTR');
reset role;
select tests.login(:'m1');
select throws_ok(format($$select public.create_walk_in_booking(%L, %L, %L, %L, 'Party', 50, 'Walk In', '+919800000000', null, 'upi', '444455556666', gen_random_uuid())$$,
                        :'h1', tests.rule(:'h1', 'Morning'), tests.ts(70, '08:00'), tests.ts(70, '14:00')),
                 'P0001', 'UTR_ALREADY_USED', 'a walk-in UPI payment cannot reuse a refund UTR');
reset role;

-- ======================================================================== F8: cash refunds
select tests.raw_booking(:'h1', :'c1', tests.ts(80, '08:00'), tests.ts(80, '14:00'), 'cancelled') as bcash \gset
insert into public.refunds (booking_id, amount_paise, reason, customer_upi_id)
values (:'bcash', 500000, 'cancelled_by_manager', null) returning id as rcash \gset
select throws_ok(format($$insert into public.refunds (booking_id, amount_paise, reason, status, method, refund_utr) values (%L, 1, 'x', 'sent', 'cash', '777788889999')$$,
                        tests.raw_booking(:'h1', :'c1', tests.ts(81, '08:00'), tests.ts(81, '14:00'), 'cancelled')),
                 '23514', null, 'a cash refund row cannot carry a UTR');
select throws_ok(format($$insert into public.refunds (booking_id, amount_paise, reason, status) values (%L, 1, 'x', 'sent')$$,
                        tests.raw_booking(:'h1', :'c1', tests.ts(82, '08:00'), tests.ts(82, '14:00'), 'cancelled')),
                 '23514', null, 'a sent refund always has a method');
select tests.login(:'c1');
select throws_ok(format($$select public.mark_refund_sent(%L, p_method => 'cash')$$, :'rcash'), 'P0001', 'NOT_ALLOWED',
                 'the customer cannot mark a refund paid in cash');
reset role;
select tests.login(:'m1');
select throws_ok(format($$select public.mark_refund_sent(%L, p_method => 'upi')$$, :'rcash'), 'P0001', 'UTR_INVALID',
                 'a UPI refund needs a UTR');
select throws_ok(format($$select public.mark_refund_sent(%L, '123412341234', 'cash')$$, :'rcash'), 'P0001', 'VALIDATION_FAILED',
                 'a cash refund takes no UTR');
select throws_ok(format($$select public.mark_refund_sent(%L, p_method => 'cheque')$$, :'rcash'), 'P0001', 'VALIDATION_FAILED',
                 'unknown refund method rejected');
select is(public.mark_refund_sent(:'rcash', p_method => 'cash')->>'status', 'sent', 'manager marks the cash refund paid');
select is((select method || ':' || status || ':' || coalesce(refund_utr, '-') from public.refunds where id = :'rcash'),
          'cash:sent:-', 'cash refund is sent, without a UTR');
select throws_ok(format($$select public.confirm_refund_received(%L, true, null)$$, :'rcash'), 'P0001', 'NOT_ALLOWED',
                 'the manager cannot confirm the customer received it');
select throws_ok(format($$select public.mark_refund_sent(%L, p_method => 'cash')$$, :'rcash'), 'P0001', 'INVALID_STATUS',
                 'a refund is marked sent once');
reset role;
select ok(exists (select 1 from public.notifications where user_id = :'c1' and type = 'refund_sent'
                   and body like '%in cash%'), 'the customer is told it was paid in cash');
select ok(exists (select 1 from public.audit_log where table_name = 'refunds' and row_id = :'rcash'
                   and new_data->>'method' = 'cash'), 'the cash refund is audited');
select tests.login(:'c1');
select is(public.confirm_refund_received(:'rcash', false, 'No cash was given')->>'status', 'disputed',
          'the customer reports the cash refund not received');
reset role;
select ok(exists (select 1 from public.payment_disputes where booking_id = :'bcash' and kind = 'refund_not_received'
                   and resolved_at is null), 'a dispute is opened for admins');
select tests.login(:'ad', 'aal2');
select ok(public.admin_payment_issues()->'disputes' @> jsonb_build_array(jsonb_build_object('booking_id', :'bcash')),
          'the cash refund dispute is in admin Payment issues');
reset role;

-- A UPI refund still works the old way (positional UTR).
select tests.raw_booking(:'h1', :'c1', tests.ts(83, '08:00'), tests.ts(83, '14:00'), 'cancelled') as bupi \gset
insert into public.refunds (booking_id, amount_paise, reason) values (:'bupi', 1000, 'cancelled_by_manager') returning id as rupi \gset
select tests.login(:'m1');
select is(public.mark_refund_sent(:'rupi', '9999 8888 7777')->>'method', 'upi', 'UPI refund with UTR');
reset role;

-- ======================================================================== F9: UPI change alarm
select tests.login_fresh(:'m1');
update public.halls set upi_id = 'new.vpa@okicici' where id = :'h1';
reset role;
select ok(exists (select 1 from public.notifications where user_id = :'m1' and type = 'hall_upi_changed'
                   and body like '%new.vpa@okicici%'), 'the manager is alerted when the UPI ID changes');
select ok(exists (select 1 from public.notifications where user_id = :'ad' and type = 'admin_hall_upi_changed'),
          'admins are asked to re-check the payee');
select tests.login(:'m1');
update public.halls set upi_id = 'draft.vpa@okicici' where id = :'hdraft';
reset role;
select is((select count(*)::int from public.notifications where type = 'hall_upi_changed' and data->>'hall_id' = :'hdraft'),
          0, 'no alarm for a draft hall');

-- ======================================================================== F10: step-up auth for payment details
select tests.login(:'m1');
select throws_ok(format($$update public.halls set upi_id = 'thief@okaxis' where id = %L$$, :'h1'), 'P0001', 'RECENT_LOGIN_REQUIRED',
                 'UPI ID change without a sign-in timestamp is refused');
reset role;
select tests.login_fresh(:'m1', 'aal1', '10 minutes');
select throws_ok(format($$update public.halls set upi_id = 'thief@okaxis' where id = %L$$, :'h1'), 'P0001', 'RECENT_LOGIN_REQUIRED',
                 'UPI ID change on a 10-minute-old sign-in is refused');
select throws_ok(format($$update public.halls set upi_payee_name = 'Thief' where id = %L$$, :'h1'), 'P0001', 'RECENT_LOGIN_REQUIRED',
                 'payee change on a stale session is refused');
select throws_ok(format($$update public.halls set upi_qr_path = 'halls/%s/thief.webp' where id = %L$$, :'h1', :'h1'), 'P0001', 'RECENT_LOGIN_REQUIRED',
                 'QR change on a stale session is refused');
select lives_ok(format($$update public.halls set hold_minutes = 45 where id = %L$$, :'h1'), 'other fields need no step-up');
reset role;
-- A password-reset link (amr 'recovery') is not a fresh sign-in.
select set_config('request.jwt.claims', json_build_object('sub', :'m1', 'role', 'authenticated', 'aal', 'aal1',
         'amr', json_build_array(json_build_object('method', 'recovery', 'timestamp', floor(extract(epoch from now()))::bigint)))::text, true);
set local role authenticated;
select throws_ok(format($$update public.halls set upi_id = 'thief@okaxis' where id = %L$$, :'h1'), 'P0001', 'RECENT_LOGIN_REQUIRED',
                 'a recovery-link session does not count as a fresh sign-in');
reset role;
-- TOTP enrolled: a fresh password sign-in (aal1) is not enough.
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
values (gen_random_uuid(), :'m1', 'test', 'totp', 'verified', now(), now());
select tests.login_fresh(:'m1', 'aal1');
select throws_ok(format($$update public.halls set upi_id = 'thief@okaxis' where id = %L$$, :'h1'), 'P0001', 'MFA_REQUIRED',
                 'with TOTP enrolled, an aal1 session cannot change the UPI ID');
reset role;
select tests.login_fresh(:'m1', 'aal2');
select lives_ok(format($$update public.halls set upi_id = 'owner.new@okaxis' where id = %L$$, :'h1'),
                'fresh sign-in + TOTP (aal2) changes the UPI ID');
reset role;
-- The QR image cannot be swapped behind the check: no update policy, current object undeletable.
select is((select count(*)::int from pg_policies where schemaname = 'storage' and policyname like 'payment_qr_%' and cmd = 'UPDATE'),
          0, 'payment-qr objects cannot be overwritten');
select upi_qr_path as h1qr from public.halls where id = :'h1' \gset
select tests.login(:'m1');
select ok(not public.can_delete_payment_qr(:'h1qr'),
          'the QR a hall points at cannot be deleted');
select ok(public.can_delete_payment_qr('halls/' || :'h1' || '/old.webp'), 'an old QR object can be deleted');
reset role;

select * from finish();
rollback;
