#!/bin/bash
# One command to run the #10 board on a Mac (Apple Silicon or Intel). Needs Node 18+ (brew install node). Fully offline.
cd "$(dirname "$0")"
if ! command -v node >/dev/null; then echo "请先安装 Node 18+：brew install node  （或从 nodejs.org 下载安装包）"; exit 1; fi
V=$(node -p 'process.versions.node.split(".")[0]'); if [ "$V" -lt 18 ]; then echo "Node 版本过低（$V），需要 18+"; exit 1; fi
PORT=${PORT:-5744}
echo "统一预警看板启动中： http://localhost:$PORT   （Ctrl+C 停止；删除 data/ 目录可重置为演示数据）"
( sleep 1.5; open "http://localhost:$PORT" 2>/dev/null ) &
exec env PORT=$PORT node server.mjs
