#!/usr/bin/env bash
# Builds a fresh LOCAL demo database (default: squadle_demo) on the local PostgreSQL:
# the Supabase stand-in schemas, every migration, then the mock server's extras.
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${DEMO_DB:-squadle_demo}"
dropdb --if-exists "$DB" >/dev/null 2>&1 || true
createdb "$DB"
for f in supabase/tests/00_supabase_stub.sql demo/mock-supabase/extras-before.sql supabase/migrations/*.sql demo/mock-supabase/extras-after.sql; do
  psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" >/dev/null || { echo "Failed: $f"; exit 1; }
done
echo "Local database $DB is ready"
