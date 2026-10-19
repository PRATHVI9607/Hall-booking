-- Search, notifications, push tokens, rate limits, cron jobs, Edge hooks, admin RPCs, DST
-- (PRD §4.2, §5.2, §8, §10.5, §10.7, §14.1, F17).
begin;
\ir _helpers.psql
select plan(67);

select tests.create_user('mgr@t.test', 'Manager Person') as m \gset
select tests.create_user('c1@t.test', 'Cust One') as c1 \gset
select tests.create_user('c2@t.test', 'Cust Two') as c2 \gset
select tests.create_user('ad@t.test', 'Admin Person') as ad \gset
update public.profiles set is_admin = true where id = :'ad';

-- ======================================================================== search_halls
-- Three halls in a city no seed hall uses. Hall A is the cheapest; hall C is fully blocked.
select tests.make_hall(:'m') as ha \gset
select tests.make_hall(:'m') as hb \gset
select tests.make_hall(:'m') as hc \gset
update public.halls set city = 'Testpur' where id in (:'ha', :'hb', :'hc');
update public.slot_rules set price_paise = 1000000 where hall_id = :'ha' and label = 'Morning';
select tests.login(:'m');
select public.create_block(:'hc', tstzrange(tests.ts(-1, '00:00'), tests.ts(70, '00:00')), 'Renovation');
reset role;

select tests.as_anon();
select public.search_halls(p_city => 'Testpur', p_limit => 2) as s1 \gset
select is(jsonb_array_length(:'s1'::jsonb->'items'), 2, 'search: page size is honoured');
select isnt(:'s1'::jsonb->>'next_cursor', null, 'search: first page has a cursor');
select public.search_halls(p_city => 'Testpur', p_limit => 2, p_cursor => :'s1'::jsonb->>'next_cursor') as s2 \gset
select is(jsonb_array_length(:'s2'::jsonb->'items'), 1, 'search: second page has the rest');
select ok(:'s2'::jsonb->'next_cursor' = 'null'::jsonb, 'search: last page has no cursor');
select is((select count(*)::int from jsonb_array_elements(:'s1'::jsonb->'items') a, jsonb_array_elements(:'s2'::jsonb->'items') b
            where a->>'id' = b->>'id'), 0, 'search: pages do not overlap');
select is(public.search_halls(p_city => 'Testpur', p_sort => 'price_asc')->'items'->0->>'id', :'ha',
          'search: price_asc puts the cheapest hall first');
select is((public.search_halls(p_city => 'Testpur', p_budget_max => 1500000)->'items'->0->>'id'), :'ha',
          'search: budget filter keeps halls starting within budget');
select is(jsonb_array_length(public.search_halls(p_city => 'Testpur', p_budget_max => 1500000)->'items'), 1,
          'search: budget filter drops pricier halls');
select is(jsonb_array_length(public.search_halls(p_city => 'Testpur', p_guests => 301)->'items'), 0,
          'search: no hall fits 301 guests (empty state)');
select is((select array_agg(e->>'id') from jsonb_array_elements(public.search_halls(p_city => 'Testpur', p_date => tests.day(5))->'items') e)
           @> array[:'hc'], false, 'search: date filter drops a hall with no free slot that day');
select is(jsonb_array_length(public.search_halls(p_city => 'Testpur', p_date => tests.day(5))->'items'), 2,
          'search: date filter keeps halls with a free slot');
select ok((select (e->>'next_free_date')::date between tests.day(1) and tests.day(2)
             from jsonb_array_elements(:'s1'::jsonb->'items') e where e->>'id' in (:'ha', :'hb') limit 1),
          'search: next_free_date is the first bookable day');
select is((select e->'next_free_date' from jsonb_array_elements(public.search_halls(p_city => 'Testpur')->'items') e
            where e->>'id' = :'hc'), 'null'::jsonb, 'search: next_free_date is null beyond the 60-day lookahead');
select ok((select e ? 'from_price_paise' and e ? 'rating_avg' and e ? 'rating_count' and e ? 'cover' and e ? 'max_guests'
             from jsonb_array_elements(:'s1'::jsonb->'items') e limit 1), 'search: card columns present');
