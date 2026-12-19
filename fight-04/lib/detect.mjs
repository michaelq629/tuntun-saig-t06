import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeJpeg, resample, iou } from './image.mjs';
import { HEAD, blendFight } from './head.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = process.env.MODELS_DIR || path.join(here, '..', 'models');
export const PROMPTS = JSON.parse(fs.readFileSync(path.join(here, 'prompt-embeds.json'), 'utf8'));
const pick = (env, a, b) => process.env[env] || (fs.existsSync(path.join(MODELS, a)) ? a : b);
const DET = pick('DET_MODEL', 'yolox_tiny.onnx', 'yolox_s.onnx');
const LETTERBOX_FILL = 114;
const YOLO_STRIDES = [8, 16, 32];
const YOLO_VALUES_PER_ANCHOR = 85;
const MIN_PERSON_WIDTH_PX = 3;
const MAX_PERSONS = 30;
const GROUP_MIN_HEIGHT_RATIO = 0.55;
const GROUP_SIDE_MARGIN = 0.3;
const GROUP_MIN_VERTICAL_OVERLAP = 0.4;
const WIDE_BOX_ASPECT = 0.75;
const CROP_SCALE = 1.8;
const CLIP_SIZE = 224;
const EMBED_DIM = 512;
const CLIP_MEAN = [0.48145466, 0.4578275, 0.40821073], CLIP_STD = [0.26862954, 0.26130258, 0.27577711];
const DEFAULT_THREADS = 2, MAX_THREADS = 8;
export const CFG = {
  detModel: DET, size: DET.includes('tiny') || DET.includes('nano') ? 416 : 640,
  visModel: pick('VIS_MODEL', 'clip-vision.int8.onnx', 'clip-vision.onnx'),
  personConf: 0.25, nms: 0.45, minPersonH: 0.05,
  maxGroups: 1,
  temp: 100,
  cacheKey: 'v4',
};

let ort = null, det = null, vis = null, loading = null;
const threads = Math.min(MAX_THREADS, Number(process.env.ORT_THREADS) || DEFAULT_THREADS);
export const load = () => (loading ||= (async () => {
  ort = (await import('onnxruntime-node')).default;
  const sessionOptions = { graphOptimizationLevel: 'all', intraOpNumThreads: threads, interOpNumThreads: 1, executionProviders: ['cpu'], extra: { session: { intra_op: { allow_spinning: '0' }, inter_op: { allow_spinning: '0' } } } };
  det = await ort.InferenceSession.create(path.join(MODELS, CFG.detModel), sessionOptions);
  vis = await ort.InferenceSession.create(path.join(MODELS, CFG.visModel), sessionOptions);
  await det.run({ [det.inputNames[0]]: new ort.Tensor('float32', new Float32Array(3 * CFG.size * CFG.size).fill(LETTERBOX_FILL), [1, 3, CFG.size, CFG.size]) });
  await vis.run({ pixel_values: new ort.Tensor('float32', new Float32Array(3 * CLIP_SIZE * CLIP_SIZE), [1, 3, CLIP_SIZE, CLIP_SIZE]) });
})());

