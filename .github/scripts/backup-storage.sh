#!/usr/bin/env bash
# Downloads every object of the given Storage buckets via the Storage API (service role) into
# <dest>/<bucket>/<path>. Fails on any HTTP error, so a partial copy never looks complete.
# Usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... backup-storage.sh <dest> <bucket>...
set -euo pipefail
: "${SUPABASE_URL:?}" "${SUPABASE_SERVICE_ROLE_KEY:?}"
dest=$1; shift
count=0

# The key goes through a curl config on a pipe, not argv, so it never shows in a process list.
api() {
  curl -fsS --retry 3 --config <(printf 'header = "Authorization: Bearer %s"\nheader = "apikey: %s"\n' \
    "$SUPABASE_SERVICE_ROLE_KEY" "$SUPABASE_SERVICE_ROLE_KEY") "$@"
}

# Walks one bucket prefix (folders have a null id), 1000 entries per page.
walk() {
  local bucket=$1 prefix=$2 offset=0 page n
  while :; do
    page=$(api -X POST -H 'content-type: application/json' \
      -d "$(jq -nc --arg p "$prefix" --argjson o "$offset" '{prefix:$p,limit:1000,offset:$o}')" \
      "$SUPABASE_URL/storage/v1/object/list/$bucket")
    n=$(jq length <<<"$page")
    while IFS=$'\t' read -r name is_folder; do
      if [ "$is_folder" = true ]; then
        walk "$bucket" "$prefix$name/"
      else
        local path="$prefix$name" enc
        enc=$(jq -rn --arg p "$path" '$p | split("/") | map(@uri) | join("/")')
        mkdir -p "$dest/$bucket/$(dirname "$path")"
        api -o "$dest/$bucket/$path" "$SUPABASE_URL/storage/v1/object/$bucket/$enc"
        count=$((count + 1))
      fi
    done < <(jq -r '.[] | [.name, (.id == null)] | @tsv' <<<"$page")
    [ "$n" -lt 1000 ] && break
    offset=$((offset + 1000))
  done
}

for bucket in "$@"; do
  mkdir -p "$dest/$bucket"
  walk "$bucket" ""
done
echo "downloaded $count objects from: $*"
