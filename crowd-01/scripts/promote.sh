#!/usr/bin/env bash
# Promote a TESTED commit to the live demo (:5741). Usage: scripts/promote.sh <commit>
# Production runs from a frozen copy, so editing the worktree never changes the live site.
set -euo pipefail
SHA=${1:?commit}; LIVE=${LIVE_DIR:-$HOME/tuntun-public/crowd-live}
cd "$(dirname "$0")/../.."
TMP=$(mktemp -d); git archive "$SHA" crowd-01 | tar -x -C "$TMP"
mkdir -p "$LIVE"; rsync -a --delete --exclude data --exclude node_modules --exclude models --exclude samples --exclude public/dl "$TMP/crowd-01/" "$LIVE/"
# models and demo images are release assets (not in git): copy them from this checkout
for d in node_modules models samples; do rsync -a --delete "crowd-01/$d/" "$LIVE/$d/"; done
rm -rf "$TMP"; echo "$SHA" > "$LIVE/VERSION"
# code-only update for the Mac (tar -xzf over ~/saig-t01); WITH_SAMPLES=1 also ships samples/
mkdir -p "$LIVE/public/dl"; EXTRA=(); [ "${WITH_SAMPLES:-0}" = 1 ] || EXTRA=(--exclude crowd-live/samples)
tar -C "$(dirname "$LIVE")" -czf "$LIVE/public/dl/crowd01-update.tgz.tmp" --exclude crowd-live/node_modules --exclude crowd-live/models --exclude crowd-live/shots --exclude crowd-live/tests --exclude crowd-live/data --exclude crowd-live/public/dl "${EXTRA[@]}" "$(basename "$LIVE")"
mv "$LIVE/public/dl/crowd01-update.tgz.tmp" "$LIVE/public/dl/crowd01-update.tgz"; ls -la "$LIVE/public/dl/"
systemctl --user stop t01-crowd 2>/dev/null || true; systemctl --user reset-failed t01-crowd 2>/dev/null || true
systemd-run --user --unit=t01-crowd --property=Restart=always --property=RestartSec=2 --working-directory="$LIVE" --setenv=PORT=5741 "$(command -v node)" "$LIVE/server.mjs"
for i in $(seq 1 20); do curl -sf localhost:5741/api/health >/dev/null && break; sleep 1; done
curl -s localhost:5741/api/health; echo; echo "live = $SHA"