function letterbox(img, size) {
  const scale = Math.min(size / img.w, size / img.h);
  const scaledW = Math.round(img.w * scale), scaledH = Math.round(img.h * scale), plane = size * size;
  const small = resample(img, [0, 0, img.w, img.h], scaledW, scaledH).rgba;
  const tensor = new Float32Array(3 * plane).fill(LETTERBOX_FILL);
  for (let y = 0; y < scaledH; y++) for (let x = 0; x < scaledW; x++) { const i = (y * scaledW + x) * 4, o = y * size + x; tensor[o] = small[i + 2]; tensor[plane + o] = small[i + 1]; tensor[2 * plane + o] = small[i]; }
  return { tensor, scale };
}
function decodePersons(raw, scale, img, size, conf = CFG.personConf) {
  const candidates = [];
  let anchor = 0;
  for (const stride of YOLO_STRIDES) {
    const cells = size / stride;
    for (let gy = 0; gy < cells; gy++) for (let gx = 0; gx < cells; gx++, anchor++) {
      const o = anchor * YOLO_VALUES_PER_ANCHOR, score = raw[o + 4] * raw[o + 5];
      if (score < conf) continue;
      const cx = (raw[o] + gx) * stride, cy = (raw[o + 1] + gy) * stride, w = Math.exp(raw[o + 2]) * stride, h = Math.exp(raw[o + 3]) * stride;
      const x0 = Math.max(0, (cx - w / 2) / scale), y0 = Math.max(0, (cy - h / 2) / scale);
      const box = [x0, y0, Math.min(img.w, (cx + w / 2) / scale) - x0, Math.min(img.h, (cy + h / 2) / scale) - y0];
      if (box[3] < img.h * CFG.minPersonH || box[2] < MIN_PERSON_WIDTH_PX) continue;
      candidates.push({ box, score });
    }
  }
  candidates.sort((p, q) => q.score - p.score);
  const keep = [];
  for (const c of candidates) if (!keep.some((k) => iou(k.box, c.box) > CFG.nms)) keep.push(c);
  return keep.slice(0, MAX_PERSONS).map((k) => ({ box: k.box.map(Math.round), score: +k.score.toFixed(3) }));
}
async function detectPersons(img) {
  await load();
  const { tensor, scale } = letterbox(img, CFG.size);
  const outputs = await det.run({ [det.inputNames[0]]: new ort.Tensor('float32', tensor, [1, 3, CFG.size, CFG.size]) });
  return decodePersons(outputs[det.outputNames[0]].data, scale, img, CFG.size);
}

export function groupPersons(persons) {
  const n = persons.length, parent = persons.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const near = (a, b) => {
    const [ax, ay, aw, ah] = a.box, [bx, by, bw, bh] = b.box;
    if (Math.min(ah, bh) / Math.max(ah, bh) < GROUP_MIN_HEIGHT_RATIO) return false;
    const margin = GROUP_SIDE_MARGIN * Math.max(ah, bh);
    const overlapX = Math.min(ax + aw + margin, bx + bw + margin) - Math.max(ax - margin, bx - margin);
    const overlapY = Math.min(ay + ah, by + bh) - Math.max(ay, by);
    return overlapX > 0 && overlapY > GROUP_MIN_VERTICAL_OVERLAP * Math.min(ah, bh);
  };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (near(persons[i], persons[j])) parent[find(i)] = find(j);
  const groups = new Map();
  persons.forEach((p, i) => { const root = find(i); if (!groups.has(root)) groups.set(root, []); groups.get(root).push(p); });
  const out = [];
  for (const members of groups.values()) {
    const wide = members.length === 1 && members[0].box[2] / members[0].box[3] > WIDE_BOX_ASPECT;
    if (members.length < 2 && !wide) continue;
    const x0 = Math.min(...members.map((m) => m.box[0])), y0 = Math.min(...members.map((m) => m.box[1]));
    const x1 = Math.max(...members.map((m) => m.box[0] + m.box[2])), y1 = Math.max(...members.map((m) => m.box[1] + m.box[3]));
    out.push({ box: [x0, y0, x1 - x0, y1 - y0], n: wide ? 2 : members.length, wide, area: members.reduce((a, m) => a + m.box[2] * m.box[3], 0) });
  }
  return out.sort((a, b) => b.area - a.area).slice(0, CFG.maxGroups);
}
export function groupCrop([x, y, w, h], img) {
  const side = Math.min(Math.max(w, h) * CROP_SCALE, Math.max(img.w, img.h));
  return [x + w / 2 - side / 2, y + h / 2 - side / 2, side, side].map(Math.round);
}

