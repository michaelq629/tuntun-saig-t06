import { tr } from '/i18n.js';
// Shared browser code for #01 and #05: upload/convert, analyze, heatmap, zones, chart, tracking, tour, alerts.
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const LV = {
  none: { zh: '正常', rank: 0 }, blue: { zh: '蓝色', rank: 1 }, yellow: { zh: '黄色', rank: 2 }, orange: { zh: '橙色', rank: 3 }, red: { zh: '红色', rank: 4 }, info: { zh: '提示', rank: 0 },
};
export const ZONE_COLORS = ['#22d3ee', '#a78bfa', '#f472b6', '#34d399', '#fbbf24', '#60a5fa', '#f87171'];
export const CAMERAS = [
  ['C01', '黎黄陂路·中山大道口', 0.50, 0.08], ['C02', '黎黄陂路·胜利街口', 0.50, 0.27], ['C03', '巴公房子正门', 0.62, 0.44],
  ['C04', '黎黄陂路·鄱阳街口', 0.50, 0.52], ['C05', '鄱阳街东段', 0.80, 0.52], ['C06', '黎黄陂路·洞庭街口', 0.50, 0.72],
  ['C07', '黎黄陂路·沿江大道口', 0.50, 0.90], ['C08', '洞庭街西段', 0.20, 0.72], ['C09', '胜利街西段', 0.20, 0.27], ['C10', '巴公房子后巷', 0.72, 0.34],
];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = (n, d = 0) => (n == null || Number.isNaN(n) ? '—' : Number(n).toFixed(d));
// Settings live only for this browser tab session, so every demo starts from the defaults.
// Only "tutorial already seen" is remembered across visits.
export function store(key, val) {
  const st = key.endsWith('.tour') ? localStorage : sessionStorage;
  try { if (val === undefined) return JSON.parse(st.getItem(key) || 'null'); st.setItem(key, JSON.stringify(val)); } catch { return null; }
}
export function toast(msg, ms = 2600) {
  let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.append(t); }
  t.textContent = msg; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => { t.style.display = 'none'; }, ms);
}

// ---------- images ----------
export function loadImage(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('图片无法读取')); im.src = src; });
}
// Any browser-readable image (JPEG/PNG/WebP/HEIC on Safari) → JPEG ≤ maxSide, so the server only decodes JPEG.
// Sides are rounded to multiples of 32 = exactly the model input, so the server skips resizing.
export async function fileToJpeg(file, maxSide = 768) {
  const url = URL.createObjectURL(file);
  try {
    const im = await loadImage(url);
    const sc = Math.min(1, maxSide / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(64, Math.round((im.naturalWidth * sc) / 32) * 32); c.height = Math.max(64, Math.round((im.naturalHeight * sc) / 32) * 32);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
    return { blob, url: URL.createObjectURL(blob), w: c.width, h: c.height, name: file.name };
  } finally { URL.revokeObjectURL(url); }
}

// Analyse a built-in sample by name ({ sample: 'ds/shb_158.jpg' }, nothing uploaded) or an uploaded JPEG ({ blob }).
// onStage(text) reports 上传中 x% / 分析中 for the loading overlay; gives up after `timeout` ms so the page never hangs silently.
export function analyze(input, opts = {}, onStage = () => {}) {
  const q = new URLSearchParams({ mode: opts.mode || 'auto', size: String(opts.size || 768), boxes: opts.boxes === false ? '0' : '1' });
  if (input.sample) q.set('sample', input.sample);
  if (input.set) q.set('set', input.set);
  if (opts.nocache) q.set('nocache', '1');
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest(); const t = performance.now();
    const get = !!(input.sample || input.set);
    x.open(get ? 'GET' : 'POST', `/api/analyze?${q}`); x.timeout = opts.timeout || 20000; x.responseType = 'json';
    x.onprogress = (e) => e.lengthComputable && e.total > 50000 && onStage(`接收结果 ${Math.round((e.loaded / e.total) * 100)}%`);
    if (!get) { x.setRequestHeader('content-type', 'image/jpeg'); x.upload.onprogress = (e) => e.lengthComputable && onStage(`上传中 ${Math.round((e.loaded / e.total) * 100)}%`); x.upload.onload = () => onStage('分析中…'); }
    else onStage('分析中…');
    x.onload = () => {
      const j = x.response;
      if (x.status !== 200 || !j) return reject(new Error((j && j.error) || `HTTP ${x.status}`));
      const rt = Math.round(performance.now() - t);
      for (const r of j.frames || [j]) { r.density.data = unpackDensity(r.density); r.ms.roundtrip = rt; }
      resolve(j);
    };
    x.ontimeout = () => reject(new Error('网络太慢，20 秒没有结果'));
    x.onerror = () => reject(new Error('网络连接失败'));
    x.send(get ? null : input.blob);
  });
}
function unpackDensity({ b64, scale }) {
  const bin = atob(b64); const out = new Float32Array(bin.length); const k = scale / 255;
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) * k;
  return out;
}

