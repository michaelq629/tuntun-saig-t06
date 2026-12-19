#!/usr/bin/env python3
import json
import os
import random
import sys

from PIL import Image, ImageEnhance, ImageFilter


SCENES = [
    ('s1', 'C03', 'holdout/hc01.jpg', 'stay', 15, 5, '头套人员在巷口停留 60 秒', 'Balaclava, lingering 60 s at a lane entrance', 'cover'),
    ('s2', 'C05', 'holdout/hc02.jpg', 'pass', 15, 4, '全脸面具人员路过（只出现一帧）', 'Full-face mask, just passing (one frame)', None),
    ('s3', 'C02', 'holdout/hh03.jpg', 'stay', 15, 5, '汉服游客拍照停留 60 秒', 'Hanfu tourist posing for 60 s', None),
    ('s4', 'C04', 'holdout/hm01.jpg', 'stay', 15, 5, '口罩+帽子，原地等人 60 秒', 'Mask + cap, waiting 60 s', None),
    ('s5', 'C06', 'holdout/hp01.jpg', 'stay', 15, 5, 'cosplay 游客拍照停留 60 秒', 'Cosplay tourist posing for 60 s', None),
    ('s6', 'C07', 'holdout/hb03.jpg', 'pass', 15, 3, '抱着超大黑色包裹经过', 'Carrying a huge black-wrapped package past', 'bundle'),
]


def jitter(im, rnd):
    w, h = im.size
    k = 0.97
    cw, ch = int(w * k), int(h * k)
    x, y = rnd.randint(0, w - cw), rnd.randint(0, h - ch)
    out = im.crop((x, y, x + cw, y + ch)).resize((w, h), Image.BILINEAR)
    out = ImageEnhance.Brightness(out).enhance(rnd.uniform(0.94, 1.06))
    return Image.blend(out, Image.effect_noise((w, h), 30).convert('RGB'), 0.04)


def erase(im, box):
    w, h = im.size
    x, y, bw, bh = [int(v) for v in box]
    pad = int(bw * 0.25)
    x0, y0, x1, y1 = max(0, x - pad), max(0, y - pad), min(w, x + bw + pad), min(h, y + bh + pad)
    rw = x1 - x0
    sx = x0 - rw if x0 - rw >= 0 else x1
    patch = im.crop((sx, y0, sx + rw, y1))
    mask = Image.new('L', patch.size, 0)
    mask.paste(255, (pad // 2, pad // 2, patch.size[0] - pad // 2, patch.size[1] - pad // 2))
    mask = mask.filter(ImageFilter.GaussianBlur(pad / 3 + 1))
    out = im.copy()
    out.paste(patch, (x0, y0), mask)
    return out


def main():
    samples, boxes = sys.argv[1], json.load(open(sys.argv[2]))
    out_dir = os.path.join(samples, 'scenes')
    os.makedirs(out_dir, exist_ok=True)
    meta = []
    for sid, camera, src, how, step, n, zh, en, expect in SCENES:
        base = Image.open(os.path.join(samples, src)).convert('RGB')
        rnd = random.Random(sid)
        frames = []
        for i in range(n):
            if how == 'stay' or i == 0:
                im = base if i == 0 else jitter(base, rnd)
            else:
                im = jitter(erase(base, boxes[src]), rnd)
            name = f'{sid}_f{i + 1}.jpg'
            im.save(os.path.join(out_dir, name), quality=88)
            frames.append({'sample': f'scenes/{name}', 'dt': i * step})
        meta.append({'id': sid, 'camera': camera, 'zh': zh, 'en': en, 'expect': expect, 'src': src, 'how': how, 'frames': frames})
    json.dump(meta, open(os.path.join(samples, 'scenes.json'), 'w'), ensure_ascii=False, indent=1)
    print(len(meta), 'scenes')


if __name__ == '__main__':
    main()
