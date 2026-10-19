#!/usr/bin/env bash
# Run Maestro flows against the emulator + local Supabase + Metro (see README "Run E2E locally").
#   e2e/run.sh              all flows
#   e2e/run.sh cancel       one flow (e2e/maestro/cancel.yaml)
# Before each flow: DB reset, test screenshot in the gallery, optional e2e/setup/<flow>.sql.
set -euo pipefail
cd "$(dirname "$0")/.."
flows=("$@")
[ ${#flows[@]} -gt 0 ] || flows=($(cd e2e/maestro && ls *.yaml | grep -v '^config.yaml$' | sed 's/\.yaml$//'))
for f in "${flows[@]}"; do
  ./e2e/prepare.sh
  if [ -f "e2e/setup/$f.sql" ]; then
    docker exec -i -e PGOPTIONS='-c client_min_messages=warning' supabase_db_mantapa \
      psql -U postgres -v ON_ERROR_STOP=1 -q < "e2e/setup/$f.sql"
  fi
  echo "== $f"
  maestro test "e2e/maestro/$f.yaml"
done
./e2e/reset.sh # leave the DB at seed (undoes e.g. the 9.0.0 version gate)
