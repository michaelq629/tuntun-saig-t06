#!/bin/bash
cd "$(dirname "$0")" || exit 1
xattr -dr com.apple.quarantine . 2>/dev/null
NODE=node; [ -x ./runtime/node ] && NODE=./runtime/node
if ! command -v "$NODE" >/dev/null 2>&1; then echo "需要 Node.js 18+ / Node.js 18+ needed:  brew install node"; exit 1; fi
MAJOR=$("$NODE" -p 'process.versions.node.split(".")[0]')
if [ "$MAJOR" -lt 18 ]; then echo "Node.js 版本太旧（$MAJOR）/ too old:  brew upgrade node"; exit 1; fi
[ -d node_modules/onnxruntime-node ] || { echo "缺少 node_modules，正在安装 / installing dependencies…"; npm install --omit=dev || exit 1; }
[ -f models/clip-vision.onnx ] && export VIS_MODEL=clip-vision.onnx
[ -f models/yolox_tiny.onnx ] && { [ -f models/clip-vision.onnx ] || [ -f models/clip-vision.int8.onnx ]; } || { echo "缺少模型 / models missing: 请下载完整包 fight04-full.tgz / download the full package"; exit 1; }
export PORT=${PORT:-5746}
( for i in $(seq 1 40); do curl -sf "http://localhost:$PORT/api/health" >/dev/null 2>&1 && { open "http://localhost:$PORT"; break; }; sleep 1; done ) &
exec "$NODE" server.mjs
