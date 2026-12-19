import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { decodeJpeg, resample, iou } from './image.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = process.env.MODELS_DIR || path.join(here, '..', 'models');
export const PROMPTS = JSON.parse(fs.readFileSync(path.join(here, 'prompt-embeds.json'), 'utf8'));
export const HEADS = JSON.parse(fs.readFileSync(path.join(here, 'heads.json'), 'utf8'));
export const CFG = {
  detModel: process.env.DET_MODEL || 'yolox_s.onnx', size: 640,
  visModel: process.env.VIS_MODEL || 'clip-vision.onnx',
  personConf: 0.3, nms: 0.45,
  minPersonH: 0.08,
  maxPersons: 5,
  darkLuma: 0.3,
  temp: 100,
  cacheKey: `v2-${crypto.createHash('sha1').update(process.env.VIS_MODEL || 'clip-vision.onnx').update(fs.readFileSync(path.join(here, 'heads.json'))).update(fs.readFileSync(path.join(here, 'prompt-embeds.json'))).digest('hex').slice(0, 8)}`,
};

let ort = null, det = null, vis = null, loading = null;
const threads = Math.min(8, Number(process.env.ORT_THREADS) || 2);
export const load = () => (loading ||= (async () => {
  ort = (await import('onnxruntime-node')).default;
  const o = { graphOptimizationLevel: 'all', intraOpNumThreads: threads, interOpNumThreads: 1, executionProviders: ['cpu'] };
  det = await ort.InferenceSession.create(path.join(MODELS, CFG.detModel), o);
  vis = await ort.InferenceSession.create(path.join(MODELS, CFG.visModel), o);
  await det.run({ [det.inputNames[0]]: new ort.Tensor('float32', new Float32Array(3 * CFG.size * CFG.size).fill(114), [1, 3, CFG.size, CFG.size]) });
  await vis.run({ pixel_values: new ort.Tensor('float32', new Float32Array(3 * 224 * 224), [1, 3, 224, 224]) });
})());

function letterbox(img, S) {
  const r = Math.min(S / img.w, S / img.h);
  const sw = Math.round(img.w * r), sh = Math.round(img.h * r), plane = S * S;
  const small = resample(img, [0, 0, img.w, img.h], sw, sh).rgba;
  const x = new Float32Array(3 * plane).fill(114);
  for (let yy = 0; yy < sh; yy++) for (let xx = 0; xx < sw; xx++) { const i = (yy * sw + xx) * 4, o = yy * S + xx; x[o] = small[i + 2]; x[plane + o] = small[i + 1]; x[2 * plane + o] = small[i]; }
  return { x, r };
}
const COCO_BAG = { 24: 'backpack', 26: 'handbag', 28: 'suitcase' }, BAGS = [24, 26, 28], BAG_CONF = 0.35;
export function decodePersons(d, r, img, S, conf = CFG.personConf, bags = []) {
  const cand = [];
  let a = 0;
  for (const st of [8, 16, 32]) {
    const g = S / st;
    for (let gy = 0; gy < g; gy++) for (let gx = 0; gx < g; gx++, a++) {
      const o = a * 85, obj = d[o + 4];
      if (obj < Math.min(conf, BAG_CONF)) continue;
      const cx = (d[o] + gx) * st, cy = (d[o + 1] + gy) * st, w = Math.exp(d[o + 2]) * st, h = Math.exp(d[o + 3]) * st;
      const x0 = Math.max(0, (cx - w / 2) / r), y0 = Math.max(0, (cy - h / 2) / r);
      const box = [x0, y0, Math.min(img.w, (cx + w / 2) / r) - x0, Math.min(img.h, (cy + h / 2) / r) - y0];
      if (box[2] < 4 || box[3] < 4) continue;
      if (obj * d[o + 5] >= conf) cand.push({ box, score: obj * d[o + 5] });
      for (const k of BAGS) { const sb = obj * d[o + 5 + k]; if (sb >= BAG_CONF) bags.push({ box, score: sb, kind: COCO_BAG[k] }); }
    }
  }
  cand.sort((p, q) => q.score - p.score);
  const keep = [];
  for (const c of cand) if (!keep.some((k) => iou(k.box, c.box) > CFG.nms)) keep.push(c);
  return keep.map((k) => ({ box: k.box.map(Math.round), score: +k.score.toFixed(3) }));
}
function decodeAll(d, r, img, S) {
  const raw = [], persons = decodePersons(d, r, img, S, CFG.personConf, raw);
  raw.sort((p, q) => q.score - p.score);
  const bags = [];
  for (const c of raw) if (!bags.some((k) => k.kind === c.kind && iou(k.box, c.box) > CFG.nms)) bags.push(c);
  return { persons, bags: bags.slice(0, 20).map((k) => ({ kind: k.kind, box: k.box.map(Math.round), score: +k.score.toFixed(3) })) };
}
export async function detectPeople(img) {
  await load();
  const { x, r } = letterbox(img, CFG.size);
  const res = await det.run({ [det.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, CFG.size, CFG.size]) });
  return decodeAll(res[det.outputNames[0]].data, r, img, CFG.size);
}

export function meanLuma(img) {
  let s = 0, n = 0;
  for (let i = 0; i < img.rgba.length; i += 28) { s += 0.299 * img.rgba[i] + 0.587 * img.rgba[i + 1] + 0.114 * img.rgba[i + 2]; n++; }
  return s / n / 255;
}

