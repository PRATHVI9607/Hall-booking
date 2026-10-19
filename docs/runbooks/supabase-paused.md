# Runbook: Supabase project paused or unreachable

Symptoms: `keepalive` workflow red, app shows network errors on every screen, `health` returns
non-200 or times out, Dashboard shows "Paused".

1. Open the Supabase Dashboard > the project. Check https://status.supabase.com first: if it is
   a platform incident, wait and post the `maintenance_banner` only if you can still write to the DB.
2. If **Paused** (free tier idle > 7 days): click **Restore project**. It takes a few minutes.
   Projects paused for more than 90 days can only be restored from a downloadable backup;
   restore it into a new project with `docs/runbooks/restore-backup.md`.
3. After restore: `curl -i "$SUPABASE_PROD_URL/functions/v1/health"` returns 200; sign in on a
   phone; check pg_cron jobs ran (`select * from cron.job_run_details order by start_time desc limit 5`)
   and `select count(*) from public.bookings where status = 'held' and hold_expires_at < now()` is 0.
   Holds and payment-verification windows continued to tick in wall-clock time while down.
4. Re-run `keepalive` (Actions > Keep alive > Run workflow) and confirm green.
5. Why it happened: check the workflow was enabled (GitHub disables schedules after 60 days of
   no repo activity) and the URL secrets are right. Staging pausing is harmless but wastes
   a drill target.
6. Prevention: upgrade prod to Pro before live payments (no pausing, daily backups).
