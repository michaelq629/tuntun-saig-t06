"""Usage: python3 scripts/quantize.py models/clip-vision.onnx models/clip-vision.int8.onnx"""
import sys
from onnxruntime.quantization import quantize_dynamic, QuantType

quantize_dynamic(sys.argv[1], sys.argv[2], weight_type=QuantType.QInt8, op_types_to_quantize=['MatMul'])
print('wrote', sys.argv[2])
