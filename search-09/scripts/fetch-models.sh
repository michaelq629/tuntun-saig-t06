#!/usr/bin/env bash
# Build-time: download and prepare the three ONNX models into models/ (≈790 MB). Needs curl and python3.
#  - Chinese-CLIP ViT-B/16 (OFA-Sys, Apache-2.0), ONNX export by Xenova (Hugging Face), split into
#    clip-text.onnx + clip-vision.onnx with onnx.utils.extract_model (no PyTorch).
#  - YOLOX-s (Megvii, Apache-2.0), official ONNX release.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p models/src
HF=https://huggingface.co/Xenova/chinese-clip-vit-base-patch16/resolve/main
[ -s models/src/model.onnx ] || curl -fL -o models/src/model.onnx "$HF/onnx/model.onnx"
[ -s models/vocab.txt ] || curl -fL -o models/vocab.txt "$HF/vocab.txt"
[ -s models/yolox_s.onnx ] || curl -fL -o models/yolox_s.onnx https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_s.onnx
if [ ! -s models/clip-vision.onnx ]; then
  VENV=$(mktemp -d); python3 -m venv "$VENV"; "$VENV/bin/pip" -q install onnx
  "$VENV/bin/python" -I scripts/split_clip.py models/src/model.onnx models; rm -rf "$VENV"
fi
rm -rf models/src
ls -la models