const MEAN = [0.48145466, 0.4578275, 0.40821073], STD = [0.26862954, 0.26130258, 0.27577711];
const GAMMA = Uint8Array.from({ length: 256 }, (_, v) => Math.round(255 * (v / 255) ** 0.5));
export async function embedCrops(img, boxes, { enhance = false } = {}) {
  await load();
  const S = 224, plane = S * S, out = [];
  for (let b0 = 0; b0 < boxes.length; b0 += 1) {
    const batch = boxes.slice(b0, b0 + 1);
    const x = new Float32Array(batch.length * 3 * plane);
    batch.forEach((box, k) => {
      const r = resample(img, box, S, S).rgba;
      if (enhance) for (let i = 0; i < r.length; i += 4) for (let c = 0; c < 3; c++) r[i + c] = GAMMA[r[i + c]];
      for (let i = 0; i < plane; i++) for (let c = 0; c < 3; c++) x[k * 3 * plane + c * plane + i] = (r[i * 4 + c] / 255 - MEAN[c]) / STD[c];
    });
    const res = await vis.run({ pixel_values: new ort.Tensor('float32', x, [batch.length, 3, S, S]) });
    for (let k = 0; k < batch.length; k++) {
      const e = Float32Array.from(res.image_embeds.data.subarray(k * 512, (k + 1) * 512));
      let n = 0; for (const v of e) n += v * v; n = Math.sqrt(n) || 1;
      for (let i = 0; i < 512; i++) e[i] /= n;
      out.push(e);
    }
  }
  return out;
}

export function finalProb(h, e, prompts, positive) {
  const zs = Math.min(1 - 1e-6, Math.max(1e-6, score(e, prompts, positive)));
  let z = h.b; for (let i = 0; i < 512; i++) z += h.w[i] * e[i];
  const a = h.alpha || 0;
  return { p: +(1 / (1 + Math.exp(-(a * Math.log(zs / (1 - zs)) + (1 - a) * z)))).toFixed(3), zs: +zs.toFixed(3) };
}

export function score(e, prompts, positive, temp = CFG.temp) {
  const logits = prompts.map((p) => { let s = 0; for (let i = 0; i < 512; i++) s += p.v[i] * e[i]; return temp * s; });
  const m = Math.max(...logits), ex = logits.map((l) => Math.exp(l - m)), Z = ex.reduce((a, b) => a + b, 0);
  let pos = 0; prompts.forEach((p, i) => { if (p.k === positive) pos += ex[i] / Z; });
  return +pos.toFixed(3);
}

export function headBox([x, y, w, h]) {
  const s = Math.max(h * 0.26, w * 0.75);
  return [x + w / 2 - s / 2, y + h * 0.12 - s / 2, s, s].map(Math.round);
}
export function bodyBox([x, y, w, h]) {
  const s = Math.max(h * 1.05, w * 1.7);
  return [x + w / 2 - s / 2, y + h / 2 - s / 2, s, s].map(Math.round);
}
export function faceBox([x, y, w, h]) {
  const s = Math.max(h * 0.15, w * 0.45);
  return [x + w / 2 - s / 2, y + h * 0.075 - s / 2, s, s].map(Math.round);
}
export function torsoBox([x, y, w, h]) {
  const s = Math.max(h * 0.7, w * 1.2);
  return [x + w / 2 - s / 2, y + h * 0.3 - s / 2, s, s].map(Math.round);
}
export function mirrorImage(img) {
  const rgba = new Uint8ClampedArray(img.rgba.length);
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    const from = (y * img.w + x) * 4, to = (y * img.w + img.w - 1 - x) * 4;
    for (let c = 0; c < 4; c++) rgba[to + c] = img.rgba[from + c];
  }
  return { w: img.w, h: img.h, rgba };
}
export const mirrorBox = ([x, y, w, h], imageWidth) => [imageWidth - x - w, y, w, h];

let chain = Promise.resolve(), inflight = 0;
const continueQueue = () => undefined;
export const pending = () => inflight;
export function analyze(buf) {
  inflight++;
  const job = chain.then(() => analyzeNow(buf)).finally(() => { inflight--; });
  chain = job.then(continueQueue, continueQueue);
  return job;
}

async function analyzeNow(buf) {
  await load();
  const t0 = performance.now();
  const img = decodeJpeg(buf);
  const { persons: all, bags } = await detectPeople(img);
  const luma = meanLuma(img), enhance = luma < CFG.darkLuma;
  const persons = all.sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3]).slice(0, CFG.maxPersons)
    .map((p) => ({ ...p, small: p.box[3] < img.h * CFG.minPersonH }));
  const t1 = performance.now();
  const judged = persons.filter((p) => !p.small);
  const boxes = judged.flatMap((p) => [headBox(p.box), bodyBox(p.box)]);
  const emb = boxes.length ? await embedCrops(img, boxes, { enhance }) : [];
  judged.forEach((p, i) => {
    const c = finalProb(HEADS.cover, emb[2 * i], PROMPTS.head, 'cover'), b = finalProb(HEADS.bundle, emb[2 * i + 1], PROMPTS.body, 'bundle');
    p.head = { box: boxes[2 * i], cover: c.p, zs: c.zs };
    p.body = { box: boxes[2 * i + 1], bundle: b.p, zs: b.zs };
  });
  const t2 = performance.now();
  return { w: img.w, h: img.h, persons, bags, luma: +luma.toFixed(2), enhanced: enhance,
    ms: { detect: Math.round(t1 - t0), verify: Math.round(t2 - t1), total: Math.round(t2 - t0), crops: boxes.length },
    model: 'YOLOX-s + Chinese-CLIP ViT-B/16 int8' };
}
