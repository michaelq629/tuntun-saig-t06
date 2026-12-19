#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=${1:?usage: $0 <output dir>}; T=$(mktemp -d); B=$T/fight-bench
mkdir -p "$B/samples" "$B/eval" "$B/public" "$B/node_modules/onnxruntime-node/bin/napi-v6/darwin"
cp -r lib scripts package.json "$B/"; cp public/rules.js "$B/public/"; cp eval/results.json "$B/eval/"
for d in samples/[abc]_*/; do n=$(basename "$d"); mkdir -p "$B/samples/$n"; cp "$d/index.json" "$B/samples/$n/"
  if [[ $n == c_* ]]; then cp "$d"/f*.jpg "$B/samples/$n/"; else for f in f01 f05 f09 f13; do cp "$d/$f.jpg" "$B/samples/$n/"; done; fi; done
cp -r node_modules/onnxruntime-common node_modules/jpeg-js "$B/node_modules/"
(cd node_modules/onnxruntime-node && cp -r package.json dist lib "$B/node_modules/onnxruntime-node/" 2>/dev/null || true)
cp -r node_modules/onnxruntime-node/bin/napi-v6/darwin/arm64 "$B/node_modules/onnxruntime-node/bin/napi-v6/darwin/"
mkdir -p "$B/models"
tar -C "$T" -czf "$OUT/fight04-bench.tgz" fight-bench
tar -C "$PWD" -czf "$OUT/fight04-models.tgz" models/yolox_tiny.onnx models/clip-vision.int8.onnx
rm -rf "$T"; ls -la "$OUT"/fight04-bench.tgz "$OUT"/fight04-models.tgz; sha1sum models/yolox_tiny.onnx models/clip-vision.int8.onnx
