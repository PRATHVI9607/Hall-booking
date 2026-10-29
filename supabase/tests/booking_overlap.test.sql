-- No double booking, buffers, blocks, lazy expiry, idempotency, limits (PRD §5, §18.2).
begin;
\ir _helpers.psql
select plan(31);

select tests.create_user('mgr@t.test') as m \gset
select tests.make_hall(:'m') as h \gset
select tests.create_user('c1@t.test') as c1 \gset
select tests.create_user('c2@t.test') as c2 \gset
select tests.create_user('c3@t.test') as c3 \gset
select tests.create_user('c4@t.test') as c4 \gset
select tests.create_user('c5@t.test') as c5 \gset
select tests.create_user('c6@t.test') as c6 \gset
select tests.create_user('c7@t.test') as c7 \gset
select tests.create_user('nv@t.test', 'Not Verified', false) as nv \gset
select tests.rule(:'h', 'Hourly') as hourly \gset
select tests.rule(:'h', 'Morning') as morning \gset

-- ------------------------------------------------------------- basic hold
select (tests.book(:'c1', :'h', 'Morning', 30, '00000000-0000-4000-8000-000000000001')).id as b1 \gset
reset role;
select is((select status::text from public.bookings where id = :'b1'), 'held', 'instant hall creates a held booking');
select is((select expires_at from public.bookings where id = :'b1'), now() + interval '30 minutes', 'hold expires after hold_minutes (30 min to pay by UPI)');
select is((select upper(block_range) - ends_at from public.bookings where id = :'b1'), interval '60 minutes', 'block range includes the buffer');
select is((select count(*)::int from public.booking_events where booking_id = :'b1' and to_status = 'held'), 1, 'creation writes a booking event');
select ok((select code ~ '^EVE-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{2}$' from public.bookings where id = :'b1'), 'human booking code format');

-- ------------------------------------------------------------- overlaps
select throws_ok($$select tests.book('$$ || :'c2' || $$', '$$ || :'h' || $$', 'Full day', 30)$$,
                 'P0001', 'SLOT_TAKEN', 'Full day overlapping a Morning hold is rejected');
select lives_ok($$select tests.book('$$ || :'c2' || $$', '$$ || :'h' || $$', 'Evening', 30)$$,
                'Evening after Morning + buffer is fine');
reset role;

-- buffer: Morning (08-14, blocks to 15:00) on day 31
select tests.book(:'c3', :'h', 'Morning', 31);
reset role;
select tests.login(:'c4');
select throws_ok(format($$select public.create_booking(%L, %L, %L, %L, 'Party', 50, 'C', '+919812345678', null, gen_random_uuid())$$,
                        :'h', :'hourly', tests.ts(31, '14:00'), tests.ts(31, '16:00')),
                 'P0001', 'SLOT_TAKEN', 'hourly slot overlapping the morning session is rejected');
select lives_ok(format($$select public.create_booking(%L, %L, %L, %L, 'Party', 50, 'C', '+919812345678', null, gen_random_uuid())$$,
                       :'h', :'hourly', tests.ts(31, '15:00'), tests.ts(31, '17:00')),
                'hourly slot starting exactly when the buffer ends is accepted');
select tests.login(:'c5');
select throws_ok(format($$select public.create_booking(%L, %L, %L, %L, 'Party', 50, 'C', '+919812345678', null, gen_random_uuid())$$,
                        :'h', :'hourly', tests.ts(31, '17:00'), tests.ts(31, '19:00')),
                 'P0001', 'SLOT_TAKEN', 'slot inside the previous booking''s buffer is rejected');
reset role;

-- ------------------------------------------------------------- blocks
select tests.login(:'m');
select lives_ok(format($$select public.create_block(%L, tstzrange(%L, %L), 'Maintenance')$$,
                       :'h', tests.ts(32, '10:00'), tests.ts(32, '12:00')), 'manager blocks a free range');
select throws_ok($$select tests.book('$$ || :'c5' || $$', '$$ || :'h' || $$', 'Morning', 32)$$,
                 'P0001', 'SLOT_INVALID', 'booking over a block is rejected');
select lives_ok($$select tests.book('$$ || :'c5' || $$', '$$ || :'h' || $$', 'Evening', 32)$$, 'other slots that day stay bookable');
select tests.login(:'m');
select throws_ok(format($$select public.create_block(%L, tstzrange(%L, %L), 'Holiday')$$,
                        :'h', tests.ts(30, '09:00'), tests.ts(30, '10:00')),
                 'P0001', 'BLOCK_CONFLICT', 'block over an existing booking is rejected');
