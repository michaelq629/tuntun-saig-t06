export const DEFAULT_THRESHOLD = 0.5;
export function overlap(a, b) {
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]), x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return i / Math.min(a[2] * a[3], b[2] * b[3] || 1);
}
export function hits(res, threshold = DEFAULT_THRESHOLD) {
  const c = (res?.cands || []).filter((x) => x.blade >= threshold)
    .map((x) => ({ box: x.tight || x.box, score: x.blade, alt: x.alt, altT: x.altT, altP: x.altP, src: x.src, kind: x.kind, person: x.person, partial: !!x.partial }))
    .sort((a, b) => b.score - a.score);
  const out = [];
  for (const h of c) if (!out.some((o) => overlap(o.box, h.box) > 0.4 || (h.person !== undefined && o.person === h.person))) out.push(h);
  return out.slice(0, 3);
}