async function embedCrops(img, boxes) {
  await load();
  const plane = CLIP_SIZE * CLIP_SIZE;
  const tensor = new Float32Array(boxes.length * 3 * plane);
  boxes.forEach((box, k) => {
    const pixels = resample(img, box, CLIP_SIZE, CLIP_SIZE).rgba;
    for (let i = 0; i < plane; i++) for (let c = 0; c < 3; c++) tensor[k * 3 * plane + c * plane + i] = (pixels[i * 4 + c] / 255 - CLIP_MEAN[c]) / CLIP_STD[c];
  });
  const outputs = await vis.run({ pixel_values: new ort.Tensor('float32', tensor, [boxes.length, 3, CLIP_SIZE, CLIP_SIZE]) });
  const embeddings = [];
  for (let k = 0; k < boxes.length; k++) {
    const embedding = Float32Array.from(outputs.image_embeds.data.subarray(k * EMBED_DIM, (k + 1) * EMBED_DIM));
    let norm = 0; for (const v of embedding) norm += v * v; norm = Math.sqrt(norm) || 1;
    for (let i = 0; i < EMBED_DIM; i++) embedding[i] /= norm;
    embeddings.push(embedding);
  }
  return embeddings;
}

export function score(embedding, prompts = PROMPTS, temp = CFG.temp) {
  const logits = prompts.map((p) => { let dot = 0; for (let i = 0; i < EMBED_DIM; i++) dot += p.v[i] * embedding[i]; return temp * dot; });
  const maxLogit = Math.max(...logits), ex = logits.map((l) => Math.exp(l - maxLogit));
  const promptsPerKind = {}, by = {};
  prompts.forEach((p) => { promptsPerKind[p.k] = (promptsPerKind[p.k] || 0) + 1; });
  prompts.forEach((p, i) => { by[p.k] = (by[p.k] || 0) + ex[i] / promptsPerKind[p.k]; });
  const total = Object.values(by).reduce((a, b) => a + b, 0);
  for (const k in by) by[k] /= total;
  for (const k in by) by[k] = +by[k].toFixed(3);
  const alt = Object.entries(by).filter(([k]) => k !== 'fight').sort((a, b) => b[1] - a[1])[0];
  return { fight: by.fight || 0, alt: alt[0], altP: alt[1], by };
}

export const modelLabel = () => `${CFG.detModel.replace('.onnx', '')} + Chinese-CLIP ViT-B/16 ${CFG.visModel.includes('int8') ? 'int8' : 'fp32'}`;

let inferenceQueue = Promise.resolve();
export function analyze(buf) {
  const job = inferenceQueue.then(() => analyzeNow(buf));
  inferenceQueue = job.catch((error) => error);
  return job;
}

async function analyzeNow(buf, keepEmb = false) {
  await load();
  const startedAt = performance.now();
  const img = decodeJpeg(buf);
  const persons = await detectPersons(img);
  const groups = groupPersons(persons);
  const detectedAt = performance.now();
  const boxes = groups.map((g) => groupCrop(g.box, img));
  const emb = boxes.length ? await embedCrops(img, boxes) : [];
  const verifiedAt = performance.now();
  scoreFrame(emb, groups);
  groups.forEach((g, i) => { g.crop = boxes[i]; });
  return {
    w: img.w, h: img.h,
    persons: persons.slice(0, MAX_PERSONS).map((p) => ({ box: p.box, score: p.score })),
    groups: groups.map(({ area, ...g }) => g),
    ...(keepEmb ? { emb: emb.map((embedding) => Array.from(embedding, (v) => +v.toFixed(4))) } : {}),
    ms: { detect: Math.round(detectedAt - startedAt), verify: Math.round(verifiedAt - detectedAt), total: Math.round(verifiedAt - startedAt), crops: boxes.length },
    model: modelLabel(),
  };
}
export function scoreFrame(emb, groups) {
  const useHead = HEAD && CFG.visModel === 'clip-vision.onnx';
  groups.forEach((g, i) => { const zeroShot = score(emb[i]); Object.assign(g, zeroShot, { zs: zeroShot.fight }, useHead ? { fight: +blendFight(zeroShot.fight, emb[i]).toFixed(4) } : {}); });
  return { groups };
}
export const analyzeWithEmb = (buf) => analyzeNow(buf, true);
