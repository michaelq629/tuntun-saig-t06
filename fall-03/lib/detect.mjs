// 本地离线人体姿态估计（ONNX Runtime，无 PyTorch、无网络）。
// 模型：RTMO-s（OpenMMLab MMPose，Apache-2.0），单阶段多人姿态：一次推理同时给出人框 + 17 个 COCO 关键点。
// 输入 640×640 BGR 0–255，左上角对齐缩放，空白填 114；输出已在模型内做完 NMS（end2end）。
// 不做人脸识别：只用关键点的几何位置（角度、高度），不提取任何外貌或身份特征。
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jpeg from 'jpeg-js';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODEL = process.env.MODEL_FILE || path.join(here, '..', 'models', 'rtmo-s.onnx');
export const CFG = { size: 640, conf: 0.3 };

let ort = null; // 延迟加载：原生库被拦时网页仍能打开
let loading = null;
export const load = () => (loading ||= (async () => {
  ort = (await import('onnxruntime-node')).default;
  // 演示机是共享的：线程数默认 4（ORT_THREADS 可改）；macOS 用系统默认
  const threads = Number(process.env.ORT_THREADS) || (process.platform === 'darwin' ? 0 : 4);
  return ort.InferenceSession.create(MODEL, { graphOptimizationLevel: 'all', intraOpNumThreads: threads, interOpNumThreads: 1, executionProviders: ['cpu'] });
})());

export function decodeJpeg(buf) {
  const img = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 40, maxMemoryUsageInMB: 512 });
  return { w: img.width, h: img.height, rgba: img.data };
}

// 双线性缩放到 S×S 左上角，BGR 平面，填充 114（RTMO 的 BottomupResize 预处理）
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
        out[(2 - k) * plane + o] = v; // RGB → BGR
      }
    }
  }
  return { tensor: out, r };
}

// 推理串行：一次只跑一张，共享机器上内存和 CPU 都可控
let chain = Promise.resolve();
let inflight = 0;
export const pending = () => inflight;
export function detect(buf, opts = {}) {
  const queuedAt = performance.now(); inflight++;
  const job = chain.then(() => detectNow(buf, opts, queuedAt)).finally(() => { inflight--; });
  chain = job.catch(() => {});
  return job;
}

const r1 = (v) => Math.round(v * 10) / 10;
async function detectNow(buf, { conf = CFG.conf } = {}, queuedAt = performance.now()) {
  const s = await load();
  const t0 = performance.now();
  const img = decodeJpeg(buf);
  const t1 = performance.now();
  const { tensor, r } = letterbox(img, CFG.size);
  const res = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', tensor, [1, 3, CFG.size, CFG.size]) });
  const t2 = performance.now();
  const dets = res.dets.data, kps = res.keypoints.data, n = res.dets.dims[1], K = res.keypoints.dims[2];
  const people = [];
  for (let i = 0; i < n; i++) {
    const score = dets[i * 5 + 4];
    if (score < conf) continue;
    const x0 = Math.max(0, dets[i * 5] / r), y0 = Math.max(0, dets[i * 5 + 1] / r);
    const x1 = Math.min(img.w, dets[i * 5 + 2] / r), y1 = Math.min(img.h, dets[i * 5 + 3] / r);
    if (x1 - x0 < 4 || y1 - y0 < 4) continue;
    const kp = [];
    for (let k = 0; k < K; k++) { const o = (i * K + k) * 3; kp.push([r1(kps[o] / r), r1(kps[o + 1] / r), Math.round(Math.min(1, kps[o + 2]) * 100) / 100]); }
    people.push({ box: [x0, y0, x1 - x0, y1 - y0].map(Math.round), score: Math.round(score * 100) / 100, kp });
  }
  const t3 = performance.now();
  const ms = { queue: Math.round(t0 - queuedAt), decode: Math.round(t1 - t0), model: Math.round(t2 - t1), post: Math.round(t3 - t2) };
  ms.total = ms.decode + ms.model + ms.post;
  return { w: img.w, h: img.h, people, ms, model: 'RTMO-s 640' };
}
