#!/bin/bash
# Deploy a commit to the live site safely: build it in the release worktree, test it in the sandbox on a private
# socket, then restart the live app process and check it. If anything fails, go back to the
# previous commit. The test copy runs sandboxed on a unix socket. Usage: deploy/public/release.sh [commit]   (default: HEAD of the app checkout)
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
REL="$ROOT/release"
WANT="$(git -C "$ROOT/app" rev-parse "${1:-HEAD}")" || exit 1
PREV="$(git -C "$REL" rev-parse HEAD)"
live_pid() { pgrep -f "^/opt/node/bin/node --import tsx server/index.ts"; }
build() {
  git -C "$REL" checkout -q --detach "$1" && (cd "$REL" && npx vite build web >/dev/null 2>&1)
}
smoke() {
  local base="$1" ok=0
  for p in /api/health /bagong.html /frontdesk.html /bagong-rules.html /; do
    [ "$(curl ${CURL_EXTRA:-} -s -o /dev/null -m 10 -w '%{http_code}' "$base$p")" = 200 ] || { echo "  $p failed"; ok=1; }
  done
  curl ${CURL_EXTRA:-} -s -m 60 "$base/api/chat" -H 'content-type: application/json' -d '{"q":"my passport is E12345678","lang":"auto","mode":"bagong"}' | grep -q '"tier":"guard"' || { echo "  guard check failed"; ok=1; }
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
# Smoke test the new build inside the same sandbox as the live site, on a private unix socket,
# with a scratch data dir: no network port, no access to the token command or the live database.
SMOKE="$ROOT/smoke-data"
rm -rf "$SMOKE" && mkdir -m 700 "$SMOKE"
BOX_APP="$REL" BOX_DATA="$SMOKE" "$ROOT/app/deploy/public/box.sh" /opt/node/bin/node --import tsx server/index.ts >"$SMOKE/log" 2>&1 &
BOXPID=$!
for _ in $(seq 1 30); do [ -S "$SMOKE/app.sock" ] && break; sleep 0.5; done
SMOKE_CURL="--unix-socket $SMOKE/app.sock"
if ! CURL_EXTRA="$SMOKE_CURL" smoke "http://smoke"; then
  echo "smoke test failed, live site untouched"; tail -5 "$SMOKE/log"
  kill "$BOXPID" 2>/dev/null; build "$PREV"; exit 1
fi
kill "$BOXPID" 2>/dev/null
if restart_live && smoke "http://127.0.0.1:8793"; then
  echo "live now on $(git -C "$REL" log --oneline -1)"
  exit 0
fi
echo "live check failed, rolling back to $PREV"
build "$PREV" && restart_live && echo "rolled back, live on $(git -C "$REL" log --oneline -1)"
exit 1
