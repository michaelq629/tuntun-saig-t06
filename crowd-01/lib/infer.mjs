// Local, offline inference with ONNX Runtime (no PyTorch, no network).
// - DM-Count (VGG19 density regression), INT8, two weight sets:
//     SHB = street scenes, medium density; SHA = very dense crowds.
// - YOLO11n person detector (COCO class 0) for sparse scenes, boxes and entrance tracking.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// onnxruntime-node is loaded inside load(), so a blocked native library cannot stop the web server from starting.
let ort;
import jpeg from 'jpeg-js';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(here, '..', 'models');
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

// Thresholds of the automatic model choice (see docs: measured on ShanghaiTech A/B test sets).
// 中文：自动选模型的依据——超密集权重在人挤人的照片上准，街道权重在一般街景上准；
// 用 197 张测试图比过，“先用超密集模型 512 像素快速估一次，>170 人就用它”两类误差都最低（12.5%）。
export const CFG = {
  // Model choice (fitted on 197 ShanghaiTech A+B test images): the dense-crowd model at 512 px is a cheap probe;
  // above this count the scene is a dense crowd and the probe is the answer, otherwise the street model runs at full size.
  denseSwitch: 170,
  probeSide: 512,
  sparseUseDetector: 12, // below this density count, trust the detector if it found people
  densityMaxSide: 768, // longest side fed to the density model (multiple of 32)
  detConf: 0.3,
  detIou: 0.5,
};

let sessions = null;
let provider = 'cpu';
async function makeSession(file) {
  const p = path.join(MODELS, file);
  // 8 threads: steadier than all 20 logical cores on the shared Linux demo host (E-cores + other users); macOS uses the default.
// 中文：演示服务器与别的项目共用 CPU，线程开满反而互相抢；固定 8 线程时间更稳。Mac 用默认值。
  const threads = Number(process.env.ORT_THREADS) || (process.platform === 'darwin' ? 0 : 8);
  const opts = { graphOptimizationLevel: 'all', intraOpNumThreads: threads };
  if (process.platform === 'darwin' && process.env.CROWD_COREML !== '0' && file.startsWith('yolo')) {
    // Apple Silicon: the detector (fp32) can use CoreML; density models are INT8 and run fastest on CPU.
    try { const s = await ort.InferenceSession.create(p, { ...opts, executionProviders: ['coreml', 'cpu'] }); provider = 'coreml+cpu'; return s; } catch { /* fall back */ }
  }
  return ort.InferenceSession.create(p, { ...opts, executionProviders: ['cpu'] });
}

let loading = null;
export function load() { return (loading ||= loadNow()); }
async function loadNow() {
  ort = (await import('onnxruntime-node')).default;
  const t = Date.now();
  sessions = {
    sha: await makeSession('DM-Count_SHA.int8.onnx'),
    shb: await makeSession('DM-Count_SHB.int8.onnx'),
    det: await makeSession('yolo11n.onnx'),
  };
  sessions.loadMs = Date.now() - t;
  return sessions;
}
export const providerName = () => provider;

export function decodeJpeg(buf) {
  const img = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 60, maxMemoryUsageInMB: 512 });
  return { w: img.width, h: img.height, rgba: img.data };
}

