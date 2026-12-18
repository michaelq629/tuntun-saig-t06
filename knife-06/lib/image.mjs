// 纯 JS 图片解码 / 缩放 / 编码（jpeg-js），不依赖任何本地图像库，同一份 node_modules 在 Linux 和 macOS 都能跑。
import jpeg from 'jpeg-js';

export function decodeJpeg(buf) {
  const img = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 40, maxMemoryUsageInMB: 512 });
  return { w: img.width, h: img.height, rgba: img.data };
}
export const encodeJpeg = (img, q = 85) => Buffer.from(jpeg.encode({ width: img.w, height: img.h, data: img.rgba }, q).data);

/** 把 [x,y,w,h]（可超出边界，超出部分填灰）缩放成 W×H RGBA。缩小时按面积平均（不出锯齿），放大时双线性。 */
export function resample(src, [x, y, w, h], W, H, fill = [124, 116, 104]) {
  const out = new Uint8ClampedArray(W * H * 4);
  const sx = w / W, sy = h / H;
  const px = (ix, iy, c) => (ix < 0 || iy < 0 || ix >= src.w || iy >= src.h ? fill[c] : src.rgba[(iy * src.w + ix) * 4 + c]);
  for (let oy = 0; oy < H; oy++) {
    for (let ox = 0; ox < W; ox++) {
      const o = (oy * W + ox) * 4;
      if (sx > 1.5 || sy > 1.5) {
        // 大幅缩小：最多取 3×3 采样点平均，够抗锯齿又不慢
        for (let c = 0; c < 3; c++) {
          let s = 0;
          for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) s += px(Math.floor(x + (ox + (i + 0.5) / 3) * sx), Math.floor(y + (oy + (j + 0.5) / 3) * sy), c);
          out[o + c] = s / 9;
        }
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

/** 以框中心取正方形，再外扩 margin（给验证模型一点上下文：手、胳膊）。 */
export function squareBox([x, y, w, h], margin = 0.3, min = 0) {
  const side = Math.max(w, h, min) * (1 + margin);
  return [x + w / 2 - side / 2, y + h / 2 - side / 2, side, side];
}
export function iou(a, b) {
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]), x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1); return i / (a[2] * a[3] + b[2] * b[3] - i || 1);
}
