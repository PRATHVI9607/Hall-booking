-- Priya's completed stays at Sri Krishna (MNT-SEED-C1) and hall 5 (MNT-SEED-C3) have no review yet.
delete from public.reviews where booking_id in (select id from public.bookings where code in ('MNT-SEED-C1', 'MNT-SEED-C3'));
