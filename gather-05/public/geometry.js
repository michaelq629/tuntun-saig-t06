export function inPoly(x, y, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi) ins = !ins;
  }
  return ins;
}
export const inZone = (x, y, poly, exclude = []) => inPoly(x, y, poly) && !exclude.some((e) => inPoly(x, y, e));
export function zoneCount(res, poly, exclude = []) {
  if (res.method === 'detector') return res.boxes.filter((b) => inZone((b[0] + b[2] / 2) / res.w, (b[1] + b[3]) / res.h, poly, exclude)).length;
  const { gw, gh, data } = res.density; let s = 0;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const v = data[y * gw + x]; if (v > 0 && inZone((x + 0.5) / gw, (y + 0.5) / gh, poly, exclude)) s += v; }
  return s;
}
export const FULL = [[0, 0], [1, 0], [1, 1], [0, 1]];
