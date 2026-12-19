import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeJpeg, resample, squareBox, iou } from './image.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = process.env.MODELS_DIR || path.join(here, '..', 'models');
export const PROMPTS = JSON.parse(fs.readFileSync(path.join(here, 'prompt-embeds.json'), 'utf8'));
const EXPLAIN = JSON.parse(fs.readFileSync(path.join(here, 'explain-embeds.json'), 'utf8'));
const PROBE = fs.existsSync(path.join(here, 'probe.json')) ? JSON.parse(fs.readFileSync(path.join(here, 'probe.json'), 'utf8')) : null;
export const probeLogit = (e) => {
  if (PROBE.W1) {
    const H = PROBE.b1.length; let z = PROBE.b2;
    for (let k = 0; k < H; k++) { let a = PROBE.b1[k]; const o = k * 512; for (let j = 0; j < 512; j++) a += PROBE.W1[o + j] * e[j] * PROBE.scale; if (a > 0) z += PROBE.w2[k] * a; }
    return z;
  }
  let z = PROBE.b; for (let j = 0; j < 512; j++) z += PROBE.w[j] * e[j] * PROBE.scale; return z;
};
export const probe = (e) => 1 / (1 + Math.exp(-(probeLogit(e) + (PROBE.offset || 0))));
export const COCO = { 0: 'person', 24: 'backpack', 26: 'handbag', 28: 'suitcase', 25: 'umbrella', 30: 'skis', 34: 'baseball bat', 38: 'tennis racket', 42: 'fork', 43: 'knife', 44: 'spoon', 67: 'cell phone', 76: 'scissors', 79: 'toothbrush' };
const pick = (env, a, b) => process.env[env] || (fs.existsSync(path.join(MODELS, a)) ? a : b);
const DET = pick('DET_MODEL', 'yolox_tiny.onnx', 'yolox_s.onnx');
export const CFG = {
  detModel: DET, size: DET.includes('tiny') || DET.includes('nano') ? 416 : 640,
  visModel: pick('VIS_MODEL', 'clip-vision.onnx', 'clip-vision.int8.onnx'),
  personConf: 0.3, objConf: 0.04, nms: 0.45, minPersonH: 0.06,
  persons: PROBE?.persons ?? 2, srcs: PROBE?.srcs ?? ['hand'], objKinds: PROBE?.objKinds ?? [], maxObj: PROBE?.maxObj ?? 0,
  handPersons: Number(process.env.KNIFE_HAND_PERSONS ?? 2),
  p1Both: Number(process.env.KNIFE_P1_BOTH ?? 1),
  stage: Number(process.env.KNIFE_STAGE ?? 0.95),
  waistPersons: Number(process.env.KNIFE_WAIST_PERSONS ?? 1),
  stretch: Number(process.env.KNIFE_STRETCH ?? 0.12),
  early: Number(process.env.KNIFE_EARLY ?? 0),
  temp: 100,
  threshold: 0.5,
  cacheKey: `v5-${PROBE?.W1 ? 'mlp' : 'lin'}-${(PROBE?.offset ?? 0).toFixed(3)}-h${process.env.KNIFE_HAND_PERSONS ?? 2}-b${process.env.KNIFE_P1_BOTH ?? 1}-g${process.env.KNIFE_STAGE ?? 0.95}-w${process.env.KNIFE_WAIST_PERSONS ?? 1}-s${process.env.KNIFE_STRETCH ?? 0.12}-e${process.env.KNIFE_EARLY ?? 0}`,
};

let ort = null, det = null, vis = null, loading = null;
const threads = Math.min(8, Number(process.env.ORT_THREADS) || (process.platform === 'darwin' ? 8 : 4));
export const load = () => (loading ||= (async () => {
  ort = (await import('onnxruntime-node')).default;
  const o = { graphOptimizationLevel: 'all', intraOpNumThreads: threads, interOpNumThreads: 1, executionProviders: ['cpu'],
    extra: { session: { intra_op: { allow_spinning: '0' }, inter_op: { allow_spinning: '0' } } } };
  det = await ort.InferenceSession.create(path.join(MODELS, CFG.detModel), o);
  vis = await ort.InferenceSession.create(path.join(MODELS, CFG.visModel), o);
  await det.run({ [det.inputNames[0]]: new ort.Tensor('float32', new Float32Array(3 * CFG.size * CFG.size).fill(114), [1, 3, CFG.size, CFG.size]) });
  await vis.run({ pixel_values: new ort.Tensor('float32', new Float32Array(6 * 3 * 224 * 224), [6, 3, 224, 224]) });
})());

