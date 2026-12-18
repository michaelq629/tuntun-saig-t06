"""INT8 static quantisation of an exported DM-Count ONNX model (build time only).
Usage: python quantize.py <in.onnx> <out.onnx> <calibration-image-dir>
Calibration: 16 crowd images resized to 512x384, ImageNet-normalised (same as runtime)."""
import os, sys
import numpy as np
from PIL import Image
from onnxruntime.quantization import quantize_static, CalibrationDataReader, QuantType, QuantFormat
from onnxruntime.quantization.shape_inference import quant_pre_process

src, dst, cal_dir = sys.argv[1:4]
MEAN = np.array([0.485, 0.456, 0.406], np.float32); STD = np.array([0.229, 0.224, 0.225], np.float32)
files = sorted(f for f in os.listdir(cal_dir) if f.lower().endswith(('.jpg', '.png')))[3::6][:16]

class Reader(CalibrationDataReader):
    def __init__(self): self.it = iter(files)
    def get_next(self):
        f = next(self.it, None)
        if f is None: return None
        a = (np.asarray(Image.open(os.path.join(cal_dir, f)).convert('RGB').resize((512, 384)), np.float32) / 255 - MEAN) / STD
        return {'input': a.transpose(2, 0, 1)[None].copy()}

pre = dst + '.pre.onnx'
quant_pre_process(src, pre)
quantize_static(pre, dst, Reader(), quant_format=QuantFormat.QDQ, activation_type=QuantType.QUInt8, weight_type=QuantType.QInt8, per_channel=True)
os.remove(pre)
print('ok', dst)
