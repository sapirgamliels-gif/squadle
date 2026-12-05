#!/usr/bin/env bash
# Runs the rules and RLS tests on a plain local PostgreSQL (no Supabase needed):
# a fresh database, a stand-in for Supabase's auth/storage schemas, every migration,
# then schema_test.sql. Prints nothing but "All tests passed" when everything holds.
#   usage: supabase/tests/run.sh [database name, default squadle_test]
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${1:-squadle_test}"
OUT="$(mktemp)"
trap 'rm -f "$OUT"' EXIT

dropdb --if-exists "$DB" >/dev/null 2>&1 || true
createdb "$DB"
for f in supabase/tests/00_supabase_stub.sql supabase/migrations/*.sql; do
  psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" >/dev/null || { echo "Migration failed: $f"; exit 1; }
done
psql -d "$DB" -f supabase/tests/schema_test.sql >"$OUT" 2>&1

# Each "EXPECT ERR" block must raise an error; nothing else may
problems="$(awk 'function close_blk(){ if (want && !got) print "Missing error: " lbl; want=0; got=0 }
  /^EXPECT ERR/ { close_blk(); want=1; lbl=$0; next }
  /^(=== |--- )/ { close_blk(); last=$0; next }
  /ERROR:/ { if (!want) print "Unexpected: " $0 "  (in: " last ")"; else got=1; next }
  END { close_blk() }' "$OUT")"
if [ -n "$problems" ]; then echo "$problems"; exit 1; fi
echo "All tests passed"
