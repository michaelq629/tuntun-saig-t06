#!/bin/bash
# One command to run #09 on a Mac (Apple Silicon or Intel). Needs Node 18+ (brew install node). Fully offline.
cd "$(dirname "$0")"
if ! command -v node >/dev/null; then echo "请先安装 Node 18+：brew install node （或从 nodejs.org 下载安装包）"; exit 1; fi
V=$(node -p 'process.versions.node.split(".")[0]'); if [ "$V" -lt 18 ]; then echo "Node 版本过低（$V），需要 18+"; exit 1; fi
if [ ! -s models/clip-vision.onnx ]; then echo "缺少模型文件（models/）。请使用完整离线包，或先运行 scripts/fetch-models.sh"; exit 1; fi
xattr -dr com.apple.quarantine node_modules 2>/dev/null || true # downloaded archives: let macOS load the ONNX Runtime library
PORT=${PORT:-5743}
echo "一句话查抓拍图片 启动中（加载模型约 5 秒）： http://localhost:$PORT   （Ctrl+C 停止；删除 data/ 目录可清空上传的图片）"
( for i in $(seq 1 60); do curl -sf "localhost:$PORT/api/health" >/dev/null && { open "http://localhost:$PORT"; break; }; sleep 1; done ) &
exec env PORT=$PORT node server.mjs