function letterbox(img, S) {
  const r = Math.min(S / img.w, S / img.h);
  const sw = Math.round(img.w * r), sh = Math.round(img.h * r), plane = S * S;
  const small = resample(img, [0, 0, img.w, img.h], sw, sh).rgba;
  const x = new Float32Array(3 * plane).fill(114);
  for (let yy = 0; yy < sh; yy++) for (let xx = 0; xx < sw; xx++) { const i = (yy * sw + xx) * 4, o = yy * S + xx; x[o] = small[i + 2]; x[plane + o] = small[i + 1]; x[2 * plane + o] = small[i]; }
  return { x, r };
}
function decodeYolox(d, r, img, S, objConf) {
  const cand = [];
  let a = 0;
  for (const st of [8, 16, 32]) {
    const g = S / st;
    for (let gy = 0; gy < g; gy++) for (let gx = 0; gx < g; gx++, a++) {
      const o = a * 85, obj = d[o + 4];
      if (obj < objConf) continue;
      const cx = (d[o] + gx) * st, cy = (d[o + 1] + gy) * st, w = Math.exp(d[o + 2]) * st, h = Math.exp(d[o + 3]) * st;
      const x0 = Math.max(0, (cx - w / 2) / r), y0 = Math.max(0, (cy - h / 2) / r);
      const box = [x0, y0, Math.min(img.w, (cx + w / 2) / r) - x0, Math.min(img.h, (cy + h / 2) / r) - y0];
      if (box[2] < 3 || box[3] < 3) continue;
      for (const k in COCO) {
        const s = obj * d[o + 5 + Number(k)];
        if (s >= (k === '0' ? CFG.personConf : objConf)) cand.push({ kind: COCO[k], box, score: s });
      }
    }
  }
  cand.sort((p, q) => q.score - p.score);
  const keep = [];
  for (const c of cand) if (!keep.some((k) => k.kind === c.kind && iou(k.box, c.box) > CFG.nms)) keep.push(c);
  return keep.map((k) => ({ ...k, box: k.box.map(Math.round), score: +k.score.toFixed(3) }));
}
export async function detectObjects(img, objConf = CFG.objConf) {
  await load();
  const { x, r } = letterbox(img, CFG.size);
  const res = await det.run({ [det.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, CFG.size, CFG.size]) });
  return decodeYolox(res[det.outputNames[0]].data, r, img, CFG.size, objConf);
}

export function meanLuma(img) {
  let s = 0, n = 0;
  for (let i = 0; i < img.rgba.length; i += 28) { s += 0.299 * img.rgba[i] + 0.587 * img.rgba[i + 1] + 0.114 * img.rgba[i + 2]; n++; }
  return s / n / 255;
}

const MEAN = [0.48145466, 0.4578275, 0.40821073], STD = [0.26862954, 0.26130258, 0.27577711];
const GAMMA = Uint8Array.from({ length: 256 }, (_, v) => Math.round(255 * (v / 255) ** 0.5));
export async function embedCrops(img, boxes, { enhance = false, stretch = false } = {}) {
  await load();
  const S = 224, plane = S * S, out = [];
  const B = CFG.visModel.includes('int8') ? 1 : 16;
  for (let b0 = 0; b0 < boxes.length; b0 += B) {
    const batch = boxes.slice(b0, b0 + B);
    const x = new Float32Array(batch.length * 3 * plane);
    batch.forEach((box, k) => {
      const r = resample(img, box, S, S).rgba;
      if (enhance) enhanceInPlace(r);
      if (stretch) stretchInPlace(r);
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
export function cropContrast(img, box) {
  const r = resample(img, box, 64, 64).rgba; let s = 0, s2 = 0;
  for (let i = 0; i < r.length; i += 4) { const y = (r[i] * 77 + r[i + 1] * 150 + r[i + 2] * 29) >> 8; s += y; s2 += y * y; }
  const n = r.length / 4, m = s / n; return Math.sqrt(Math.max(0, s2 / n - m * m)) / 255;
}
function stretchInPlace(rgba) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < rgba.length; i += 4) hist[(rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8]++;
  const n = rgba.length / 4; let lo = 0, hi = 255, acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > n * 0.01) { lo = v; break; } }
  acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > n * 0.01) { hi = v; break; } }
  if (hi - lo < 20) return;
  const k = 255 / (hi - lo);
  for (let i = 0; i < rgba.length; i += 4) for (let c = 0; c < 3; c++) rgba[i + c] = Math.max(0, Math.min(255, (rgba[i + c] - lo) * k));
}
function enhanceInPlace(rgba) {
  for (let i = 0; i < rgba.length; i += 4) for (let c = 0; c < 3; c++) rgba[i + c] = GAMMA[rgba[i + c]];
  const hist = new Uint32Array(256);
  for (let i = 0; i < rgba.length; i += 4) hist[(rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8]++;
  const n = rgba.length / 4; let lo = 0, hi = 255, acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > n * 0.01) { lo = v; break; } }
  acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > n * 0.01) { hi = v; break; } }
  if (hi - lo < 40) return;
  const k = 255 / (hi - lo);
  for (let i = 0; i < rgba.length; i += 4) for (let c = 0; c < 3; c++) rgba[i + c] = Math.max(0, Math.min(255, (rgba[i + c] - lo) * k));
}

