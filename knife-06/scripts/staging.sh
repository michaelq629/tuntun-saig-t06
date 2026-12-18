#!/usr/bin/env bash
# 预发布：直接从工作目录启动 :5759（开发与测试用）。空闲时请停掉：systemctl --user stop t01-knife-staging
set -e; cd "$(dirname "$0")/.."
systemctl --user stop t01-knife-staging 2>/dev/null || true; systemctl --user reset-failed t01-knife-staging 2>/dev/null || true
systemd-run --user --unit=t01-knife-staging --property=Restart=always --property=Nice=19 --property=MemoryMax=2G --working-directory="$PWD" --setenv=PORT=5759 --setenv=ORT_THREADS="${ORT_THREADS:-2}" --setenv=DATA_DIR="$PWD/data-staging" --setenv=WARM="${WARM:-1}" --setenv=BOARD_URL="${BOARD_URL-}" "$(command -v node)" "$PWD/server.mjs"
for i in $(seq 1 30); do curl -sf localhost:5759/api/health >/dev/null && break; sleep 1; done; curl -s localhost:5759/api/health; echo
