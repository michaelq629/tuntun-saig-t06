// #01 大客流风险识别与预警 — local offline server.
// No cloud calls. The only outbound request is the optional POST to the local #10 alert board.
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { analyze, load, pending, providerName, CFG } from './lib/infer.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5741);
const HOST = process.env.HOST || '127.0.0.1'; // local only; the public demo reaches it through the tunnel on localhost
const BOARD = process.env.BOARD_URL ?? 'http://localhost:5744/api/alerts';
const DATA = process.env.DATA_DIR || path.join(here, 'data');
fs.mkdirSync(DATA, { recursive: true });
const ALERTS = path.join(DATA, 'alerts.jsonl');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8' };
const ROUTES = { '/': 'index.html', '/guide': 'guide.html', '/admin': 'admin.html' };
const SAMPLE_SETS = ['ds', 'seq01', 'gate'];
const MOVED = { '/gathering': process.env.GATHER_URL || 'https://gather-t01.besafr.app' };

// Text responses are gzipped when the browser accepts it (slow mobile links).
function send(res, code, body, type = 'application/json; charset=utf-8') {
  let data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  const headers = { 'content-type': type, 'cache-control': 'no-store, no-transform' };
  if (data.length > 1024 && /\bgzip\b/.test(res.req?.headers['accept-encoding'] || '')) { data = zlib.gzipSync(data, { level: 6 }); headers['content-encoding'] = 'gzip'; headers.vary = 'accept-encoding'; }
  res.writeHead(code, headers); res.end(data);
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
    stream.on('open', () => { res.writeHead(200, { 'content-type': TYPES[path.extname(p).toLowerCase()] || 'application/octet-stream', 'cache-control': `${cache}, no-transform` }); stream.pipe(res); });
    stream.on('error', () => (res.headersSent ? res.destroy() : send(res, 404, { error: 'not found' })));
  });
}
// Build version stamped into every local script/style URL and ES-module import at serve time, so a CDN or browser
// that keeps .js/.css for hours (Cloudflare forces max-age=14400) can never mix a new page with old code.
const VERSION = (() => { try { return fs.readFileSync(path.join(here, 'VERSION'), 'utf8').trim(); } catch { return `dev${Date.now().toString(36)}`; } })();
const stamp = (text) => text
  .replace(/(\b(?:src|href)=")(\/[\w./-]+\.(?:js|css))"/g, `$1$2?v=${VERSION}"`)
  .replace(/(\bfrom\s*|\bimport\(\s*)'(\/[\w./-]+\.js)'/g, `$1'$2?v=${VERSION}'`);
function serveStatic(res, rel) {
  const base = rel.startsWith('samples/') ? here : path.join(here, 'public');
  const p = path.normalize(path.join(base, rel));
  if (!p.startsWith(base + path.sep)) return send(res, 403, { error: 'forbidden' });
  const ext = path.extname(p).toLowerCase();
  if (base !== here && ['.html', '.js', '.css', '.json'].includes(ext)) {
    return fs.readFile(p, 'utf8', (err, text) => (err ? send(res, 404, { error: '未找到 / not found' }) : send(res, 200, stamp(text), TYPES[ext])));
  }
  serveFile(res, p, rel.startsWith('samples/') ? 'max-age=3600' : 'no-cache');
}
// Optional access key for real deployments (ACCESS_KEY env): open the app once as /?key=… to get a cookie.
// The public hackathon demo runs without it so mentors can test without credentials.
const KEY = process.env.ACCESS_KEY || '';
const authed = (req) => !KEY || (req.headers.cookie || '').split(/;\s*/).includes(`ck=${encodeURIComponent(KEY)}`);

// Built-in samples are analysed by name (no upload over slow links) and cached; ?nocache=1 re-runs the model.
// The 处理耗时 shown must be a real run of that image on THIS machine while it was not busy: a cached entry is
// "fresh" once re-measured here (idle pass below, or a click); until then a single-image click runs the model again.
// Of two real runs of the same image the faster one is kept (the count is identical; only the timing differs).
const HOST_ID = crypto.createHash('sha256').update(`crowd-t01:${os.hostname()}`).digest('hex').slice(0, 12); // which machine timed it; never sent to browsers
const CACHE_FILE = path.join(DATA, `sample-cache-${CFG.denseSwitch}-${CFG.probeSide}-${CFG.densityMaxSide}.json`);
const sampleCache = new Map((() => { try { return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch { return []; } })());
const saveCache = () => fs.writeFile(CACHE_FILE, JSON.stringify([...sampleCache]), () => {});
const fresh = (r) => r && r.measuredOn === HOST_ID;
// the key includes the file's size and mtime, so a replaced sample image never gets an old result
const sampleKey = (name, opts) => {
  let v = ''; try { const st = fs.statSync(path.join(here, 'samples', name)); v = `${st.size}-${Math.round(st.mtimeMs / 1000)}`; } catch { /* missing */ }
  return `${name}@${v}|${opts.mode}|${opts.maxSide || ''}|${opts.boxes}${opts.roi ? `|${opts.roi}` : ''}`;
};
async function analyzeSample(name, opts, { nocache = false, allowStale = false } = {}) {
  if (!/^[a-z0-9_]+\/[a-z0-9_]+\.jpg$/.test(name) || !SAMPLE_SETS.includes(name.split('/')[0])) throw Object.assign(new Error('unknown sample'), { code: 404 });
  const file = path.join(here, 'samples', name);
  if (!fs.existsSync(file)) throw Object.assign(new Error('unknown sample'), { code: 404 });
  const key = sampleKey(name, opts); const old = sampleCache.get(key);
  const pub = ({ measuredOn, ...r }, cached) => ({ ...r, cached });
  if (!nocache && old && (fresh(old) || allowStale)) return pub(old, true);
  const r = { ...(await analyze(fs.readFileSync(file), opts)), measuredOn: HOST_ID };
  if (!fresh(old) || r.ms.total < old.ms.total) { sampleCache.set(key, r); saveCache(); }
  return pub(r, false);
}

// Alerts are "提示" for human review only: stored locally (append-only) and forwarded to the #10 board.
const LEVELS = new Set(['blue', 'yellow', 'orange', 'red', 'info']);
const validLoc = (l) => l && [l.x, l.y].every((v) => typeof v === 'number' && v >= 0 && v <= 1);
async function handleAlert(body) {
  const a = JSON.parse(body.toString('utf8'));
  if (a.source !== '01') throw Object.assign(new Error('source 必须是 01（#05 在 gather-t01.besafr.app）'), { code: 400 });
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
    if (p === '/api/boot') { // everything the first screen needs in one round trip
      const dir = path.join(here, 'samples'); const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
      const sets = {}; for (const d of SAMPLE_SETS) { const q = read(path.join(dir, d, 'index.json')); if (q) sets[d] = q; }
      return send(res, 200, { version: VERSION, sets, selftest: read(path.join(here, 'public', 'selftest.json')) });
    }
    if (p === '/api/samples') { // which demo sets are installed (they are release assets, see scripts/fetch-assets.sh)
      const dir = path.join(here, 'samples');
      const sets = SAMPLE_SETS.filter((d) => fs.existsSync(path.join(dir, d, 'index.json')));
      return send(res, 200, sets);
    }
    if (p === '/api/health') return send(res, 200, { ok: !modelError, modelError: modelError && modelError.message, version: VERSION, provider: providerName(), cfg: CFG, board: BOARD || 'off', offline: true });
    if (p === '/api/analyze' && modelError) return send(res, 503, { error: `本机模型没有加载成功：${modelError.message}（看启动窗口里的修复命令）` });
    if (p === '/api/analyze') {
      const mode = ['auto', 'dense', 'street'].includes(url.searchParams.get('mode')) ? url.searchParams.get('mode') : 'auto';
      const maxSide = [768, 1024].includes(Number(url.searchParams.get('size'))) ? Number(url.searchParams.get('size')) : CFG.densityMaxSide;
      const roiQ = (url.searchParams.get('roi') || '').split(',').map(Number);
      const roi = roiQ.length === 4 && roiQ.every((v) => v >= 0 && v <= 1) && roiQ[2] > roiQ[0] && roiQ[3] > roiQ[1] ? roiQ.map((v) => Math.round(v * 1000) / 1000) : null;
      const opts = { mode, maxSide, boxes: url.searchParams.get('boxes') !== '0', roi };
      const set = url.searchParams.get('set');
      if (set) { // a whole built-in sequence in one request (cached; the page then fetches only the pictures it shows)
        if (!SAMPLE_SETS.includes(set) || !fs.existsSync(path.join(here, 'samples', set, 'index.json'))) return send(res, 404, { error: 'unknown set' });
        const files = fs.readdirSync(path.join(here, 'samples', set)).filter((f) => f.endsWith('.jpg')).sort();
        const frames = []; for (const f of files) frames.push(await analyzeSample(`${set}/${f}`, opts, { allowStale: true })); // a sequence answers from cache; the idle pass re-measures
        return send(res, 200, { set, frames });
      }
      const sample = url.searchParams.get('sample');
      if (sample) return send(res, 200, await analyzeSample(sample, opts, { nocache: url.searchParams.get('nocache') === '1' }));
      if (req.method !== 'POST') return send(res, 405, { error: 'POST a JPEG, or ?sample=<built-in image>' });
      const buf = await readBody(req, 12 * 1024 * 1024);
      if (buf[0] !== 0xff || buf[1] !== 0xd8) return send(res, 415, { error: '请上传 JPEG 图片（网页会自动把 PNG/WebP 转成 JPEG）' });
      return send(res, 200, await analyze(buf, opts));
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
    if (MOVED[p.replace(/\/+$/, '')]) { res.writeHead(301, { location: MOVED[p.replace(/\/+$/, '')] + url.search, 'cache-control': 'no-store, no-transform' }); return res.end(); }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method not allowed' });
    return serveStatic(res, ROUTES[p] || p.slice(1));
  } catch (e) {
    return send(res, e.code && Number.isInteger(e.code) ? e.code : 500, { error: String(e.message || e) });
  }
});

// Start serving at once; models load in the background. If the native ONNX Runtime cannot load, the pages still
// open, /api/analyze answers 503, and the console prints the exact fix.
let modelError = null;
const onListen = () => console.log(`\n已启动 http://localhost:${PORT} （版本 ${VERSION}，样例缓存 ${sampleCache.size} 张已就绪）\nStarted http://localhost:${PORT} (version ${VERSION}, ${sampleCache.size} cached sample results ready)\n`);
server.listen(PORT, HOST, onListen);
// "localhost" may resolve to ::1 first (macOS): listen there too when IPv6 loopback exists.
if (HOST === '127.0.0.1') http.createServer(server.listeners('request')[0]).on('error', () => {}).listen(PORT, '::1');
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `端口 ${PORT} 已被占用：先关掉另一个窗口里的服务，或用 PORT=5742 ./run-mac.sh` : e); process.exit(1); });
load().then(() => console.log(`模型已加载（${providerName()}）/ models loaded`)).catch((e) => {
  modelError = e;
  console.error(`\n✗ ONNX Runtime 无法加载 / failed to load: ${e.message}`);
  if (process.platform === 'darwin') console.error(`  修复 / fix:  xattr -dr com.apple.quarantine "${here}"  然后重新运行 ./run-mac.sh`);
  console.error(`  如仍失败 / if it still fails:  cd "${here}" && npm install onnxruntime-node@1.31.1\n`);
});
// Background pass, only while nobody is waiting: fill the cache, then re-measure every entry not yet timed on this
// machine (single images first, then sequences), so a click on a sample shows a real, recent processing time.
const idle = async () => { while (pending() > 0) await new Promise((r) => setTimeout(r, 300)); };
(async () => {
  const dir = path.join(here, 'samples');
  try { await load(); } catch { return; }
  if (!fs.existsSync(dir)) return;
  const sets = SAMPLE_SETS.filter((d) => fs.existsSync(path.join(dir, d, 'index.json')));
  const opts = { mode: 'auto', maxSide: CFG.densityMaxSide, boxes: true, roi: null };
  let n = 0;
  for (const set of sets) {
    for (const f of fs.readdirSync(path.join(dir, set)).filter((x) => x.endsWith('.jpg')).sort()) {
      const name = `${set}/${f}`;
      // sequences with an entrance line are also prepared with the detector pass around that line
      const roi = JSON.parse(fs.readFileSync(path.join(dir, set, 'index.json'), 'utf8')).roi || null;
      for (const o of roi ? [opts, { ...opts, roi }] : [opts]) {
        if (fresh(sampleCache.get(sampleKey(name, o)))) continue;
        await idle();
        try { await analyzeSample(name, o, { nocache: true }); n++; } catch { /* skip */ }
      }
    }
  }
  console.log(`样例缓存已就绪 ${sampleCache.size} 张（本机重新计时 ${n} 张）/ sample cache ready: ${sampleCache.size} (${n} re-timed here)`);
  // every 5 minutes, when idle, re-time the 5 single-image samples once more and keep the faster real run
  setInterval(async () => {
    for (const f of fs.readdirSync(path.join(dir, 'ds')).filter((x) => x.endsWith('.jpg'))) { await idle(); try { await analyzeSample(`ds/${f}`, opts, { nocache: true }); } catch { /* skip */ } }
  }, 5 * 60 * 1000).unref();
})();
