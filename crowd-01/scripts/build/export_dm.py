"""Export DM-Count (VGG19 + regression head, Wang et al. NeurIPS 2020) to ONNX with a dynamic input size.
Build time only. Usage (inside build-tmp/): python export_dm.py DM-Count_SHA DM-Count_SHB
Reads <name>.pth (LWCC weights, MIT) and writes models/<name>.onnx."""
import os, sys
import torch
import torch.nn as nn

CFG = [64, 64, 'M', 128, 128, 'M', 256, 256, 256, 256, 'M', 512, 512, 512, 512, 'M', 512, 512, 512, 512]


def features():
    layers, c = [], 3
    for v in CFG:
        if v == 'M':
            layers.append(nn.MaxPool2d(2, 2))
        else:
            layers += [nn.Conv2d(c, v, 3, padding=1), nn.ReLU(inplace=True)]
            c = v
    return nn.Sequential(*layers)


class DMCount(nn.Module):
    def __init__(self):
        super().__init__()
        self.features = features()
        self.reg_layer = nn.Sequential(nn.Conv2d(512, 256, 3, padding=1), nn.ReLU(inplace=True), nn.Conv2d(256, 128, 3, padding=1), nn.ReLU(inplace=True))
        self.density_layer = nn.Sequential(nn.Conv2d(128, 1, 1), nn.ReLU())

    def forward(self, x):
        x = nn.functional.interpolate(self.features(x), scale_factor=2, mode='bilinear', align_corners=True)
        return self.density_layer(self.reg_layer(x))  # density map at 1/8 resolution; its sum is the count


os.makedirs('models', exist_ok=True)
for name in sys.argv[1:]:
    m = DMCount()
    m.load_state_dict(torch.load(f'{name}.pth', map_location='cpu', weights_only=True)['model'])
    m.eval()
    torch.onnx.export(m, torch.randn(1, 3, 512, 640), f'models/{name}.onnx', input_names=['input'], output_names=['density'],
                      opset_version=17, dynamic_axes={'input': {2: 'h', 3: 'w'}, 'density': {2: 'oh', 3: 'ow'}}, dynamo=False)
    print('exported', name)
