# Releasing Eventora (Android)

Workflows: `.github/workflows/release-android.yml` (APKs), `keepalive.yml`, `backup.yml`.
Spec: PRD §19, §20. Runbooks: `docs/runbooks/`.

## One-time setup

### 1. Upload keystore

Generate it offline (not on a shared or CI machine). The keystore **cannot be replaced** later:
Android refuses updates signed with a different key, so losing it means every user must uninstall.

```sh
keytool -genkeypair -v -storetype PKCS12 -keystore mantapa-upload.jks \
  -alias mantapa -keyalg RSA -keysize 4096 -validity 10000
```

- Pick strong store/key passwords; use the same value for both (PKCS12 requires it).
- Back it up offline: copy `mantapa-upload.jks` and the passwords to at least two encrypted
  places (e.g. an encrypted USB plus a password manager). Never commit it.
- Put it in GitHub (without echoing it into shell history):

```sh
base64 -w0 mantapa-upload.jks | gh secret set ANDROID_KEYSTORE_BASE64
gh secret set ANDROID_KEYSTORE_PASSWORD
gh secret set ANDROID_KEY_ALIAS        # mantapa
gh secret set ANDROID_KEY_PASSWORD
```

- Protect tags: Settings > Rules > Tag ruleset for `v*` (restrict creation to maintainers), and
  require CI on `main`.

### 2. Other keys

- age key for backups: `age-keygen -o mantapa-backup.key`. Store the private file offline
  (never in GitHub); set the printed public key (`age1...`) as `AGE_PUBLIC_KEY`.
- Firebase: download `google-services.json`, then `base64 -w0 google-services.json | gh secret set GOOGLE_SERVICES_JSON_BASE64`.

### GitHub Secrets

| Secret                                              | Used by                    | Purpose                                                                                                               |
| --------------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `ANDROID_KEYSTORE_BASE64`                           | release                    | Upload keystore, base64                                                                                               |
| `ANDROID_KEYSTORE_PASSWORD`                         | release                    | Keystore password                                                                                                     |
| `ANDROID_KEY_ALIAS`                                 | release                    | Key alias (`mantapa`)                                                                                                 |
| `ANDROID_KEY_PASSWORD`                              | release                    | Key password                                                                                                          |
| `EXPO_PUBLIC_SUPABASE_URL`                          | release                    | Prod project URL, baked into the app                                                                                  |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY`                     | release                    | Prod anon (publishable) key, baked into the app                                                                       |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`                  | release                    | Google sign-in web client id                                                                                          |
| `EXPO_PUBLIC_SENTRY_DSN`                            | release                    | Public Sentry DSN (optional; empty disables)                                                                          |
| `GOOGLE_SERVICES_JSON_BASE64`                       | release                    | Firebase config for FCM push (optional; build warns without)                                                          |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | release                    | Sourcemap upload; skipped when the token is unset                                                                     |
| `SUPABASE_PROD_URL`                                 | release, keepalive, backup | Prod URL; release writes `app_config`, keepalive pings `health`, backup downloads Storage                             |
| `SUPABASE_PROD_SERVICE_ROLE_KEY`                    | release, backup            | Release updates `latest_version` / `latest_apk_url` (skipped when unset); backup reads the private buckets (required) |
| `SUPABASE_STAGING_URL`                              | keepalive                  | Staging URL for the 2-day ping                                                                                        |
| `SUPABASE_PROD_DB_URL`                              | backup                     | Postgres connection string (use the session pooler URL if direct access is IPv6-only or network-restricted)           |
| `AGE_PUBLIC_KEY`                                    | backup                     | Encrypts the nightly DB dump and Storage archive                                                                      |

The service-role key and DB URL are CI-only. They must never appear in `apps/mobile/.env`.
Missing keepalive URLs are skipped; missing release secrets for the build fail the run.

## Cut a release

1. `main` is green. Bump `version` in `apps/mobile/app.config.ts` to match (see "Version source").
2. `git tag v1.2.3 && git push origin v1.2.3` (strict `vMAJOR.MINOR.PATCH`, minor and patch <= 99).
3. The workflow builds, signs, checks the arm64 APK is <= 25 MB, and publishes the GitHub Release
   with the changelog (conventional commits since the previous tag), the arm64 and universal APKs
   and `SHA256SUMS`. It then sets prod `app_config.latest_version` and `latest_apk_url`.
