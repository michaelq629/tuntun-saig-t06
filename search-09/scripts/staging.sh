#!/usr/bin/env bash
# (Re)start the staging server (:5753) straight from this worktree, for development and tests.
set -e; cd "$(dirname "$0")/.."
systemctl --user stop t01-search-staging 2>/dev/null || true; systemctl --user reset-failed t01-search-staging 2>/dev/null || true
git rev-parse --short HEAD > VERSION
systemd-run --user --unit=t01-search-staging --property=Restart=always --property=Nice=10 --working-directory="$PWD" --setenv=PORT=5753 --setenv=DATA_DIR="$PWD/data-staging" --setenv=BOARD_URL="${BOARD_URL-http://localhost:5744}" "$(command -v node)" "$PWD/server.mjs"
for i in $(seq 1 40); do curl -sf localhost:5753/api/health >/dev/null && break; sleep 1; done; curl -s localhost:5753/api/health; echo
