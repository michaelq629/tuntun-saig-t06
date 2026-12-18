// The snapshot attached to an alert for the #10 board: the frame scaled to 640 px wide with the matched
// person framed (neutral white frame), as a JPEG data URL under 200 KB.
import { decode, drawMatchBox, encodeJpeg, resample } from './image.mjs';

export function snapshotForBoard(buf, box) {
  const img = decode(buf);
  const W = Math.min(640, img.w), s = W / img.w;
  const small = resample(img, [0, 0, img.w, img.h], W, Math.round(img.h * s));
  if (box) drawMatchBox(small, box.map((v) => Math.round(v * s)));
  for (let q = 80; q >= 30; q -= 10) {
    const jpg = encodeJpeg(small, q);
    if (jpg.length <= 200 * 1024) return `data:image/jpeg;base64,${Buffer.from(jpg).toString('base64')}`;
  }
  return null;
}
