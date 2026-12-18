"""构建时运行一次：把 Chinese-CLIP 图像塔做 int8 动态量化（MatMul 权重 8 位），文件从 345 MB 降到约 90 MB，
CPU 推理更快、内存更省。运行时不需要 Python。
Usage: python3 scripts/quantize.py models/clip-vision.onnx models/clip-vision.int8.onnx"""
import sys
from onnxruntime.quantization import quantize_dynamic, QuantType

quantize_dynamic(sys.argv[1], sys.argv[2], weight_type=QuantType.QInt8, op_types_to_quantize=['MatMul'])
print('wrote', sys.argv[2])
