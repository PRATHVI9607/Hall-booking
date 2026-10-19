-- Mantapa: scheduled jobs (PRD §10.7). cron.schedule upserts by job name.
-- The notifications push trigger calls push-dispatch through call_edge_function() (Vault).
-- To enable on a hosted project (once):
--   select vault.create_secret('https://<ref>.supabase.co/functions/v1', 'functions_base_url');
--   select vault.create_secret('<random>', 'db_webhook_secret');  -- = DB_WEBHOOK_SECRET

select cron.schedule('expire-bookings',    '* * * * *',    $$select public.expire_stale_bookings()$$);
select cron.schedule('payment-reminders',  '*/15 * * * *', $$select public.send_payment_reminders()$$);
select cron.schedule('complete-bookings',  '*/15 * * * *', $$select public.complete_past_bookings()$$);
select cron.schedule('daily-reminders',    '30 3 * * *',   $$select public.send_daily_reminders()$$);  -- 09:00 IST
select cron.schedule('purge-old-rows',     '0 4 * * *',    $$select public.purge_old_rows()$$);
