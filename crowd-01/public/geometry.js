// Zone geometry shared by the pages and the Node self-test scripts (no imports, so Node can load it).
// All points are 0-1 image coordinates.
export function inPoly(x, y, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi) ins = !ins;
  }
  return ins;
}
// People in a zone (zone points are 0-1 image coordinates).
// Density: sum of density-map cells whose centre is inside. Detector (sparse scenes): boxes whose foot point is inside.
// `exclude`: polygons left out (e.g. whitelisted queue/stage areas inside a whole-frame zone).
export const inZone = (x, y, poly, exclude = []) => inPoly(x, y, poly) && !exclude.some((e) => inPoly(x, y, e));
export function zoneCount(res, poly, exclude = []) {
  if (res.method === 'detector') return res.boxes.filter((b) => inZone((b[0] + b[2] / 2) / res.w, (b[1] + b[3]) / res.h, poly, exclude)).length;
  const { gw, gh, data } = res.density; let s = 0;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const v = data[y * gw + x]; if (v > 0 && inZone((x + 0.5) / gw, (y + 0.5) / gh, poly, exclude)) s += v; }
  return s;
}
export const FULL = [[0, 0], [1, 0], [1, 1], [0, 1]];

// Entrance counting over a whole sequence. Person boxes are linked into short tracks by nearest foot point
// (within 0.9 box heights; a track survives one missed frame). A track counts once each time its foot point moves
// from clearly one side of the line to clearly the other (margin 0.15 box heights, so standing on the line does not
// flicker) within the line's length. Only box positions are used: nobody is identified.
// results: [{ w, h, boxes, roiBoxes? }], line: [[x1, y1], [x2, y2]] (the "in" side is the left of x1→x2).
// Returns per frame { in, out, dIn, dOut } (cumulative and this frame).
export function lineCounts(results, line) {
  const [[x1, y1], [x2, y2]] = line; const L = Math.hypot(x2 - x1, y2 - y1) || 1e-9;
  const signed = (p) => ((x2 - x1) * (p[1] - y1) - (y2 - y1) * (p[0] - x1)) / L; // distance, >0 = "in" side
  const along = (p) => ((p[0] - x1) * (x2 - x1) + (p[1] - y1) * (y2 - y1)) / (L * L); // 0..1 along the line
  let tracks = []; let cin = 0, cout = 0; const out = [];
  results.forEach((r, k) => {
    const feet = (r.roiBoxes || r.boxes || []).map((b) => ({ p: [(b[0] + b[2] / 2) / r.w, (b[1] + b[3]) / r.h], h: b[3] / r.h }));
    const pairs = [];
    tracks.forEach((t, i) => feet.forEach((f, j) => { const d = Math.hypot(t.p[0] - f.p[0], t.p[1] - f.p[1]); if (d < Math.max(t.h, f.h) * 0.9 * (k - t.k)) pairs.push([d, i, j]); }));
    pairs.sort((a, b) => a[0] - b[0]);
    const ut = new Set(), uf = new Set(); let dIn = 0, dOut = 0;
    for (const [, i, j] of pairs) {
      if (ut.has(i) || uf.has(j)) continue; ut.add(i); uf.add(j);
      const t = tracks[i], f = feet[j]; const d = signed(f.p) / f.h; const s = Math.abs(d) > 0.15 ? Math.sign(d) : 0;
      const a = along(f.p);
      if (s && t.side && s !== t.side && a > -0.05 && a < 1.05) { if (s > 0) dIn++; else dOut++; }
      if (s) t.side = s;
      t.p = f.p; t.h = f.h; t.k = k;
    }
    feet.forEach((f, j) => { if (!uf.has(j)) { const d = signed(f.p) / f.h; tracks.push({ p: f.p, h: f.h, k, side: Math.abs(d) > 0.15 ? Math.sign(d) : 0 }); } });
    tracks = tracks.filter((t) => k - t.k <= 1);
    cin += dIn; cout += dOut; out.push({ in: cin, out: cout, dIn, dOut });
  });
  return out;
}
