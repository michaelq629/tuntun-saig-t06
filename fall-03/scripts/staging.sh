#!/usr/bin/env bash
# 从本工作区（重）启动预发布服务 :5758，用于开发和测试。闲置时：systemctl --user stop t01-fall-staging
set -e; cd "$(dirname "$0")/.."
systemctl --user stop t01-fall-staging 2>/dev/null || true; systemctl --user reset-failed t01-fall-staging 2>/dev/null || true
systemd-run --user --unit=t01-fall-staging --property=Restart=always --property=Nice=15 --working-directory="$PWD" --setenv=PORT=5758 --setenv=ORT_THREADS=2 --setenv=DATA_DIR="$PWD/data-staging" --setenv=BOARD_URL="${BOARD_URL-}" "$(command -v node)" "$PWD/server.mjs"
for i in $(seq 1 20); do curl -sf localhost:5758/api/health >/dev/null && break; sleep 1; done; curl -s localhost:5758/api/health; echo
