#!/bin/sh
# Download the detector (build/setup time only; the app itself never goes online).
#  - YOLOX-m (Megvii, Apache-2.0), official ONNX release, COCO-trained.
set -e; cd "$(dirname "$0")/.."; mkdir -p models
[ -s models/yolox_m.onnx ] || curl -fL -o models/yolox_m.onnx https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_m.onnx
ls -la models