select throws_ok($$select public.search_halls(p_sort => 'nearest')$$, 'P0001', 'VALIDATION_FAILED', 'search: nearest needs a location');
select throws_ok($$select public.search_halls(p_cursor => 'garbage')$$, 'P0001', 'VALIDATION_FAILED', 'search: malformed cursor rejected');
reset role;

-- 20 per page by default
insert into public.halls (id, manager_id, status, name, city, address, contact_phone, max_guests, upi_id, upi_payee_name, upi_qr_path)
select x.id, :'m', 'active', 'Bulk Hall ' || n, 'Pagepur', 'Road', '+919000000000', 100, 'bulk@okhdfc', 'Bulk', 'halls/' || x.id || '/qr.webp'
  from (select n, gen_random_uuid() as id from generate_series(1, 21) n) x;
select tests.as_anon();
select is(jsonb_array_length(public.search_halls(p_city => 'Pagepur')->'items'), 20, 'search: 20 items per page by default');
reset role;

-- ======================================================================== availability vs edits
select (tests.book(:'c1', :'ha', 'Evening', 40)).id as bev \gset
reset role;
update public.slot_rules set start_time = '17:00', end_time = '23:00' where hall_id = :'ha' and label = 'Evening';
select is((select starts_at from public.bookings where id = :'bev'), tests.ts(40, '16:00'),
          'manager edits timings: existing booking unaffected');
select tests.as_anon();
select is((select s->>'status' from jsonb_array_elements(public.get_availability(:'ha', tests.day(40), tests.day(40))->'days'->0->'sessions') s
            where s->>'rule' = tests.rule(:'ha', 'Full day')::text), 'held',
          'Full day shows as taken while an overlapping Evening is held');
select throws_ok(format($$select public.get_availability(%L, %L, %L)$$, :'ha', tests.day(1), tests.day(90)),
                 'P0001', 'VALIDATION_FAILED', 'availability range is capped');
reset role;

-- ======================================================================== notifications / push tokens
select tests.login(:'c1');
select lives_ok($$select public.register_push_token('ExponentPushToken[abc]', 'android')$$, 'register push token');
select tests.login(:'c2');
select public.register_push_token('ExponentPushToken[abc]', 'android');
reset role;
select is((select user_id from public.push_tokens where token = 'ExponentPushToken[abc]'), :'c2'::uuid,
          'token re-registered by another user moves to that user');
select tests.login(:'c1');
select throws_ok($$select public.register_push_token('t', 'symbian')$$, 'P0001', 'VALIDATION_FAILED', 'bad platform rejected');
select is((select count(*)::int from public.push_tokens), 0, 'user cannot see other users'' tokens');
reset role;

delete from public.notifications where user_id in (:'c1', :'c2');
select public.notify(:'c1', 'test', 'T' || n, 'B') from generate_series(1, 3) n;
select id as n1 from public.notifications where user_id = :'c1' and title = 'T1' \gset
select tests.login(:'c2');
select is(public.mark_notifications_read(array[:'n1'::uuid]), 0, 'cannot mark another user''s notification read');
update public.notifications set read_at = now() where id = :'n1';
select tests.login(:'c1');
select is((select count(*)::int from public.notifications where read_at is not null), 0, 'nor update it directly');
select is(public.mark_notifications_read(array[:'n1'::uuid]), 1, 'mark one read');
select is(public.mark_notifications_read(), 2, 'mark all read');
select throws_ok($$insert into public.notifications (user_id, type, title, body) values (auth.uid(), 'x', 'x', 'x')$$,
                 '42501', null, 'clients cannot insert notifications');
reset role;

-- ======================================================================== rate limits (§14.1)
select tests.as_service();
select is(array[public.check_rate_limit(:'c1', 'test', 3), public.check_rate_limit(:'c1', 'test', 3),
                public.check_rate_limit(:'c1', 'test', 3), public.check_rate_limit(:'c1', 'test', 3)],
          array[true, true, true, false], 'check_rate_limit allows N per minute then refuses');
