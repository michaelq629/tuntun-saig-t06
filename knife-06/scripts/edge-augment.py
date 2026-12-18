#!/usr/bin/env python3
"""边界测试图：对正样本（道具刀）和误报对照图做程序合成的夜间、雨、雾、反光、虚焦、运动模糊、低清 JPEG（构建时运行，Pillow）。
Edge-case pictures by synthetic augmentation (build time only). Deterministic: fixed random seed.
Usage: python3 -I scripts/edge-augment.py <samples dir> <out dir>
  writes <out>/<condition>/<set>__<file>.jpg for the eval, and a few judge-demo pictures into <samples>/edge/
"""
import os
import random
import sys

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter
def noise(im, amount, rnd):
    n = Image.effect_noise(im.size, amount).convert('RGB')
    return Image.blend(im, n, 0.18)


def night(im, rnd):  # dark street at night, sensor noise, slight blue cast
    im = ImageEnhance.Brightness(im).enhance(0.28)
    r, g, b = im.split()
    im = Image.merge('RGB', (r.point(lambda v: v * 0.85), g, b.point(lambda v: min(255, v * 1.15 + 4))))
    return noise(im, 40, rnd)


def rain(im, rnd):  # slanted light streaks, darker and softer
    im = ImageEnhance.Brightness(im).enhance(0.8)
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    w, h = im.size
    for _ in range(int(w * h / 900)):
        x, y, L = rnd.randrange(w), rnd.randrange(h), rnd.randrange(h // 30, h // 10)
        d.line([(x, y), (x + L * 0.25, y + L)], fill=(220, 220, 230, 110), width=1)
    im = Image.alpha_composite(im.convert('RGBA'), layer).convert('RGB')
    return im.filter(ImageFilter.GaussianBlur(0.8))


def fog(im, rnd):  # haze: blend towards light grey, lose detail
    return Image.blend(im, Image.new('RGB', im.size, (205, 208, 212)), 0.55).filter(ImageFilter.GaussianBlur(1.2))


def overcast(im, rnd):  # flat light, low contrast
    return ImageEnhance.Contrast(ImageEnhance.Brightness(im).enhance(0.85)).enhance(0.35)


def glare(im, rnd):  # backlight: bright radial glow from the top, washed out
    w, h = im.size
    mask = Image.radial_gradient('L').resize((w * 2, h * 2)).crop((w // 2, 0, w // 2 + w, h))
    mask = mask.point(lambda v: max(0, 255 - v) * 0.9)
    im = Image.composite(Image.new('RGB', im.size, (255, 250, 235)), im, mask.convert('L'))
    return ImageEnhance.Contrast(im).enhance(0.7)


def blur(im, rnd):  # out of focus
    return im.filter(ImageFilter.GaussianBlur(max(2, im.size[0] / 220)))


def motion(im, rnd):  # horizontal motion blur (camera shake / fast pan)
    k = ImageFilter.Kernel((5, 5), [0] * 10 + [1] * 5 + [0] * 10, 5)
    for _ in range(3):
        im = im.filter(k)
    return im


def lowres(im, rnd):  # quarter resolution, then saved at JPEG quality 10 by the caller
    w, h = im.size
    return im.resize((max(1, w // 4), max(1, h // 4)), Image.BILINEAR).resize((w, h), Image.BILINEAR)


CONDITIONS = {'night': night, 'rain': rain, 'fog': fog, 'overcast': overcast, 'glare': glare,
              'blur': blur, 'motion': motion, 'lowres': lowres}


def save(im, path, cond):
    im.save(path, quality=10 if cond == 'lowres' else 85)


# 评测用：全部 24 张正样本 + 每类误报对照各 2 张（共 16 张）
DEMO = [('blade', 'b03.jpg', 'night'), ('blade', 'b06.jpg', 'rain'), ('blade', 'b03.jpg', 'fog'), ('blade', 'b06.jpg', 'motion'), ('blade', 'b03.jpg', 'lowres'), ('confuser', 'umbrella_1.jpg', 'night')]


def main():
    samples, out = sys.argv[1], sys.argv[2]
    pick = [('blade', f) for f in sorted(os.listdir(os.path.join(samples, 'blade'))) if f.endswith('.jpg')]
    pick += [('confuser', f) for f in sorted(os.listdir(os.path.join(samples, 'confuser'))) if f.endswith(('_1.jpg', '_2.jpg'))]
    for cond, fn in CONDITIONS.items():
        os.makedirs(os.path.join(out, cond), exist_ok=True)
        rnd = random.Random(2)
        for s, f in pick:
            dst = os.path.join(out, cond, f'{s}__{f}')
            if not os.path.exists(dst):
                save(fn(Image.open(os.path.join(samples, s, f)).convert('RGB'), rnd), dst, cond)
    for s, f, cond in DEMO:
        save(CONDITIONS[cond](Image.open(os.path.join(samples, s, f)).convert('RGB'), random.Random(2)), os.path.join(samples, 'edge', f'x_{cond}_{f}'), cond)
    print(len(CONDITIONS), 'conditions x', len(pick), 'pictures')


if __name__ == '__main__':
    main()
