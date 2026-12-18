#!/bin/bash
# Deploy a commit to the live site safely: build it in the release worktree, test it on a spare
# port, then restart the live app process and check it. If anything fails, go back to the
# previous commit. Usage: deploy/public/release.sh [commit]   (default: HEAD of the app checkout)
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
REL="$ROOT/release"
WANT="$(git -C "$ROOT/app" rev-parse "${1:-HEAD}")" || exit 1
PREV="$(git -C "$REL" rev-parse HEAD)"
PORT=8809
live_pid() { pgrep -f "^/opt/node/bin/node --import tsx server/index.ts"; }
build() {
  git -C "$REL" checkout -q --detach "$1" && (cd "$REL" && npx vite build web >/dev/null 2>&1)
}
smoke() {
  local base="$1" ok=0
  for p in /api/health /bagong.html /frontdesk.html /bagong-rules.html /; do
    [ "$(curl -s -o /dev/null -m 10 -w '%{http_code}' "$base$p")" = 200 ] || { echo "  $p failed"; ok=1; }
  done
  curl -s -m 60 "$base/api/chat" -H 'content-type: application/json' -d '{"q":"my passport is E12345678","lang":"auto","mode":"bagong"}' | grep -q '"tier":"guard"' || { echo "  guard check failed"; ok=1; }
  return $ok
}
restart_live() {
  local old; old="$(live_pid)"
  [ -n "$old" ] && kill "$old"
  for _ in $(seq 1 40); do
    sleep 1
    local now; now="$(live_pid)"
    [ -n "$now" ] && [ "$now" != "$old" ] && curl -sf -m 3 http://127.0.0.1:8793/api/health >/dev/null && return 0
  done
  return 1
}
echo "release: $PREV -> $WANT"
build "$WANT" || { echo "build failed, live site untouched"; build "$PREV"; exit 1; }
(cd "$REL" && XAI_TOKEN_CMD="sh $ROOT/token-cmd" FRONTDESK_KEY_FILE="$ROOT/data/frontdesk-key" TUNTUN_DB=/tmp/release-smoke.db PORT=$PORT node --import tsx server/index.ts >/tmp/release-smoke.log 2>&1 &)
sleep 6
if ! smoke "http://127.0.0.1:$PORT"; then
  echo "smoke test failed on port $PORT, live site untouched"; pkill -f "PORT=$PORT" ; kill "$(ss -ltnp | grep ":$PORT " | grep -o 'pid=[0-9]*' | cut -d= -f2)" 2>/dev/null
  build "$PREV"; exit 1
fi
kill "$(ss -ltnp | grep ":$PORT " | grep -o 'pid=[0-9]*' | cut -d= -f2)" 2>/dev/null
if restart_live && smoke "http://127.0.0.1:8793"; then
  echo "live now on $(git -C "$REL" log --oneline -1)"
  exit 0
fi
echo "live check failed, rolling back to $PREV"
build "$PREV" && restart_live && echo "rolled back, live on $(git -C "$REL" log --oneline -1)"
exit 1
