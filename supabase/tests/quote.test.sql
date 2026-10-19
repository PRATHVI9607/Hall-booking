-- Exact paise math for quotes (PRD §5.5) and immutable price snapshots (F3, F18).
begin;
\ir _helpers.psql
select plan(22);

select tests.create_user('mgr@t.test') as m \gset
select tests.create_user('cust@t.test') as c \gset

-- Hall H: 18 % tax, 33 % advance, mandatory cleaning ₹1,500 + optional generator ₹3,000.
select tests.make_hall(:'m') as h \gset
update public.halls set tax_percent = 18, advance_value = 33,
  extras = '[{"code":"cleaning","label":"Cleaning","amount":150000,"mandatory":true},
             {"code":"generator","label":"Generator","amount":300000,"mandatory":false}]'
 where id = :'h';
insert into public.date_overrides (hall_id, date, price_multiplier) values (:'h', tests.day(45), 1.25);

-- Hall H2: no tax/extras, 50 % advance; odd prices to exercise rounding.
select tests.make_hall(:'m') as h2 \gset
update public.halls set advance_value = 50 where id = :'h2';
update public.slot_rules set price_paise = 1000100 where hall_id = :'h2' and label = 'Morning';
update public.slot_rules set price_per_hour_paise = 99999, step_minutes = 30 where hall_id = :'h2' and label = 'Hourly';
insert into public.slot_rules (hall_id, kind, label, weekdays, start_time, end_time, price_per_hour_paise, min_hours, day_cap_paise)
values (:'h2', 'hourly', 'Capped', '{1,2,3,4,5,6,7}', '08:00', '22:00', 99999, 2, 200000);

-- Hall H3: fixed advance larger than the total.
select tests.make_hall(:'m') as h3 \gset
update public.halls set advance_type = 'fixed', advance_value = 5000000 where id = :'h3';

select tests.login(:'c');
select public.get_quote(:'h', tests.rule(:'h', 'Morning'), tests.ts(40, '08:00'), tests.ts(40, '14:00'), 100) as q1 \gset
select is((:'q1'::jsonb->>'total')::int, 2537000, 'total = (20000 + 1500) * 1.18 rupees');
select is((:'q1'::jsonb->'tax'->>'amount')::int, 387000, 'tax 18 % of 21,500 rupees');
select is((:'q1'::jsonb->>'advance')::int, 837200, '33 % advance (8372.10) rounds to the whole rupee');
select is((:'q1'::jsonb->>'balance')::int, 1699800, 'balance = total - advance');
select is(jsonb_array_length(:'q1'::jsonb->'items'), 2, 'only mandatory extras are charged');
select is(:'q1'::jsonb->'deposit', '{"amount": 0, "collect": "at_hall"}'::jsonb, 'deposit shown separately');
select is(:'q1'::jsonb->>'balance_due_at', to_jsonb(tests.ts(40, '08:00') - interval '7 days') #>> '{}',
          'balance due 7 days before the event');

select public.get_quote(:'h', tests.rule(:'h', 'Morning'), tests.ts(45, '08:00'), tests.ts(45, '14:00'), 100) as q2 \gset
select is((:'q2'::jsonb->'items'->0->>'amount')::int, 2500000, 'date override multiplies the rent (x1.25)');
select is((:'q2'::jsonb->>'total')::int, 3127000, 'extras are not multiplied');
select is((:'q2'::jsonb->>'advance')::int, 1031900, 'advance 10319.10 rounds down to 10319 rupees');

select public.get_quote(:'h2', tests.rule(:'h2', 'Hourly'), tests.ts(40, '09:00'), tests.ts(40, '11:30'), 50) as q3 \gset
select is((:'q3'::jsonb->>'total')::int, 249998, 'hourly rent 2.5 h x 999.99 = 2499.975 rounds half up to the paise');
select is(:'q3'::jsonb->'items'->0->>'label', '2.5 hours', 'hourly label');
select is((:'q3'::jsonb->>'advance')::int, 125000, '50 % of 2499.98 = 1249.99 rounds to 1250 rupees');

select public.get_quote(:'h2', tests.rule(:'h2', 'Morning'), tests.ts(40, '08:00'), tests.ts(40, '14:00'), 50) as q4 \gset
select is((:'q4'::jsonb->>'advance')::int, 500100, '50 % of 10001 = 5000.50 rounds half up to 5001 rupees');

select is((public.get_quote(:'h2', tests.rule(:'h2', 'Capped'), tests.ts(40, '08:00'), tests.ts(40, '12:00'), 50)->>'total')::int,
          200000, 'hourly day cap limits the rent');

select public.get_quote(:'h3', tests.rule(:'h3', 'Morning'), tests.ts(40, '08:00'), tests.ts(40, '14:00'), 50) as q5 \gset
select is((:'q5'::jsonb->>'advance')::int, 2000000, 'fixed advance is capped at the total');
select ok(:'q5'::jsonb->'balance_due_at' = 'null'::jsonb, 'no balance due date when nothing is left to pay');

-- price snapshot is immutable
reset role;
select (tests.book(:'c', :'h', 'Morning', 40)).id as b \gset
reset role;
update public.slot_rules set price_paise = 3000000 where hall_id = :'h' and label = 'Morning';
update public.halls set tax_percent = 0 where id = :'h';
select is((select total_paise from public.bookings where id = :'b'), 2537000, 'manager fee edit leaves the booking total unchanged');
select is((select (price_snapshot->'items'->0->>'amount')::int from public.bookings where id = :'b'), 2000000,
          'snapshot keeps the old rent');
select tests.login(:'c');
select is((public.get_quote(:'h', tests.rule(:'h', 'Morning'), tests.ts(41, '08:00'), tests.ts(41, '14:00'), 100)->>'total')::int,
          3150000, 'new bookings get the new price');

-- Events closer than the 7-day lead time: due now (never before creation), never after the event.
select public.get_quote(:'h', tests.rule(:'h', 'Morning'), tests.ts(3, '08:00'), tests.ts(3, '14:00'), 100) as q6 \gset
select is((:'q6'::jsonb->>'balance_due_at')::timestamptz, now(), 'event within the lead time: balance due now, not in the past');
select ok((:'q6'::jsonb->>'balance_due_at')::timestamptz <= tests.ts(3, '08:00'), 'balance never due after the event starts');

select * from finish();
rollback;
