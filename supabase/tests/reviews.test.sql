-- Reviews: eligibility, edit window, public visibility, aggregates (PRD §7, F8, F9, §14.3).
begin;
\ir _helpers.psql
select plan(26);

select tests.create_user('mgr@t.test') as m \gset
select tests.create_user('asha@t.test', 'Asha Rao Kumar') as c1 \gset
select tests.create_user('other@t.test', 'Other Person') as c2 \gset
select tests.create_user('admin@t.test') as ad \gset
update public.profiles set is_admin = true where id = :'ad';
select tests.make_hall(:'m') as h \gset

select tests.raw_booking(:'h', :'c1', tests.ts(-5, '08:00'), tests.ts(-5, '14:00'), 'confirmed') as bconf \gset
select tests.raw_booking(:'h', :'c1', tests.ts(-6, '08:00'), tests.ts(-6, '14:00'), 'completed') as b1 \gset

-- ------------------------------------------------------------- eligibility
select tests.login(:'c1');
select throws_ok(format($$select public.submit_review(%L, 5, 'x')$$, :'bconf'), 'P0001', 'REVIEW_NOT_ALLOWED',
                 'cannot review a booking that is not completed');
select tests.login(:'c2');
select throws_ok(format($$select public.submit_review(%L, 5, 'x')$$, :'b1'), 'P0001', 'REVIEW_NOT_ALLOWED',
                 'cannot review someone else''s booking');
select tests.login(:'c1');
select throws_ok(format($$select public.submit_review(%L, 6, 'x')$$, :'b1'), 'P0001', 'VALIDATION_FAILED', 'rating above 5 rejected');
select throws_ok(format($$select public.submit_review(%L, 0, 'x')$$, :'b1'), 'P0001', 'VALIDATION_FAILED', 'rating below 1 rejected');
select lives_ok(format($$select public.submit_review(%L, 5, 'Lovely hall')$$, :'b1'), 'customer reviews a completed booking');
select throws_ok(format($$select public.submit_review(%L, 4, 'again')$$, :'b1'), 'P0001', 'REVIEW_NOT_ALLOWED', 'one review per booking');
select id as r1 from public.reviews where booking_id = :'b1' \gset

-- ------------------------------------------------------------- edit window + versions
select lives_ok(format($$select public.edit_review(%L, 4, 'Lovely hall, slow AC')$$, :'r1'), 'edit within 7 days');
select is((select count(*)::int from public.review_versions where review_id = :'r1'), 2, 'every version is kept');
select tests.login(:'c2');
select throws_ok(format($$select public.edit_review(%L, 1, 'hijack')$$, :'r1'), 'P0001', 'REVIEW_NOT_ALLOWED', 'cannot edit others'' reviews');
reset role;
update public.reviews set created_at = now() - interval '8 days' where id = :'r1';
select tests.login(:'c1');
select throws_ok(format($$select public.edit_review(%L, 5, 'late')$$, :'r1'), 'P0001', 'REVIEW_EDIT_WINDOW_CLOSED', 'edit after 7 days rejected');
reset role;
select is((select count(*)::int from public.notifications where user_id = :'m' and type = 'new_feedback'), 1, 'manager told about new feedback');

-- ------------------------------------------------------------- public visibility: ratings 1..5 + moderation states
insert into public.reviews (booking_id, hall_id, customer_id, rating, comment, moderation_status, created_at)
select tests.raw_booking(:'h', :'c2', tests.ts(-10 - r, '08:00'), tests.ts(-10 - r, '14:00'), 'completed'),
       :'h', :'c2', r, 'Rated ' || r, 'approved', now() - make_interval(days => r)
  from generate_series(1, 5) r;
insert into public.reviews (booking_id, hall_id, customer_id, rating, comment, moderation_status)
values (tests.raw_booking(:'h', :'c2', tests.ts(-30, '08:00'), tests.ts(-30, '14:00'), 'completed'), :'h', :'c2', 5, 'Pending one', 'pending'),
       (tests.raw_booking(:'h', :'c2', tests.ts(-31, '08:00'), tests.ts(-31, '14:00'), 'completed'), :'h', :'c2', 4, 'Abusive text', 'hidden');

select tests.as_anon();
select public.get_public_reviews(:'h', null, 50) as pub \gset
select is((select array_agg((e->>'rating')::int order by (e->>'rating')::int) from jsonb_array_elements(:'pub'::jsonb->'items') e),
          array[4,4,4,5], 'public feed has only approved/hidden 4-5 star reviews');
select is((select count(*)::int from jsonb_array_elements(:'pub'::jsonb->'items') e, jsonb_object_keys(e) k where k like '%id%'), 0,
          'public feed exposes no ids');
select is((select count(*)::int from jsonb_array_elements(:'pub'::jsonb->'items') e where e->>'comment' = 'Abusive text'), 0,
          'hidden review shows no comment text');
select is((select count(*)::int from jsonb_array_elements(:'pub'::jsonb->'items') e where e->>'reviewer' = 'Asha K.'), 1,
          'reviewer is first name + last initial');
select is((select count(*)::int from jsonb_array_elements(:'pub'::jsonb->'items') e where e->>'comment' = 'Pending one'), 0,
          'pending review is not public');
reset role;
select is((select public_rating_count from public.halls where id = :'h'), 4, 'public rating counts eligible approved+hidden reviews');
select is((select public_rating_avg from public.halls where id = :'h'), 4.25::numeric, 'public rating average');

-- keyset pagination
select tests.as_anon();
select public.get_public_reviews(:'h', null, 2) as p1 \gset
select is(jsonb_array_length(:'p1'::jsonb->'items'), 2, 'page 1 has 2 items');
select isnt(:'p1'::jsonb->>'next_cursor', null, 'page 1 has a cursor');
select public.get_public_reviews(:'h', :'p1'::jsonb->>'next_cursor', 2) as p2 \gset
select is(jsonb_array_length(:'p2'::jsonb->'items'), 2, 'page 2 has the rest');
select is((select count(*)::int from jsonb_array_elements(:'p1'::jsonb->'items') a, jsonb_array_elements(:'p2'::jsonb->'items') b
            where a->>'ref' = b->>'ref'), 0, 'pages do not overlap');
select ok((:'p2'::jsonb->'next_cursor') = 'null'::jsonb, 'last page has no cursor');

-- auto-moderation holds comments with contact details
reset role;
select tests.raw_booking(:'h', :'c1', tests.ts(-40, '08:00'), tests.ts(-40, '14:00'), 'completed') as b9 \gset
select tests.login(:'c1');
select is((public.submit_review(:'b9', 5, 'Call me on 98450 12345')).moderation_status::text, 'pending',
          'comments with phone numbers wait for moderation');

-- show_all_reviews flag (§14.3)
select tests.login(:'ad', 'aal2');
select public.admin_upsert_config('show_all_reviews', 'true');
reset role;
select is((select public_rating_count from public.halls where id = :'h'), 7, 'show_all_reviews counts every approved/hidden rating');
select tests.as_anon();
select is(jsonb_array_length(public.get_public_reviews(:'h', null, 50)->'items'), 7, 'show_all_reviews shows 1-5 star reviews');

select * from finish();
rollback;
