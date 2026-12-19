#!/bin/sh
set -e; cd "$(dirname "$0")/.."; mkdir -p models
MODEL_URL=https://download.openmmlab.com/mmpose/v1/projects/rtmo/onnx_sdk/rtmo-s_8xb32-600e_body7-640x640-dac2bf74_20231211.zip
MODEL_SHA256=d0703d40d19f3921da51ae725402d5fdae4d2478c7442072d3101bd396f370d8
if [ ! -s models/rtmo-s.onnx ]; then
  T=$(mktemp -d)
  curl -fL -o "$T/rtmo.zip" "$MODEL_URL"
  unzip -o -q "$T/rtmo.zip" -d "$T" && cp "$(find "$T" -name end2end.onnx | head -1)" models/rtmo-s.onnx && rm -rf "$T"
fi
if command -v sha256sum >/dev/null 2>&1; then ACTUAL=$(sha256sum models/rtmo-s.onnx | cut -d' ' -f1); else ACTUAL=$(shasum -a 256 models/rtmo-s.onnx | cut -d' ' -f1); fi
[ "$ACTUAL" = "$MODEL_SHA256" ] || { echo "rtmo-s.onnx 校验失败 / checksum mismatch: $ACTUAL"; exit 1; }
ls -la models
