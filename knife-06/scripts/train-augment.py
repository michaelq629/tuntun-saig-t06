#!/usr/bin/env python3
"""Usage: python3 -I scripts/train-augment.py <samples dir> <out dir>"""
import os
import random
import sys

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter


def rain(im, r):
    im = ImageEnhance.Brightness(im).enhance(r.uniform(0.7, 0.9))
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(layer); w, h = im.size
    slant = r.uniform(0.1, 0.4)
    for _ in range(int(w * h / r.uniform(700, 1400))):
        x, y, L = r.randrange(w), r.randrange(h), r.randrange(h // 40, h // 8)
        d.line([(x, y), (x + L * slant, y + L)], fill=(215, 215, 225, r.randrange(70, 130)), width=1)
    return Image.alpha_composite(im.convert('RGBA'), layer).convert('RGB').filter(ImageFilter.GaussianBlur(r.uniform(0.4, 1.0)))


def fog(im, r):
    return Image.blend(im, Image.new('RGB', im.size, (r.randrange(190, 220),) * 3), r.uniform(0.35, 0.6)).filter(ImageFilter.GaussianBlur(r.uniform(0.6, 1.5)))


def dark(im, r):
    im = ImageEnhance.Brightness(im).enhance(r.uniform(0.25, 0.45))
    return Image.blend(im, Image.effect_noise(im.size, r.uniform(20, 45)).convert('RGB'), 0.12)


def motion(im, r):
    k = ImageFilter.Kernel((5, 5), [0] * 10 + [1] * 5 + [0] * 10, 5)
    for _ in range(r.randrange(1, 4)):
        im = im.filter(k)
    return im


CONDS = {'rain': rain, 'fog': fog, 'dark': dark, 'motion': motion}


def main():
    samples, out = sys.argv[1], sys.argv[2]
    r = random.Random(77)
    n = 0
    for s in ['blade', 'confuser', 'conceal']:
        for f in sorted(os.listdir(os.path.join(samples, s))):
            if not f.endswith('.jpg'):
                continue
            for c in r.sample(list(CONDS), 2):
                os.makedirs(os.path.join(out, c), exist_ok=True)
                dst = os.path.join(out, c, f'{s}__{f}')
                if not os.path.exists(dst):
                    CONDS[c](Image.open(os.path.join(samples, s, f)).convert('RGB'), r).save(dst, quality=r.randrange(60, 90))
                n += 1
    print(n, 'training pictures')


if __name__ == '__main__':
    main()
