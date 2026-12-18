// 本地离线两阶段识别（ONNX Runtime CPU，无 PyTorch、无网络）：
//   第一阶段 YOLOX-m（Megvii，Apache-2.0，COCO）：找人、找刀/棒/剪刀/伞等候选，并在每个人的两手附近取“手部区域”。
//   第二阶段 Chinese-CLIP ViT-B/16 图像塔（OFA-Sys，Apache-2.0）：把每个候选局部图和“刀/雨伞/自拍杆/长面包/扇子…”
//   等中文描述比相似度，得出“是刀”的概率。只有两阶段都认可才提示，输出置信度和局部放大图，交人工复核。
// 不做人脸识别、不做身份比对：人框只用来确定“手在哪”，不保存、不输出任何身份信息。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeJpeg, resample, squareBox, iou } from './image.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = process.env.MODELS_DIR || path.join(here, '..', 'models');
const PROMPTS = JSON.parse(fs.readFileSync(path.join(here, 'prompt-embeds.json'), 'utf8'));
// COCO 里和“长条手持物”有关的类：刀本身，以及最容易和刀混淆、需要第二阶段把关的东西
// 为什么连牙刷、勺子也要：小模型常把露出的刀身认成这些细长物，先都收进来，交给第二阶段判断
const COCO = { 0: 'person', 25: 'umbrella', 30: 'skis', 34: 'baseball bat', 38: 'tennis racket', 42: 'fork', 43: 'knife', 44: 'spoon', 67: 'cell phone', 76: 'scissors', 79: 'toothbrush' };
// 为什么用 int8 图像塔：同样的判断，文件小 4 倍、CPU 上快约一倍，单张 ≤1 秒才有余量（精度对比见 /guide）
const pick = (env, a, b) => process.env[env] || (fs.existsSync(path.join(MODELS, a)) ? a : b);
export const CFG = {
  detModel: pick('DET_MODEL', 'yolox_s.onnx', 'yolox_m.onnx'),
  visModel: pick('VIS_MODEL', 'clip-vision.int8.onnx', 'clip-vision.onnx'),
  size: 640, personConf: 0.3, objConf: 0.04, nms: 0.45,
  maxPersons: 3, maxObjects: 4, // 候选上限：控制单张耗时（每个局部图都要过一次验证模型）
  temp: 100,        // CLIP logit scale
  refineAt: 0.3,    // 手部区域得分超过它才做精确定位
  threshold: 0.5,
  cacheKey: 'v1',   // 改了候选/提示词/打分就改它，样例缓存自动重算   // 默认提示阈值（页面上可调）；由 scripts/eval.mjs 在调参集上选定
};

let ort = null, det = null, vis = null, loading = null;
const threads = Math.min(4, Number(process.env.ORT_THREADS) || 4); // 共享机器：最多 4 线程
export const load = () => (loading ||= (async () => {
  ort = (await import('onnxruntime-node')).default;
  const o = { graphOptimizationLevel: 'all', intraOpNumThreads: threads, interOpNumThreads: 1, executionProviders: ['cpu'] };
  det = await ort.InferenceSession.create(path.join(MODELS, CFG.detModel), o);
  vis = await ort.InferenceSession.create(path.join(MODELS, CFG.visModel), o);
})());

// ---- 第一阶段：YOLOX-m（640×640 BGR 0–255，左上对齐 letterbox，填 114）----
function letterbox(img, S) {
  const r = Math.min(S / img.w, S / img.h);
  const sw = Math.round(img.w * r), sh = Math.round(img.h * r), plane = S * S;
  const small = resample(img, [0, 0, img.w, img.h], sw, sh).rgba;
  const x = new Float32Array(3 * plane).fill(114);
  for (let yy = 0; yy < sh; yy++) for (let xx = 0; xx < sw; xx++) { const i = (yy * sw + xx) * 4, o = yy * S + xx; x[o] = small[i + 2]; x[plane + o] = small[i + 1]; x[2 * plane + o] = small[i]; }
  return { x, r };
}
function decodeYolox(d, r, img) {
  const S = CFG.size, cand = [];
  let a = 0;
  for (const st of [8, 16, 32]) {
    const g = S / st;
    for (let gy = 0; gy < g; gy++) for (let gx = 0; gx < g; gx++, a++) {
      const o = a * 85, obj = d[o + 4];
      if (obj < CFG.objConf) continue;
      const cx = (d[o] + gx) * st, cy = (d[o + 1] + gy) * st, w = Math.exp(d[o + 2]) * st, h = Math.exp(d[o + 3]) * st;
      const x0 = Math.max(0, (cx - w / 2) / r), y0 = Math.max(0, (cy - h / 2) / r);
      const box = [x0, y0, Math.min(img.w, (cx + w / 2) / r) - x0, Math.min(img.h, (cy + h / 2) / r) - y0];
      if (box[2] < 3 || box[3] < 3) continue;
      for (const k in COCO) {
        const s = obj * d[o + 5 + Number(k)];
        if (s >= (k === '0' ? CFG.personConf : CFG.objConf)) cand.push({ kind: COCO[k], box, score: s });
      }
    }
  }
  cand.sort((p, q) => q.score - p.score);
  const keep = [];
  for (const c of cand) if (!keep.some((k) => k.kind === c.kind && iou(k.box, c.box) > CFG.nms)) keep.push(c);
  return keep.map((k) => ({ ...k, box: k.box.map(Math.round), score: +k.score.toFixed(3) }));
}