select throws_ok(format($$select public.create_block(%L, tstzrange(%L, %L), 'Twice')$$,
                        :'h', tests.ts(32, '11:00'), tests.ts(32, '13:00')),
                 'P0001', 'BLOCK_CONFLICT', 'overlapping blocks are rejected');
select tests.login(:'c1');
select throws_ok(format($$select public.create_block(%L, tstzrange(%L, %L), 'Mine')$$,
                        :'h', tests.ts(33, '10:00'), tests.ts(33, '12:00')),
                 'P0001', 'NOT_ALLOWED', 'customers cannot block');
reset role;

-- ------------------------------------------------------------- availability reflects state
select tests.as_anon();
select is((select s->>'status' from jsonb_array_elements(public.get_availability(:'h', tests.day(30), tests.day(30))->'days'->0->'sessions') s
            where s->>'rule' = :'morning'), 'held', 'availability shows the Morning hold');
select is((select s->>'status' from jsonb_array_elements(public.get_availability(:'h', tests.day(32), tests.day(32))->'days'->0->'sessions') s
            where s->>'rule' = :'morning'), 'closed', 'availability shows the blocked Morning as closed');
select is(public.get_availability(:'h', tests.day(31), tests.day(31))->'days'->0->'hourly'->0->'free',
          '[["18:00", "22:00"]]'::jsonb, 'hourly free intervals subtract bookings and buffers');
reset role;

-- ------------------------------------------------------------- lazy expiry
update public.bookings set expires_at = now() - interval '1 minute' where id = :'b1';
select lives_ok($$select tests.book('$$ || :'c6' || $$', '$$ || :'h' || $$', 'Morning', 30)$$,
                'a stale hold does not block a new booking');
reset role;
select is((select status::text from public.bookings where id = :'b1'), 'expired', 'stale hold was expired lazily');
select is((select count(*)::int from public.notifications where user_id = :'c1' and type = 'hold_expired'), 1,
          'customer is told the hold expired');

-- ------------------------------------------------------------- idempotency
select is((tests.book(:'c7', :'h', 'Morning', 50, '00000000-0000-4000-8000-0000000000aa')).id,
          (tests.book(:'c7', :'h', 'Morning', 50, '00000000-0000-4000-8000-0000000000aa')).id,
          'same idempotency key returns the same booking');
reset role;
select is((select count(*)::int from public.bookings where customer_id = :'c7'), 1, 'and creates only one row');

-- ------------------------------------------------------------- hold limit (5 active)
select count(*) as n4 from (select tests.book(:'c7', :'h', 'Morning', d) from generate_series(51, 54) d) x \gset
reset role;
select throws_ok($$select tests.book('$$ || :'c7' || $$', '$$ || :'h' || $$', 'Morning', 55)$$,
                 'P0001', 'TOO_MANY_HOLDS', '6th active hold is rejected');
reset role;

-- ------------------------------------------------------------- window, capacity, rule checks
select throws_ok($$select tests.book('$$ || :'c2' || $$', '$$ || :'h' || $$', 'Evening', 0)$$,
                 'P0001', 'OUTSIDE_BOOKING_WINDOW', 'inside min lead time is rejected');
select throws_ok($$select tests.book('$$ || :'c2' || $$', '$$ || :'h' || $$', 'Evening', 400)$$,
                 'P0001', 'OUTSIDE_BOOKING_WINDOW', 'beyond max advance days is rejected');
select throws_ok($$select tests.book('$$ || :'c2' || $$', '$$ || :'h' || $$', 'Evening', 60, gen_random_uuid(), 301)$$,
                 'P0001', 'CAPACITY_EXCEEDED', 'more guests than capacity is rejected');
select tests.login(:'c2');
select throws_ok(format($$select public.create_booking(%L, %L, %L, %L, 'Party', 50, 'C', '+919812345678', null, gen_random_uuid())$$,
                        :'h', :'morning', tests.ts(61, '09:00'), tests.ts(61, '14:00')),
                 'P0001', 'SLOT_INVALID', 'session times must match the rule');
select throws_ok(format($$select public.create_booking(%L, %L, %L, %L, 'Party', 50, 'C', '+919812345678', null, gen_random_uuid())$$,
                        :'h', :'hourly', tests.ts(61, '09:00'), tests.ts(61, '10:00')),
                 'P0001', 'SLOT_INVALID', 'hourly booking shorter than min_hours is rejected');
reset role;
select throws_ok($$select tests.book('$$ || :'nv' || $$', '$$ || :'h' || $$', 'Evening', 62)$$,
                 'P0001', 'EMAIL_NOT_VERIFIED', 'unverified email cannot book');

select * from finish();
rollback;