select is(public.check_rate_limit(:'c2', 'test', 3), true, 'limits are per user');
select tests.login(:'c1');
select throws_ok(format($$select public.check_rate_limit(%L, 'x', 1)$$, :'c1'), '42501', null, 'clients cannot call check_rate_limit');
reset role;

-- ======================================================================== cron jobs (§10.7)
select is((select array_agg(jobname order by jobname) from cron.job),
          array['complete-bookings','daily-reminders','expire-bookings','payment-reminders','purge-old-rows'],
          'all cron jobs are scheduled');

select tests.raw_booking(:'hb', :'c1', tests.ts(-2, '08:00'), tests.ts(-2, '14:00'), 'confirmed') as bpast \gset
select ok(public.complete_past_bookings() >= 1, 'complete_past_bookings completes ended bookings');
select is((select status::text from public.bookings where id = :'bpast'), 'completed', 'booking is completed');
select is((select count(*)::int from public.notifications where user_id = :'c1' and type = 'feedback_invite'
            and data->>'booking_id' = :'bpast'), 1, 'feedback invite sent');

select tests.raw_booking(:'hb', :'c2', tests.ts(1, '16:00'), tests.ts(1, '22:00'), 'confirmed') as btmr \gset
update public.bookings set balance_due_at = tests.ts(3, '10:00') where id = :'btmr';
select public.send_daily_reminders();
select public.send_daily_reminders();
select is((select count(*)::int from public.notifications where user_id = :'c2' and type = 'event_reminder' and data->>'booking_id' = :'btmr'),
          1, 'event reminder to the customer, once');
select is((select count(*)::int from public.notifications where user_id = :'m' and type = 'event_reminder' and data->>'booking_id' = :'btmr'),
          1, 'event reminder to the manager, once');
select is((select count(*)::int from public.notifications where user_id = :'c2' and type = 'balance_due' and data->>'booking_id' = :'btmr'),
          1, 'balance reminder 3 days before due, once');
select lives_ok($$select public.purge_old_rows()$$, 'purge_old_rows runs');

-- ======================================================================== Edge hooks via pg_net + Vault
select is(public.call_edge_function('push-dispatch', '{}', 'db_webhook_secret'), null, 'no Vault secrets: Edge calls are no-ops');
select vault.create_secret('http://functions.test/functions/v1/', 'functions_base_url');
select vault.create_secret('hook-s3cret', 'db_webhook_secret');
select coalesce(max(id), 0) as q0 from net.http_request_queue \gset
select public.notify(:'c1', 'test', 'Hello', 'World');
select is((select count(*)::int from net.http_request_queue
            where id > :q0 and url = 'http://functions.test/functions/v1/push-dispatch'
              and headers->>'x-mantapa-secret' = 'hook-s3cret'
              and convert_from(body, 'utf8')::jsonb->'record'->>'title' = 'Hello'),
          1, 'notification insert posts to push-dispatch with the webhook secret');
select isnt(public.call_edge_function('push-dispatch', '{}', 'db_webhook_secret'), null, 'Edge call is queued when configured');
select is(public.call_edge_function('push-dispatch', '{}', 'missing_secret'), null, 'unknown secret name: no call');

-- ======================================================================== admin RPCs
select tests.raw_booking(:'hb', :'c1', tests.ts(-20, '08:00'), tests.ts(-20, '14:00'), 'completed') as bdone \gset
insert into public.reviews (booking_id, hall_id, customer_id, rating, comment)
values (:'bdone', :'hb', :'c1', 5, 'Rude words here') returning id as rv \gset
select public_rating_count as cnt_before from public.halls where id = :'hb' \gset