// ---------- geometry ----------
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

// ---------- drawing ----------
// Raw-density palette (purple → white) for the optional "原始密度" view; the default view colours by alert level.
const RAMP = [[0, [40, 0, 80, 0]], [0.15, [60, 10, 120, 0.4]], [0.4, [130, 30, 170, 0.58]], [0.7, [220, 70, 220, 0.72]], [1, [255, 235, 255, 0.85]]];
function ramp(t) {
  t = Math.max(0, Math.min(1, t));
  for (let i = 1; i < RAMP.length; i++) if (t <= RAMP[i][0]) {
    const [t0, a] = RAMP[i - 1], [t1, b] = RAMP[i]; const k = (t - t0) / (t1 - t0);
    return a.map((v, j) => v + (b[j] - v) * k);
  }
  return RAMP[RAMP.length - 1][1];
}
function blur1(src, gw, gh, R, horiz) {
  const out = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    let s = 0, n = 0;
    for (let k = -R; k <= R; k++) { const xx = horiz ? x + k : x, yy = horiz ? y : y + k; if (xx >= 0 && xx < gw && yy >= 0 && yy < gh) { s += src[yy * gw + xx]; n++; } }
    out[y * gw + x] = s / n;
  }
  return out;
}
// Density map smoothed over ~1/16 of the picture width: "how crowded is it around here", in people per cell.
export function smoothDensity(res) {
  if (res._sm) return res._sm;
  const { gw, gh, data } = res.density; const R = Math.max(2, Math.round(gw / 32));
  let sm = Float32Array.from(data);
  for (let p = 0; p < 2; p++) { sm = blur1(sm, gw, gh, R, true); sm = blur1(sm, gw, gh, R, false); }
  return (res._sm = sm);
}
// Overlay picture, 4× the density grid, bilinear. colorOf(peoplePerCell, cellIndex) → [r, g, b, alpha 0–1] or null.
// Without colorOf: raw density relative to the picture's own peak (purple palette).
export function heatCanvas(res, colorOf) {
  const { gw, gh } = res.density; const sm = smoothDensity(res);
  if (!colorOf) {
    const per10k = 10000 / ((res.w / gw) * (res.h / gh)); let peak = 0; for (const v of sm) peak = Math.max(peak, v * per10k);
    const top = Math.max(1.2, peak); colorOf = (v) => ramp((v * per10k) / top);
  }
  const U = 4, W = gw * U, H = gh * U;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); const im = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const fy = Math.max(0, Math.min(gh - 1, (y + 0.5) / U - 0.5)), y0 = Math.floor(fy), y1 = Math.min(gh - 1, y0 + 1), wy = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.max(0, Math.min(gw - 1, (x + 0.5) / U - 0.5)), x0 = Math.floor(fx), x1 = Math.min(gw - 1, x0 + 1), wx = fx - x0;
      const v = (sm[y0 * gw + x0] * (1 - wx) + sm[y0 * gw + x1] * wx) * (1 - wy) + (sm[y1 * gw + x0] * (1 - wx) + sm[y1 * gw + x1] * wx) * wy;
      const col = colorOf(v, Math.round(fy) * gw + Math.round(fx)); if (!col) continue;
      const i = (y * W + x) * 4; im.data[i] = col[0]; im.data[i + 1] = col[1]; im.data[i + 2] = col[2]; im.data[i + 3] = col[3] * 255;
    }
  }
  g.putImageData(im, 0, 0);
  return c;
}
export function drawScene(cv, img, res, opt) {
  const g = cv.getContext('2d');
  cv.width = img.naturalWidth || img.width; cv.height = img.naturalHeight || img.height;
  const W = cv.width, H = cv.height, lw = Math.max(2, W / 400);
  g.drawImage(img, 0, 0, W, H);
  if (res && opt.heat) {
    g.save(); g.globalAlpha = opt.opacity ?? 0.75; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(opt.heatCanvas || res._heat || (res._heat = heatCanvas(res)), 0, 0, W, H); g.restore();
  }
  const boxes = opt.boxes && (opt.boxes === true ? res?.boxes : opt.boxes);
  if (res && boxes && boxes.length) {
    g.strokeStyle = '#4ade80'; g.lineWidth = lw * 0.8; const sx = W / res.w, sy = H / res.h;
    for (const b of boxes) g.strokeRect(b[0] * sx, b[1] * sy, b[2] * sx, b[3] * sy);
  }
  (opt.zones || []).forEach((z, i) => {
    const col = z.color || ZONE_COLORS[i % ZONE_COLORS.length];
    g.beginPath(); z.pts.forEach(([x, y], k) => (k ? g.lineTo(x * W, y * H) : g.moveTo(x * W, y * H))); g.closePath();
    g.lineWidth = lw; g.strokeStyle = col; g.setLineDash(z.whitelist ? [lw * 4, lw * 3] : []); g.stroke(); g.setLineDash([]);
    if (z.levelColor) { g.fillStyle = z.levelColor + '33'; g.fill(); }
    const [lx, ly] = z.pts.reduce((a, p) => [Math.min(a[0], p[0]), Math.min(a[1], p[1])], [1, 1]);
    const label = tr(z.label || z.name); g.font = `bold ${Math.round(W / 50)}px sans-serif`;
    const tw = g.measureText(label).width; g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(lx * W + lw, ly * H + lw, tw + 12, W / 50 + 10);
    g.fillStyle = col; g.fillText(label, lx * W + lw + 6, ly * H + lw + W / 50 + 2);
  });
  if (opt.line) {
    const [[x1, y1], [x2, y2]] = opt.line; g.lineWidth = lw * 1.5; g.strokeStyle = '#fbbf24';
    g.beginPath(); g.moveTo(x1 * W, y1 * H); g.lineTo(x2 * W, y2 * H); g.stroke();
    // arrow towards the "in" side (left normal of the segment)
    const mx = (x1 + x2) / 2 * W, my = (y1 + y2) / 2 * H; let nx = -(y2 - y1) * H, ny = (x2 - x1) * W; const L = Math.hypot(nx, ny) || 1; nx /= L; ny /= L;
    const a = W / 18; g.beginPath(); g.moveTo(mx, my); g.lineTo(mx + nx * a, my + ny * a); g.stroke();
    g.font = `bold ${Math.round(W / 45)}px sans-serif`; g.fillStyle = '#fbbf24'; g.fillText(tr('进'), mx + nx * a * 1.2, my + ny * a * 1.2);
  }
  if (opt.draft && opt.draft.length) {
    g.strokeStyle = '#fbbf24'; g.lineWidth = lw; g.setLineDash([lw * 3, lw * 2]); g.beginPath();
    opt.draft.forEach(([x, y], k) => (k ? g.lineTo(x * W, y * H) : g.moveTo(x * W, y * H))); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#fbbf24'; for (const [x, y] of opt.draft) { g.beginPath(); g.arc(x * W, y * H, lw * 2, 0, 7); g.fill(); }
  }
}
export function snapshot(cv, maxW = 640) {
  const sc = Math.min(1, maxW / cv.width); const c = document.createElement('canvas');
  c.width = Math.round(cv.width * sc); c.height = Math.round(cv.height * sc); c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height);
  let q = 0.72, d = c.toDataURL('image/jpeg', q);
  while (d.length > 260000 && q > 0.3) { q -= 0.12; d = c.toDataURL('image/jpeg', q); } // ≤200 KB decoded
  return d;
}
export function canvasPoint(cv, ev) {
  const r = cv.getBoundingClientRect();
  return [Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height))];
}

