#!/usr/bin/env bash
# Rebuild models/ from public sources (build time only; the runtime needs no Python or PyTorch).
#  - DM-Count weights (ShanghaiTech A and B), MIT, from the LWCC release → ONNX with dynamic H×W → INT8 (ONNX Runtime)
#  - YOLO11n (COCO), AGPL-3.0, exported to ONNX with ultralytics
# Usage: scripts/build/export-models.sh <calibration-image-dir>   (e.g. ShanghaiTech Part A test images)
set -euo pipefail
CAL=${1:?folder of crowd images for INT8 calibration}
cd "$(dirname "$0")/../.."; mkdir -p models build-tmp
python3 -m venv build-tmp/venv
build-tmp/venv/bin/pip install -q torch --index-url https://download.pytorch.org/whl/cpu
build-tmp/venv/bin/pip install -q ultralytics onnx onnxruntime onnxslim sympy pillow numpy
for w in DM-Count_SHA DM-Count_SHB; do
  curl -sfL -o "build-tmp/$w.pth" "https://github.com/tersekmatija/lwcc_weights/releases/download/v0.1/$w.pth"
done
( cd build-tmp && venv/bin/python ../scripts/build/export_dm.py DM-Count_SHA DM-Count_SHB )
for w in DM-Count_SHA DM-Count_SHB; do build-tmp/venv/bin/python scripts/build/quantize.py "build-tmp/models/$w.onnx" "models/$w.int8.onnx" "$CAL"; done
( cd build-tmp && venv/bin/python -c "from ultralytics import YOLO; YOLO('yolo11n.pt').export(format='onnx', imgsz=640, simplify=True, opset=17)" && cp yolo11n.onnx ../models/ )
sha256sum models/*.onnx
