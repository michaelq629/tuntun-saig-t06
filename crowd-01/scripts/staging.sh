#!/usr/bin/env bash
# (Re)start the staging server (:5751) straight from this worktree for development and tests.
set -e; cd "$(dirname "$0")/.."
systemctl --user stop t01-crowd-staging 2>/dev/null || true; systemctl --user reset-failed t01-crowd-staging 2>/dev/null || true
systemd-run --user --unit=t01-crowd-staging --property=Restart=always --working-directory="$PWD" --setenv=PORT=5751 --setenv=DATA_DIR="$PWD/data-staging" --setenv=BOARD_URL="${BOARD_URL-}" "$(command -v node)" "$PWD/server.mjs"
for i in $(seq 1 20); do curl -sf localhost:5751/api/health >/dev/null && break; sleep 1; done; curl -s localhost:5751/api/health; echo