// ---------- forecast: Holt linear (double exponential) smoothing ----------
// Fitted on the recorded counts at their timestamps; returns the value expected `aheadSec` seconds after the last point,
// with a ±1.96·σ·√h band, σ being the one-step-ahead error of the fit.
export function holt(points, aheadSec, alpha = 0.5, beta = 0.3) {
  if (points.length < 3) return null;
  const dt = (points[points.length - 1].t - points[0].t) / (points.length - 1) || 60;
  let L = points[0].v, T = points[1].v - points[0].v; const errs = [];
  for (let i = 1; i < points.length; i++) {
    const f = L + T; errs.push(points[i].v - f);
    const L2 = alpha * points[i].v + (1 - alpha) * (L + T); T = beta * (L2 - L) + (1 - beta) * T; L = L2;
  }
  const sigma = Math.sqrt(errs.reduce((a, e) => a + e * e, 0) / errs.length);
  const out = []; const steps = Math.max(1, Math.round(aheadSec / dt));
  for (let h = 1; h <= steps; h++) out.push({ t: points[points.length - 1].t + h * dt, v: Math.max(0, L + h * T), band: 1.96 * sigma * Math.sqrt(h) });
  return { path: out, end: out[out.length - 1], slopePerMin: (T / dt) * 60, sigma, dt };
}

