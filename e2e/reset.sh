#!/usr/bin/env bash
# Reset the local Supabase DB to the seed state in ~2 s (instead of `supabase db reset`, which
# restarts every container): empty all app tables + auth users, then replay supabase/seed.sql.
# Requires `supabase start` (container supabase_db_mantapa).
set -euo pipefail
cd "$(dirname "$0")/.."
psql() { docker exec -i -e PGOPTIONS='-c client_min_messages=warning' supabase_db_mantapa psql -U postgres -v ON_ERROR_STOP=1 -q -o /dev/null "$@"; }
psql <<'SQL'
set session_replication_role = replica;
truncate public.app_config, public.audit_log, public.booking_events, public.bookings,
  public.date_overrides, public.hall_blocks, public.hall_photos, public.halls, public.notifications,
  public.payment_disputes, public.payments, public.profiles, public.push_tokens, public.rate_limits,
  public.refunds, public.review_reports, public.review_versions, public.reviews, public.slot_rules,
  auth.users, auth.identities, auth.sessions, auth.refresh_tokens, auth.mfa_factors cascade;
SQL
psql < supabase/seed.sql
echo "e2e: database reset to seed"
