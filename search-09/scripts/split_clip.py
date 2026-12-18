"""Build-time only: split the combined Chinese-CLIP ONNX graph into two encoders.

The Hugging Face export (Xenova/chinese-clip-vit-base-patch16, converted from OFA-Sys/chinese-clip-vit-base-patch16)
is one graph that needs text and image together. Search needs them separately: images are embedded once at
index time, text once per query. onnx.utils.extract_model cuts out each sub-graph; no PyTorch needed.
Usage: python3 scripts/split_clip.py models/src/model.onnx models
"""
import sys
import onnx.utils

src, out = sys.argv[1], sys.argv[2]
onnx.utils.extract_model(src, f"{out}/clip-text.onnx", ["input_ids", "attention_mask"], ["text_embeds"])
onnx.utils.extract_model(src, f"{out}/clip-vision.onnx", ["pixel_values"], ["image_embeds"])
print("wrote", f"{out}/clip-text.onnx", f"{out}/clip-vision.onnx")