// ---------- chart (SVG) ----------
export function lineChart(el, series, { forecast, thresholds = [], yLabel = '人数', markers = [] } = {}) {
  const W = 600, H = 190, P = { l: 40, r: 12, t: 10, b: 24 };
  const all = series.flatMap((s) => s.pts);
  if (!all.length) { el.innerHTML = '<div class="hint" style="padding:30px 0;text-align:center">还没有数据：分析一张图片或一个图片序列后，这里显示人数曲线</div>'; return; }
  const fpts = forecast ? forecast.path : [];
  const t0 = Math.min(...all.map((p) => p.t)), t1 = Math.max(...all.map((p) => p.t), ...fpts.map((p) => p.t), t0 + 60);
  const vmax = Math.max(5, ...all.map((p) => p.v), ...fpts.map((p) => p.v + p.band), ...thresholds.filter((t) => t.v < 1e8).map((t) => t.v * 0.0)) * 1.12;
  const X = (t) => P.l + ((t - t0) / (t1 - t0)) * (W - P.l - P.r), Y = (v) => H - P.b - (v / vmax) * (H - P.t - P.b);
  let s = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="人数曲线">`;
  for (let i = 0; i <= 4; i++) { const v = (vmax / 4) * i; s += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#2a3b57"/><text x="${P.l - 4}" y="${Y(v) + 4}" fill="#93a4bf" font-size="10" text-anchor="end">${Math.round(v)}</text>`; }
  for (const th of thresholds) if (th.v < vmax) s += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(th.v)}" y2="${Y(th.v)}" stroke="${th.color}" stroke-dasharray="4 4" opacity=".8"/><text x="${W - P.r - 2}" y="${Y(th.v) - 3}" fill="${th.color}" font-size="10" text-anchor="end">${th.label}</text>`;
  const tl = (t) => new Date(t * 1000).toTimeString().slice(0, 5);
  s += `<text x="${P.l}" y="${H - 6}" fill="#93a4bf" font-size="10">${tl(t0)}</text><text x="${W - P.r}" y="${H - 6}" fill="#93a4bf" font-size="10" text-anchor="end">${tl(t1)}</text>`;
  if (forecast && series[0]?.pts.length) {
    const last = series[0].pts[series[0].pts.length - 1];
    const up = [last, ...fpts].map((p) => `${X(p.t)},${Y(p.v + (p.band || 0))}`).join(' ');
    const dn = [last, ...fpts].reverse().map((p) => `${X(p.t)},${Y(Math.max(0, p.v - (p.band || 0)))}`).join(' ');
    s += `<polygon points="${up} ${dn}" fill="#3b9eff" opacity=".15"/>`;
    s += `<polyline points="${[last, ...fpts].map((p) => `${X(p.t)},${Y(p.v)}`).join(' ')}" fill="none" stroke="#3b9eff" stroke-width="2" stroke-dasharray="6 4"/>`;
    s += `<text x="${X(fpts[fpts.length - 1].t) - 2}" y="${Y(fpts[fpts.length - 1].v) - 6}" fill="#3b9eff" font-size="11" text-anchor="end">预测 ${Math.round(fpts[fpts.length - 1].v)}</text>`;
  }
  for (const se of series) {
    s += `<polyline points="${se.pts.map((p) => `${X(p.t)},${Y(p.v)}`).join(' ')}" fill="none" stroke="${se.color}" stroke-width="2"/>`;
    for (const p of se.pts) s += `<circle cx="${X(p.t)}" cy="${Y(p.v)}" r="2.5" fill="${se.color}"/>`;
  }
  for (const m of markers) s += `<g><line x1="${X(m.t)}" x2="${X(m.t)}" y1="${P.t}" y2="${H - P.b}" stroke="${m.color}" stroke-width="1.5" opacity=".9"/><text x="${X(m.t) + 3}" y="${P.t + 10}" fill="${m.color}" font-size="10">${esc(m.label)}</text></g>`;
  s += `<text x="4" y="12" fill="#93a4bf" font-size="10">${yLabel}</text></svg>`;
  el.innerHTML = s;
}

