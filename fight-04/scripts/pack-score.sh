#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=${1:?usage: $0 <output dir>}; T=$(mktemp -d); B=$T/fight-bench
mkdir -p "$B/eval" "$B/public" "$B/samples"
cp -r lib scripts package.json "$B/"; cp public/rules.js "$B/public/"; cp eval/results.json eval/ref-groups.json "$B/eval/"
for d in samples/*/; do n=$(basename "$d"); mkdir -p "$B/samples/$n"; cp "$d/index.json" "$B/samples/$n/"
  for f in "$d"/f*.jpg; do b=$(basename "$f" .jpg); i=$((10#${b#f}))
    if [[ $n == c_* ]] || { [[ $n != x_* ]] && (( i % 4 == 1 )); }; then continue; fi
    cp "$f" "$B/samples/$n/"; done; done
tar -C "$T" -czf "$OUT/fight04-score.tgz" fight-bench
ln -f models/clip-vision.onnx "$OUT/clip-vision.fp32.onnx" 2>/dev/null || cp models/clip-vision.onnx "$OUT/clip-vision.fp32.onnx"
rm -rf "$T"; ls -la "$OUT/fight04-score.tgz" "$OUT/clip-vision.fp32.onnx"
