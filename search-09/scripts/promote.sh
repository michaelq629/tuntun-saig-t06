#!/usr/bin/env bash
# Promote a TESTED commit to the live demo (:5743, https://search-t01.besafr.app). Usage: scripts/promote.sh <commit>
# Production runs from a frozen copy, so editing the worktree never changes the live site.
set -euo pipefail
SHA=$(git rev-parse --short "${1:?commit}"); LIVE=${LIVE_DIR:-$HOME/tuntun-public/search-live}
cd "$(dirname "$0")/.."
TMP=$(mktemp -d); git archive "$SHA" . | tar -x -C "$TMP"
mkdir -p "$LIVE"
rsync -a --delete --exclude data --exclude node_modules --exclude models --exclude library/images "$TMP/" "$LIVE/"
rsync -a --delete node_modules/ "$LIVE/node_modules/"; rsync -a --delete models/ "$LIVE/models/" --exclude src
rsync -a --delete library/images/ "$LIVE/library/images/"; cp library/index.json library/vectors.bin library/cameras.json "$LIVE/library/"
rm -rf "$TMP"; echo "$SHA" > "$LIVE/VERSION"
systemctl --user stop t01-search 2>/dev/null || true; systemctl --user reset-failed t01-search 2>/dev/null || true
systemd-run --user --unit=t01-search --property=Restart=always --property=Nice=10 --property=RestartSec=2 --working-directory="$LIVE" --setenv=PORT=5743 --setenv=BOARD_URL=http://localhost:5744 "$(command -v node)" "$LIVE/server.mjs"
for i in $(seq 1 40); do curl -sf localhost:5743/api/health >/dev/null && break; sleep 1; done
curl -s localhost:5743/api/health; echo; echo "live = $SHA"
