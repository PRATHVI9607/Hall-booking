-- Cancellation tiers, refund math and the UPI refund flow (PRD §6.7, §18.2).
-- Default tiers: >= 720 h -> 100 %, >= 168 h -> 50 %, else 0 %. Refund = floor(paid * pct / 100).
begin;
\ir _helpers.psql
select plan(46);

select tests.create_user('mgr@t.test') as m \gset
select tests.create_user('mgr2@t.test') as m2 \gset
select tests.create_user('cust@t.test') as c \gset
select tests.create_user('stranger@t.test') as s \gset
select tests.create_user('admin@t.test') as ad \gset
update public.profiles set is_admin = true where id = :'ad';
select tests.make_hall(:'m') as h \gset
update public.halls set advance_type = 'fixed', advance_value = 333333 where id = :'h';   -- odd paise -> floor matters

create function tests.paid_booking(p_uid uuid, p_hall uuid, p_label text, p_day int) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := (tests.book(p_uid, p_hall, p_label, p_day)).id;
  perform set_config('role', 'postgres', true);
  update public.bookings set status = 'confirmed', expires_at = null where id = v_id;
  perform tests.add_payment(v_id, 'confirmed');
  return v_id;
end $$;

select tests.paid_booking(:'c', :'h', 'Morning', 10) as b10 \gset
select tests.paid_booking(:'c', :'h', 'Morning', 40) as b40 \gset
select tests.paid_booking(:'c', :'h', 'Morning', 3)  as b3 \gset
select tests.paid_booking(:'c', :'h', 'Evening', 10) as bm \gset

-- ------------------------------------------------------------- customer, 10 days before -> 50 %
select tests.login(:'c');
select public.quote_cancellation(:'b10') as q \gset
select is(:'q'::jsonb->>'actor_role', 'customer', 'caller is treated as the customer');
select is((:'q'::jsonb->>'refund_pct')::int, 50, '10 days before falls in the 50 % tier');
select is((:'q'::jsonb->>'paid_paise')::int, 333333, 'paid amount from confirmed payments');
select is((:'q'::jsonb->>'refund_paise')::int, 166666, 'refund floors 1666.665 rupees to the paise');
select is((:'q'::jsonb->>'needs_upi')::boolean, true, 'a refund is due, so the customer must name a UPI ID');
select tests.login(:'s');
select throws_ok(format($$select public.quote_cancellation(%L)$$, :'b10'), 'P0001', 'NOT_ALLOWED', 'strangers cannot quote');
select throws_ok(format($$select public.cancel_booking(%L, null, null)$$, :'b10'), 'P0001', 'NOT_ALLOWED', 'strangers cannot cancel');

select tests.login(:'c');
select throws_ok(format($$select public.cancel_booking(%L, 'Change of plans', null)$$, :'b10'), 'P0001', 'UPI_ID_INVALID',
                 'paid booking: refund UPI ID required');
select throws_ok(format($$select public.cancel_booking(%L, 'Change of plans', 'not-a-vpa')$$, :'b10'), 'P0001', 'UPI_ID_INVALID',
                 'refund UPI ID is validated');
select public.cancel_booking(:'b10', 'Change of plans', 'Cust.Name@OKAXIS') as a \gset
select is((:'a'::jsonb->>'refund_paise')::int, 166666, 'applied refund equals the quote');
reset role;
select is((select status::text from public.bookings where id = :'b10'), 'cancelled', 'booking cancelled');
select is((select status || ':' || amount_paise || ':' || customer_upi_id from public.refunds where booking_id = :'b10'),
          'due:166666:cust.name@okaxis', 'refund due, to the customer''s UPI ID');
select is((select due_by from public.refunds where booking_id = :'b10'), now() + interval '7 days', 'manager has 7 days');
select is((select reason from public.booking_events where booking_id = :'b10' and to_status = 'cancelled'), 'Change of plans',
          'cancellation event keeps the reason');
select is((select count(*)::int from public.notifications where user_id = :'m' and type = 'refund_due'), 1, 'manager told to send it');
select tests.login(:'c');
select throws_ok(format($$select public.cancel_booking(%L, 'again', 'a@okaxis')$$, :'b10'), 'P0001', 'INVALID_STATUS',
                 'cannot cancel twice');

-- ------------------------------------------------------------- other tiers
select is((public.cancel_booking(:'b40', null, 'cust@okaxis')->>'refund_paise')::int, 333333, '40 days before -> 100 %');
select is((public.quote_cancellation(:'b3')->>'needs_upi')::boolean, false, '0 % refund: no UPI ID asked');
select public.cancel_booking(:'b3', null, null) as a3 \gset
select is((:'a3'::jsonb->>'refund_paise')::int, 0, '3 days before -> 0 %');
reset role;
select is((select count(*)::int from public.refunds where booking_id = :'b3'), 0, 'no refund row for 0 %');

-- ------------------------------------------------------------- manager cancel -> always 100 %
select tests.login(:'m');
select is((public.quote_cancellation(:'bm')->>'refund_pct')::int, 100, 'manager cancel quotes 100 %');
select throws_ok(format($$select public.cancel_booking(%L, '  ', null)$$, :'bm'), 'P0001', 'VALIDATION_FAILED',
                 'manager must give a reason');
