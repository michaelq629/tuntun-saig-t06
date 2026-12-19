// #07 cross-camera trajectory: appearance-only re-identification of a person or an object.
// Every detected region (person, suitcase, backpack, handbag, bicycle / e-bike, motorcycle) keeps
//   - a 512-d Chinese-CLIP image embedding of its crop (whole body, faces are 10-20 px and never isolated),
//   - a colour signature: hue/brightness histograms of the upper and lower half after grey-world white balance.
// A query region is compared with every region of the same family across all cameras; no face, no identity.
import ort from 'onnxruntime-node';
import { load, embedRegions } from './models.mjs';
import { resample, squareBox } from './image.mjs';

// COCO class ids used by YOLOX-s
export const CLASSES = { 0: 'person', 1: 'bicycle', 3: 'motorcycle', 24: 'backpack', 26: 'handbag', 28: 'suitcase' };
export const ZH = { person: '行人', bicycle: '自行车/电动车', motorcycle: '电动车/摩托', backpack: '背包', handbag: '手提包', suitcase: '行李箱' };
/** Regions compared with each other: a person with people; any vehicle with vehicles; any bag with bags. */
export const family = (k) => (k === 'person' ? 'person' : k === 'bicycle' || k === 'motorcycle' ? 'vehicle' : 'bag');

const iou = (a, b) => {
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]), x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1); return i / (a[2] * a[3] + b[2] * b[3] - i);
};

/** YOLOX-s: people and the object classes above. [{kind, box:[x,y,w,h], score}] */
export async function detect(img, { conf = 0.35, objConf = 0.3, minHeight = 0.12, max = 14 } = {}) {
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
  for (const st of [8, 16, 32]) {
    const g = S / st;
    for (let gy = 0; gy < g; gy++) for (let gx = 0; gx < g; gx++, a++) {
      const o = a * 85;
      for (const c of Object.keys(CLASSES)) {
        const score = d[o + 4] * d[o + 5 + +c];
        if (score < (+c === 0 ? conf : objConf)) continue;
        const cx = (d[o] + gx) * st, cy = (d[o + 1] + gy) * st, w = Math.exp(d[o + 2]) * st, h = Math.exp(d[o + 3]) * st;
        cand.push({ kind: CLASSES[c], b: [(cx - w / 2) / r, (cy - h / 2) / r, w / r, h / r], score });
      }
    }
  }
  cand.sort((p, q) => q.score - p.score);
  const keep = [];
  for (const c of cand) if (!keep.some((k) => family(k.kind) === family(c.kind) && iou(k.b, c.b) > 0.45)) keep.push(c);
  const clip = ({ kind, b, score }) => { const x0 = Math.max(0, b[0]), y0 = Math.max(0, b[1]); return { kind, box: [x0, y0, Math.min(img.w, b[0] + b[2]) - x0, Math.min(img.h, b[1] + b[3]) - y0].map(Math.round), score: Math.round(score * 100) / 100 }; };
  const people = keep.filter((k) => k.kind === 'person').map(clip).filter((p) => p.box[3] >= minHeight * img.h);
  const objs = keep.filter((k) => k.kind !== 'person').map(clip).filter((p) => p.box[3] >= 0.06 * img.h);
  const area = (p) => p.box[2] * p.box[3];
  return [...people.sort((p, q) => area(q) - area(p)).slice(0, max), ...objs.sort((p, q) => area(q) - area(p)).slice(0, 6)];
}

// ---- colour signature -------------------------------------------------------------------------------
const HB = 12; // 12 hue bins for coloured pixels + 3 brightness bins (dark / mid / light) for grey pixels
export const CDIM = 2 * (HB + 3);

/** Grey-world gains for the whole frame (corrects the orange street-lamp cast at night). */
export function whiteBalance(img) {
  const s = [0, 0, 0]; let n = 0;
  for (let i = 0; i < img.rgba.length; i += 4 * 7) { s[0] += img.rgba[i]; s[1] += img.rgba[i + 1]; s[2] += img.rgba[i + 2]; n++; }
  const m = (s[0] + s[1] + s[2]) / 3 / n;
  return s.map((v) => Math.max(0.6, Math.min(1.6, m / (v / n || 1))));
}

function hist(img, [x, y, w, h], gain, out, off) {
  const W = 24, H = 32, r = resample(img, [x + w * 0.2, y, w * 0.6, h], W, H).rgba; // central 60 %: less background
  let n = 0;
  for (let i = 0; i < W * H; i++) {
    const R = Math.min(255, r[i * 4] * gain[0]) / 255, G = Math.min(255, r[i * 4 + 1] * gain[1]) / 255, B = Math.min(255, r[i * 4 + 2] * gain[2]) / 255;
    const mx = Math.max(R, G, B), mn = Math.min(R, G, B), v = mx, sat = mx ? (mx - mn) / mx : 0;
    if (sat > 0.28 && v > 0.18) {
      let hue = mx === R ? (G - B) / (mx - mn) : mx === G ? 2 + (B - R) / (mx - mn) : 4 + (R - G) / (mx - mn);
      hue = ((hue * 60) + 360) % 360;
      out[off + Math.floor(hue / (360 / HB)) % HB] += 1;
    } else out[off + HB + (v < 0.3 ? 0 : v < 0.65 ? 1 : 2)] += 1;
    n++;
  }
  for (let k = 0; k < HB + 3; k++) out[off + k] /= n;
}

