#!/usr/bin/env bash
# 把一个【已测试】的提交发布到线上演示 :5748。用法：scripts/promote.sh <commit>
# 线上从冻结的拷贝目录运行，改工作区不会影响线上。
set -euo pipefail
SHA=${1:?commit}; LIVE=${LIVE_DIR:-$HOME/tuntun-public/fall-live}
cd "$(dirname "$0")/../.."
TMP=$(mktemp -d); git archive "$SHA" fall-03 | tar -x -C "$TMP"
mkdir -p "$LIVE"; rsync -a --delete --exclude data --exclude node_modules --exclude models --exclude samples --exclude public/dl "$TMP/fall-03/" "$LIVE/"
# 模型和示例图片是构建产物（不进 git）：从本工作区拷贝；node_modules 解引用拷贝
rsync -aL --delete fall-03/node_modules/ "$LIVE/node_modules/"
for d in models samples; do rsync -a --delete "fall-03/$d/" "$LIVE/$d/"; done
mkdir -p "$LIVE/eval"; [ -f fall-03/eval/dets.json ] && cp fall-03/eval/dets.json "$LIVE/eval/dets.json"
rm -rf "$TMP"; git rev-parse --short "$SHA" > "$LIVE/VERSION"
# Mac 更新包：在放 fall-live 的上一级目录 tar -xzf 即可；含示例结果缓存，Mac 上首开即快
mkdir -p "$LIVE/public/dl" "$LIVE/data"
P=$(basename "$LIVE")
tar -C "$(dirname "$LIVE")" -czf "$LIVE/public/dl/fall03-update.tgz.tmp" --exclude "$P/node_modules" --exclude "$P/shots" --exclude "$P/tests" --exclude "$P/models" --exclude "$P/public/dl" --exclude "$P/data" "$P"
mv "$LIVE/public/dl/fall03-update.tgz.tmp" "$LIVE/public/dl/fall03-update.tgz"
tar -C "$(dirname "$LIVE")" -czf "$LIVE/public/dl/fall03-full.tgz.tmp" --exclude "$P/node_modules" --exclude "$P/shots" --exclude "$P/tests" --exclude "$P/public/dl" --exclude "$P/data" "$P"
mv "$LIVE/public/dl/fall03-full.tgz.tmp" "$LIVE/public/dl/fall03-full.tgz"; ls -la "$LIVE/public/dl/"
systemctl --user stop t01-fall 2>/dev/null || true; systemctl --user reset-failed t01-fall 2>/dev/null || true
systemd-run --user --unit=t01-fall --property=Restart=always --property=RestartSec=2 --property=Nice=5 --working-directory="$LIVE" --setenv=PORT=5748 --setenv=ORT_THREADS=4 "$(command -v node)" "$LIVE/server.mjs"
for i in $(seq 1 20); do curl -sf localhost:5748/api/health >/dev/null && break; sleep 1; done
curl -s localhost:5748/api/health; echo; echo "live = $SHA"