4. Manual re-run for an existing tag: Actions > Release Android > Run workflow > tag.
   `gh release create` fails if the release already exists; delete it first.
5. Smoke test on a real phone: install over the previous version, sign in, open a hall.

versionName = tag; versionCode = major*10000 + minor*100 + patch (1.2.3 -> 10203). The workflow
patches these and the release signing config into the generated `android/app/build.gradle`
(`.github/scripts/patch-android-release.py`), and fails if the Expo template changes shape.

### Version source (change to `app.config.ts` suggested)

`app.config.ts` hardcodes `version: '0.1.0'`. Gradle gets the tag's version, but
`runtimeVersion: { policy: 'appVersion' }` (OTA) reads `app.config.ts`, so keep them equal. Optional
to remove the manual bump: `version: process.env.APP_VERSION ?? '0.1.0'` and export `APP_VERSION`
in the workflow's prebuild step.

## Installing the APK (users)

1. Open the GitHub Releases page on the phone, download `eventora-vX.Y.Z-arm64-v8a.apk` (use the
   universal APK if the phone is 32-bit).
2. Android asks to allow "Install unknown apps" for the browser: allow it for that app.
3. Play Protect may warn the app is unrecognised. Choose "More details" > "Install anyway". This
   is expected until the Play Store release; only download from the official Releases page.
4. Optional: compare `sha256sum` of the file with `SHA256SUMS`.

## Version gate (kill switch)

The app reads `app_config` on launch (PRD §12). Admin app > App config, or SQL:

- `min_supported_version` above the installed version: blocking "update required" screen with the
  APK link. Use for a security or data-corrupting bug. Raise it only after the fixed APK is
  published and `latest_apk_url` points at it.
- `latest_version` above installed: dismissible banner.
- `maintenance_banner`: message for an outage.

Rollback: sideloaded APKs cannot be downgraded (versionCode must go up). To roll back, tag a new
patch release from the last good commit (`git revert`, then tag). Meanwhile raise
`min_supported_version` to the bad version + 1 patch if the bug is severe, and set `latest_apk_url`
back to the last good APK if a bad release already updated it. Mark the bad GitHub Release as
pre-release or delete it.

## OTA updates (later)

Not wired. Native changes always need a new APK (`runtimeVersion` policy `appVersion`). Once the
user has an EAS project id (`eas init`), add to `apps/mobile/app.config.ts`:

- `extra: { eas: { projectId: '<EAS_PROJECT_ID>' } }`
- `updates: { url: 'https://u.expo.dev/<EAS_PROJECT_ID>', requestHeaders: { 'expo-channel-name': process.env.EXPO_PUBLIC_APP_ENV === 'production' ? 'production' : 'staging' } }`
  (`expo-channel-name` is baked at build time, so staging and production builds must use
  different `EXPO_PUBLIC_APP_ENV`.)
- `runtimeVersion: { policy: 'appVersion' }` is already set.
- Add `expo-updates` to `dependencies` (`npx expo install expo-updates`; ask first, PRD §12.1) and
  to `plugins`.
- Later: `updates.codeSigningCertificate` and `codeSigningMetadata` (docs/security.md checklist).
- Publish JS-only fixes with `eas update --channel production`; add an `EXPO_TOKEN` secret if CI
  should publish.

## Operations automation

- `keepalive.yml`: every 2 days, GET `/functions/v1/health` on staging and prod; fails on non-200.
  GitHub disables scheduled workflows after 60 days without repository activity: push a commit
  or re-enable it. Failure means the project may be paused: `docs/runbooks/supabase-paused.md`.
- `backup.yml`: nightly encrypted `pg_dump` (public, auth, storage metadata) plus an encrypted tar of
  the private buckets `payment-proofs` and `payment-qr` (`.github/scripts/backup-storage.sh`, Storage
  API with the service role key), both in one 14-day artifact. Public `hall-photos` and `avatars`
  are not backed up. `PG_MAJOR` in the workflow
  must match the project's Postgres major version. Restore drill monthly:
  `docs/runbooks/restore-backup.md`. Free-tier projects have no platform backups, so this is the
  only copy: when payments go live move prod to Pro (PRD §20).
- Dependabot: weekly npm (minor and patch grouped) and GitHub Actions bumps.
