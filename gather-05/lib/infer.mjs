import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jpeg from 'jpeg-js';

const MODELS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'models');
const IMAGENET_MEAN = [0.485, 0.456, 0.406];
const IMAGENET_STD = [0.229, 0.224, 0.225];
const DETECTOR_SIDE = 640;
const LETTERBOX_GREY = 114 / 255;
const LINUX_THREADS = 8;

export const CFG = {
  denseSwitch: 170,
  probeSide: 512,
  sparseUseDetector: 12,
  densityMaxSide: 768,
  detConf: 0.3,
  detIou: 0.5,
};

let ort;
let sessions = null;
let loading = null;
let provider = 'cpu';

async function makeSession(file) {
  const modelPath = path.join(MODELS_DIR, file);
  const threads = Number(process.env.ORT_THREADS) || (process.platform === 'darwin' ? 0 : LINUX_THREADS);
  const options = { graphOptimizationLevel: 'all', intraOpNumThreads: threads };
  const isMacDetector = process.platform === 'darwin' && process.env.COREML !== '0' && file.startsWith('yolo');
  if (isMacDetector) {
    try {
      const session = await ort.InferenceSession.create(modelPath, { ...options, executionProviders: ['coreml', 'cpu'] });
      provider = 'coreml+cpu';
      return session;
    } catch (error) {
      console.warn(`CoreML 不可用，改用 CPU / CoreML unavailable, using CPU: ${error.message}`);
    }
  }
  return ort.InferenceSession.create(modelPath, { ...options, executionProviders: ['cpu'] });
}

export function load() {
  loading ||= loadModels();
  return loading;
}

async function loadModels() {
  ort = (await import('onnxruntime-node')).default;
  sessions = {
    dense: await makeSession('DM-Count_SHA.int8.onnx'),
    street: await makeSession('DM-Count_SHB.int8.onnx'),
    detector: await makeSession('yolo11n.onnx'),
  };
  return sessions;
}

export const providerName = () => provider;

export function decodeJpeg(buffer) {
  const image = jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 60, maxMemoryUsageInMB: 512 });
  return { w: image.width, h: image.height, rgba: image.data };
}

function toTensor(source, width, height, { normalize, box }) {
  const out = new Float32Array(3 * width * height);
  const plane = width * height;
  const channelValue = (value, channel) => (normalize ? (value - IMAGENET_MEAN[channel]) / IMAGENET_STD[channel] : value);
  if (!box && source.w === width && source.h === height) {
    for (let i = 0; i < plane; i++) for (let c = 0; c < 3; c++) out[c * plane + i] = channelValue(source.rgba[i * 4 + c] / 255, c);
    return out;
  }
  const [offsetX, offsetY, innerW, innerH] = box || [0, 0, width, height];
  if (!normalize) out.fill(LETTERBOX_GREY);
  const scaleX = source.w / innerW, scaleY = source.h / innerH;
  for (let y = 0; y < innerH; y++) {
    const fy = Math.max(0, (y + 0.5) * scaleY - 0.5);
    const y0 = Math.min(source.h - 1, Math.floor(fy)), y1 = Math.min(source.h - 1, y0 + 1), wy = fy - y0;
    for (let x = 0; x < innerW; x++) {
      const fx = Math.max(0, (x + 0.5) * scaleX - 0.5);
      const x0 = Math.min(source.w - 1, Math.floor(fx)), x1 = Math.min(source.w - 1, x0 + 1), wx = fx - x0;
      const i00 = (y0 * source.w + x0) * 4, i01 = (y0 * source.w + x1) * 4, i10 = (y1 * source.w + x0) * 4, i11 = (y1 * source.w + x1) * 4;
      const target = (y + offsetY) * width + (x + offsetX);
      for (let c = 0; c < 3; c++) {
        const top = source.rgba[i00 + c] * (1 - wx) + source.rgba[i01 + c] * wx;
        const bottom = source.rgba[i10 + c] * (1 - wx) + source.rgba[i11 + c] * wx;
        out[c * plane + target] = channelValue((top * (1 - wy) + bottom * wy) / 255, c);
      }
    }
  }
  return out;
}

async function density(session, image, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(image.w, image.h));
  const width = Math.max(64, Math.round((image.w * scale) / 32) * 32);
  const height = Math.max(64, Math.round((image.h * scale) / 32) * 32);
  const input = new ort.Tensor('float32', toTensor(image, width, height, { normalize: true }), [1, 3, height, width]);
  const result = await session.run({ [session.inputNames[0]]: input });
  const output = result[session.outputNames[0]];
  const [, , gh, gw] = output.dims;
  const data = Float32Array.from(output.data);
  let sum = 0;
  for (const value of data) sum += value;
  return { gw, gh, data, sum };
}

