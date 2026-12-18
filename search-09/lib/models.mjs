// Local, offline inference with ONNX Runtime (CPU; no PyTorch, no network):
// - Chinese-CLIP ViT-B/16 (OFA-Sys, Apache-2.0) split into a text encoder and an image encoder, 512-d embeddings.
// - YOLOX-s (Megvii, Apache-2.0) COCO detector, used only for the "person" class to crop each pedestrian.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ort from 'onnxruntime-node';
import { Tokenizer } from './tokenizer.mjs';
import { resample, squareBox } from './image.mjs';

export const MODELS = process.env.MODELS_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'models');
const MEAN = [0.48145466, 0.4578275, 0.40821073];
const STD = [0.26862954, 0.26130258, 0.27577711];
const threads = Math.max(1, Number(process.env.ORT_THREADS) || 4); // modest by default: leaves cores for the web server

let sessions = null;
export async function load() {
  if (sessions) return sessions;
  const opts = { graphOptimizationLevel: 'all', executionProviders: ['cpu'], intraOpNumThreads: threads, interOpNumThreads: 1 };
  const textFile = fs.existsSync(path.join(MODELS, 'clip-text.int8.onnx')) ? 'clip-text.int8.onnx' : 'clip-text.onnx';
  const t = Date.now();
  sessions = {
    text: await ort.InferenceSession.create(path.join(MODELS, textFile), opts),
    vision: await ort.InferenceSession.create(path.join(MODELS, 'clip-vision.onnx'), opts),
    det: await ort.InferenceSession.create(path.join(MODELS, 'yolox_s.onnx'), opts),
    tok: new Tokenizer(path.join(MODELS, 'vocab.txt')),
    textFile,
  };
  sessions.loadMs = Date.now() - t;
  return sessions;
}

const normalize = (v) => { let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1; return v.map((x) => x / n); };

/** 512-d unit vectors for a batch of Chinese texts. */
export async function embedTexts(texts) {
  const s = await load();
  const ids = texts.map((t) => s.tok.encode(t));
  const L = Math.max(...ids.map((x) => x.length));
  const inp = new BigInt64Array(texts.length * L), mask = new BigInt64Array(texts.length * L);
  ids.forEach((row, i) => row.forEach((id, j) => { inp[i * L + j] = BigInt(id); mask[i * L + j] = 1n; }));
  const r = await s.text.run({ input_ids: new ort.Tensor('int64', inp, [texts.length, L]), attention_mask: new ort.Tensor('int64', mask, [texts.length, L]) });
  const d = r.text_embeds.data;
  return texts.map((_, i) => normalize(Float32Array.from(d.subarray(i * 512, (i + 1) * 512))));
}

/** 512-d unit vectors for image regions (each [x, y, w, h] in pixels of `img`), batched. */
export async function embedRegions(img, boxes) {
  const s = await load();
  const S = 224, plane = S * S, out = [];
  for (let b0 = 0; b0 < boxes.length; b0 += 8) {
    const batch = boxes.slice(b0, b0 + 8);
    const x = new Float32Array(batch.length * 3 * plane);
    batch.forEach((box, k) => {
      const r = resample(img, box, S, S).rgba;
      for (let i = 0; i < plane; i++) for (let c = 0; c < 3; c++) x[k * 3 * plane + c * plane + i] = (r[i * 4 + c] / 255 - MEAN[c]) / STD[c];
    });
    const res = await s.vision.run({ pixel_values: new ort.Tensor('float32', x, [batch.length, 3, S, S]) });
    for (let k = 0; k < batch.length; k++) out.push(normalize(Float32Array.from(res.image_embeds.data.subarray(k * 512, (k + 1) * 512))));
  }
  return out;
}

/** Whole frame (padded to a square so nothing is cut off) plus every person, each as a square crop. */
// 为什么裁成正方形：CLIP 输入是 224×224，直接拉伸细长的人像会把身材和衣服比例压变形；补边保留原比例。
export const regionBoxes = (img, persons) => [squareBox([0, 0, img.w, img.h], 0), ...persons.map((p) => squareBox(p.box))];

// ---- YOLOX-s person detection (input 640x640 BGR 0-255, letterboxed top-left, pad 114) ----
const STRIDES = [8, 16, 32];
const iou = (a, b) => {
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]), x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1); return i / (a[2] * a[3] + b[2] * b[3] - i);
};

/** People in the frame: [{ box: [x, y, w, h], score }], largest first, at most `max`. */
export async function detectPersons(img, { conf = 0.35, minHeight = 0.12, max = 12 } = {}) {
  const s = await load();
  const S = 640, r = Math.min(S / img.w, S / img.h);
  const sw = Math.round(img.w * r), sh = Math.round(img.h * r);
  const small = resample(img, [0, 0, img.w, img.h], sw, sh).rgba;
  const x = new Float32Array(3 * S * S).fill(114);
  for (let yy = 0; yy < sh; yy++) for (let xx = 0; xx < sw; xx++) { const i = (yy * sw + xx) * 4, o = yy * S + xx; x[o] = small[i + 2]; x[S * S + o] = small[i + 1]; x[2 * S * S + o] = small[i]; }
  const res = await s.det.run({ [s.det.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, S, S]) });
  const d = res[s.det.outputNames[0]].data;
  const cand = [];
  let a = 0;
  for (const st of STRIDES) {
    const g = S / st;
    for (let gy = 0; gy < g; gy++) for (let gx = 0; gx < g; gx++, a++) {
      const o = a * 85, score = d[o + 4] * d[o + 5]; // objectness x person class
      if (score < conf) continue;
      const cx = (d[o] + gx) * st, cy = (d[o + 1] + gy) * st, w = Math.exp(d[o + 2]) * st, h = Math.exp(d[o + 3]) * st;
      cand.push([(cx - w / 2) / r, (cy - h / 2) / r, w / r, h / r, score]);
    }
  }
  cand.sort((p, q) => q[4] - p[4]);
  const keep = [];
  for (const c of cand) if (!keep.some((k) => iou(k, c) > 0.45)) keep.push(c);
  return keep
    .map(([bx, by, bw, bh, sc]) => { const x0 = Math.max(0, bx), y0 = Math.max(0, by); return { box: [x0, y0, Math.min(img.w, bx + bw) - x0, Math.min(img.h, by + bh) - y0].map(Math.round), score: Math.round(sc * 100) / 100 }; })
    .filter((p) => p.box[3] >= minHeight * img.h)
    .sort((p, q) => q.box[2] * q.box[3] - p.box[2] * p.box[3])
    .slice(0, max);
}
