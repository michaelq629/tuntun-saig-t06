#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
BASE=${MODELS_URL:-https://cover-t01.besafr.app/dl}
mkdir -p models
TMP=$(mktemp -d)
[ -f models/yolox_s.onnx ] || { curl -fL --retry 10 -o "$TMP/m.tgz" "$BASE/cover08-models.tgz"; tar -xzf "$TMP/m.tgz" -C "$TMP"; cp "$TMP"/cover08-models/yolox_s.onnx models/; }
[ -f models/clip-vision.onnx ] || { curl -fL --retry 10 -o "$TMP/f.tgz" "$BASE/cover08-fp32.tgz"; tar -xzf "$TMP/f.tgz" -C "$TMP"; cp "$TMP"/cover08-models/clip-vision.onnx models/; }
rm -rf "$TMP"
sha256sum -c - <<'SUMS'
c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063  models/yolox_s.onnx
07704060520f58d39289c666bc3837e4e5e1775bf1d1665090f09e482166a22f  models/clip-vision.onnx
SUMS
