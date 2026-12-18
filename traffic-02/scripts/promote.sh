#!/usr/bin/env bash
# Promote a TESTED commit to the live demo (:5742). Usage: scripts/promote.sh <commit>
# Production runs from a frozen copy, so editing the worktree never changes the live site.
set -euo pipefail
SHA=${1:?commit}; LIVE=${LIVE_DIR:-$HOME/tuntun-public/traffic-live}
cd "$(dirname "$0")/../.."
TMP=$(mktemp -d); git archive "$SHA" traffic-02 | tar -x -C "$TMP"
mkdir -p "$LIVE"; rsync -a --delete --exclude data --exclude node_modules --exclude models --exclude samples --exclude public/dl "$TMP/traffic-02/" "$LIVE/"
# model weights and demo images are build assets (not in git): copy them from this checkout
for d in node_modules models samples; do rsync -a --delete "traffic-02/$d/" "$LIVE/$d/"; done
rm -rf "$TMP"; git rev-parse --short "$SHA" > "$LIVE/VERSION"
# Mac update (tar -xzf over the folder that holds traffic-live): code + samples + the sample-result cache, so the Mac starts warm
mkdir -p "$LIVE/public/dl" "$LIVE/data"
P=$(basename "$LIVE")
tar -C "$(dirname "$LIVE")" -czf "$LIVE/public/dl/traffic02-update.tgz.tmp" --exclude "$P/node_modules" --exclude "$P/shots" --exclude "$P/tests" --exclude "$P/models" --exclude "$P/public/dl" --exclude "$P/data/alerts.jsonl" --exclude "$P/data/snaps" --exclude "$P/data/zones.json" "$P"
mv "$LIVE/public/dl/traffic02-update.tgz.tmp" "$LIVE/public/dl/traffic02-update.tgz"
tar -C "$(dirname "$LIVE")" -czf "$LIVE/public/dl/traffic02-full.tgz.tmp" --exclude "$P/node_modules" --exclude "$P/shots" --exclude "$P/tests" --exclude "$P/public/dl" --exclude "$P/data/alerts.jsonl" --exclude "$P/data/snaps" --exclude "$P/data/zones.json" "$P"
mv "$LIVE/public/dl/traffic02-full.tgz.tmp" "$LIVE/public/dl/traffic02-full.tgz"; ls -la "$LIVE/public/dl/"
systemctl --user stop t01-traffic 2>/dev/null || true; systemctl --user reset-failed t01-traffic 2>/dev/null || true
systemd-run --user --unit=t01-traffic --property=Restart=always --property=RestartSec=2 --working-directory="$LIVE" --setenv=PORT=5742 "$(command -v node)" "$LIVE/server.mjs"
for i in $(seq 1 20); do curl -sf localhost:5742/api/health >/dev/null && break; sleep 1; done
curl -s localhost:5742/api/health; echo; echo "live = $SHA"