/** Upper half (torso / top of the object) and lower half (legs / wheels) histograms, each sums to 1. */
export function colours(img, box, gain) {
  const [x, y, w, h] = box, out = new Float32Array(CDIM);
  hist(img, [x, y + h * 0.15, w, h * 0.4], gain, out, 0);
  hist(img, [x, y + h * 0.55, w, h * 0.4], gain, out, HB + 3);
  return out;
}

/** Histogram intersection averaged over the two halves, 0..1. */
export function colourSim(a, ao, b, bo) {
  let s = 0; for (let k = 0; k < CDIM; k++) s += Math.min(a[ao + k], b[bo + k]); return s / 2;
}

/** Index one decoded image: regions, CLIP vectors (regions x 512) and colour signatures (regions x CDIM). */
export async function indexRegions(img, regions, { tight = false } = {}) {
  const gain = whiteBalance(img);
  // tight: the box only, letterboxed on grey (what the index uses after scripts/reindex.mjs); else #09's square crop
  const vecs = tight ? await embedTight(img, regions.map((r) => r.box)) : await embedRegions(img, regions.map((r) => squareBox(r.box)));
  return { vectors: Float32Array.from(vecs.flatMap((v) => [...v])), colours: Float32Array.from(regions.flatMap((r) => [...colours(img, r.box, gain)])), layouts: Float32Array.from(regions.flatMap((r) => [...layout(img, r.box, gain)])) };
}

// 为什么 0.7 / 0.3：CLIP 认“是什么样的人/物”（儿童、羽绒服、拉杆箱），颜色布局认“哪里是什么颜色”。
// 在 32 次自测上扫过 0.3–1.0（scripts/eval.mjs --weights）：0.65–0.7 一段都在 80% 左右，单用任何一种都明显更差。
// 紧贴人框的裁剪（tight）在同一份数据上没有更好，所以索引仍用正方形裁剪（与 #09 相同）。
export const WEIGHTS = { clip: 0.7, layout: 0.3 };
/** Combined appearance similarity of region i of entry e with a query {vec, col, lay}. */
export function similarity(e, i, q) {
  let dot = 0; const o = i * 512; for (let k = 0; k < 512; k++) dot += e.vectors[o + k] * q.vec[k];
  const lay = layoutSim(q.lay, 0, e.layouts, i * LDIM);
  const col = colourSim(e.colours, i * CDIM, q.col, 0);
  return { score: WEIGHTS.clip * dot + WEIGHTS.layout * lay, clip: dot, layout: lay, colour: col };
}

const MEAN = [0.48145466, 0.4578275, 0.40821073], STD = [0.26862954, 0.26130258, 0.27577711];
/** CLIP input for a tight crop: the box (5 % margin) scaled to fit 224 x 224, letterboxed on neutral grey. */
export function tightTensor(img, [x, y, w, h]) {
  const S = 224, m = 0.05, bx = x - w * m, by = y - h * m, bw = w * (1 + 2 * m), bh = h * (1 + 2 * m);
  const sc = S / Math.max(bw, bh), dw = Math.max(1, Math.round(bw * sc)), dh = Math.max(1, Math.round(bh * sc));
  const r = resample(img, [bx, by, bw, bh], dw, dh).rgba, ox = (S - dw) >> 1, oy = (S - dh) >> 1;
  const t = new Float32Array(3 * S * S);
  for (let c = 0; c < 3; c++) t.fill((0.5 - MEAN[c]) / STD[c], c * S * S, (c + 1) * S * S);
  for (let yy = 0; yy < dh; yy++) for (let xx = 0; xx < dw; xx++) { const i = (yy * dw + xx) * 4, o = (yy + oy) * S + xx + ox; for (let c = 0; c < 3; c++) t[c * S * S + o] = (r[i + c] / 255 - MEAN[c]) / STD[c]; }
  return t;
}

