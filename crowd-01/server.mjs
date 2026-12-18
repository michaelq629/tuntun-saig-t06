// #01 大客流风险识别与预警 + #05 异常聚集识别 — local offline server.
// No cloud calls. The only outbound request is the optional POST to the local #10 alert board.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, detectOnly, load, providerName, CFG } from './lib/infer.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5741);
const HOST = process.env.HOST || '127.0.0.1'; // local only; the public demo reaches it through the tunnel on localhost
const BOARD = process.env.BOARD_URL ?? 'http://localhost:5744/api/alerts';
const DATA = process.env.DATA_DIR || path.join(here, 'data');
fs.mkdirSync(DATA, { recursive: true });
const ALERTS = path.join(DATA, 'alerts.jsonl');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8' };
const ROUTES = { '/': 'index.html', '/gathering': 'gathering.html', '/guide': 'guide.html', '/admin': 'admin.html' };

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const parts = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(Object.assign(new Error('too large'), { code: 413 })); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
}
function serveFile(res, p, cache) {
  fs.stat(p, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, { error: '未找到 / not found' });
    const stream = fs.createReadStream(p);
    stream.on('open', () => { res.writeHead(200, { 'content-type': TYPES[path.extname(p).toLowerCase()] || 'application/octet-stream', 'cache-control': cache }); stream.pipe(res); });
    stream.on('error', () => (res.headersSent ? res.destroy() : send(res, 404, { error: 'not found' })));
  });
}
function serveStatic(res, rel) {
  const base = rel.startsWith('samples/') ? here : path.join(here, 'public');
  const p = path.normalize(path.join(base, rel));
  if (!p.startsWith(base + path.sep)) return send(res, 403, { error: 'forbidden' });
  serveFile(res, p, rel.startsWith('samples/') ? 'max-age=3600' : 'no-cache');
}
// Optional access key for real deployments (ACCESS_KEY env): open the app once as /?key=… to get a cookie.
// The public hackathon demo runs without it so mentors can test without credentials.
const KEY = process.env.ACCESS_KEY || '';
const authed = (req) => !KEY || (req.headers.cookie || '').split(/;\s*/).includes(`ck=${encodeURIComponent(KEY)}`);

