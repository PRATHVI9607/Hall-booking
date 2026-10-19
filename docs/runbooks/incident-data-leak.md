# Runbook: personal data breach

Applies to: leaked service-role key or DB credentials, an RLS/RPC bug exposing other users' rows,
exposed storage objects (payment proofs, QR images), phished admin or manager account, leaked
backup or age key, lost keystore plus tampered APKs.
The DPDP Act 2023 and its Rules require notifying the **Data Protection Board of India** and each
affected user of a personal data breach. Have counsel confirm current timelines and format; the
Rules prescribe an immediate intimation and a detailed report within 72 hours of becoming aware.
Not legal advice.

## 1. Contain (first hour)

1. Open an incident note (UTC timestamps). Name one incident lead.
2. Stop the bleeding: rotate the exposed secret (`docs/runbooks/key-rotation.md`), disable the
   account, suspend the hall, make a bucket private, or revoke the function. If unsure, set the
   `maintenance_banner` and raise `min_supported_version` to block clients.
3. Preserve evidence before changing it: Supabase logs (API, Postgres, Auth, Storage), the audit
   log, GitHub Actions logs, the Sentry issues. Export them; do not edit or delete rows.

## 2. Assess

- What data: names, emails, phone numbers, booking details, UPI IDs and payee names, payment
  proof screenshots, QR images, push tokens (see `docs/legal/privacy-policy.md` §3 for the full list).
- Whose, how many, from when to when. Use logs and `audit_log`; a query like
  `select id, table_name, row_id, action, actor, at from public.audit_log where at > '<start>'`.
- Was it read, or only exposed? Was the data encrypted/unusable (e.g. age-encrypted backup with the
  key safe)? Is there ongoing access?
- Money: no card data is held. If UPI IDs/proofs leaked, warn users about phishing using them.

## 3. Notify

Within the legal window (counsel confirms):

1. **Data Protection Board of India**: intimation without delay, then the detailed report: nature,
   extent, timing, location, likely impact, mitigation taken, findings on who caused it, remedial
   steps, and what was told to affected users. Use the Board's official portal/channel.
2. **Each affected user**, in plain language, by email and in-app notification: what happened,
   which of their data, likely consequences, what we did, what they should do (change password,
   watch for UPI phishing, never share OTP/UTR with strangers), and the Grievance Officer contact
   (`docs/legal/privacy-policy.md` §12).
3. Also consider: the hall managers affected, the payment bank if UPI IDs are involved, CERT-In
   (a 6-hour reporting rule applies to certain cyber incidents; ask counsel), and the police for
   criminal access.

Do not speculate in notices; state what is known and when you will update.

## 4. Recover and learn

1. Fix the root cause with a migration or code change plus a regression test (pgTAP or
   `scripts/security-attack.ts`). Run the full CI, then release.
2. Re-run the pre-launch checklist in `docs/security.md`.
3. Forced re-authentication if sessions may be compromised (rotate JWT secret).
4. Blameless post-mortem within a week: timeline, cause, what detection was missing, actions with
   owners. Update `docs/security.md` residual risks and this runbook.
5. Update the privacy policy if practices change.
