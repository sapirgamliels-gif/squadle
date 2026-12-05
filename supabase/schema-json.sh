#!/usr/bin/env bash
# Writes docs/schema.json from the migrations: builds a fresh database on a local
# PostgreSQL (like supabase/tests/run.sh) and reads the schema from its catalog.
# Run after every migration.   usage: supabase/schema-json.sh [database name]
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${1:-squadle_schema}"
dropdb --if-exists "$DB" >/dev/null 2>&1 || true
createdb "$DB"
for f in supabase/tests/00_supabase_stub.sql supabase/migrations/*.sql; do
  psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" >/dev/null || { echo "Migration failed: $f"; exit 1; }
done
psql -d "$DB" -tA -f supabase/schema-json.sql > docs/schema.json
dropdb "$DB"
echo "Wrote docs/schema.json"