// ---- 第二阶段：Chinese-CLIP 图像塔（224×224，CLIP 均值方差归一化）----
const MEAN = [0.48145466, 0.4578275, 0.40821073], STD = [0.26862954, 0.26130258, 0.27577711];
async function clipScores(img, boxes) {
  const S = 224, plane = S * S, out = [];
  for (let b0 = 0; b0 < boxes.length; b0 += 8) {
    const batch = boxes.slice(b0, b0 + 8);
    const x = new Float32Array(batch.length * 3 * plane);
    batch.forEach((box, k) => {
      const r = resample(img, box, S, S).rgba;
      for (let i = 0; i < plane; i++) for (let c = 0; c < 3; c++) x[k * 3 * plane + c * plane + i] = (r[i * 4 + c] / 255 - MEAN[c]) / STD[c];
    });
    const res = await vis.run({ pixel_values: new ort.Tensor('float32', x, [batch.length, 3, S, S]) });
    for (let k = 0; k < batch.length; k++) {
      const e = res.image_embeds.data.subarray(k * 512, (k + 1) * 512);
      let n = 0; for (const v of e) n += v * v; n = Math.sqrt(n);
      // softmax over all prompts; P(blade) = 刀类描述的概率之和；同时记下最像的反面类别（给复核员看“它更像什么”）
      const logits = PROMPTS.map((p) => { let s = 0; for (let i = 0; i < 512; i++) s += p.v[i] * e[i]; return (CFG.temp * s) / n; });
      const m = Math.max(...logits), ex = logits.map((l) => Math.exp(l - m)), Z = ex.reduce((a, b) => a + b, 0);
      const byKind = {};
      PROMPTS.forEach((p, i) => { byKind[p.k] = (byKind[p.k] || 0) + ex[i] / Z; });
      const alt = Object.entries(byKind).filter(([k]) => k !== 'blade' && k !== 'other').sort((a, b) => b[1] - a[1])[0];
      out.push({ blade: +byKind.blade.toFixed(3), alt: alt[0], altP: +alt[1].toFixed(3), other: +(byKind.other || 0).toFixed(3) });
    }
  }
  return out;
}

// 手部区域：人框左右两侧、从肩到膝（手持刀具几乎都落在这个范围），各取一个正方形局部图
function handZones(p, img) {
  const [x, y, w, h] = p.box;
  const side = Math.max(w * 1.1, h * 0.55);
  const cy = y + h * 0.55;
  return [[x + w * 0.15 - side / 2, cy - side / 2, side, side], [x + w * 0.85 - side / 2, cy - side / 2, side, side]]
    .map((b) => b.map(Math.round));
}

// 定位：手部区域只说明“这只手附近像有刀”，框太大。对得分够高的手部区域，
// 优先用落在区域内、同样像刀的检测框；没有就在区域内取 4 个 0.6 倍的子窗口再验证一次，取最像刀的那个。
// 只对少数可疑区域做，平时不增加耗时。
async function refine(img, cands) {
  for (const c of cands.filter((x) => x.src === 'hand' && x.blade >= CFG.refineAt)) {
    const [zx, zy, zw] = c.box;
    const inside = cands.filter((o) => o.src === 'object' && o.blade >= CFG.refineAt
      && o.box[0] + o.box[2] / 2 > zx && o.box[0] + o.box[2] / 2 < zx + zw && o.box[1] + o.box[3] / 2 > zy && o.box[1] + o.box[3] / 2 < zy + zw);
    if (inside.length) { c.tight = inside.sort((a, b) => b.blade - a.blade)[0].box; continue; }
    const s = zw * 0.6, d = zw - s;
    const subs = [[zx, zy], [zx + d, zy], [zx, zy + d], [zx + d, zy + d]].map(([x, y]) => [x, y, s, s].map(Math.round));
    const r = await clipScores(img, subs);
    const best = r.map((v, i) => [v.blade, i]).sort((a, b) => b[0] - a[0])[0];
    c.tight = subs[best[1]];
    c.blade = +Math.max(c.blade, (c.blade + best[0]) / 2).toFixed(3); // 子窗口也认可时略升，不认可时保持原分
  }
}

let chain = Promise.resolve(), inflight = 0;
export const pending = () => inflight;
export function analyze(buf, opts = {}) {
  inflight++;
  const job = chain.then(() => analyzeNow(buf, opts)).finally(() => { inflight--; });
  chain = job.catch(() => {});
  return job;
}

async function analyzeNow(buf) {
  await load();
  const t0 = performance.now();
  const img = decodeJpeg(buf);
  const { x, r } = letterbox(img, CFG.size);
  const res = await det.run({ [det.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, CFG.size, CFG.size]) });
  const all = decodeYolox(res[det.outputNames[0]].data, r, img);
  const t1 = performance.now();
  const persons = all.filter((d) => d.kind === 'person' && d.box[3] > img.h * 0.06).sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3]).slice(0, CFG.maxPersons);
  const objects = all.filter((d) => d.kind !== 'person').slice(0, CFG.maxObjects);
  const cands = [
    ...objects.map((o) => ({ src: 'object', kind: o.kind, det: o.score, box: o.box, crop: squareBox(o.box, 0.35, Math.min(img.w, img.h) * 0.08) })),
    ...persons.flatMap((p, pi) => handZones(p, img).map((z, k) => ({ src: 'hand', person: pi, side: k ? 'R' : 'L', det: p.score, box: z, crop: z }))),
  ];
  const sc = cands.length ? await clipScores(img, cands.map((c) => c.crop)) : [];
  cands.forEach((c, i) => Object.assign(c, sc[i]));
  await refine(img, cands);
  const t2 = performance.now();
  const clean = cands.map(({ crop, ...c }) => c);
  return { w: img.w, h: img.h, cands: clean, persons: persons.map((p) => ({ box: p.box, score: p.score })), ms: { detect: Math.round(t1 - t0), verify: Math.round(t2 - t1), total: Math.round(t2 - t0) }, model: 'YOLOX-m + Chinese-CLIP ViT-B/16' };
}
