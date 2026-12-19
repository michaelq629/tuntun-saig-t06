#!/usr/bin/env python3
import os
import random
import sys

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter
def noise(im, amount, rnd):
    n = Image.effect_noise(im.size, amount).convert('RGB')
    return Image.blend(im, n, 0.18)


def night(im, rnd):
    im = ImageEnhance.Brightness(im).enhance(0.28)
    r, g, b = im.split()
    im = Image.merge('RGB', (r.point(lambda v: v * 0.85), g, b.point(lambda v: min(255, v * 1.15 + 4))))
    return noise(im, 40, rnd)


def rain(im, rnd):
    im = ImageEnhance.Brightness(im).enhance(0.8)
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    w, h = im.size
    for _ in range(int(w * h / 900)):
        x, y, L = rnd.randrange(w), rnd.randrange(h), rnd.randrange(h // 30, h // 10)
        d.line([(x, y), (x + L * 0.25, y + L)], fill=(220, 220, 230, 110), width=1)
    im = Image.alpha_composite(im.convert('RGBA'), layer).convert('RGB')
    return im.filter(ImageFilter.GaussianBlur(0.8))


def fog(im, rnd):
    return Image.blend(im, Image.new('RGB', im.size, (205, 208, 212)), 0.55).filter(ImageFilter.GaussianBlur(1.2))


def overcast(im, rnd):
    return ImageEnhance.Contrast(ImageEnhance.Brightness(im).enhance(0.85)).enhance(0.35)


def glare(im, rnd):
    w, h = im.size
    mask = Image.radial_gradient('L').resize((w * 2, h * 2)).crop((w // 2, 0, w // 2 + w, h))
    mask = mask.point(lambda v: max(0, 255 - v) * 0.9)
    im = Image.composite(Image.new('RGB', im.size, (255, 250, 235)), im, mask.convert('L'))
    return ImageEnhance.Contrast(im).enhance(0.7)


def blur(im, rnd):
    return im.filter(ImageFilter.GaussianBlur(max(2, im.size[0] / 220)))


def motion(im, rnd):
    k = ImageFilter.Kernel((5, 5), [0] * 10 + [1] * 5 + [0] * 10, 5)
    for _ in range(3):
        im = im.filter(k)
    return im


def lowres(im, rnd):
    w, h = im.size
    return im.resize((max(1, w // 4), max(1, h // 4)), Image.BILINEAR).resize((w, h), Image.BILINEAR)


CONDITIONS = {'night': night, 'rain': rain, 'fog': fog, 'overcast': overcast, 'glare': glare,
              'blur': blur, 'motion': motion, 'lowres': lowres}


def save(im, path, cond):
    im.save(path, quality=10 if cond == 'lowres' else 85)


EVAL_CONDS = ['night', 'rain', 'fog', 'blur', 'lowres']

DEMO = [('holdout', 'hc01.jpg', 'night'), ('holdout', 'hc04.jpg', 'rain'), ('holdout', 'h2c02.jpg', 'fog'), ('holdout', 'hb03.jpg', 'night'),
        ('holdout', 'h2c05.jpg', 'lowres'), ('holdout', 'hm01.jpg', 'night'), ('holdout', 'hh01.jpg', 'fog')]


TUNING_SETS = ['cover', 'bundle', 'hanfu', 'cosplay', 'hatmask', 'ethnic', 'normal']


def tuning(samples, out):
    n = 0
    for cond in ['night', 'blur', 'lowres']:
        os.makedirs(os.path.join(out, cond), exist_ok=True)
        rnd = random.Random(7)
        for s in TUNING_SETS:
            for f in sorted(x for x in os.listdir(os.path.join(samples, s)) if x.endswith('.jpg')):
                dst = os.path.join(out, cond, f'{s}__{f}')
                if not os.path.exists(dst):
                    save(CONDITIONS[cond](Image.open(os.path.join(samples, s, f)).convert('RGB'), rnd), dst, cond)
                n += 1
    print(n, 'tuning augmentations')


def main():
    samples, out = sys.argv[1], sys.argv[2]
    if len(sys.argv) > 3 and sys.argv[3] == '--tuning':
        return tuning(samples, out)

    import json
    unseen = sys.argv[4] if len(sys.argv) > 4 else 'holdout2'
    items = json.load(open(os.path.join(samples, unseen, 'index.json')))['items']
    pos = [i['file'] for i in items if i['label']]
    neg = [i['file'] for k, i in enumerate([i for i in items if not i['label']]) if k % 2 == 0]
    pick = [(unseen, f) for f in pos + neg]
    for cond in EVAL_CONDS:
        fn = CONDITIONS[cond]
        os.makedirs(os.path.join(out, cond), exist_ok=True)
        rnd = random.Random(2)
        for s, f in pick:
            dst = os.path.join(out, cond, f'{s}__{f}')
            if not os.path.exists(dst):
                save(fn(Image.open(os.path.join(samples, s, f)).convert('RGB'), rnd), dst, cond)
    for s, f, cond in DEMO:
        save(CONDITIONS[cond](Image.open(os.path.join(samples, s, f)).convert('RGB'), random.Random(2)), os.path.join(samples, 'edge', f'x_{cond}_{s}__{f}'), cond)
    print(len(EVAL_CONDS), 'conditions x', len(pick), 'pictures')


if __name__ == '__main__':
    main()