// Bilinear resize of an RGBA image into a CHW float tensor, optionally normalised, letterboxed into (W,H).
function toTensor(src, W, H, { norm, box }) {
  const out = new Float32Array(3 * W * H);
  if (!box && src.w === W && src.h === H) { // fast path: the browser already sent the model size
    const plane = W * H, d = src.rgba;
    for (let i = 0; i < plane; i++) for (let c = 0; c < 3; c++) { const v = d[i * 4 + c] / 255; out[c * plane + i] = norm ? (v - MEAN[c]) / STD[c] : v; }
    return out;
  }
  const [ox, oy, sw, sh] = box || [0, 0, W, H]; // region of the output that holds the image
  if (!norm) out.fill(114 / 255);
  const plane = W * H;
  const sx = src.w / sw, sy = src.h / sh;
  for (let y = 0; y < sh; y++) {
    const fy = Math.max(0, (y + 0.5) * sy - 0.5);
    const y0 = Math.min(src.h - 1, Math.floor(fy)), y1 = Math.min(src.h - 1, y0 + 1), wy = fy - y0;
    for (let x = 0; x < sw; x++) {
      const fx = Math.max(0, (x + 0.5) * sx - 0.5);
      const x0 = Math.min(src.w - 1, Math.floor(fx)), x1 = Math.min(src.w - 1, x0 + 1), wx = fx - x0;
      const i00 = (y0 * src.w + x0) * 4, i01 = (y0 * src.w + x1) * 4, i10 = (y1 * src.w + x0) * 4, i11 = (y1 * src.w + x1) * 4;
      const o = (y + oy) * W + (x + ox);
      for (let c = 0; c < 3; c++) {
        const v = (src.rgba[i00 + c] * (1 - wx) + src.rgba[i01 + c] * wx) * (1 - wy) + (src.rgba[i10 + c] * (1 - wx) + src.rgba[i11 + c] * wx) * wy;
        out[c * plane + o] = norm ? (v / 255 - MEAN[c]) / STD[c] : v / 255;
      }
    }
  }
  return out;
}

// 中文：DM-Count 输出 1/8 分辨率的密度图，每个格子是“这里有几个人”的小数，全部加起来就是人数。
// 输入边长取 32 的倍数（VGG 下采样要求）；浏览器已缩到 768，这里通常不用再缩放。
async function density(sess, img, maxSide) {
  const sc = Math.min(1, maxSide / Math.max(img.w, img.h));
  const W = Math.max(64, Math.round((img.w * sc) / 32) * 32);
  const H = Math.max(64, Math.round((img.h * sc) / 32) * 32);
  const x = new ort.Tensor('float32', toTensor(img, W, H, { norm: true }), [1, 3, H, W]);
  const r = await sess.run({ [sess.inputNames[0]]: x });
  const d = r[sess.outputNames[0]];
  const [, , gh, gw] = d.dims;
  const data = Float32Array.from(d.data);
  let sum = 0;
  for (const v of data) sum += v;
  return { gw, gh, data, sum, inW: W, inH: H };
}

function iou(a, b) {
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return inter / (a[2] * a[3] + b[2] * b[3] - inter + 1e-9);
}

async function detect(sess, img) {
  const S = 640;
  const sc = Math.min(S / img.w, S / img.h);
  const sw = Math.round(img.w * sc), sh = Math.round(img.h * sc);
  const ox = Math.floor((S - sw) / 2), oy = Math.floor((S - sh) / 2);
  const x = new ort.Tensor('float32', toTensor(img, S, S, { norm: false, box: [ox, oy, sw, sh] }), [1, 3, S, S]);
  const r = await sess.run({ [sess.inputNames[0]]: x });
  const o = r[sess.outputNames[0]]; // [1, 84, N]
  const N = o.dims[2], d = o.data;
  const cand = [];
  for (let i = 0; i < N; i++) {
    const s = d[4 * N + i]; // class 0 = person
    if (s < CFG.detConf) continue;
    const cx = d[i], cy = d[N + i], w = d[2 * N + i], h = d[3 * N + i];
    cand.push([(cx - w / 2 - ox) / sc, (cy - h / 2 - oy) / sc, w / sc, h / sc, s]);
  }
  cand.sort((a, b) => b[4] - a[4]);
  const keep = [];
  for (const c of cand) if (!keep.some((k) => iou(k, c) > CFG.detIou)) keep.push(c);
  return keep.map((b) => [Math.round(b[0]), Math.round(b[1]), Math.round(b[2]), Math.round(b[3]), Math.round(b[4] * 100) / 100]);
}

// Serialise inference: one image at a time keeps memory modest on small machines.
let chain = Promise.resolve();
let inflight = 0;
export const pending = () => inflight; // background work (cache warm-up) waits while users are being served
export function analyze(buf, opts = {}) {
  const queuedAt = performance.now(); inflight++;
  const job = chain.then(() => analyzeNow(buf, { ...opts, queuedAt })).finally(() => { inflight--; });
  chain = job.catch(() => {});
  return job;
}