-- every admin function: customer -> NOT_ALLOWED, admin without 2FA -> MFA_REQUIRED
select tests.login(:'c1');
select throws_ok(format($$select public.admin_moderate_review(%L, 'hidden')$$, :'rv'), 'P0001', 'NOT_ALLOWED', 'customer cannot moderate');
select throws_ok($$select public.admin_upsert_config('show_all_reviews', 'true')$$, 'P0001', 'NOT_ALLOWED', 'customer cannot edit config');
select tests.login(:'ad', 'aal1');
select throws_ok(format($$select public.admin_moderate_review(%L, 'hidden')$$, :'rv'), 'P0001', 'MFA_REQUIRED', 'aal1 admin cannot moderate');
select throws_ok(format($$select public.admin_set_user_disabled(%L, true)$$, :'c2'), 'P0001', 'MFA_REQUIRED', 'aal1 admin cannot disable users');
select throws_ok($$select public.admin_upsert_config('show_all_reviews', 'true')$$, 'P0001', 'MFA_REQUIRED', 'aal1 admin cannot edit config');

select tests.login(:'ad', 'aal2');
select is(public.admin_moderate_review(:'rv', 'hidden')->>'moderation_status', 'hidden', 'admin hides a review comment');
select tests.as_anon();
select is((select e->'comment' from jsonb_array_elements(public.get_public_reviews(:'hb')->'items') e where (e->>'rating')::int = 5),
          'null'::jsonb, 'hidden comment text is not public');
reset role;
select is((select rating::int from public.reviews where id = :'rv'), 5, 'moderation never changes the rating');
select is((select public_rating_count from public.halls where id = :'hb'), :cnt_before, 'hidden review still counts in the rating');
select is((select moderation_status::text from public.review_versions where review_id = :'rv' order by id desc limit 1), 'hidden',
          'moderation change is versioned');

select tests.login(:'ad', 'aal2');
select throws_ok($$select public.admin_upsert_config('min_supported_version', '"1.0"')$$, 'P0001', 'VALIDATION_FAILED', 'config values are validated');
select throws_ok($$select public.admin_upsert_config('unknown_key', '1')$$, 'P0001', 'VALIDATION_FAILED', 'unknown config keys rejected');
select lives_ok($$select public.admin_upsert_config('min_supported_version', '"1.2.0"')$$, 'admin sets min_supported_version');
select is(public.admin_set_user_disabled(:'c2', true)->>'disabled', 'true', 'admin disables a user');
reset role;
select ok((select banned_until > now() + interval '99 years' and banned_until < 'infinity' from auth.users where id = :'c2'), 'auth user is banned (finite date GoTrue can read)');
select throws_ok($$select tests.book('$$ || :'c2' || $$', '$$ || :'hb' || $$', 'Evening', 50)$$, 'P0001', 'NOT_ALLOWED',
                 'disabled user cannot book');
reset role;

-- ======================================================================== become_manager
select tests.login(:'c1');
select throws_ok($$insert into public.halls (manager_id, name, max_guests) values (auth.uid(), 'Sneaky Hall', 50)$$,
                 '42501', null, 'customers cannot create halls');
select is((public.become_manager()).is_manager, true, 'become_manager sets the flag');
select lives_ok($$insert into public.halls (manager_id, name, max_guests) values (auth.uid(), 'My Hall', 50)$$,
                'new manager can create a draft hall');
reset role;

-- ======================================================================== time zones (F17)
select is(public.local_ts('2026-11-14', '08:00', 'Asia/Kolkata'), '2026-11-14 02:30:00+00'::timestamptz, 'IST wall clock to instant');
select is(public.local_ts('2026-10-25', '06:00', 'Europe/London') - public.local_ts('2026-10-25', '00:00', 'Europe/London'),
          interval '7 hours', 'DST fall-back day: 00:00-06:00 local is 7 real hours');
update public.halls set timezone = 'Europe/London' where id = :'hb';
select is((public.compute_quote(h, r, public.local_ts('2026-10-25', '00:00', 'Europe/London'),
                                public.local_ts('2026-10-25', '06:00', 'Europe/London'))->'items'->0->>'amount')::int,
          700000, 'hourly rent is charged on real elapsed time across DST')
  from public.halls h, public.slot_rules r where h.id = :'hb' and r.hall_id = :'hb' and r.label = 'Hourly';
select throws_ok(format($$update public.halls set timezone = 'Mars/Olympus' where id = %L$$, :'hb'),
                 'P0001', 'VALIDATION_FAILED', 'unknown time zone rejected');

select * from finish();
rollback;
