import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jpeg from 'jpeg-js';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODEL = process.env.MODEL_FILE || path.join(here, '..', 'models', 'rtmo-s.onnx');
export const CFG = { size: 640, conf: 0.3, tiles: process.env.TILES === '0' ? false : process.env.TILES === '1' ? true : 'auto', tileWhenSmall: 0.15 };

const LINUX_DEFAULT_THREADS = 4;
const LETTERBOX_FILL = 114;
const MIN_BOX_PX = 4;
const TILE_MIN_ASPECT = 1.2;
const TILE_WIDTH_RATIO = 0.56;
const TILE_MAX_PERSON_HEIGHT = 0.3;
const TILE_SEAM_MARGIN_PX = 2;
const TILE_MERGE_IOU = 0.25;
const MODEL_LABEL = 'RTMO-s 640';
const TILED_MODEL_LABEL = 'RTMO-s 640 + 2 tiles';

let ort = null;
let loading = null;
export const load = () => (loading ||= (async () => {
  ort = (await import('onnxruntime-node')).default;
  const threads = Number(process.env.ORT_THREADS) || (process.platform === 'darwin' ? 0 : LINUX_DEFAULT_THREADS);
  return ort.InferenceSession.create(MODEL, { graphOptimizationLevel: 'all', intraOpNumThreads: threads, interOpNumThreads: 1, executionProviders: ['cpu'] });
})());

function decodeJpeg(buf) {
  const img = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 40, maxMemoryUsageInMB: 512 });
  return { w: img.width, h: img.height, rgba: img.data };
}

function letterbox(img, size) {
  const scale = Math.min(size / img.w, size / img.h);
  const scaledW = Math.round(img.w * scale), scaledH = Math.round(img.h * scale), plane = size * size;
  const out = new Float32Array(3 * plane).fill(LETTERBOX_FILL);
  const stepX = img.w / scaledW, stepY = img.h / scaledH, pixels = img.rgba;
  for (let y = 0; y < scaledH; y++) {
    const fy = Math.max(0, (y + 0.5) * stepY - 0.5), y0 = Math.min(img.h - 1, Math.floor(fy)), y1 = Math.min(img.h - 1, y0 + 1), wy = fy - y0;
    for (let x = 0; x < scaledW; x++) {
      const fx = Math.max(0, (x + 0.5) * stepX - 0.5), x0 = Math.min(img.w - 1, Math.floor(fx)), x1 = Math.min(img.w - 1, x0 + 1), wx = fx - x0;
      const topLeft = (y0 * img.w + x0) * 4, topRight = (y0 * img.w + x1) * 4, bottomLeft = (y1 * img.w + x0) * 4, bottomRight = (y1 * img.w + x1) * 4, o = y * size + x;
      for (let channel = 0; channel < 3; channel++) {
        const value = (pixels[topLeft + channel] * (1 - wx) + pixels[topRight + channel] * wx) * (1 - wy) + (pixels[bottomLeft + channel] * (1 - wx) + pixels[bottomRight + channel] * wx) * wy;
        out[(2 - channel) * plane + o] = value;
      }
    }
  }
  return { tensor: out, scale };
}

let inferenceQueue = Promise.resolve();
let inflight = 0;
export const pending = () => inflight;
export function detect(buf, opts = {}) {
  const queuedAt = performance.now(); inflight++;
  const job = inferenceQueue.then(() => detectNow(buf, opts, queuedAt)).finally(() => { inflight--; });
  inferenceQueue = job.catch((error) => error);
  return job;
}

const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;

function crop(img, x0, y0, w, h) {
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) out.set(img.rgba.subarray(((y0 + y) * img.w + x0) * 4, ((y0 + y) * img.w + x0 + w) * 4), y * w * 4);
  return { w, h, rgba: out };
}

async function runOnce(session, img, conf, offsetX = 0, offsetY = 0) {
  const { tensor, scale } = letterbox(img, CFG.size);
  const outputs = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', tensor, [1, 3, CFG.size, CFG.size]) });
  const dets = outputs.dets.data, kps = outputs.keypoints.data, count = outputs.dets.dims[1], keypointCount = outputs.keypoints.dims[2];
  const people = [];
  for (let i = 0; i < count; i++) {
    const score = dets[i * 5 + 4];
    if (score < conf) continue;
    const x0 = Math.max(0, dets[i * 5] / scale), y0 = Math.max(0, dets[i * 5 + 1] / scale);
    const x1 = Math.min(img.w, dets[i * 5 + 2] / scale), y1 = Math.min(img.h, dets[i * 5 + 3] / scale);
    if (x1 - x0 < MIN_BOX_PX || y1 - y0 < MIN_BOX_PX) continue;
    const kp = [];
    for (let k = 0; k < keypointCount; k++) { const o = (i * keypointCount + k) * 3; kp.push([round1(kps[o] / scale + offsetX), round1(kps[o + 1] / scale + offsetY), round2(Math.min(1, kps[o + 2]))]); }
    people.push({ box: [x0 + offsetX, y0 + offsetY, x1 - x0, y1 - y0].map(Math.round), score: round2(score), kp });
  }
  return people;
}

const iou = (a, b) => {
  const ix = Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])), iy = Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
  const intersection = ix * iy; return intersection / (a[2] * a[3] + b[2] * b[3] - intersection);
};

async function tileCandidates(session, img, conf) {
  const out = [];
  if (img.w < img.h * TILE_MIN_ASPECT) return out;
  const tileW = Math.round(img.w * TILE_WIDTH_RATIO);
  for (const offsetX of [0, img.w - tileW]) {
    for (const p of await runOnce(session, crop(img, offsetX, 0, tileW, img.h), conf, offsetX, 0)) {
      const [x, , w, h] = p.box;
      if (h > img.h * TILE_MAX_PERSON_HEIGHT) continue;
      const cutBySeam = (offsetX > 0 && x <= offsetX + TILE_SEAM_MARGIN_PX) || (offsetX === 0 && x + w >= tileW - TILE_SEAM_MARGIN_PX);
      if (cutBySeam) continue;
      out.push({ ...p, tile: true });
    }
  }
  return out;
}

export function mergeTiles(people, cands) {
  const out = [...people];
  for (const p of [...cands].sort((a, b) => b.score - a.score)) if (!out.some((q) => iou(q.box, p.box) > TILE_MERGE_IOU)) out.push(p);
  return out;
}

export function needsTiles(people, imageHeight, tiles = CFG.tiles) {
  return tiles === true || (tiles === 'auto' && (!people.length || Math.max(...people.map((p) => p.box[3])) < CFG.tileWhenSmall * imageHeight));
}

export const modelLabel = (tiled) => (tiled ? TILED_MODEL_LABEL : MODEL_LABEL);

async function detectNow(buf, { conf = CFG.conf, tiles = CFG.tiles, only } = {}, queuedAt = performance.now()) {
  const session = await load();
  const startedAt = performance.now();
  const img = decodeJpeg(buf);
  const decodedAt = performance.now();
  const people = only === 'tiles' ? [] : await runOnce(session, img, conf);
  const tiled = needsTiles(people, img.h, tiles);
  const cands = tiled ? await tileCandidates(session, img, conf) : [];
  const finishedAt = performance.now();
  const ms = { queue: Math.round(startedAt - queuedAt), decode: Math.round(decodedAt - startedAt), model: Math.round(finishedAt - decodedAt), post: 0 };
  ms.total = ms.decode + ms.model + ms.post;
  return { w: img.w, h: img.h, people: mergeTiles(people, cands), cands, ms, model: modelLabel(tiled), tiled };
}
