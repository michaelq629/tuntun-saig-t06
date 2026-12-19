"""Synthetic bad-conditions copies of test images (build time), for scripts/edgecases.mjs.
Each image is first sized like the browser sends it (longest side 768, multiples of 32), then degraded:
  clean  – no change            night – gamma 2.2 darkening to ~25% + sensor noise (sigma 10)
  rain   – 600 semi-transparent slanted streaks + slight blur   fog – 55% white haze, stronger at the top
  blur   – 11-px horizontal motion blur                         lowres – down to 25% size and back up
  jpeg10 – JPEG quality 10
Usage: python degrade.py <in-dir> <out-root> <cond,...> [--files a.jpg,b.jpg]   (copies meta.json/index.json)"""
import json, os, random, shutil, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

src, out_root, conds = sys.argv[1], sys.argv[2], sys.argv[3].split(',')
only = sys.argv[sys.argv.index('--files') + 1].split(',') if '--files' in sys.argv else None
files = sorted(f for f in os.listdir(src) if f.lower().endswith('.jpg') and (only is None or f in only))

def base(im):
    w, h = im.size; s = min(1, 768 / max(w, h))
    return im.convert('RGB').resize((max(64, round(w * s / 32) * 32), max(64, round(h * s / 32) * 32)), Image.BILINEAR)

def degrade(im, cond, rng):
    a = np.asarray(im, np.float32) / 255
    if cond == 'night':
        a = a ** 2.2 * 0.6 + rng.normal(0, 10 / 255, a.shape); return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
    if cond == 'fog':
        h = a.shape[0]; k = (0.45 + 0.2 * (1 - np.linspace(0, 1, h)))[:, None, None]
        return Image.fromarray((np.clip(a * (1 - k) + 0.85 * k, 0, 1) * 255).astype(np.uint8))
    if cond == 'rain':
        layer = Image.new('L', im.size, 0); d = ImageDraw.Draw(layer); w, h = im.size
        for _ in range(600):
            x, y, L = rng.integers(0, w), rng.integers(0, h), rng.integers(10, 30); d.line([(x, y), (x + L * 0.3, y + L)], fill=int(rng.integers(90, 170)), width=1)
        out = Image.composite(Image.new('RGB', im.size, (210, 210, 215)), im, layer)
        return out.filter(ImageFilter.GaussianBlur(0.6))
    if cond == 'blur':
        return Image.fromarray(motion(a, 11))
    if cond == 'lowres':
        w, h = im.size; return im.resize((w // 4, h // 4), Image.BILINEAR).resize((w, h), Image.BILINEAR)
    return im

def motion(a, k):
    out = np.zeros_like(a)
    for i in range(k): out += np.roll(a, i - k // 2, axis=1)
    return (np.clip(out / k, 0, 1) * 255).astype(np.uint8)

for cond in conds:
    od = os.path.join(out_root, cond); os.makedirs(od, exist_ok=True); rng = np.random.default_rng(7)
    for f in files:
        im = degrade(base(Image.open(os.path.join(src, f))), cond, rng)
        im.save(os.path.join(od, f), quality=10 if cond == 'jpeg10' else 88)
    for meta in ('meta.json', 'index.json'):
        if os.path.exists(os.path.join(src, meta)): shutil.copy(os.path.join(src, meta), od)
    print(cond, len(files), '→', od)
