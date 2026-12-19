"""Usage: python3 scripts/optimize-clip.py models/clip-vision.onnx models/clip-vision.opt.onnx"""
import sys
from onnxruntime.transformers import optimizer
from onnxruntime.transformers.fusion_options import FusionOptions

opts = FusionOptions(sys.argv[3] if len(sys.argv) > 3 else 'clip')
m = optimizer.optimize_model(sys.argv[1], model_type=sys.argv[3] if len(sys.argv) > 3 else 'clip', num_heads=12, hidden_size=768, optimization_options=opts, opt_level=0, use_gpu=False)
print(m.get_fused_operator_statistics())
m.save_model_to_file(sys.argv[2])
print('wrote', sys.argv[2])
