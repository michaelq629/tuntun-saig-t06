// Local, offline object detection with ONNX Runtime (no PyTorch, no network).
// Model: YOLOX-m (Megvii, Apache-2.0), official COCO ONNX release. Input 640×640 BGR 0–255, letterboxed top-left,
// padding 114. COCO classes are folded into the three classes the order asks for:
//   机动车 motor    = car, bus, truck
//   非机动车 nonmotor = bicycle, motorcycle (COCO "motorcycle" covers e-bikes, scooters and mopeds)
//   行人 person     = person (a person riding a bicycle/motorbike is a rider, not a pedestrian — see markRiders)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jpeg from 'jpeg-js';
import { iou } from '../public/rules.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODEL = process.env.MODEL_FILE || path.join(here, '..', 'models', 'yolox_m.onnx');
// 为什么这样分：题目要的是三类，COCO 的 motorcycle 在国内街景里多半是电动车/电动滑板车，所以归入非机动车。
export const COCO = { 0: ['person', 'person'], 1: ['nonmotor', 'bicycle'], 2: ['motor', 'car'], 3: ['nonmotor', 'motorcycle'], 5: ['motor', 'bus'], 7: ['motor', 'truck'] };
export const CFG = { size: 640, conf: 0.3, iou: 0.45, riderOverlap: 0.3 };

let ort = null; // loaded lazily so a blocked native library cannot stop the web server from starting
let session = null;
let loading = null;
export const load = () => (loading ||= (async () => {
  ort = (await import('onnxruntime-node')).default;
  // The demo host is shared: cap threads (ORT_THREADS, default 6). macOS uses all performance cores by default.
  const threads = Number(process.env.ORT_THREADS) || (process.platform === 'darwin' ? 0 : 6);
  session = await ort.InferenceSession.create(MODEL, { graphOptimizationLevel: 'all', intraOpNumThreads: threads, executionProviders: ['cpu'] });
  return session;
})());

export function decodeJpeg(buf) {
  const img = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 40, maxMemoryUsageInMB: 512 });
  return { w: img.width, h: img.height, rgba: img.data };
}

// Bilinear resize into the top-left of an S×S BGR planar tensor padded with 114 (YOLOX preprocessing).
function letterbox(img, S) {
  const r = Math.min(S / img.w, S / img.h);
  const sw = Math.round(img.w * r), sh = Math.round(img.h * r), plane = S * S;
  const out = new Float32Array(3 * plane).fill(114);
  const sx = img.w / sw, sy = img.h / sh, d = img.rgba;
  for (let y = 0; y < sh; y++) {
    const fy = Math.max(0, (y + 0.5) * sy - 0.5), y0 = Math.min(img.h - 1, Math.floor(fy)), y1 = Math.min(img.h - 1, y0 + 1), wy = fy - y0;
    for (let x = 0; x < sw; x++) {
      const fx = Math.max(0, (x + 0.5) * sx - 0.5), x0 = Math.min(img.w - 1, Math.floor(fx)), x1 = Math.min(img.w - 1, x0 + 1), wx = fx - x0;
      const a = (y0 * img.w + x0) * 4, b = (y0 * img.w + x1) * 4, c = (y1 * img.w + x0) * 4, e = (y1 * img.w + x1) * 4, o = y * S + x;
      for (let k = 0; k < 3; k++) {
        const v = (d[a + k] * (1 - wx) + d[b + k] * wx) * (1 - wy) + (d[c + k] * (1 - wx) + d[e + k] * wx) * wy;
        out[(2 - k) * plane + o] = v; // RGB → BGR planes
      }
    }
  }
  return { tensor: out, r };
}

