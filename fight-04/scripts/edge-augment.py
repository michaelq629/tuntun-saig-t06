#!/usr/bin/env python3
"""Usage: python3 -I scripts/edge-augment.py <samples dir>"""
import json
import os
import random
import sys

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter


def noise(im, amount):
    return Image.blend(im, Image.effect_noise(im.size, amount).convert('RGB'), 0.18)


def dark(im, rnd):
    im = ImageEnhance.Brightness(im).enhance(0.28)
    r, g, b = im.split()
    im = Image.merge('RGB', (r.point(lambda v: v * 0.85), g, b.point(lambda v: min(255, v * 1.15 + 4))))
    return noise(im, 40)


def rain(im, rnd):
    im = ImageEnhance.Brightness(im).enhance(0.8)
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    w, h = im.size
    for _ in range(int(w * h / 900)):
        x, y, L = rnd.randrange(w), rnd.randrange(h), rnd.randrange(h // 30, h // 10)
        d.line([(x, y), (x + L * 0.25, y + L)], fill=(220, 220, 230, 110), width=1)
    return Image.alpha_composite(im.convert('RGBA'), layer).convert('RGB').filter(ImageFilter.GaussianBlur(0.8))


def fog(im, rnd):
    return Image.blend(im, Image.new('RGB', im.size, (205, 208, 212)), 0.55).filter(ImageFilter.GaussianBlur(1.2))


def blur(im, rnd):
    return im.filter(ImageFilter.GaussianBlur(max(2, im.size[0] / 200)))


def lowres(im, rnd):
    w, h = im.size
    return im.resize((max(1, w // 4), max(1, h // 4)), Image.BILINEAR).resize((w, h), Image.BILINEAR)


def occlude(im, rnd):
    w, h = im.size
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0))
    ImageDraw.Draw(layer).rounded_rectangle([int(w * 0.40), int(h * 0.22), int(w * 0.62), h + 20], radius=int(w * 0.05), fill=(38, 36, 40, 235))
    return Image.alpha_composite(im.convert('RGBA'), layer.filter(ImageFilter.GaussianBlur(6))).convert('RGB')


CONDITIONS = {'dark': dark, 'rain': rain, 'fog': fog, 'blur': blur, 'lowres': lowres, 'occlude': occlude}
SEQS = ['b_f02', 'b_f04', 'b_f07', 'b_f09', 'b_f12', 'b_p01', 'b_h01', 'b_e01']
CN = {'dark': ('夜间暗光', 'Night / low light'), 'rain': ('雨天', 'Rain'), 'fog': ('雾天', 'Fog'), 'blur': ('虚焦模糊', 'Out of focus'), 'lowres': ('低清 JPEG', 'Low-res JPEG'), 'occlude': ('遮挡 35%', '35% occluded')}
DEMO = 'b_f02'


def main():
    samples = sys.argv[1]
    n = 0
    for cond, fn in CONDITIONS.items():
        for s in SEQS:
            src = os.path.join(samples, s)
            if not os.path.exists(os.path.join(src, 'index.json')):
                continue
            meta = json.load(open(os.path.join(src, 'index.json'), encoding='utf-8'))
            name = f'x_{cond}_{s}'
            dst = os.path.join(samples, name)
            os.makedirs(dst, exist_ok=True)
            for f in meta['frames'] + ['thumb.jpg']:
                out = os.path.join(dst, f)
                if os.path.exists(out):
                    continue
                im = fn(Image.open(os.path.join(src, f)).convert('RGB'), random.Random(f'{cond}{s}'))
                im.save(out, quality=10 if cond == 'lowres' else 85)
            meta['title'] = {'zh': f"{CN[cond][0]}（合成）·{meta['title']['zh']}", 'en': f"{CN[cond][1]} (synthetic) · {meta['title']['en']}"}
            meta.update({'aug': cond, 'demo': s == DEMO, 'split': 'edge', 'source': {
                'zh': f'由 {s} 程序合成退化（scripts/edge-augment.py，条件 {cond}，固定随机种子），非真实监控。',
                'en': f'Synthetic degradation of {s} (scripts/edge-augment.py, condition {cond}, fixed seed); not real surveillance.'}})
            json.dump(meta, open(os.path.join(dst, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
            n += 1
    print(n, 'edge sequences')


if __name__ == '__main__':
    main()
