#!/usr/bin/env python3
"""Edge-case test pictures by synthetic augmentation (build time only, Pillow).

Each condition is applied to the same labelled COCO subset (boxes stay valid: no geometric change), and to two
street samples for the judge demo. Deterministic: fixed random seed.
Usage: python3 -I scripts/edge-augment.py <labels.json> <coco images dir> <out dir> <n positives> <n negatives>
       python3 -I scripts/edge-augment.py --demo samples/street samples/edge
"""
import json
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


DEMO = [('s01_car_enters', 'night', '夜间：小汽车驶入', 'Night: car enters'), ('s01_car_enters', 'rain', '雨天：小汽车驶入', 'Rain: car enters'),
        ('s07_van', 'fog', '雾天：货车停在步行街', 'Fog: van on the walking street'), ('s05_delivery', 'motion', '运动模糊：外卖电动摩托', 'Motion blur: delivery e-motorbike')]


CONFUSERS = [('c01_parked_bikes.jpg', '易混：无人骑的停放自行车', 'Confuser: parked bicycles'), ('c02_car_poster.jpg', '易混：汽车海报与玩具车', 'Confuser: car poster, toy car'),
             ('c03_boxes.jpg', '易混：快递纸箱', 'Confuser: delivery boxes'), ('c04_umbrellas.jpg', '易混：雨伞人群', 'Confuser: umbrellas'),
             ('c05_wheelchair.jpg', '易混：轮椅与婴儿车', 'Confuser: wheelchair, stroller')]


def demo(street, out):
    """Judge-demo pictures: street samples under hard conditions, with the sample's zones (samples/edge/index.json)."""
    meta = json.load(open(os.path.join(street, 'index.json')))
    zones = {i['file']: i['zones'] for i in meta['items']}
    items = []
    for name, cond, zh, en in DEMO:
        f = f'{name}_{cond}.jpg'
        save(CONDITIONS[cond](Image.open(os.path.join(street, name + '.jpg')).convert('RGB'), random.Random(2)), os.path.join(out, f), cond)
        items.append({'file': f, 'camera': next(i['camera'] for i in meta['items'] if i['file'] == name + '.jpg'), 'zh': zh, 'en': en,
                      'condition': cond, 'zones': zones[name + '.jpg']})
    # AI-generated confusers (scripts/gen-samples.mjs): nothing here should be prompted except the parked bicycles
    for f, zh, en in CONFUSERS:
        if os.path.exists(os.path.join(out, f)):
            items.append({'file': f, 'camera': 'C05', 'zh': zh, 'en': en, 'condition': 'confuser',
                          'zones': [{'type': 'noentry', 'points': [[0.05, 0.45], [0.95, 0.45], [1, 1], [0, 1]]}]})
    json.dump({'title': {'zh': '边界条件（合成）', 'en': 'Edge conditions (synthetic)'}, 'source': {
        'zh': '示例街景经程序合成的夜间、雨、雾、运动模糊（scripts/edge-augment.py）。', 'en': 'Street samples with synthetic night, rain, fog and motion blur (scripts/edge-augment.py).'},
        'items': items}, open(os.path.join(out, 'index.json'), 'w'), ensure_ascii=False, indent=1)
    print(len(items), 'demo pictures')


def main():
    if sys.argv[1] == '--demo':
        return demo(sys.argv[2], sys.argv[3])
    labels, src, out, npos, nneg = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
    imgs = json.load(open(labels))['images']
    pick = [i for i in imgs if i['set'] == 'positive'][:npos] + [i for i in imgs if i['set'] == 'negative'][:nneg]
    for cond, fn in CONDITIONS.items():
        os.makedirs(os.path.join(out, cond), exist_ok=True)
        rnd = random.Random(2)
        for i in pick:
            dst = os.path.join(out, cond, i['file'])
            if not os.path.exists(dst):
                save(fn(Image.open(os.path.join(src, i['file'])).convert('RGB'), rnd), dst, cond)
    json.dump({'conditions': list(CONDITIONS), 'files': [i['file'] for i in pick]}, open(os.path.join(out, 'index.json'), 'w'))
    print(len(CONDITIONS), 'conditions x', len(pick), 'pictures')


if __name__ == '__main__':
    main()