function iou(a, b) {
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return inter / (a[2] * a[3] + b[2] * b[3] - inter + 1e-9);
}

async function detectPeople(session, image) {
  const scale = Math.min(DETECTOR_SIDE / image.w, DETECTOR_SIDE / image.h);
  const innerW = Math.round(image.w * scale), innerH = Math.round(image.h * scale);
  const offsetX = Math.floor((DETECTOR_SIDE - innerW) / 2), offsetY = Math.floor((DETECTOR_SIDE - innerH) / 2);
  const tensor = toTensor(image, DETECTOR_SIDE, DETECTOR_SIDE, { normalize: false, box: [offsetX, offsetY, innerW, innerH] });
  const input = new ort.Tensor('float32', tensor, [1, 3, DETECTOR_SIDE, DETECTOR_SIDE]);
  const result = await session.run({ [session.inputNames[0]]: input });
  const output = result[session.outputNames[0]];
  const anchors = output.dims[2], values = output.data;
  const candidates = [];
  for (let i = 0; i < anchors; i++) {
    const personScore = values[4 * anchors + i];
    if (personScore < CFG.detConf) continue;
    const cx = values[i], cy = values[anchors + i], w = values[2 * anchors + i], h = values[3 * anchors + i];
    candidates.push([(cx - w / 2 - offsetX) / scale, (cy - h / 2 - offsetY) / scale, w / scale, h / scale, personScore]);
  }
  candidates.sort((a, b) => b[4] - a[4]);
  const kept = [];
  for (const candidate of candidates) if (!kept.some((k) => iou(k, candidate) > CFG.detIou)) kept.push(candidate);
  return kept.map((b) => [Math.round(b[0]), Math.round(b[1]), Math.round(b[2]), Math.round(b[3]), Math.round(b[4] * 100) / 100]);
}

let chain = Promise.resolve();
let inflight = 0;
export const pending = () => inflight;

export function analyze(buffer, options = {}) {
  const queuedAt = performance.now();
  inflight++;
  const job = chain.then(() => analyzeNow(buffer, { ...options, queuedAt })).finally(() => { inflight--; });
  chain = job.catch(() => undefined);
  return job;
}

export function packDensity({ gw, gh, data }) {
  let max = 0;
  for (const value of data) if (value > max) max = value;
  const bytes = Buffer.alloc(data.length);
  const factor = max > 0 ? 255 / max : 0;
  for (let i = 0; i < data.length; i++) bytes[i] = Math.round(data[i] * factor);
  return { gw, gh, scale: max, b64: bytes.toString('base64') };
}

async function analyzeNow(buffer, { mode = 'auto', boxes: wantBoxes = true, maxSide = CFG.densityMaxSide, queuedAt } = {}) {
  const models = await load();
  const t0 = performance.now();
  const image = decodeJpeg(buffer);
  const t1 = performance.now();
  let map, model;
  if (mode === 'dense') { map = await density(models.dense, image, maxSide); model = 'SHA'; }
  else if (mode === 'street') { map = await density(models.street, image, maxSide); model = 'SHB'; }
  else {
    const probe = await density(models.dense, image, CFG.probeSide);
    if (probe.sum > CFG.denseSwitch) { map = probe; model = 'SHA'; }
    else { map = await density(models.street, image, maxSide); model = 'SHB'; }
  }
  const t2 = performance.now();
  const isSparse = map.sum < CFG.sparseUseDetector;
  const boxes = wantBoxes || isSparse ? await detectPeople(models.detector, image) : [];
  const t3 = performance.now();
  const useDetector = isSparse && boxes.length > 0;
  const ms = { queue: queuedAt ? Math.round(t0 - queuedAt) : 0, decode: Math.round(t1 - t0), density: Math.round(t2 - t1), detect: Math.round(t3 - t2) };
  ms.total = ms.decode + ms.density + (useDetector ? ms.detect : 0);
  return {
    w: image.w, h: image.h,
    count: Math.round((useDetector ? boxes.length : map.sum) * 10) / 10,
    densitySum: Math.round(map.sum * 10) / 10,
    detCount: boxes.length,
    method: useDetector ? 'detector' : 'density', model, size: maxSide,
    density: packDensity(map),
    boxes,
    ms,
    load: Math.round(os.loadavg()[0] * 10) / 10, cores: os.cpus().length,
  };
}