// ---------- entrance counting: match detections between consecutive frames, count foot points crossing the line ----------
function side(p, [[x1, y1], [x2, y2]]) { return Math.sign((x2 - x1) * (p[1] - y1) - (y2 - y1) * (p[0] - x1)); }
function segCross(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}
// prev/cur: analysis results with boxes; line in 0-1 coords. Returns {in, out}. No identity: only box positions are compared.
export function crossings(prev, cur, line) {
  if (!prev || !cur || !line) return { in: 0, out: 0 };
  const feet = (r) => r.boxes.map((b) => ({ p: [(b[0] + b[2] / 2) / r.w, (b[1] + b[3]) / r.h], h: b[3] / r.h }));
  const A = feet(prev), B = feet(cur); const used = new Set(); let inn = 0, out = 0;
  const pairs = [];
  A.forEach((a, i) => B.forEach((b, j) => { const d = Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]); if (d < Math.max(a.h, b.h) * 0.9) pairs.push([d, i, j]); }));
  pairs.sort((x, y) => x[0] - y[0]); const ua = new Set();
  for (const [, i, j] of pairs) {
    if (ua.has(i) || used.has(j)) continue; ua.add(i); used.add(j);
    const a = A[i].p, b = B[j].p;
    if (segCross(a, b, line[0], line[1])) { if (side(b, line) > 0) inn++; else out++; }
  }
  return { in: inn, out };
}

