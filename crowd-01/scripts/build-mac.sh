#!/usr/bin/env bash
# Build the self-contained, offline Mac (Apple Silicon) package: app + models + samples + Node.js + ONNX Runtime (darwin-arm64).
# Usage: scripts/build-mac.sh <node-darwin-arm64.tar.gz> [out-dir]
set -euo pipefail
NODE_TGZ=${1:?path to node-vXX-darwin-arm64.tar.gz from nodejs.org}
OUT=${2:-$HOME/tuntun-public/crowd-build/dist}
cd "$(dirname "$0")/.."
[ -f models/DM-Count_SHB.int8.onnx ] && [ -f samples/ds/index.json ] || { echo "models/ or samples/ missing: run scripts/fetch-assets.sh"; exit 1; }
PKG="$OUT/crowd-t01"; rm -rf "${PKG:?}"; mkdir -p "$PKG/node_modules" "$PKG/runtime"
cp -R server.mjs package.json lib public models samples "$PKG/"
mkdir -p "$PKG/scripts" && cp scripts/bench.mjs scripts/eval.mjs scripts/falsealarm.mjs "$PKG/scripts/"
git rev-parse --short HEAD > "$PKG/VERSION"
# runtime dependencies only, with just the macOS arm64 ONNX Runtime binaries
cp -R node_modules/jpeg-js node_modules/onnxruntime-common "$PKG/node_modules/"
mkdir -p "$PKG/node_modules/onnxruntime-node/bin/napi-v6/darwin"
cp -R node_modules/onnxruntime-node/package.json node_modules/onnxruntime-node/dist node_modules/onnxruntime-node/LICENSE* "$PKG/node_modules/onnxruntime-node/" 2>/dev/null || true
cp -R node_modules/onnxruntime-node/bin/napi-v6/darwin/arm64 "$PKG/node_modules/onnxruntime-node/bin/napi-v6/darwin/"
( cd "$PKG/node_modules/onnxruntime-node/bin/napi-v6/darwin/arm64" && rm -f libonnxruntime.1.dylib && ln -s libonnxruntime.1.*.*.dylib libonnxruntime.1.dylib )
# Node.js binary (so the Mac needs nothing installed)
tar -xzf "$NODE_TGZ" -C "$PKG/runtime" --strip-components=2 '*/bin/node'
cat > "$PKG/run-mac.sh" <<'RUN'
#!/bin/bash
# One command: start the offline crowd service and open it in the browser.
cd "$(dirname "$0")"
xattr -dr com.apple.quarantine . 2>/dev/null   # files copied/AirDropped to the Mac are quarantined; this is our own package
NODE=./runtime/node
export PORT=${PORT:-5741} HOST=127.0.0.1 BOARD_URL=${BOARD_URL-http://localhost:5744/api/alerts}
( sleep 3; open "http://localhost:$PORT" ) &
exec "$NODE" server.mjs
RUN
cat > "$PKG/bench-mac.sh" <<'RUN'
#!/bin/bash
# Speed benchmark on this Mac (needs no network). Prints per-stage times and whether every image is ≤1 s.
cd "$(dirname "$0")"; xattr -dr com.apple.quarantine . 2>/dev/null
NODE=./runtime/node
exec "$NODE" scripts/bench.mjs "${1:-3}"
RUN
chmod +x "$PKG/run-mac.sh" "$PKG/bench-mac.sh" "$PKG/runtime/node"
cp README-mac.txt "$PKG/README.txt" 2>/dev/null || true
( cd "$OUT" && tar -czf crowd-t01-mac.tar.gz crowd-t01 )
du -sh "$PKG" "$OUT/crowd-t01-mac.tar.gz"; shasum -a 256 "$OUT/crowd-t01-mac.tar.gz" 2>/dev/null || sha256sum "$OUT/crowd-t01-mac.tar.gz"
