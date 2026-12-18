#!/usr/bin/env bash
# (Re)start the #07 staging server (:5757) straight from this worktree, for development and tests.
set -e; cd "$(dirname "$0")/.."
systemctl --user stop t01-track-staging 2>/dev/null || true; systemctl --user reset-failed t01-track-staging 2>/dev/null || true
git rev-parse --short HEAD > VERSION
systemd-run --user --unit=t01-track-staging --property=Restart=always --property=Nice=10 --working-directory="$PWD" --setenv=PORT=5757 --setenv=ORT_THREADS=2 "$(command -v node)" "$PWD/server.mjs"
for i in $(seq 1 90); do curl -sf localhost:5757/api/health >/dev/null && break; sleep 1; done; curl -s localhost:5757/api/health; echo