// ---- spatial colour layout ------------------------------------------------------------------------------
// A tight box (central 70 % of the width) shrunk to LW x LH cells, each cell's average colour in CIE Lab after
// white balance. Keeps WHERE each colour is: red top over blue jeans with yellow straps differs from red jeans.
export const LW = 3, LH = 8, LDIM = LW * LH * 3;
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fLab = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
function lab(r, g, b) {
  const R = lin(r), G = lin(g), B = lin(b);
  const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505, Y = 0.2126 * R + 0.7152 * G + 0.0722 * B, Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089;
  return [116 * fLab(Y) - 16, 500 * (fLab(X) - fLab(Y)), 200 * (fLab(Y) - fLab(Z))];
}
export function layout(img, [x, y, w, h], gain) {
  const r = resample(img, [x + w * 0.15, y, w * 0.7, h], LW, LH).rgba, out = new Float32Array(LDIM);
  for (let i = 0; i < LW * LH; i++) {
    const [L, A, B] = lab(Math.min(1, r[i * 4] * gain[0] / 255), Math.min(1, r[i * 4 + 1] * gain[1] / 255), Math.min(1, r[i * 4 + 2] * gain[2] / 255));
    out[i * 3] = L * 0.5; out[i * 3 + 1] = A; out[i * 3 + 2] = B; // lightness counts half: lighting changes it most
  }
  return out;
}
/** Layout similarity 0..1: per cell, the closest colour within one row up/down (posture / crop jitter). */
export function layoutSim(a, ao, b, bo) {
  let s = 0;
  for (let yy = 0; yy < LH; yy++) for (let xx = 0; xx < LW; xx++) {
    let best = 1e9; const i = ao + (yy * LW + xx) * 3;
    for (let dy = -1; dy <= 1; dy++) { const y2 = yy + dy; if (y2 < 0 || y2 >= LH) continue; const j = bo + (y2 * LW + xx) * 3; const d = Math.hypot(a[i] - b[j], a[i + 1] - b[j + 1], a[i + 2] - b[j + 2]); if (d < best) best = d; }
    s += Math.exp(-best / 25);
  }
  return s / (LW * LH);
}

/** Tight-crop CLIP vectors for boxes (see tightTensor), batched. */
export async function embedTight(img, boxes) {
  const s = await load(), S = 224, out = [];
  for (let b0 = 0; b0 < boxes.length; b0 += 8) {
    const batch = boxes.slice(b0, b0 + 8), x = new Float32Array(batch.length * 3 * S * S);
    batch.forEach((box, k) => x.set(tightTensor(img, box), k * 3 * S * S));
    const res = await s.vision.run({ pixel_values: new ort.Tensor('float32', x, [batch.length, 3, S, S]) });
    for (let k = 0; k < batch.length; k++) { const v = Float32Array.from(res.image_embeds.data.subarray(k * 512, (k + 1) * 512)); let q = 0; for (const a of v) q += a * a; q = Math.sqrt(q) || 1; out.push(v.map((a) => a / q)); }
  }
  return out;
}


/**
 * Adaptive light correction for a QUERY image (夜间白平衡 / 去雾): when the frame is dark, has a strong colour cast
 * (orange street lamps) or low contrast (fog), stretch each channel from its 1st to 99th percentile to the full range.
 * Applied to EVERY image (library and query alike) so both sides always match; on a normal daylight frame the
 * stretch is nearly a no-op. `reason` says why the frame needed it (shown to the user). Returns { img, applied, reason }.
 */
export function normalizeLight(img) {
  const H = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)]; let n = 0;
  for (let i = 0; i < img.rgba.length; i += 4 * 3) { H[0][img.rgba[i]]++; H[1][img.rgba[i + 1]]++; H[2][img.rgba[i + 2]]++; n++; }
  const pct = (h, p) => { let s = 0; for (let v = 0; v < 256; v++) { s += h[v]; if (s >= p * n) return v; } return 255; };
  const lo = H.map((h) => pct(h, 0.01)), hi = H.map((h) => pct(h, 0.99)), med = H.map((h) => pct(h, 0.5));
  const lum = 0.3 * med[0] + 0.59 * med[1] + 0.11 * med[2];
  const cast = Math.max(...med) / Math.max(1, Math.min(...med));
  const spread = Math.min(...hi.map((v, c) => v - lo[c]));
  const reason = lum < 70 ? 'dark' : cast > 1.6 ? 'cast' : spread < 150 ? 'low-contrast' : null;
  // 为什么每张图都做：只校正一部分图时，同一个人“校正过”和“没校正”的两张图反而对不上（自测里实测掉分）。
  // 1–99% 拉伸对正常白天的图几乎不改变，对夜间 / 偏色 / 雾天的图效果明显。reason 只用来提示用户。
  const out = new Uint8ClampedArray(img.rgba.length);
  const lut = [0, 1, 2].map((c) => { const t = new Uint8ClampedArray(256), a = lo[c], b = Math.max(a + 20, hi[c]); for (let v = 0; v < 256; v++) t[v] = ((v - a) / (b - a)) * 255; return t; });
  for (let i = 0; i < img.rgba.length; i += 4) { out[i] = lut[0][img.rgba[i]]; out[i + 1] = lut[1][img.rgba[i + 1]]; out[i + 2] = lut[2][img.rgba[i + 2]]; out[i + 3] = 255; }
  return { img: { w: img.w, h: img.h, rgba: out }, applied: true, reason };
}
