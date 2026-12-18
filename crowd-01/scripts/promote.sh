#!/usr/bin/env bash
# Promote a TESTED commit to the live demo (:5741). Usage: scripts/promote.sh <commit>
# Production runs from a frozen copy, so editing the worktree never changes the live site.
set -euo pipefail
SHA=${1:?commit}; LIVE=${LIVE_DIR:-$HOME/tuntun-public/crowd-live}
cd "$(dirname "$0")/../.."
TMP=$(mktemp -d); git archive "$SHA" crowd-01 | tar -x -C "$TMP"
mkdir -p "$LIVE"; rsync -a --delete --exclude data --exclude node_modules "$TMP/crowd-01/" "$LIVE/"
rsync -a --delete crowd-01/node_modules/ "$LIVE/node_modules/"; rm -rf "$TMP"; echo "$SHA" > "$LIVE/VERSION"
systemctl --user stop t01-crowd 2>/dev/null || true; systemctl --user reset-failed t01-crowd 2>/dev/null || true
systemd-run --user --unit=t01-crowd --property=Restart=always --property=RestartSec=2 --working-directory="$LIVE" --setenv=PORT=5741 "$(command -v node)" "$LIVE/server.mjs"
for i in $(seq 1 20); do curl -sf localhost:5741/api/health >/dev/null && break; sleep 1; done
curl -s localhost:5741/api/health; echo; echo "live = $SHA"
