#!/usr/bin/env bash
# 把一个【已测试】的提交发布到线上演示（:5749，https://knife-t01.besafr.app）。Usage: scripts/promote.sh <commit>
# 线上从冻结的副本目录运行，改工作目录不会影响线上。
set -euo pipefail
SHA=${1:?commit}; LIVE=${LIVE_DIR:-$HOME/tuntun-public/knife-live}
cd "$(dirname "$0")/../.."
TMP=$(mktemp -d); git archive "$SHA" knife-06 | tar -x -C "$TMP"
mkdir -p "$LIVE"; rsync -a --delete --exclude data --exclude node_modules --exclude models --exclude samples --exclude public/dl "$TMP/knife-06/" "$LIVE/"
# 模型和样例图是构建产物（不在 git 里）：从本工作目录复制（硬链接，省磁盘）
for d in node_modules samples; do rsync -a --delete "knife-06/$d/" "$LIVE/$d/"; done
mkdir -p "$LIVE/models"; for f in yolox_s.onnx clip-vision.int8.onnx; do ln -f "knife-06/models/$f" "$LIVE/models/$f" 2>/dev/null || cp "knife-06/models/$f" "$LIVE/models/"; done
rm -rf "$TMP"; git rev-parse --short "$SHA" > "$LIVE/VERSION"
# Mac 包：完整包（含模型）和更新包（不含模型），都带样例结果缓存，Mac 启动即热
mkdir -p "$LIVE/public/dl" "$LIVE/data"
P=$(basename "$LIVE")
EX=(--exclude "$P/node_modules" --exclude "$P/shots" --exclude "$P/tests" --exclude "$P/public/dl" --exclude "$P/data/alerts.jsonl" --exclude "$P/data/snaps")
tar -C "$(dirname "$LIVE")" -czf "$LIVE/public/dl/knife06-update.tgz.tmp" "${EX[@]}" --exclude "$P/models" "$P"; mv "$LIVE/public/dl/knife06-update.tgz.tmp" "$LIVE/public/dl/knife06-update.tgz"
tar -C "$(dirname "$LIVE")" -czf "$LIVE/public/dl/knife06-full.tgz.tmp" "${EX[@]}" "$P"; mv "$LIVE/public/dl/knife06-full.tgz.tmp" "$LIVE/public/dl/knife06-full.tgz"; ls -la "$LIVE/public/dl/"
systemctl --user stop t01-knife 2>/dev/null || true; systemctl --user reset-failed t01-knife 2>/dev/null || true
systemd-run --user --unit=t01-knife --property=Restart=always --property=RestartSec=2 --property=Nice=10 --property=MemoryMax=2G --working-directory="$LIVE" --setenv=PORT=5749 --setenv=ORT_THREADS=4 "$(command -v node)" "$LIVE/server.mjs"
for i in $(seq 1 30); do curl -sf localhost:5749/api/health >/dev/null && break; sleep 1; done
curl -s localhost:5749/api/health; echo; echo "live = $SHA"
