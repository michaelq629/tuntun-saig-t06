#!/bin/bash
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
DATA="$ROOT/data"
KIT="$ROOT/app/deploy/public"
mkdir -p "$DATA" "$ROOT/logs"
chmod 700 "$DATA"
python3 "$KIT/egress.py" "$DATA/egress.sock" "$ROOT/logs/egress.log" &
python3 "$KIT/relay.py" 127.0.0.1 8793 "$DATA/app.sock" &
(
  while true; do
    if tok="$(sh "$ROOT/token-cmd" 2>>"$ROOT/logs/token.log" | tail -1)" && [ -n "$tok" ]; then
      umask 077
      printf '%s' "$tok" > "$DATA/xai-token.new" && mv "$DATA/xai-token.new" "$DATA/xai-token"
    fi
    sleep 300
  done
) &
trap 'kill $(jobs -p) 2>/dev/null' EXIT
for i in $(seq 1 30); do [ -s "$DATA/xai-token" ] && break; sleep 2; done
if ! "$KIT/box.sh" python3 /app/deploy/public/selftest.py >> "$ROOT/logs/selftest.log" 2>&1; then
  echo "$(date -u +%FT%TZ) selftest failed, not starting" >> "$ROOT/logs/app.log"
  exit 1
fi
while true; do
  echo "$(date -u +%FT%TZ) start" >> "$ROOT/logs/app.log"
  "$KIT/box.sh" /opt/node/bin/node --import tsx server/index.ts >> "$ROOT/logs/app.log" 2>&1
  echo "$(date -u +%FT%TZ) exit $?" >> "$ROOT/logs/app.log"
  sleep 5
done