// Density map as uint8 + base64 (≈10 KB instead of ≈40 KB of JSON floats): value = byte / 255 × scale.
// 中文：密度图按 0–255 量化再 base64，网络传输从约 40 KB 降到约 10 KB（慢网速也能快速出结果）。
function packDensity(d) {
  let max = 0; for (const v of d.data) if (v > max) max = v;
  const q = Buffer.alloc(d.data.length); const k = max > 0 ? 255 / max : 0;
  for (let i = 0; i < d.data.length; i++) q[i] = Math.round(d.data[i] * k);
  return { gw: d.gw, gh: d.gh, scale: max, b64: q.toString('base64') };
}

// boxes: also return person boxes for display (timed separately; they only enter the count in sparse scenes).
// Crop of an RGBA image; roi = [x0, y0, x1, y1] in 0-1 image coordinates.
function crop(img, roi) {
  const x0 = Math.max(0, Math.floor(roi[0] * img.w)), y0 = Math.max(0, Math.floor(roi[1] * img.h));
  const x1 = Math.min(img.w, Math.ceil(roi[2] * img.w)), y1 = Math.min(img.h, Math.ceil(roi[3] * img.h));
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0); const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) rgba.set(img.rgba.subarray(((y0 + y) * img.w + x0) * 4, ((y0 + y) * img.w + x0 + w) * 4), y * w * 4);
  return { w, h, rgba, x0, y0 };
}

// roi: optional region around an entrance line; the detector runs again on that crop, where people appear 2-3x
// larger than in the 640-px whole-frame pass, so far fewer small people are missed for in/out counting.
async function analyzeNow(buf, { mode = 'auto', boxes: wantBoxes = true, maxSide = CFG.densityMaxSide, roi = null, queuedAt } = {}) {
  const s = await load();
  const t0 = performance.now();
  const queue = queuedAt ? Math.round(t0 - queuedAt) : 0;
  const img = decodeJpeg(buf);
  const t1 = performance.now();
  let dens, model;
  if (mode === 'dense') { dens = await density(s.sha, img, maxSide); model = 'SHA'; }
  else if (mode === 'street') { dens = await density(s.shb, img, maxSide); model = 'SHB'; }
  else {
    const probe = await density(s.sha, img, CFG.probeSide);
    if (probe.sum > CFG.denseSwitch) { dens = probe; model = 'SHA'; } else { dens = await density(s.shb, img, maxSide); model = 'SHB'; }
  }
  const t2 = performance.now();
// 中文：人很少时密度图容易把背景当人，逐个数人框更准；人多时人框会互相遮挡漏检，用密度图。
  const sparse = dens.sum < CFG.sparseUseDetector;
  const boxes = wantBoxes || sparse ? await detect(s.det, img) : [];
  let roiBoxes = null;
// 中文：出入口线附近裁出来再检测一遍——整张图缩到 640 像素时远处的人太小，单独放大后漏检少一半左右。
  if (roi) { const c = crop(img, roi); roiBoxes = (await detect(s.det, c)).map(([x, y, w, h, sc]) => [x + c.x0, y + c.y0, w, h, sc]); }
  const t3 = performance.now();
  const useDet = sparse && boxes.length > 0;
  const ms = { queue, decode: Math.round(t1 - t0), density: Math.round(t2 - t1), detect: Math.round(t3 - t2) };
  ms.total = ms.decode + ms.density + (useDet ? ms.detect : 0); // time to the count (what the ≤1 s criterion measures)
  return {
    w: img.w, h: img.h,
    count: Math.round((useDet ? boxes.length : dens.sum) * 10) / 10,
    densitySum: Math.round(dens.sum * 10) / 10,
    detCount: boxes.length,
    method: useDet ? 'detector' : 'density', model, size: maxSide,
    density: packDensity(dens),
    boxes, roiBoxes,
    ms,
    load: Math.round(os.loadavg()[0] * 10) / 10, cores: os.cpus().length,
  };
}
