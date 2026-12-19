#!/usr/bin/env bash
set -u
cd "$(dirname "$0")/../.."
PORT=${TEST_PORT:-5899}
DATA=$(mktemp -d)
PORT=$PORT DATA_DIR="$DATA" BOARD_URL= node server.mjs > "$DATA/server.log" 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null; rm -rf "$DATA"' EXIT
for i in $(seq 1 60); do curl -sf "localhost:$PORT/api/health" | grep -q '"ok":true' && break; sleep 1; done
node tests/ui/ui.mjs "http://localhost:$PORT"