export function score(e, prompts = PROMPTS, temp = CFG.temp) {
  const logits = prompts.map((p) => { let s = 0; for (let i = 0; i < 512; i++) s += p.v[i] * e[i]; return temp * s; });
  const m = Math.max(...logits), ex = logits.map((l) => Math.exp(l - m)), Z = ex.reduce((a, b) => a + b, 0);
  const byKind = {};
  prompts.forEach((p, i) => { byKind[p.k] = (byKind[p.k] || 0) + ex[i] / Z; });
  const alt = Object.entries(byKind).filter(([k]) => !['blade', 'partial', 'other'].includes(k)).sort((a, b) => b[1] - a[1])[0] || ['other', 0];
  let altT = '', bestP = -1; prompts.forEach((p, i) => { if (p.k === alt[0] && ex[i] > bestP) { bestP = ex[i]; altT = p.t; } });
  const full = byKind.blade || 0, part = byKind.partial || 0;
  return { blade: +(full + part).toFixed(3), partial: part > full, alt: alt[0], altT, altP: +alt[1].toFixed(3) };
}

export function handZones(p) {
  const [x, y, w, h] = p.box;
  const side = Math.max(w * 1.1, h * 0.55);
  const cy = y + h * 0.55;
  return [[x + w * 0.15 - side / 2, cy - side / 2, side, side], [x + w * 0.85 - side / 2, cy - side / 2, side, side]].map((b) => b.map(Math.round));
}
export function bodyZones(p) {
  const [x, y, w, h] = p.box, sq = (cx, cy, s) => [cx - s / 2, cy - s / 2, s, s].map(Math.round);
  return { waist: sq(x + w / 2, y + h * 0.52, Math.max(w * 0.9, h * 0.3)), upper: sq(x + w / 2, y + h * 0.33, Math.max(w * 1.15, h * 0.42)) };
}
const BAGS = ['backpack', 'handbag', 'suitcase'];
export function candidates(img, dets) {
  const persons = dets.filter((d) => d.kind === 'person' && d.box[3] > img.h * CFG.minPersonH).sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3]);
  const out = [];
  persons.slice(0, CFG.persons).forEach((p, pi) => {
    if (CFG.srcs.includes('hand') && pi < CFG.handPersons) {
      if (pi > 0 && CFG.p1Both) { const [x, y, w, h] = p.box, side = Math.max(w * 1.6, h * 0.6); out.push({ src: 'hand', person: pi, side: 'B', det: p.score, box: [x + w / 2 - side / 2, y + h * 0.55 - side / 2, side, side].map(Math.round) }); }
      else handZones(p).forEach((z, k) => out.push({ src: 'hand', person: pi, side: k ? 'R' : 'L', det: p.score, box: z }));
    }
    const b = bodyZones(p);
    for (const k of ['waist', 'upper']) if (CFG.srcs.includes(k) && (k !== 'waist' || pi < CFG.waistPersons)) out.push({ src: k, person: pi, det: p.score, box: b[k] });
  });
  const thin = dets.filter((d) => d.kind !== 'person' && !BAGS.includes(d.kind) && d.score >= CFG.objConf).slice(0, 4)
    .filter((d) => CFG.objKinds.includes(d.kind)).slice(0, CFG.maxObj);
  thin.forEach((o) => out.push({ src: 'object', kind: o.kind, det: o.score, box: squareBox(o.box, 0.35, Math.min(img.w, img.h) * 0.08).map(Math.round), objBox: o.box }));
  return { persons, cands: out };
}

async function localize(img, c, objects, enhance) {
  const [zx, zy, zw] = c.box;
  const inZone = objects.filter((o) => o.kind !== 'person' && !BAGS.includes(o.kind) && o.box[2] * o.box[3] < zw * zw * 0.6
    && o.box[0] + o.box[2] / 2 > zx && o.box[0] + o.box[2] / 2 < zx + zw && o.box[1] + o.box[3] / 2 > zy && o.box[1] + o.box[3] / 2 < zy + zw);
  if (inZone.length) { c.tight = inZone.sort((a, b) => b.score - a.score)[0].box; c.loc = 'object'; return; }
  const s = zw * 0.6, d = (zw - s) / 2;
  c.tight = [zx + d, zy + d, s, s].map(Math.round); c.loc = 'center';
}

