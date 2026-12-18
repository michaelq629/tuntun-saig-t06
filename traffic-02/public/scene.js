// Result picture: the photo, boxes coloured by class, zones, prompts, and polygon drawing on top.
import { CLASSES, ZONE_TYPES } from '/rules.js';
import { L } from '/i18n.js';

const hexA = (hex, a) => `${hex}${Math.round(a * 255).toString(16).padStart(2, '0')}`;

// Labels never cover the street: by default only boxes; a tag appears for the box under the pointer (focus), for
// vehicles that triggered a prompt, and for up to 5 large vehicles when the picture has few objects. Tags that would
// overlap an already placed tag are skipped. While a zone is being drawn, boxes fade and no tag is drawn.
export function drawScene(cv, img, { res, zones = [], draft = null, hits = [], showLabels = false, focus = null }) {
  const W = (cv.width = img.naturalWidth), H = (cv.height = img.naturalHeight);
  const g = cv.getContext('2d'), u = Math.max(1, W / 640); // line/label scale for big pictures
  g.drawImage(img, 0, 0);
  for (const z of zones) poly(g, z.points, W, H, ZONE_TYPES[z.type].color, u, true, draft ? '' : L(ZONE_TYPES[z.type].zh, ZONE_TYPES[z.type].en));
  if (draft?.points.length) poly(g, draft.points, W, H, ZONE_TYPES[draft.type].color, u, false, '');
  if (!res) return;
  const hitSet = new Set(hits.map((h) => h.det));
  g.globalAlpha = draft ? 0.3 : 1;
  for (const d of res.dets) {
    const c = CLASSES[d.cls], [x, y, w, h] = d.box, hit = hitSet.has(d);
    g.lineWidth = (hit || d === focus ? 3 : 1.5) * u;
    g.strokeStyle = d.rider ? hexA(c.color, 0.6) : c.color;
    g.setLineDash(d.rider ? [4 * u, 3 * u] : []);
    g.strokeRect(x, y, w, h);
    g.setLineDash([]);
    if (hit && !draft) { g.lineWidth = 1.5 * u; g.strokeStyle = '#fff'; g.strokeRect(x - 3 * u, y - 3 * u, w + 6 * u, h + 6 * u); }
  }
  g.globalAlpha = 1;
  if (draft) return;
  const area = (d) => d.box[2] * d.box[3];
  const few = res.dets.length <= 10 ? res.dets.filter((d) => d.cls !== 'person').sort((p, q) => area(q) - area(p)).slice(0, 5) : [];
  const wanted = showLabels ? [...res.dets].sort((p, q) => q.score - p.score) : [];
  const order = [focus, ...res.dets.filter((d) => hitSet.has(d)), ...few, ...wanted].filter(Boolean);
  const placed = [];
  for (const d of new Set(order)) {
    const c = CLASSES[d.cls], r = tagRect(g, d.box[0], d.box[1], `${L(c.zh, c.en)} ${Math.round(d.score * 100)}%`, u);
    if (placed.some((p) => p[0] < r[0] + r[2] && r[0] < p[0] + p[2] && p[1] < r[1] + r[3] && r[1] < p[1] + p[3])) continue;
    placed.push(r); label(g, r, `${L(c.zh, c.en)} ${Math.round(d.score * 100)}%`, c.color, u);
  }
}

// Smallest box under a picture point (fractions), for hover / tap labels.
export function boxAt(res, [fx, fy]) {
  const x = fx * res.w, y = fy * res.h;
  return res.dets.filter((d) => x >= d.box[0] && x <= d.box[0] + d.box[2] && y >= d.box[1] && y <= d.box[1] + d.box[3])
    .sort((p, q) => p.box[2] * p.box[3] - q.box[2] * q.box[3])[0] || null;
}

function poly(g, pts, W, H, color, u, closed, name) {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x * W, y * H) : g.moveTo(x * W, y * H)));
  if (closed) { g.closePath(); g.fillStyle = hexA(color, 0.18); g.fill(); }
  g.lineWidth = 2.5 * u; g.strokeStyle = color; g.setLineDash(closed ? [] : [8 * u, 5 * u]); g.stroke(); g.setLineDash([]);
  for (const [x, y] of pts) { g.beginPath(); g.arc(x * W, y * H, 4 * u, 0, 7); g.fillStyle = color; g.fill(); }
  if (name && pts.length) {
    const top = pts.reduce((a, b) => (b[1] < a[1] ? b : a));
    label(g, tagRect(g, top[0] * W, top[1] * H + 22 * u, name, u), name, color, u);
  }
}

function tagRect(g, x, y, text, u) {
  g.font = `600 ${Math.round(12 * u)}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;
  const w = g.measureText(text).width + 8 * u, h = 16 * u;
  return [x, Math.max(h, y) - h, w, h];
}
function label(g, [x, y, w, h], text, color, u) {
  g.fillStyle = color; g.fillRect(x, y, w, h);
  g.fillStyle = '#fff'; g.fillText(text, x + 4 * u, y + h - 4 * u);
}

// Canvas click → picture fraction (0–1).
export function toFrac(cv, e) {
  const r = cv.getBoundingClientRect();
  return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))].map((v) => Math.round(v * 10000) / 10000);
}

// Small JPEG of the current picture for a prompt (≤ 200 KB as the alert board requires).
export function snapshot(cv, maxW = 640) {
  const sc = Math.min(1, maxW / cv.width), c = document.createElement('canvas');
  c.width = Math.round(cv.width * sc); c.height = Math.round(cv.height * sc);
  c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height);
  for (const q of [0.75, 0.6, 0.45]) { const d = c.toDataURL('image/jpeg', q); if (d.length < 270000) return d; }
  return null;
}
