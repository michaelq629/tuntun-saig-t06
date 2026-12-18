#!/usr/bin/env bash
# (Re)start the staging server (:5752) straight from this worktree for development and tests.
set -e; cd "$(dirname "$0")/.."
systemctl --user stop t01-traffic-staging 2>/dev/null || true; systemctl --user reset-failed t01-traffic-staging 2>/dev/null || true
systemd-run --user --unit=t01-traffic-staging --property=Restart=always --property=Nice=10 --working-directory="$PWD" --setenv=PORT=5752 --setenv=DATA_DIR="$PWD/data-staging" --setenv=BOARD_URL="${BOARD_URL-}" "$(command -v node)" "$PWD/server.mjs"
for i in $(seq 1 20); do curl -sf localhost:5752/api/health >/dev/null && break; sleep 1; done; curl -s localhost:5752/api/health; echo
