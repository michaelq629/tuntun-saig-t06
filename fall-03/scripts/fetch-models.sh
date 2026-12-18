#!/bin/sh
# 下载姿态模型（只在安装时；程序运行时从不联网）。
#  - RTMO-s（OpenMMLab MMPose，Apache-2.0），官方 ONNX（onnx_sdk 包里的 end2end.onnx）。
set -e; cd "$(dirname "$0")/.."; mkdir -p models
if [ ! -s models/rtmo-s.onnx ]; then
  T=$(mktemp -d)
  curl -fL -o "$T/rtmo.zip" https://download.openmmlab.com/mmpose/v1/projects/rtmo/onnx_sdk/rtmo-s_8xb32-600e_body7-640x640-dac2bf74_20231211.zip
  unzip -o -q "$T/rtmo.zip" -d "$T" && cp "$(find "$T" -name end2end.onnx | head -1)" models/rtmo-s.onnx && rm -rf "$T"
fi
ls -la models
