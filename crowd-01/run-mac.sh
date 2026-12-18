#!/bin/bash
# One command on a Mac: ./run-mac.sh  → starts the offline service and opens http://localhost:5741
cd "$(dirname "$0")" || exit 1
# Copied/AirDropped files are quarantined by macOS, which blocks the ONNX Runtime library; this is our own package.
xattr -dr com.apple.quarantine . 2>/dev/null
NODE=node; [ -x ./runtime/node ] && NODE=./runtime/node
if ! command -v "$NODE" >/dev/null 2>&1; then echo "需要 Node.js 18+ / Node.js 18+ needed:  brew install node"; exit 1; fi
MAJOR=$("$NODE" -p 'process.versions.node.split(".")[0]')
if [ "$MAJOR" -lt 18 ]; then echo "Node.js 版本太旧（$MAJOR）/ too old:  brew upgrade node"; exit 1; fi
[ -d node_modules/onnxruntime-node ] || { echo "缺少 node_modules / missing node_modules:  npm install --omit=dev"; exit 1; }
export PORT=${PORT:-5741}
( for i in $(seq 1 30); do curl -sf "http://localhost:$PORT/api/health" >/dev/null 2>&1 && { open "http://localhost:$PORT"; break; }; sleep 1; done ) &
exec "$NODE" server.mjs
