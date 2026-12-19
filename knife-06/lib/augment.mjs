import { resample, decodeJpeg, encodeJpeg } from './image.mjs';

export function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const clone = (img) => ({ w: img.w, h: img.h, rgba: new Uint8ClampedArray(img.rgba) });
function boxBlurH(img, r) {
  const { w, h, rgba } = img, out = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < h; y++) for (let c = 0; c < 3; c++) {
    let acc = 0; const row = y * w * 4;
    for (let x = -r; x <= r; x++) acc += rgba[row + Math.min(w - 1, Math.max(0, x)) * 4 + c];
    for (let x = 0; x < w; x++) {
      out[row + x * 4 + c] = acc / (2 * r + 1);
      acc += rgba[row + Math.min(w - 1, x + r + 1) * 4 + c] - rgba[row + Math.max(0, x - r) * 4 + c];
    }
  }
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  img.rgba = out; return img;
}
function transpose(img) {
  const { w, h, rgba } = img, out = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = (y * w + x) * 4, b = (x * h + y) * 4; out[b] = rgba[a]; out[b + 1] = rgba[a + 1]; out[b + 2] = rgba[a + 2]; out[b + 3] = 255; }
  return { w: h, h: w, rgba: out };
}
const blur = (img, r) => transpose(boxBlurH(transpose(boxBlurH(img, r)), r));
const map = (img, f) => { const d = img.rgba; for (let i = 0; i < d.length; i += 4) { const [r, g, b] = f(d[i], d[i + 1], d[i + 2], i); d[i] = r; d[i + 1] = g; d[i + 2] = b; } return img; };

export const AUG = {
  rain(img, R) {
    const k = 0.7 + R() * 0.2; img = map(clone(img), (r, g, b) => [r * k, g * k, b * k]);
    const n = Math.floor((img.w * img.h) / (600 + R() * 900)), slant = 0.1 + R() * 0.35, d = img.rgba;
    for (let i = 0; i < n; i++) {
      let x = R() * img.w, y = R() * img.h; const L = img.h * (0.02 + R() * 0.08), a = 0.25 + R() * 0.3;
      for (let t = 0; t < L; t++, y++, x += slant) { if (y >= img.h || x >= img.w) break; const o = (Math.floor(y) * img.w + Math.floor(x)) * 4; for (let c = 0; c < 3; c++) d[o + c] = d[o + c] * (1 - a) + 220 * a; }
    }
    return blur(img, 1);
  },
  fog(img, R) { const a = 0.35 + R() * 0.3, g = 185 + R() * 35; return blur(map(clone(img), (r, gg, b) => [r * (1 - a) + g * a, gg * (1 - a) + g * a, b * (1 - a) + g * a]), 1 + Math.floor(R() * 2)); },
  night(img, R) { const k = 0.22 + R() * 0.2, n = 18 + R() * 20; return map(clone(img), (r, g, b) => { const e = (R() - 0.5) * n; return [r * k * 0.9 + e, g * k + e, b * k * 1.15 + 4 + e]; }); },
  blur(img, R) { return blur(clone(img), Math.max(2, Math.round(img.w / (180 + R() * 120)))); },
  lowres(img, R) { const f = 3 + Math.floor(R() * 3); const small = resample(img, [0, 0, img.w, img.h], Math.round(img.w / f), Math.round(img.h / f)); const back = resample(small, [0, 0, small.w, small.h], img.w, img.h); return decodeJpeg(encodeJpeg(back, 8 + Math.floor(R() * 12))); },
  motion(img, R) { return boxBlurH(clone(img), 2 + Math.floor(R() * 4)); },
  glare(img, R) { const cx = img.w * (0.2 + R() * 0.6), rad = img.w * (0.5 + R() * 0.4), s = 0.6 + R() * 0.3; return map(clone(img), (r, g, b, i) => { const p = i / 4, x = p % img.w, y = Math.floor(p / img.w), a = Math.max(0, 1 - Math.hypot(x - cx, y) / rad) * s; return [r + (255 - r) * a, g + (250 - g) * a, b + (235 - b) * a]; }); },
  overcast(img, R) { const c = 0.3 + R() * 0.25, k = 0.8 + R() * 0.15; return map(clone(img), (r, g, b) => [(r - 128) * c + 128 * k, (g - 128) * c + 128 * k, (b - 128) * c + 128 * k]); },
};
