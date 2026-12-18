#!/usr/bin/env bash
# Build the self-contained offline package for macOS (Apple Silicon + Intel), outside git:
# code at a commit + models + built-in library with its prebuilt index + node_modules (macOS ONNX Runtime only).
# Usage: scripts/package-mac.sh [commit]   ->  $OUT/search-09-mac-<sha>.tar.gz
set -euo pipefail
cd "$(dirname "$0")/.."
SHA=$(git rev-parse --short "${1:-HEAD}"); OUT=${OUT:-$HOME/tuntun-public/dist}
STAGE=$(mktemp -d)/search-09; mkdir -p "$STAGE" "$OUT"
git archive "$SHA" . | tar -x -C "$STAGE"; echo "$SHA" > "$STAGE/VERSION"
mkdir -p "$STAGE/models" "$STAGE/library/images"
cp models/clip-text.onnx models/clip-vision.onnx models/yolox_s.onnx models/vocab.txt "$STAGE/models/"
cp library/images/*.jpg "$STAGE/library/images/"; cp library/index.json library/vectors.bin library/cameras.json "$STAGE/library/"
(cd "$STAGE" && npm ci --omit=dev --ignore-scripts --silent)
# onnxruntime-node ships every platform's binary; keep only macOS (and fetch nothing at install time)
ORT="$STAGE/node_modules/onnxruntime-node/bin/napi-v6"; mkdir -p "$ORT"
cp -R node_modules/onnxruntime-node/bin/napi-v6/darwin "$ORT/"; rm -rf "$ORT/linux" "$ORT/win32"
tar -C "$(dirname "$STAGE")" -czf "$OUT/search-09-mac-$SHA.tar.gz" search-09
rm -rf "$(dirname "$STAGE")"
ls -la "$OUT/search-09-mac-$SHA.tar.gz"
