#!/usr/bin/env bash
# Runs setup.sql twice in a throwaway Postgres that imitates Supabase's roles
# and default grants, then checks who can read and change what.
# Usage: PGBIN=/usr/lib/postgresql/16/bin supabase/tests/run.sh  (not as root)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bin="${PGBIN:-/usr/lib/postgresql/16/bin}"
dir="$(mktemp -d)"
trap '"$bin/pg_ctl" -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
"$bin/initdb" -D "$dir/data" -U postgres -A trust >/dev/null
"$bin/pg_ctl" -D "$dir/data" -o "-k $dir -c listen_addresses=''" -l "$dir/log" -w start >/dev/null
run() { "$bin/psql" -h "$dir" -U postgres -v ON_ERROR_STOP=1 -q -f "$1"; }
run "$here/supabase-stub.sql"
run "$here/../setup.sql"
run "$here/../setup.sql"
run "$here/access.test.sql"
