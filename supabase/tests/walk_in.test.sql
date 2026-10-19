-- Manager walk-in bookings and no-show / issue marks (PRD §4.3).
begin;
\ir _helpers.psql
select plan(20);

select tests.create_user('mgr@t.test') as m \gset
select tests.create_user('mgr2@t.test') as m2 \gset
select tests.create_user('cust@t.test') as c \gset
select tests.make_hall(:'m') as h \gset

create function tests.walk_in(p_hall uuid, p_label text, p_day int, p_method text default 'cash',
                              p_utr text default null, p_key uuid default gen_random_uuid())
returns public.bookings language plpgsql as $$
declare r public.slot_rules;
begin
  select * into r from public.slot_rules where hall_id = p_hall and label = p_label;
  return public.create_walk_in_booking(p_hall, r.id, tests.ts(p_day, r.start_time), tests.ts(p_day, r.end_time),
    'Wedding', 80, 'Walk In Ravi', '+919845000000', null, p_method, p_utr, p_key);
end $$;
grant execute on function tests.walk_in to authenticated;

-- ------------------------------------------------------------- create
select tests.login(:'c');
select throws_ok($$select tests.walk_in('$$ || :'h' || $$', 'Morning', 30)$$, 'P0001', 'NOT_ALLOWED',
                 'customers cannot create walk-ins');
select tests.login(:'m2');
select throws_ok($$select tests.walk_in('$$ || :'h' || $$', 'Morning', 30)$$, 'P0001', 'NOT_ALLOWED',
                 'other managers cannot create walk-ins');
select tests.login(:'m');
select (tests.walk_in(:'h', 'Morning', 30, 'cash', null, '00000000-0000-4000-8000-0000000000b1')).id as w1 \gset
select is((select status::text || ':' || walk_in::text from public.bookings where id = :'w1'), 'confirmed:true',
          'walk-in is confirmed at once');
select is((tests.walk_in(:'h', 'Morning', 30, 'cash', null, '00000000-0000-4000-8000-0000000000b1')).id, :'w1'::uuid,
          'same idempotency key returns the same walk-in');
reset role;
select is((select method || ':' || status::text || ':' || (amount_paise = (select advance_paise from public.bookings where id = :'w1'))::text
             from public.payments where booking_id = :'w1'), 'cash:confirmed:true', 'cash advance recorded');
select is((select count(*)::int from public.notifications where data->>'booking_id' = :'w1'), 0, 'walk-ins notify nobody');
select is((select contact_phone from public.bookings where id = :'w1'), '+919845000000', 'walk-in contact kept');

-- ------------------------------------------------------------- same overlap rules
select throws_ok($$select tests.book('$$ || :'c' || $$', '$$ || :'h' || $$', 'Full day', 30)$$, 'P0001', 'SLOT_TAKEN',
                 'a walk-in blocks the calendar like any booking');
reset role;
select (tests.book(:'c', :'h', 'Evening', 31)).id as bc \gset
select tests.login(:'m');
select throws_ok($$select tests.walk_in('$$ || :'h' || $$', 'Full day', 31)$$, 'P0001', 'SLOT_TAKEN',
                 'a walk-in cannot overlap a customer hold');
select throws_ok($$select tests.walk_in('$$ || :'h' || $$', 'Morning', -1)$$, 'P0001', 'OUTSIDE_BOOKING_WINDOW',
                 'no walk-ins in the past');
reset role;
update public.halls set min_lead_hours = 72 where id = :'h';
select tests.login(:'m');
select lives_ok($$select tests.walk_in('$$ || :'h' || $$', 'Evening', 1, 'none')$$, 'walk-ins skip the min lead time');
select throws_ok($$select tests.walk_in('$$ || :'h' || $$', 'Morning', 32, 'upi', '12345')$$, 'P0001', 'UTR_INVALID',
                 'optional UTR is still validated');
select throws_ok($$select tests.walk_in('$$ || :'h' || $$', 'Morning', 32, 'cash', '123456789012')$$, 'P0001', 'UTR_INVALID',
                 'no UTR for cash');
select (tests.walk_in(:'h', 'Morning', 32, 'upi', '1234 5678 9012')).id as w2 \gset
select throws_ok($$select tests.walk_in('$$ || :'h' || $$', 'Morning', 33, 'upi', '123456789012')$$, 'P0001', 'UTR_ALREADY_USED',
                 'walk-in UTRs are unique too');

-- ------------------------------------------------------------- no-show / issue
select throws_ok(format($$select public.mark_booking_issue(%L, 'no_show', null)$$, :'w1'), 'P0001', 'INVALID_STATUS',
                 'no-show only after the start');
select throws_ok(format($$select public.mark_booking_issue(%L, 'issue', ' ')$$, :'w1'), 'P0001', 'VALIDATION_FAILED',
                 'an issue needs a note');
select is(public.mark_booking_issue(:'w1', 'issue', 'Generator fuel extra paid in cash')->>'issue_kind', 'issue', 'manager notes an issue');
reset role;
select tests.raw_booking(:'h', :'c', tests.ts(-3, '08:00'), tests.ts(-3, '14:00'), 'completed') as bp \gset
select tests.login(:'c');
select throws_ok(format($$select public.mark_booking_issue(%L, 'no_show', null)$$, :'bp'), 'P0001', 'NOT_ALLOWED',
                 'customers cannot mark issues');
select tests.login(:'m');
select is(public.mark_booking_issue(:'bp', 'no_show', null)->>'issue_kind', 'no_show', 'manager marks a no-show');
reset role;
select ok(exists (select 1 from public.audit_log where table_name = 'bookings' and row_id = :'bp' and new_data ? 'issue_kind'),
          'issue marks are audited');

select * from finish();
rollback;
