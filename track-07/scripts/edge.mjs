// Edge-case test: each target's query image is degraded one way (night cast, rain, fog, blur, low resolution,
// heavy JPEG, occlusion, mirrored), the query crop is re-featured from the degraded image, and searched against
// the clean library. Same 32 searches and scoring as the self-test. Also reports the dusk/night targets as
// generated (T6 dusk, T7 night). Writes eval/edge.json. Usage: node scripts/edge.mjs
import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { decode, resample } from '../lib/image.mjs';
import { embedTight, layout, colours, whiteBalance, normalizeLight } from '../lib/track.mjs';
import { embedRegions } from '../lib/models.mjs';
import { squareBox } from '../lib/image.mjs';
import { loadLibrary, track, TH } from '../lib/library.mjs';
import { evaluate, targetRegions } from '../lib/evaluate.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const lib = loadLibrary(path.join(ROOT, 'library'));
const truth = JSON.parse(fs.readFileSync(path.join(ROOT, 'library/targets.json'), 'utf8'));
const copy = (img) => ({ w: img.w, h: img.h, rgba: Uint8ClampedArray.from(img.rgba) });
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
// 每种干扰都作用在整张查询图上（不是只改目标框），尽量接近真实抓拍
export const DEGRADE = {
  night: { zh: '夜间偏色（变暗 + 橙色路灯光）', en: 'Night cast (darker + orange street light)', f: (img) => { for (let i = 0; i < img.rgba.length; i += 4) { img.rgba[i] *= 0.5; img.rgba[i + 1] *= 0.38; img.rgba[i + 2] *= 0.25; } return img; } },
  rain: { zh: '雨（亮色雨丝）', en: 'Rain (bright streaks)', f: (img) => { for (let k = 0; k < 1400; k++) { const x0 = rnd() * img.w, y0 = rnd() * img.h; for (let t = 0; t < 18; t++) { const x = Math.round(x0 + t * 0.3), y = Math.round(y0 + t); if (x >= img.w || y >= img.h) break; const i = (y * img.w + x) * 4; for (let c = 0; c < 3; c++) img.rgba[i + c] = img.rgba[i + c] * 0.4 + 200 * 0.6; } } return img; } },
  fog: { zh: '雾（50% 灰白叠加）', en: 'Fog (50% grey-white veil)', f: (img) => { for (let i = 0; i < img.rgba.length; i += 4) for (let c = 0; c < 3; c++) img.rgba[i + c] = img.rgba[i + c] * 0.5 + 210 * 0.5; return img; } },
  blur: { zh: '运动/对焦模糊（8 像素）', en: 'Blur (8 px)', f: (img) => resample(resample(img, [0, 0, img.w, img.h], img.w >> 3, img.h >> 3), [0, 0, img.w >> 3, img.h >> 3], img.w, img.h) },
  lowres: { zh: '低分辨率（320×180 放大回原尺寸）', en: 'Low resolution (320×180 upscaled)', f: (img) => resample(resample(img, [0, 0, img.w, img.h], 320, 180), [0, 0, 320, 180], img.w, img.h) },
  jpeg: { zh: 'JPEG 重度压缩（质量 8）', en: 'Heavy JPEG (quality 8)', f: (img) => { const d = jpeg.decode(jpeg.encode({ width: img.w, height: img.h, data: img.rgba }, 8).data, { useTArray: true, formatAsRGBA: true }); return { w: d.width, h: d.height, rgba: d.data }; } },
  occlude: { zh: '下半身被遮挡 40%（栏杆/车辆）', en: 'Lower 40% occluded (railing / car)', f: (img, box) => { const [x, y, w, h] = box; for (let yy = Math.round(y + h * 0.6); yy < Math.min(img.h, y + h); yy++) for (let xx = Math.max(0, Math.round(x - 10)); xx < Math.min(img.w, x + w + 10); xx++) { const i = (yy * img.w + xx) * 4; img.rgba[i] = 90; img.rgba[i + 1] = 92; img.rgba[i + 2] = 98; } return img; } },
  mirror: { zh: '镜像（反方向行走）', en: 'Mirrored (walking the other way)', f: (img) => { const o = copy(img); for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) { const i = (y * img.w + x) * 4, j = (y * img.w + (img.w - 1 - x)) * 4; for (let c = 0; c < 4; c++) o.rgba[i + c] = img.rgba[j + c]; } return o; }, flipBox: true },
};
const rows = [];
const base = evaluate(lib, truth);
const queries = truth.targets.flatMap((t) => (targetRegions(lib, truth, t) || []).map((r) => ({ t, r, want: truth.images.filter((im) => im.target === t.id && im.id !== r.e.id).map((im) => im.id) })));
const cache = new Map(); const img0 = (e) => { if (!cache.has(e.id)) cache.set(e.id, decode(fs.readFileSync(path.join(ROOT, 'library', e.file)))); return cache.get(e.id); };
const ONLY = process.env.EDGE_ONLY, LIMIT = Number(process.env.EDGE_LIMIT) || Infinity; // quick checks
for (const [key, d] of Object.entries(DEGRADE).filter(([k]) => !ONLY || ONLY.split(',').includes(k))) {
  let found = 0, want = 0, hits = 0;
  for (const { r, want: w } of queries.slice(0, LIMIT)) {
    const src = img0(r.e); let box = r.e.regions[r.i].box;
    // the query goes through the same light correction as the library (lib/track.mjs normalizeLight)
    const img = normalizeLight(d.f(copy(src), box)).img;
    if (d.flipBox) box = [img.w - box[0] - box[2], box[1], box[2], box[3]];
    const [vec] = lib.tight ? await embedTight(img, [box]) : await embedRegions(img, [squareBox(box)]);
    const g = whiteBalance(img);
    const res = track(lib, { kind: r.e.regions[r.i].kind, vec, col: colours(img, box, g), lay: layout(img, box, g) }, { exclude: r.e.id });
    found += res.hits.filter((h) => w.includes(h.e.id)).length; want += w.length; hits += res.hits.length;
  }
  rows.push({ key, zh: d.zh, en: d.en, recall: found / want, precision: hits ? found / hits : 1, found, want, hits, noteZh: '人为加在查询图上', noteEn: 'applied to the query image' });
  console.log(key.padEnd(8), `recall ${(found / want * 100).toFixed(1)}%  precision ${(hits ? found / hits * 100 : 100).toFixed(1)}%`);
}
// generated dusk / night routes vs daytime routes (no synthetic change)
const part = (ids, zh, en) => { const rs = base.rows.filter((x) => ids.includes(x.target)); const f = rs.reduce((s, x) => s + x.found, 0), w = rs.reduce((s, x) => s + x.want, 0), h = rs.reduce((s, x) => s + x.hits, 0); rows.unshift({ key: zh, zh, en, recall: f / w, precision: h ? f / h : 1, found: f, want: w, hits: h, noteZh: 'AI 生成的原图，未加干扰', noteEn: 'generated images, no synthetic change' }); };
part(['T6', 'T7'], '傍晚 / 夜间路线（T6、T7）', 'Dusk / night routes (T6, T7)');
part(['T1', 'T2', 'T3', 'T4', 'T5', 'T8'], '白天路线（其余 6 个目标）', 'Daytime routes (other 6 targets)');
const dec = base.rows.reduce((s, x) => s + x.wrong.filter((id) => /^D\d/.test(id)).length, 0);
rows.push({ key: 'decoy', zh: '撞衫干扰（同一人只换一种颜色，8 张）', en: 'Look-alike decoys (same person, one colour changed; 8 images)', recall: base.recall, precision: base.precision, found: base.found, want: base.want, hits: base.hits, noteZh: `32 次检索中，干扰图被误报 ${dec} 次`, noteEn: `decoys wrongly returned ${dec} times in 32 searches` });
if (!ONLY) fs.writeFileSync(path.join(ROOT, 'eval/edge.json'), JSON.stringify({ at: new Date().toISOString(), th: TH, rows }, null, 1));
console.log('written eval/edge.json');
