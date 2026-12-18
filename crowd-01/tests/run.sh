#!/usr/bin/env bash
# One command: start a throw-away server on a test port, run every browser test against it, stop it.
# Needs models/ and samples/ (scripts/build/export-models.sh, or copy them) and a Chromium (CHROME_PATH if not found).
set -u
cd "$(dirname "$0")/.."
PORT=${TEST_PORT:-5799}; DATA=$(mktemp -d)
PORT=$PORT DATA_DIR="$DATA" BOARD_URL= node server.mjs > "$DATA/server.log" 2>&1 & PID=$!
trap 'kill $PID 2>/dev/null; rm -rf "$DATA"' EXIT
for i in $(seq 1 60); do curl -sf "localhost:$PORT/api/health" >/dev/null && break; sleep 1; done
fail=0
for t in ui01 ui05 gate lang slow3g; do echo "== tests/$t.mjs"; node "tests/$t.mjs" "http://localhost:$PORT" | tail -4 || fail=1; done
exit $fail
