# Runbook: rotating keys and secrets

Rotate on suspected leak, when someone with access leaves, or yearly. Order: create the new value,
update every consumer, then revoke the old one. Record the date in your ops log.

## Supabase API keys (anon / service role)

1. Dashboard > Project Settings > API Keys. Create new publishable and secret keys (or rotate
   the JWT secret/signing keys if the legacy keys were exposed; rotating the JWT secret signs
   every user out).
2. Service-role/secret key consumers: GitHub Secret `SUPABASE_PROD_SERVICE_ROLE_KEY`; Edge
   Functions read their own injected `SUPABASE_SERVICE_ROLE_KEY` (check `supabase secrets list`; if
   you set it manually, `supabase secrets set SUPABASE_SERVICE_ROLE_KEY=...`).
3. Anon key is in the app: update GitHub Secret `EXPO_PUBLIC_SUPABASE_ANON_KEY`, cut a release,
   and keep the old key valid until `min_supported_version` is raised to that release. Then
   revoke the old key. Old installs break at that point by design.
4. Run `deno run -A scripts/security-attack.ts` against staging with the new keys.

## DB_WEBHOOK_SECRET (push-dispatch)

The value lives in two places and must match: Vault secret `db_webhook_secret` and Edge Function
secret `DB_WEBHOOK_SECRET`.

```sh
secret=$(openssl rand -hex 32)
supabase secrets set DB_WEBHOOK_SECRET="$secret"
```

```sql
-- SQL editor, same value
select vault.update_secret(
  (select id from vault.secrets where name = 'db_webhook_secret'), '<same value>');
```

Between the two steps pushes are rejected (401) and notifications queue; do both within a minute,
then check a booking notification arrives.

## CRON_SECRET

Same pattern: Vault secret `cron_secret` (read by `call_edge_function`) and the Edge Function
secret `CRON_SECRET`, if any function you deployed verifies it. Today only `db_webhook_secret` is
consumed by code; rotate `cron_secret` together with the Edge secret as soon as a function uses it.

## Other secrets

- `EXPO_ACCESS_TOKEN` (Edge secret): create a new token in Expo, `supabase secrets set`, delete old.
- `SENTRY_AUTH_TOKEN`: new token in Sentry, update the GitHub Secret, revoke the old.
- `SUPABASE_PROD_DB_URL`: reset the database password (Dashboard > Database), update the GitHub
  Secret and anything else that connects directly.
- Backup age key: generate a new pair, update `AGE_PUBLIC_KEY`. Keep the **old private key** as
  long as backups encrypted with it exist (14 days).
- Firebase `google-services.json`: not secret, but regenerate if the API key is abused.

## The Android keystore cannot be rotated

Android only installs updates signed with the same key. If the upload keystore leaks, an attacker
could publish APKs that install over the real app. There is no in-place fix for sideloaded builds:

1. Treat all builds as suspect: announce, and publish a new package/app id release signed with a
   fresh keystore.
2. Raise `min_supported_version` past the last legitimate build and point `latest_apk_url` at the
   new app.
3. Users must install the new app and migrate (the account is server-side, so signing in again
   restores it).
   Prevent this: the keystore lives only in GitHub Secrets (tag-protected) plus offline backup. For
   the Play Store use Play App Signing so only an upload key is exposed (it can then be reset).
