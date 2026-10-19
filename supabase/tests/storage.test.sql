-- Storage policies for the private payment buckets (PRD §6, §10.8).
begin;
\ir _helpers.psql
select plan(18);

select tests.create_user('mgr@t.test') as m \gset
select tests.create_user('mgr2@t.test') as m2 \gset
select tests.create_user('c1@t.test') as c1 \gset
select tests.create_user('c2@t.test') as c2 \gset
select tests.make_hall(:'m') as h \gset
select tests.make_hall(:'m2') as h2 \gset
insert into storage.objects (bucket_id, name, owner_id) values
  ('payment-qr', 'halls/' || :'h' || '/qr.webp', :'m'),
  ('payment-qr', 'halls/' || :'h2' || '/qr.webp', :'m2');

select is((select public || ':' || file_size_limit || ':' || array_to_string(allowed_mime_types, ',')
             from storage.buckets where id = 'payment-proofs'), 'false:2097152:image/webp,image/jpeg,image/png',
          'payment-proofs: private, 2 MB, images only');
select is((select public::text from storage.buckets where id = 'payment-qr'), 'false', 'payment-qr is private');

-- ------------------------------------------------------------- QR
select (tests.book(:'c1', :'h', 'Morning', 30)).id as b1 \gset
select is((select count(*)::int from storage.objects where bucket_id = 'payment-qr'), 1,
          'customer with an advance due sees exactly that hall''s QR');
select tests.login(:'c2');
select is((select count(*)::int from storage.objects where bucket_id = 'payment-qr'), 0, 'other customers see no QR');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('payment-qr', 'halls/%s/fake.webp')$$, :'h'),
                 '42501', null, 'customers cannot upload a QR');
select tests.login(:'m');
select is((select count(*)::int from storage.objects where bucket_id = 'payment-qr'), 1, 'manager sees own QR only');
select lives_ok(format($$insert into storage.objects (bucket_id, name) values ('payment-qr', 'halls/%s/qr2.webp')$$, :'h'),
                'manager uploads a QR for own hall');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('payment-qr', 'halls/%s/qr2.webp')$$, :'h2'),
                 '42501', null, 'but not for another hall');

-- ------------------------------------------------------------- proofs
select tests.login(:'c1');
select lives_ok(format($$insert into storage.objects (bucket_id, name, owner_id) values ('payment-proofs', 'bookings/%s/a.webp', auth.uid()::text)$$, :'b1'),
                'customer uploads a screenshot for own payable booking');
select tests.login(:'c2');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('payment-proofs', 'bookings/%s/b.webp')$$, :'b1'),
                 '42501', null, 'not for someone else''s booking');
select is((select count(*)::int from storage.objects where bucket_id = 'payment-proofs'), 0, 'cannot read another customer''s proof');
select tests.login(:'m2');
select is((select count(*)::int from storage.objects where bucket_id = 'payment-proofs'), 0, 'other managers cannot read it');
select tests.login(:'m');
select is((select count(*)::int from storage.objects where bucket_id = 'payment-proofs'), 1, 'the hall''s manager can');

select tests.login(:'c1');
select public.submit_payment_proof(:'b1', '246824682468', 'bookings/' || :'b1' || '/a.webp');
select is((select count(*)::int from storage.objects where bucket_id = 'payment-proofs'), 1, 'customer still reads own proof');
select is((select count(*)::int from storage.objects where bucket_id = 'payment-qr'), 0, 'QR hidden once payment is no longer due');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('payment-proofs', 'bookings/%s/c.webp')$$, :'b1'),
                 '42501', null, 'no more uploads after submitting');
update storage.objects set name = 'bookings/' || :'b1' || '/swapped.webp' where bucket_id = 'payment-proofs';
reset role;
select is((select name from storage.objects where bucket_id = 'payment-proofs'), 'bookings/' || :'b1' || '/a.webp',
          'customers cannot change a submitted proof (direct deletes are blocked by storage itself)');
select ok(public.payment_proof_booking('bookings/../x') is null, 'malformed proof paths are rejected');

select * from finish();
rollback;