// Alerts are "提示" for human review only: stored locally (append-only) and forwarded to the #10 board.
const LEVELS = new Set(['blue', 'yellow', 'orange', 'red', 'info']);
const validLoc = (l) => l && [l.x, l.y].every((v) => typeof v === 'number' && v >= 0 && v <= 1);
async function handleAlert(body) {
  const a = JSON.parse(body.toString('utf8'));
  if (!['01', '05'].includes(a.source)) throw Object.assign(new Error('source 必须是 01 或 05'), { code: 400 });
  if (!LEVELS.has(a.level)) throw Object.assign(new Error('level 无效'), { code: 400 });
  const rec = {
    id: `L${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    source: a.source, type: String(a.type || '').slice(0, 40), level: a.level, camera: String(a.camera || 'C03').slice(0, 12),
    time: Number.isFinite(Date.parse(a.time)) ? new Date(a.time).toISOString() : new Date().toISOString(),
    location: validLoc(a.location) ? { x: +a.location.x, y: +a.location.y } : { x: 0.62, y: 0.44 }, title: String(a.title || '').slice(0, 120),
    confidence: Math.max(0, Math.min(1, Number(a.confidence) || 0)), count: a.count == null ? null : Number(a.count),
    zone: String(a.zone || '').slice(0, 40), detail: String(a.detail || '').slice(0, 400), status: '待人工复核',
  };
  const snapshot = typeof a.snapshot === 'string' && a.snapshot.startsWith('data:image/jpeg;base64,') && a.snapshot.length < 280000 ? a.snapshot : null;
  let board = 'off';
  if (BOARD && a.forward !== false) {
    try {
      const r = await fetch(BOARD, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source: rec.source, type: rec.type, level: rec.level, camera: rec.camera, time: rec.time, location: rec.location, title: rec.title, snapshot, confidence: rec.confidence, count: rec.count }), signal: AbortSignal.timeout(2500) });
      const j = await r.json().catch(() => ({}));
      board = r.ok ? `ok ${j.id || ''}`.trim() : `HTTP ${r.status}`;
    } catch (e) { board = `未连接 (${e.name})`; }
  }
  rec.board = board;
  if (snapshot) {
    fs.mkdirSync(path.join(DATA, 'snaps'), { recursive: true });
    fs.writeFileSync(path.join(DATA, 'snaps', `${rec.id}.jpg`), Buffer.from(snapshot.split(',')[1], 'base64'));
    rec.snap = `/api/snap/${rec.id}.jpg`;
  }
  fs.appendFileSync(ALERTS, JSON.stringify(rec) + '\n');
  return rec;
}
function listAlerts() {
  if (!fs.existsSync(ALERTS)) return [];
  return fs.readFileSync(ALERTS, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (KEY && url.searchParams.get('key') === KEY) res.setHeader('set-cookie', `ck=${encodeURIComponent(KEY)}; HttpOnly; SameSite=Strict; Path=/`);
    else if (!authed(req) && (p.startsWith('/api/alerts') || p.startsWith('/api/snap/') || p === '/admin')) return send(res, 401, { error: '需要访问密钥（ACCESS_KEY）' });
    if (p === '/api/samples') { // which demo sets are installed (they are release assets, see scripts/fetch-assets.sh)
      const dir = path.join(here, 'samples');
      const sets = fs.existsSync(dir) ? fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, 'index.json'))) : [];
      return send(res, 200, sets);
    }
    if (p === '/api/health') return send(res, 200, { ok: true, provider: providerName(), cfg: CFG, board: BOARD || 'off', offline: true });
    if (p === '/api/analyze' && req.method === 'POST') {
      const buf = await readBody(req, 12 * 1024 * 1024);
      if (buf[0] !== 0xff || buf[1] !== 0xd8) return send(res, 415, { error: '请上传 JPEG 图片（网页会自动把 PNG/WebP 转成 JPEG）' });
      const mode = ['auto', 'dense', 'street'].includes(url.searchParams.get('mode')) ? url.searchParams.get('mode') : 'auto';
      const detParam = url.searchParams.get('det');
      const detector = detParam === '0' ? false : detParam === 'always' ? 'always' : true;
      const maxSide = [768, 1024].includes(Number(url.searchParams.get('size'))) ? Number(url.searchParams.get('size')) : undefined;
      const t = performance.now();
      const r = await analyze(buf, { mode, detector, maxSide });
      r.ms.server = Math.round(performance.now() - t);
      return send(res, 200, r);
    }
    if (p === '/api/detect' && req.method === 'POST') {
      const buf = await readBody(req, 12 * 1024 * 1024);
      if (buf[0] !== 0xff || buf[1] !== 0xd8) return send(res, 415, { error: '请上传 JPEG 图片' });
      return send(res, 200, await detectOnly(buf));
    }
    if (p === '/api/alerts' && req.method === 'POST') {
      // same-origin JSON only (blocks cross-site form posts)
      if (!String(req.headers['content-type'] || '').startsWith('application/json')) return send(res, 415, { error: '需要 application/json' });
      const origin = req.headers.origin; if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: '跨站请求被拒绝' });
      return send(res, 201, await handleAlert(await readBody(req, 600 * 1024)));
    }
    if (p === '/api/alerts' && req.method === 'GET') return send(res, 200, listAlerts());
    if (p.startsWith('/api/snap/')) {
      const f = path.basename(p);
      if (!/^L[a-z0-9]+\.jpg$/.test(f)) return send(res, 404, { error: 'not found' });
      return serveFile(res, path.join(DATA, 'snaps', f), 'no-store');
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method not allowed' });
    return serveStatic(res, ROUTES[p] || p.slice(1));
  } catch (e) {
    return send(res, e.code && Number.isInteger(e.code) ? e.code : 500, { error: String(e.message || e) });
  }
});

await load();
server.listen(PORT, HOST, () => console.log(`crowd-t01 listening on http://localhost:${PORT} (provider ${providerName()})`));
