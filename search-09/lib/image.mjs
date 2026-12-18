// Image decoding and resampling in pure JS (JPEG via jpeg-js, PNG via pngjs): no native image library,
// so the same node_modules runs on Linux and macOS.
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

const MAX_PIXELS = 40e6; // a 20 MB upload limit still allows huge decoded images; cap memory

/** Decode a JPEG or PNG buffer to RGBA. Throws a Chinese message for anything else. */
export function decode(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    const img = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: MAX_PIXELS / 1e6, maxMemoryUsageInMB: 768 });
    return { w: img.width, h: img.height, rgba: img.data };
  }
  if (buf.length > 24 && buf.slice(1, 4).toString() === 'PNG') {
    if (buf.readUInt32BE(16) * buf.readUInt32BE(20) > MAX_PIXELS) throw new Error('图片尺寸太大（上限 4000 万像素）');
    const p = PNG.sync.read(buf); return { w: p.width, h: p.height, rgba: p.data };
  }
  throw new Error('只支持 JPG / PNG 图片');
}

export const encodeJpeg = (img, quality = 85) => jpeg.encode({ width: img.w, height: img.h, data: img.rgba }, quality).data;

/**
 * Resample the region [x, y, w, h] of `src` (may extend past the edges; filled with `fill`) to W x H RGBA.
 * Area-averages when shrinking (no aliasing on 1280 px snapshots), bilinear when enlarging.
 */
export function resample(src, [x, y, w, h], W, H, fill = [124, 116, 104]) {
  const out = new Uint8ClampedArray(W * H * 4);
  const sx = w / W, sy = h / H;
  const px = (ix, iy, c) => (ix < 0 || iy < 0 || ix >= src.w || iy >= src.h ? fill[c] : src.rgba[(iy * src.w + ix) * 4 + c]);
  for (let oy = 0; oy < H; oy++) {
    for (let ox = 0; ox < W; ox++) {
      const o = (oy * W + ox) * 4;
      if (sx > 1 || sy > 1) {
        const x0 = Math.floor(x + ox * sx), x1 = Math.max(x0 + 1, Math.floor(x + (ox + 1) * sx));
        const y0 = Math.floor(y + oy * sy), y1 = Math.max(y0 + 1, Math.floor(y + (oy + 1) * sy));
        const n = (x1 - x0) * (y1 - y0);
        for (let c = 0; c < 3; c++) { let s = 0; for (let iy = y0; iy < y1; iy++) for (let ix = x0; ix < x1; ix++) s += px(ix, iy, c); out[o + c] = s / n; }
      } else {
        const fx = x + (ox + 0.5) * sx - 0.5, fy = y + (oy + 0.5) * sy - 0.5;
        const ix = Math.floor(fx), iy = Math.floor(fy), wx = fx - ix, wy = fy - iy;
        for (let c = 0; c < 3; c++) out[o + c] = (px(ix, iy, c) * (1 - wx) + px(ix + 1, iy, c) * wx) * (1 - wy) + (px(ix, iy + 1, c) * (1 - wx) + px(ix + 1, iy + 1, c) * wx) * wy;
      }
      out[o + 3] = 255;
    }
  }
  return { w: W, h: H, rgba: out };
}

/** Square box around [x, y, w, h] (person crops are tall; padding keeps the body's proportions for CLIP). */
export function squareBox([x, y, w, h], margin = 0.08) {
  const side = Math.max(w, h) * (1 + margin);
  return [x + w / 2 - side / 2, y + h / 2 - side / 2, side, side];
}

/**
 * Mark the matched person (in place) on exported / alert images: a white frame between two dark lines.
 * Neutral on purpose: a coloured frame would read as a clothing-colour label.
 */
export function drawMatchBox(img, box, thick = 3) {
  const [x, y, w, h] = box;
  drawBox(img, [x - 1, y - 1, w + 2, h + 2], [20, 20, 20], 1);
  drawBox(img, [x, y, w, h], [255, 255, 255], thick);
  drawBox(img, [x + thick, y + thick, w - 2 * thick, h - 2 * thick], [20, 20, 20], 1);
  return img;
}

/** Draw a rectangle outline (in place), clamped to the image. */
export function drawBox(img, box, color, thick = 3) {
  // clamp to the image so a bad box can never loop over more than the image's own pixels
  const x = Math.max(0, Math.min(img.w - 1, Math.round(box[0]))), y = Math.max(0, Math.min(img.h - 1, Math.round(box[1])));
  const w = Math.max(1, Math.min(img.w - 1 - x, Math.round(box[2]))), h = Math.max(1, Math.min(img.h - 1 - y, Math.round(box[3])));
  const set = (px, py) => { if (px < 0 || py < 0 || px >= img.w || py >= img.h) return; const i = (py * img.w + px) * 4; img.rgba[i] = color[0]; img.rgba[i + 1] = color[1]; img.rgba[i + 2] = color[2]; };
  for (let t = 0; t < thick; t++) {
    for (let px = x; px <= x + w; px++) { set(px, y + t); set(px, y + h - t); }
    for (let py = y; py <= y + h; py++) { set(x + t, py); set(x + w - t, py); }
  }
  return img;
}
