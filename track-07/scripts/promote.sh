#!/usr/bin/env bash
# Promote a TESTED commit to the live demo (:5747, https://track-t01.besafr.app). Usage: scripts/promote.sh <commit>
# Production runs from a frozen copy, so editing the worktree never changes the live site.
set -euo pipefail
SHA=$(git rev-parse --short "${1:?commit}"); LIVE=${LIVE_DIR:-$HOME/tuntun-public/track-live}
cd "$(dirname "$0")/.."
TMP=$(mktemp -d); git archive "$SHA" . | tar -x -C "$TMP"
mkdir -p "$LIVE/library"
rsync -a --delete --exclude node_modules --exclude models --exclude library/images "$TMP/" "$LIVE/"
# runtime deps and models: shared, read-only, with the frozen #09 release (same versions)
ln -sfn "$(readlink -f node_modules)" "$LIVE/node_modules"; ln -sfn "$(readlink -f models)" "$LIVE/models"
rsync -a --delete library/images/ "$LIVE/library/images/"; cp library/index.json library/vectors.bin library/colours.bin library/layouts.bin library/cameras.json "$LIVE/library/"
rm -rf "$TMP"; echo "$SHA" > "$LIVE/VERSION"
systemctl --user stop t01-track 2>/dev/null || true; systemctl --user reset-failed t01-track 2>/dev/null || true
systemd-run --user --unit=t01-track --property=Restart=always --property=Nice=10 --property=RestartSec=2 --working-directory="$LIVE" --setenv=PORT=5747 --setenv=ORT_THREADS=2 "$(command -v node)" "$LIVE/server.mjs"
for i in $(seq 1 90); do curl -sf localhost:5747/api/health >/dev/null && break; sleep 1; done
curl -s localhost:5747/api/health; echo; echo "live = $SHA"
