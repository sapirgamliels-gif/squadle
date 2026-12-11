#!/usr/bin/env bash
# Records the Squadle demo end to end, LOCAL ONLY: nothing here talks to the real Supabase project.
#   1. a fresh local database (squadle_demo) on the local PostgreSQL, with every migration
#   2. the local Supabase stand-in (demo/mock-supabase/server.mjs) on http://localhost:54321
#   3. seed data (demo/seed.mjs)
#   4. a production build of the app pointed at the mock (into .next-demo/), served on :3000
#   5. the two-phone recording (demo/record.mjs) and the videos (demo/compose.mjs) → demo/videos/
# Needs: Node 20+, PostgreSQL 14+ running locally (psql/createdb work for your user), ffmpeg,
# and Playwright with Chromium (npm i -g playwright && npx playwright install chromium).
#   usage: demo/run.sh            (SKIP_BUILD=1 reuses the last demo build)
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
LOGS="$ROOT/demo/out/logs"
mkdir -p "$LOGS"

pids=()
cleanup() { for p in "${pids[@]}"; do kill "$p" 2>/dev/null || true; done; }
trap cleanup EXIT

wait_for() { # url, name
  for _ in $(seq 1 120); do curl -s -o /dev/null "$1" && return 0; sleep 0.5; done
  echo "$2 didn't start (see $LOGS)"; exit 1
}
for port in 54321 3000; do
  if curl -s -o /dev/null "http://localhost:$port"; then echo "Port $port is busy: stop what runs there first"; exit 1; fi
done

[ -d node_modules ] || npm ci --no-audit --no-fund
[ -d demo/node_modules ] || (cd demo && npm install --no-audit --no-fund)

echo "1/5 local database"
demo/mock-supabase/setup-db.sh
rm -rf demo/.storage

echo "2/5 local Supabase mock"
node demo/mock-supabase/server.mjs >"$LOGS/mock.log" 2>&1 &
pids+=($!)
wait_for "http://localhost:54321/auth/v1/health" "The mock"

echo "3/5 seed data"
node demo/seed.mjs

echo "4/5 the app (production build against the mock)"
# Exported variables win over any .env.local, so the app can only reach the mock
eval "$(node demo/env.mjs)"
export NEXT_DIST_DIR=.next-demo NEXT_TELEMETRY_DISABLED=1
if [ -z "${SKIP_BUILD:-}" ] || [ ! -d .next-demo ]; then npx next build >"$LOGS/build.log" 2>&1 || { tail -30 "$LOGS/build.log"; exit 1; }; fi
npx next start -p 3000 >"$LOGS/next.log" 2>&1 &
pids+=($!)
wait_for "http://localhost:3000/login" "The app"

echo "5/5 recording"
NODE_PATH="${NODE_PATH:-$(npm root -g)}" node demo/record.mjs
NODE_PATH="${NODE_PATH:-$(npm root -g)}" node demo/compose.mjs
echo "Done: demo/videos/"
