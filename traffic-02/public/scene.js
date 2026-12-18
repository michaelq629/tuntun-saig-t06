// Result picture: the photo, boxes coloured by class, zones, prompts, and polygon drawing on top.
import { CLASSES, ZONE_TYPES } from '/rules.js';
import { L } from '/i18n.js';

const hexA = (hex, a) => `${hex}${Math.round(a * 255).toString(16).padStart(2, '0')}`;

export function drawScene(cv, img, { res, zones = [], draft = null, hits = [], showBoxes = true }) {
  const W = (cv.width = img.naturalWidth), H = (cv.height = img.naturalHeight);
  const g = cv.getContext('2d'), u = Math.max(1, W / 640); // line/label scale for big pictures
  g.drawImage(img, 0, 0);
  for (const z of zones) poly(g, z.points, W, H, ZONE_TYPES[z.type].color, u, true, L(ZONE_TYPES[z.type].zh, ZONE_TYPES[z.type].en));
  if (draft?.points.length) poly(g, draft.points, W, H, ZONE_TYPES[draft.type].color, u, false, '');
  if (!res) return;
  const hitSet = new Set(hits.map((h) => h.det));
  if (showBoxes) for (const d of res.dets) {
    const c = CLASSES[d.cls], [x, y, w, h] = d.box, hit = hitSet.has(d);
    g.lineWidth = (hit ? 3.5 : d.rider ? 1.2 : 2) * u;
    g.strokeStyle = d.rider ? hexA(c.color, 0.55) : c.color;
    g.setLineDash(d.rider ? [4 * u, 3 * u] : []);
    g.strokeRect(x, y, w, h);
    g.setLineDash([]);
    if (d.cls !== 'person' || hit) label(g, x, y, `${L(c.zh, c.en)} ${Math.round(d.score * 100)}%`, c.color, u);
    if (hit) { g.lineWidth = 2 * u; g.strokeStyle = '#fff'; g.strokeRect(x - 3 * u, y - 3 * u, w + 6 * u, h + 6 * u); }
  }
}

function poly(g, pts, W, H, color, u, closed, name) {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x * W, y * H) : g.moveTo(x * W, y * H)));
  if (closed) { g.closePath(); g.fillStyle = hexA(color, 0.18); g.fill(); }
  g.lineWidth = 2.5 * u; g.strokeStyle = color; g.setLineDash(closed ? [] : [8 * u, 5 * u]); g.stroke(); g.setLineDash([]);
  for (const [x, y] of pts) { g.beginPath(); g.arc(x * W, y * H, 4 * u, 0, 7); g.fillStyle = color; g.fill(); }
  if (name && pts.length) {
    const top = pts.reduce((a, b) => (b[1] < a[1] ? b : a));
    label(g, top[0] * W, top[1] * H + 22 * u, name, color, u);
  }
}

function label(g, x, y, text, color, u) {
  g.font = `600 ${Math.round(12 * u)}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;
  const w = g.measureText(text).width + 8 * u, h = 16 * u, ty = Math.max(h, y);
  g.fillStyle = color; g.fillRect(x, ty - h, w, h);
  g.fillStyle = '#fff'; g.fillText(text, x + 4 * u, ty - 4 * u);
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