// ---------- alert forwarding ----------
export async function postAlert(a) {
  try {
    const r = await fetch('/api/alerts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(a) });
    return await r.json();
  } catch (e) { return { board: '失败', error: String(e) }; }
}

// ---------- guided tour ----------
export function tour(steps, key) {
  let i = 0; const hole = document.createElement('div'); hole.className = 'tour-hole';
  const card = document.createElement('div'); card.className = 'tour-card'; card.setAttribute('role', 'dialog');
  const close = () => { hole.remove(); card.remove(); window.removeEventListener('resize', place); store(key, 'done'); };
  function place() {
    const st = steps[i]; const el = typeof st.el === 'function' ? st.el() : $(st.el);
    if (!el) { next(); return; }
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect(); const pad = 6;
    Object.assign(hole.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
    card.innerHTML = `<h3>${esc(st.title)}</h3><p>${st.text}</p><div class="row"><span class="cnt">${i + 1} / ${steps.length}</span><button data-t="skip">跳过</button>${i ? '<button data-t="back">上一步</button>' : ''}<button class="primary" data-t="next">${i === steps.length - 1 ? '完成' : st.action ? '替我点一下' : '下一步'}</button></div>`;
    const cw = Math.min(320, window.innerWidth - 24); let left = Math.min(window.innerWidth - cw - 12, Math.max(12, r.left));
    let top = r.bottom + 12; if (top + 190 > window.innerHeight) top = Math.max(12, r.top - 200);
    Object.assign(card.style, { left: `${left}px`, top: `${top}px` });
  }
  async function next() {
    const st = steps[i];
    if (st && st.action) { try { await st.action(); } catch { /* keep going */ } }
    i++; if (i >= steps.length) return close(); setTimeout(place, st && st.action ? 350 : 0);
  }
  card.addEventListener('click', (e) => {
    const t = e.target.dataset.t; if (t === 'skip') close(); if (t === 'back') { i = Math.max(0, i - 1); place(); } if (t === 'next') next();
  });
  document.body.append(hole, card); window.addEventListener('resize', place); place();
}

// ---------- one shared tooltip: [data-tip] (HTML built by our code from numbers, user strings escaped) ----------
// Hover or keyboard focus shows it; tap toggles on touch screens. Hidden on mouseleave, scroll, resize and Esc.
export function initTips() {
  const tip = document.createElement('div'); tip.id = 'tip'; tip.setAttribute('role', 'tooltip'); document.body.append(tip);
  let owner = null;
  const hide = () => { tip.classList.remove('show'); owner = null; };
  const show = (el) => {
    const html = el.getAttribute('data-tip'); if (!html) return hide();
    owner = el; tip.innerHTML = html; tip.classList.add('show');
    const r = el.getBoundingClientRect(); const tw = Math.min(340, window.innerWidth - 16); tip.style.maxWidth = `${tw}px`;
    const th = tip.offsetHeight, w = tip.offsetWidth;
    let left = Math.min(window.innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2));
    let top = r.bottom + 8; if (top + th > window.innerHeight - 8) top = Math.max(8, r.top - th - 8);
    tip.style.left = `${left}px`; tip.style.top = `${top}px`;
  };
  const coarse = window.matchMedia('(hover: none)').matches;
  document.addEventListener('mouseover', (e) => { if (coarse) return; const el = e.target.closest('[data-tip]'); if (el && el !== owner) show(el); if (!el && owner) hide(); });
  document.addEventListener('mouseout', (e) => { if (owner && !owner.contains(e.relatedTarget)) hide(); });
  document.addEventListener('focusin', (e) => { const el = e.target.closest('[data-tip]'); if (el) show(el); });
  document.addEventListener('focusout', hide);
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-tip]');
    if (coarse && el && !el.matches('button, a, input, select')) { if (owner === el) hide(); else show(el); return; }
    if (!el) hide();
  });
  window.addEventListener('scroll', hide, true); window.addEventListener('resize', hide);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
  return { hide, refresh: () => owner && document.contains(owner) ? show(owner) : hide() };
}
export const tipAttr = (html) => `data-tip="${esc(html)}" tabindex="0"`;

// ---------- lightbox: click any [data-zoom] image (group by data-zoom value) ----------
export function initLightbox() {
  const box = document.createElement('div'); box.id = 'lightbox'; box.hidden = true;
  box.innerHTML = '<div class="lb-inner"><img alt="大图"><div class="lb-cap"></div><div class="lb-bar"><button data-lb="prev">‹ 上一张</button><span class="lb-n"></span><button data-lb="next">下一张 ›</button><button data-lb="close">关闭（Esc）</button></div></div>';
  document.body.append(box);
  let list = [], i = 0;
  const showI = () => {
    const it = list[i]; const img = $('img', box);
    img.src = it.src; $('.lb-cap', box).textContent = it.cap || ''; $('.lb-n', box).textContent = `${i + 1} / ${list.length}`;
    $('[data-lb=prev]', box).disabled = i === 0; $('[data-lb=next]', box).disabled = i === list.length - 1;
  };
  const open = (items, k = 0) => { list = items.filter((x) => x.src); if (!list.length) return; i = Math.max(0, Math.min(k, list.length - 1)); box.hidden = false; showI(); $('[data-lb=close]', box).focus(); };
  const close = () => { box.hidden = true; };
  box.addEventListener('click', (e) => {
    const a = e.target.dataset.lb;
    if (a === 'prev' && i > 0) { i--; showI(); } else if (a === 'next' && i < list.length - 1) { i++; showI(); } else if (a === 'close' || e.target === box) close();
  });
  document.addEventListener('keydown', (e) => {
    if (box.hidden) return;
    if (e.key === 'Escape') close(); if (e.key === 'ArrowLeft' && i > 0) { i--; showI(); } if (e.key === 'ArrowRight' && i < list.length - 1) { i++; showI(); }
  });
  document.addEventListener('click', (e) => {
    const im = e.target.closest('img[data-zoom]'); if (!im || box.contains(im)) return;
    const group = $$(`img[data-zoom="${im.dataset.zoom}"]`);
    open(group.map((g) => ({ src: g.dataset.full || g.src, cap: g.alt })), group.indexOf(im));
  });
  return { open, close };
}
// Image with a visible placeholder if the source is missing or broken (never a black box).
export const imgTag = (src, alt, group, extra = '') => src
  ? `<img src="${esc(src)}" alt="${esc(alt)}" data-zoom="${esc(group)}" ${extra} onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'noimg',textContent:'无截图'}))">`
  : '<span class="noimg">无截图</span>';