// 为什么按三类分别做 NMS：同一辆车常同时被判为 car 和 truck，同一辆电动车同时像 bicycle 和 motorcycle；
// 按大类去重才不会一辆车数成两辆，而行人和车之间不互相去重（骑车人和车本来就重叠）。
// Decode the raw YOLOX head ([1, 8400, 85]: grid offsets, log sizes, objectness, 80 class scores) into boxes in
// original-image pixels, then NMS within each of the three classes (so a vehicle seen as both "car" and "truck"
// stays one 机动车, and an e-bike seen as both "bicycle" and "motorcycle" stays one 非机动车).
function decode(d, r, img, conf) {
  const S = CFG.size, cand = [];
  let a = 0;
  for (const st of [8, 16, 32]) {
    const g = S / st;
    for (let gy = 0; gy < g; gy++) for (let gx = 0; gx < g; gx++, a++) {
      const o = a * 85, obj = d[o + 4];
      if (obj < conf) continue;
      let best = -1, bs = 0;
      for (const k in COCO) { const s = obj * d[o + 5 + Number(k)]; if (s > bs) { bs = s; best = Number(k); } }
      if (bs < conf) continue;
      const cx = (d[o] + gx) * st, cy = (d[o + 1] + gy) * st, w = Math.exp(d[o + 2]) * st, h = Math.exp(d[o + 3]) * st;
      const x0 = Math.max(0, (cx - w / 2) / r), y0 = Math.max(0, (cy - h / 2) / r);
      const x1 = Math.min(img.w, (cx + w / 2) / r), y1 = Math.min(img.h, (cy + h / 2) / r);
      if (x1 - x0 < 2 || y1 - y0 < 2) continue;
      cand.push({ cls: COCO[best][0], kind: COCO[best][1], box: [x0, y0, x1 - x0, y1 - y0], score: bs });
    }
  }
  cand.sort((p, q) => q.score - p.score);
  const keep = [];
  for (const c of cand) if (!keep.some((k) => k.cls === c.cls && iou(k.box, c.box) > CFG.iou)) keep.push(c);
  return keep.map((k) => ({ ...k, box: k.box.map(Math.round), score: Math.round(k.score * 100) / 100 }));
}

// 为什么要合并骑车人：骑车的人检测成 person，如果算行人，会把"电动车穿过人群"误算成人多；规则是人框与车框水平重叠、脚落在车框中下部。
// A person whose box overlaps a bicycle/motorbike box and whose feet are near or below its middle is riding it.
export function markRiders(dets) {
  const bikes = dets.filter((d) => d.cls === 'nonmotor');
  for (const p of dets) {
    if (p.cls !== 'person') continue;
    for (const b of bikes) {
      const [px, py, pw, ph] = p.box, [bx, by, bw, bh] = b.box;
      const ox = Math.max(0, Math.min(px + pw, bx + bw) - Math.max(px, bx));
      const feet = py + ph;
      if (ox / Math.min(pw, bw) > CFG.riderOverlap && feet > by + bh * 0.25 && feet < by + bh * 1.15 && py < by + bh * 0.5) { p.rider = true; break; }
    }
  }
  return dets;
}

// Serialise inference: one image at a time keeps memory and CPU modest on a shared machine.
let chain = Promise.resolve();
let inflight = 0;
export const pending = () => inflight;
export function detect(buf, opts = {}) {
  const queuedAt = performance.now(); inflight++;
  const job = chain.then(() => detectNow(buf, opts, queuedAt)).finally(() => { inflight--; });
  chain = job.catch(() => {});
  return job;
}

async function detectNow(buf, { conf = CFG.conf } = {}, queuedAt = performance.now()) {
  const s = await load();
  const t0 = performance.now();
  const img = decodeJpeg(buf);
  const t1 = performance.now();
  const { tensor, r } = letterbox(img, CFG.size);
  const res = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', tensor, [1, 3, CFG.size, CFG.size]) });
  const t2 = performance.now();
  const dets = markRiders(decode(res[s.outputNames[0]].data, r, img, conf));
  const t3 = performance.now();
  const ms = { queue: Math.round(t0 - queuedAt), decode: Math.round(t1 - t0), model: Math.round(t2 - t1), post: Math.round(t3 - t2) };
  ms.total = ms.decode + ms.model + ms.post;
  return { w: img.w, h: img.h, dets, ms, model: 'YOLOX-m 640' };
}