let chain = Promise.resolve(), inflight = 0;
export const pending = () => inflight;
export function analyze(buf, opts = {}) {
  inflight++;
  const job = chain.then(() => analyzeNow(buf, opts)).finally(() => { inflight--; });
  chain = job.catch((error) => error);
  return job;
}

async function analyzeNow(buf) {
  await load();
  const t0 = performance.now(), c0 = process.cpuUsage();
  const img = decodeJpeg(buf);
  const dets = await detectObjects(img);
  const luma = meanLuma(img), enhance = false;
  const { persons, cands } = candidates(img, dets);
  const t1 = performance.now();
  const judge = (e, c) => {
    const z = score(e), x = score(e, EXPLAIN), lg = PROBE ? probeLogit(e) : -99, p = PROBE ? 1 / (1 + Math.exp(-(lg + (PROBE.offset || 0)))) : 0;
    const zz = c.src === 'hand' ? z.blade : 0;
    return { blade: Math.floor(Math.max(zz, p) * 1000) / 1000,
      zeroShot: z.blade, zz, probe: +p.toFixed(3), logit: +lg.toFixed(3), alt: x.alt, altT: x.altT, altP: x.altP,
      partial: c.src === 'waist' || (zz < CFG.threshold && p >= CFG.threshold) };
  };
  const boxes = cands.map((c) => c.box);
  let done = cands.length;
  if (CFG.early && CFG.visModel.includes('int8')) {
    done = 0;
    for (const c of cands) { Object.assign(c, judge((await embedCrops(img, [c.box], { enhance }))[0], c)); delete c.zz; done++; if (c.blade >= CFG.early) break; }
  } else if (CFG.stage) {
    const first = cands.map((c, i) => (c.person === undefined || c.person === 0 ? i : -1)).filter((i) => i >= 0), rest = cands.map((_, i) => i).filter((i) => !first.includes(i));
    const E1 = first.length ? await embedCrops(img, first.map((i) => boxes[i]), { enhance }) : [];
    first.forEach((i, k) => { Object.assign(cands[i], judge(E1[k], cands[i])); delete cands[i].zz; });
    const sure = first.some((i) => cands[i].blade >= CFG.stage);
    const E2 = rest.length && !sure ? await embedCrops(img, rest.map((i) => boxes[i]), { enhance }) : [];
    rest.forEach((i, k) => { if (E2[k]) { Object.assign(cands[i], judge(E2[k], cands[i])); delete cands[i].zz; } else cands[i].skipped = true; });
    for (let i = cands.length - 1; i >= 0; i--) if (cands[i].skipped) { cands.splice(i, 1); boxes.splice(i, 1); }
    done = cands.length;
  } else {
    const E = boxes.length ? await embedCrops(img, boxes, { enhance }) : [];
    cands.forEach((c, i) => { Object.assign(c, judge(E[i], c)); delete c.zz; });
  }
  const low = CFG.stretch ? boxes.map((b, i) => (i < done && cropContrast(img, b) < CFG.stretch ? i : -1)).filter((i) => i >= 0) : [];
  const L2 = low, E2 = L2.length ? await embedCrops(img, L2.map((i) => boxes[i]), { stretch: true }) : [];
  L2.forEach((i, k) => {
    const c = cands[i], r2 = judge(E2[k], c); delete r2.zz;
    if (r2.blade > c.blade || r2.logit > c.logit) Object.assign(c, { ...r2, blade: Math.max(c.blade, r2.blade), logit: Math.max(c.logit, r2.logit), zeroShot: Math.max(c.zeroShot, r2.zeroShot), stretched: true });
  });
  cands.splice(done);
  for (const c of cands.filter((x) => x.blade >= Math.min(CFG.threshold, 0.3))) {
    if (c.src === 'object') { c.tight = c.objBox; c.loc = 'object'; } else await localize(img, c, dets, enhance);
    delete c.objBox;
  }
  cands.forEach((c) => delete c.objBox);
  const t2 = performance.now();
  return { w: img.w, h: img.h, cands, persons: persons.slice(0, 4).map((p) => ({ box: p.box, score: p.score })), luma: +luma.toFixed(2), enhanced: enhance,
    ms: { detect: Math.round(t1 - t0), stretched: cands.filter((c) => c.stretched).length, verify: Math.round(t2 - t1), total: Math.round(t2 - t0), crops: cands.length, cpu: Math.round((process.cpuUsage(c0).user + process.cpuUsage(c0).system) / 1000), threads }, model: `${CFG.detModel.replace('.onnx', '')} + Chinese-CLIP ViT-B/16 int8` };
}