// ---------- judge demo panel: one step per 验收标准 line ----------
export function judgePanel({ title, steps, onOpen }) {
  steps = steps.filter(Boolean); // optional steps are left out when their sample data is missing
  const el = document.createElement('aside'); el.id = 'judge'; el.hidden = true; el.setAttribute('aria-label', '评审演示');
  document.body.append(el);
  let i = 0; const results = steps.map(() => null);
  const total = steps.reduce((a, s) => a + s.points, 0);
  function render() {
    if (i >= steps.length) {
      el.innerHTML = `<div class="jd-head"><b>${esc(title)} · 汇总</b><button data-j="close">关闭</button></div>
      <table class="jd-sum"><thead><tr><th>验收标准</th><th class="num">分</th><th>实测</th><th>结论</th></tr></thead><tbody>${steps.map((s, k) => `<tr><td>${esc(s.label)}</td><td class="num">${s.points}</td><td>${results[k] ? esc(results[k].short) : '<span class="hint">未演示</span>'}</td><td>${results[k] ? (results[k].pass ? '<span class="ok">✓ 达标</span>' : '<span class="bad">✗ 未达标</span>') : '—'}</td></tr>`).join('')}</tbody></table>
      <p class="hint">合计 ${total} 分。所有结果只是提示，需人工复核。没演示的步骤可点“上一步”回去补。</p>
      <div class="jd-nav"><button data-j="back">上一步</button><button data-j="restart">从头再来</button></div>`;
      return;
    }
    const s = steps[i]; const r = results[i];
    el.innerHTML = `<div class="jd-head"><b>${esc(title)}</b><span class="hint">第 ${i + 1} / ${steps.length} 步</span><button data-j="close">关闭</button></div>
      <div class="jd-crit">${esc(s.label)} <span class="jd-pts">${s.points} 分</span></div>
      <div class="jd-say"><span class="hint">讲解词：</span>${esc(s.say)}</div>
      <button class="primary jd-go" data-j="go">演示这一步</button>
      <div class="jd-res" aria-live="polite">${r ? `<div class="${r.pass ? 'ok' : 'bad'}">${r.pass ? '✓' : '✗'} ${esc(r.short)}</div>${r.html || ''}` : '<span class="hint">点“演示这一步”，程序会用内置示例自动操作并标出证明数字。</span>'}</div>
      <div class="jd-nav"><button data-j="back" ${i ? '' : 'disabled'}>上一步</button><button data-j="next" class="primary">${i === steps.length - 1 ? '看汇总' : '下一步'}</button></div>`;
  }
  el.addEventListener('click', async (e) => {
    const a = e.target.dataset.j; if (!a) return;
    if (a === 'close') el.hidden = true;
    if (a === 'back') { i = Math.max(0, i - 1); render(); }
    if (a === 'next') { i++; render(); }
    if (a === 'restart') { i = 0; render(); }
    if (a === 'go') {
      const b = e.target; b.disabled = true; b.textContent = '正在演示…';
      try { results[i] = await steps[i].run(); } catch (err) { results[i] = { pass: false, short: `演示出错：${err.message}` }; }
      render();
    }
  });
  return { open() { el.hidden = false; onOpen && onOpen(); render(); }, el, results };
}
export function flash(sel) {
  const el = typeof sel === 'string' ? $(sel) : sel; if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
}