select is((public.cancel_booking(:'bm', 'Hall flooded', null)->>'refund_paise')::int, 333333, 'manager cancel refunds 100 %');
reset role;
select is((select manager_cancel_count from public.halls where id = :'h'), 1, 'counted on the hall''s reliability stats');
select ok((select body like '%Hall flooded%refunded in full%' from public.notifications
            where user_id = :'c' and type = 'booking_cancelled' and data->>'booking_id' = :'bm'),
          'customer sees the manager''s reason and the full refund');
select id as rm from public.refunds where booking_id = :'bm' \gset
select is((select customer_upi_id from public.refunds where id = :'rm'), null, 'no UPI ID yet on a manager cancel');
select tests.login(:'s');
select throws_ok(format($$select public.set_refund_upi_id(%L, 'x@okaxis')$$, :'rm'), 'P0001', 'NOT_ALLOWED',
                 'only the customer names the refund UPI ID');
select tests.login(:'c');
select throws_ok(format($$select public.set_refund_upi_id(%L, 'bad')$$, :'rm'), 'P0001', 'UPI_ID_INVALID', 'validated');
select is(public.set_refund_upi_id(:'rm', 'cust@okaxis')->>'customer_upi_id', 'cust@okaxis', 'customer adds the refund UPI ID');

-- ------------------------------------------------------------- refund sent / received / disputed
select id as r10 from public.refunds where booking_id = :'b10' \gset
select throws_ok(format($$select public.mark_refund_sent(%L, '123412341234')$$, :'r10'), 'P0001', 'NOT_ALLOWED',
                 'customer cannot mark a refund sent');
select tests.login(:'m2');
select throws_ok(format($$select public.mark_refund_sent(%L, '123412341234')$$, :'r10'), 'P0001', 'NOT_ALLOWED',
                 'other managers cannot either');
select tests.login(:'m');
select throws_ok(format($$select public.mark_refund_sent(%L, '1234')$$, :'r10'), 'P0001', 'UTR_INVALID', 'refund UTR is 12 digits');
select is(public.mark_refund_sent(:'r10', '1234 1234 1234')->>'status', 'sent', 'manager marks the refund sent');
select throws_ok(format($$select public.mark_refund_sent(%L, '123412341234')$$, :'rm'), 'P0001', 'UTR_ALREADY_USED',
                 'a refund UTR is used once');
select throws_ok(format($$select public.mark_refund_sent(%L, '999912341234')$$, :'r10'), 'P0001', 'INVALID_STATUS',
                 'cannot mark sent twice');
reset role;
select is((select count(*)::int from public.notifications where user_id = :'c' and type = 'refund_sent'), 1, 'customer told');

select tests.login(:'c');
select throws_ok(format($$select public.confirm_refund_received(%L, false, null)$$, :'r10'), 'P0001', 'VALIDATION_FAILED',
                 '"not received" needs a note');
select is(public.confirm_refund_received(:'r10', false, 'Nothing in my account')->>'status', 'disputed', 'customer says not received');
reset role;
select is((select count(*)::int from public.payment_disputes where booking_id = :'b10' and kind = 'refund_not_received'), 1,
          'refund dispute opened');
select is((select count(*)::int from public.notifications where user_id = :'ad' and type = 'admin_refund_dispute'), 1, 'admins alerted');

select tests.login(:'m');
select public.mark_refund_sent((select id from public.refunds where booking_id = :'b40'), '555566667777');
select tests.login(:'c');
select is(public.confirm_refund_received((select id from public.refunds where booking_id = :'b40'), true, null)->>'status',
          'received', 'customer confirms receipt');

-- ------------------------------------------------------------- overdue refunds
reset role;
update public.refunds set due_by = now() - interval '1 minute' where id = :'rm';
select public.send_payment_reminders();
select public.send_payment_reminders();
select is((select count(*)::int from public.notifications where user_id = :'ad' and type = 'admin_refund_overdue'), 1,
          'admins alerted once when a refund is past 7 days');
select tests.login(:'ad', 'aal2');
select is((select count(*)::int from jsonb_array_elements(public.admin_payment_issues()->'refunds') e where e->>'refund_id' = :'rm'), 1,
          'overdue refund in admin Payment issues');

-- ------------------------------------------------------------- unpaid / submitted holds
select (tests.book(:'c', :'h', 'Evening', 50)).id as bh \gset
select is((public.cancel_booking(:'bh', null, null)->>'refund_paise')::int, 0, 'unpaid hold refunds nothing');
reset role;
select lives_ok($$select tests.book('$$ || :'s' || $$', '$$ || :'h' || $$', 'Evening', 50)$$, 'cancelled hold frees the slot');
reset role;
select (tests.book(:'c', :'h', 'Morning', 60)).id as bs \gset
select tests.submit(:'bs');
select throws_ok(format($$select public.cancel_booking(%L, null, null)$$, :'bs'), 'P0001', 'INVALID_STATUS',
                 'no cancelling while the manager checks a payment');

select * from finish();
rollback;
