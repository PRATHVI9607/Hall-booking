# Runbook: restore a database backup

Backups: `backup.yml`, nightly, artifact `mantapa-prod-<UTC stamp>`, kept 14 days. Two age-encrypted files:

- `mantapa-prod-<stamp>.dump.age`: custom-format `pg_dump` of the `public`, `auth` and `storage` (metadata) schemas.
- `mantapa-storage-<stamp>.tar.age`: tar of the private buckets `payment-proofs` and `payment-qr`
  (`<bucket>/<object path>`), downloaded through the Storage API.

Not included: public `hall-photos` and `avatars` objects (re-uploadable by managers and users), Vault
secrets, Edge Function secrets, `cron` jobs (recreated by migrations).

Always restore into **staging first**, verify, and only then (if prod is lost) repeat on prod.

## 1. Fetch and decrypt

You need the age private key (offline backup, `mantapa-backup.key`).

```sh
gh run list --workflow backup.yml --limit 5
gh run download <run-id> -D backup && cd backup/mantapa-prod-*
age -d -i /path/to/mantapa-backup.key -o mantapa.dump mantapa-prod-*.dump.age
pg_restore --list mantapa.dump | head     # sanity: valid archive
```

Delete the plaintext dump when done (`shred -u mantapa.dump`).

Storage archive (same key):

```sh
age -d -i /path/to/mantapa-backup.key -o storage.tar mantapa-storage-*.tar.age
mkdir storage && tar -C storage -xf storage.tar && ls storage   # payment-proofs  payment-qr
```

## 2. Restore into staging

1. Reset staging to a clean schema: `supabase link --project-ref <staging-ref>` then
   `supabase db reset --linked` (applies all migrations, so extensions, Vault, cron and grants
   exist). Staging only; never run this against prod.
2. Load data. Use the `postgres` connection string of staging (do not paste it into shared logs):

```sh
pg_restore --data-only --disable-triggers --no-owner -d "$STAGING_DB_URL" \
  --schema=public --schema=auth mantapa.dump
```

`--disable-triggers` stops audit and notification triggers firing on restored rows. If
`pg_restore` reports errors on `auth.*`, restore `public` first and check which auth tables
are missing before retrying. 3. Restore Storage objects (after the data load, so `storage.objects` metadata and the objects agree).
Upload each file to the same bucket and path with the staging service role key (never paste
it into shared logs):

```sh
cd storage
find payment-proofs payment-qr -type f -print0 | while IFS= read -r -d '' f; do
  enc=$(jq -rn --arg p "$f" '$p | split("/") | map(@uri) | join("/")')
  curl -fsS -X POST -H "Authorization: Bearer $STAGING_SERVICE_ROLE_KEY" -H 'x-upsert: true' \
    -H "content-type: $(file -b --mime-type "$f")" --data-binary @"$f" \
    "$STAGING_URL/storage/v1/object/$enc" >/dev/null
done
```

4. Recreate secrets: Vault `functions_base_url`, `db_webhook_secret` (see
   `supabase/migrations/*_cron.sql`) and Edge Function secrets (`docs/runbooks/key-rotation.md`).

## 3. Verify

```sql
select count(*) from auth.users;
select count(*) from public.halls;
select status, count(*) from public.bookings group by 1;
select max(created_at) from public.bookings;   -- matches the backup time
select count(*) from public.payments where status = 'verifying';
```

- Row counts match prod within the last day.
- RLS still on: `select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;` returns no rows.
- Sign in to the staging app as a known test customer and as a manager; open a booking.
- Open a payment with a proof screenshot and a hall's UPI QR in the staging app: both images load.
  Objects uploaded after the backup are missing: managers re-upload those QR codes; customers
  re-submit proofs for payments still `verifying`.

## 4. Real disaster (prod lost)

Create a new project, link, `supabase db push`, restore as above, set Vault and Edge secrets,
update `EXPO_PUBLIC_SUPABASE_URL` / anon key secrets, cut a new release (new project URL means a
new APK), and raise `min_supported_version` so old builds stop talking to the dead project.
