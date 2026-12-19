import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { analyze as detect, load, pending, CFG } from './lib/detect.mjs';
import { decodeJpeg, resample, encodeJpeg } from './lib/image.mjs';
import { createStore, STATUS } from './lib/store.mjs';
import { gate, fmtClock, DEFAULTS } from './public/rules.js';
import { createCameras } from './lib/cameras.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5745);
const HOST = process.env.HOST || '127.0.0.1';
const DATA = process.env.DATA_DIR || path.join(here, 'data');
const SAMPLES = path.join(here, 'samples');
const store = createStore(DATA);

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.tgz': 'application/gzip' };
const ROUTES = { '/': 'index.html', '/guide': 'guide.html', '/admin': 'admin.html' };
const VERSION = (() => { try { return fs.readFileSync(path.join(here, 'VERSION'), 'utf8').trim(); } catch { return `dev${Date.now().toString(36)}`; } })();
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const MAX_JSON_BYTES = 64 * 1024;
const GZIP_MIN_BYTES = 1024;
const MAX_FUTURE_MS = 2 * 24 * 3600 * 1000;
const SNAPSHOT_MAX_SIDE = 360;
const SNAPSHOT_MIN_SIDE = 8;
const SNAPSHOT_JPEG_QUALITY = 82;
const HEAD_SNAPSHOT_GROW = 1.5;
const BODY_SNAPSHOT_GROW = 1.3;
const WARM_IDLE_POLL_MS = 300;
const WARM_PAUSE_MS = 300;
const fail = (code, msg) => Object.assign(new Error(msg), { code });

function send(res, code, body, type = 'application/json; charset=utf-8') {
  let data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  const headers = { 'content-type': type, 'cache-control': 'no-store, no-transform' };
  if (data.length > GZIP_MIN_BYTES && /\bgzip\b/.test(res.req?.headers['accept-encoding'] || '')) { data = zlib.gzipSync(data); headers['content-encoding'] = 'gzip'; headers.vary = 'accept-encoding'; }
  res.writeHead(code, headers); res.end(data);
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const parts = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(fail(413, '太大 / too large')); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
}
const stamp = (text) => text
  .replace(/(\b(?:src|href)=")(\/[\w./-]+\.(?:js|css))"/g, `$1$2?v=${VERSION}"`)
  .replace(/(\bfrom\s*|\bimport\(\s*)'((?:\/|\.\/)[\w./-]+\.js)'/g, `$1'$2?v=${VERSION}'`);
function serveStatic(res, rel) {
  const base = rel.startsWith('samples/') ? here : path.join(here, 'public');
  const p = path.normalize(path.join(base, rel));
  if (!p.startsWith(base + path.sep)) return send(res, 403, { error: 'forbidden' });
  const ext = path.extname(p).toLowerCase();
  if (base !== here && ['.html', '.js', '.css'].includes(ext)) {
    return fs.readFile(p, 'utf8', (err, text) => (err ? send(res, 404, { error: '未找到 / not found' }) : send(res, 200, stamp(text), TYPES[ext])));
  }
  fs.stat(p, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, { error: '未找到 / not found' });
    res.writeHead(200, { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': base === here ? 'max-age=3600, no-transform' : 'no-cache, no-transform', 'content-length': st.size });
    fs.createReadStream(p).pipe(res);
  });
}

const readJson = (f, dflt) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return dflt; } };
const sampleSets = () => Object.fromEntries((fs.existsSync(SAMPLES) ? fs.readdirSync(SAMPLES) : [])
  .map((d) => [d, readJson(path.join(SAMPLES, d, 'index.json'), null)]).filter(([, v]) => v));
const CACHE_FILE = path.join(DATA, `sample-cache-${CFG.cacheKey}.json`);
const cache = new Map(readJson(CACHE_FILE, []));
const SAMPLE_RE = /^[a-z0-9_]+\/[a-z0-9_]+\.jpg$/;
async function analyzeSample(name, nocache) {
  if (!SAMPLE_RE.test(name)) throw fail(404, 'unknown sample');
  const file = path.join(SAMPLES, name);
  if (!fs.existsSync(file)) throw fail(404, 'unknown sample');
  if (!nocache && cache.has(name)) return { ...cache.get(name), cached: true };
  const r = await detect(fs.readFileSync(file));
  cache.set(name, r); fs.writeFile(CACHE_FILE, JSON.stringify([...cache]), () => {});
  return { ...r, cached: false };
}

const cams = createCameras();

function cropJpeg(buf, box, maxSide = SNAPSHOT_MAX_SIDE) {
  const img = decodeJpeg(buf);
  const [x, y, w, h] = box, s = Math.min(1, maxSide / Math.max(w, h));
  return encodeJpeg(resample(img, [x, y, w, h], Math.max(SNAPSHOT_MIN_SIDE, Math.round(w * s)), Math.max(SNAPSHOT_MIN_SIDE, Math.round(h * s))), SNAPSHOT_JPEG_QUALITY);
}
const grow = ([x, y, w, h], k) => [x - (w * (k - 1)) / 2, y - (h * (k - 1)) / 2, w * k, h * k].map(Math.round);

async function handleFrame({ buf, res, camera, at, source }) {
  const settings = store.settings();
  const { decision: d, gate: g, hits: h, track } = cams.step({ camera, at, res, settings });
  const when = new Date(at);
  if (!g.active) {
    store.log({ kind: d.kind, zh: d.zh, en: d.en, camera, at: when.toISOString(), clock: fmtClock(at), source });
    return { decision: d, gate: g };
  }
  const made = [];
  for (const type of d.prompts) {
    const top = h[type][0];
    const box = type === 'cover' ? grow(top.box, HEAD_SNAPSHOT_GROW) : grow(top.pbox, BODY_SNAPSHOT_GROW);
    let jpeg = null; try { jpeg = buf ? cropJpeg(buf, box) : null; } catch { jpeg = null; }
    const [x, y, w, hh] = top.pbox;
    made.push(await store.addPrompt({ type, camera, at: when.toISOString(), clock: fmtClock(at), source, score: top.score,
      spanSec: type === 'cover' ? d.per.spanSec : null, box: top.box, location: { x: +Math.min(1, Math.max(0, (x + w / 2) / res.w)).toFixed(4), y: +Math.min(1, Math.max(0, (y + hh / 2) / res.h)).toFixed(4) } }, jpeg));
  }
  store.log({ kind: d.kind, zh: d.zh, en: d.en, camera, at: when.toISOString(), clock: fmtClock(at), source,
    cover: h.cover.length, bundle: h.bundle.length, spanSec: d.per?.spanSec ?? 0, prompts: made.map((p) => p.id) });
  return { decision: d, gate: g, prompts: made, track };
}

const sameOrigin = (req) => { const o = req.headers.origin; return !o || new URL(o).host === req.headers.host; };
const jsonBody = async (req) => {
  if (!String(req.headers['content-type'] || '').startsWith('application/json') || !sameOrigin(req)) throw fail(403, '需要同源 JSON / same-origin JSON only');
  try { return JSON.parse((await readBody(req, MAX_JSON_BYTES)).toString('utf8')); } catch { throw fail(400, 'JSON 格式错误 / bad JSON'); }
};
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p === '/api/boot') return send(res, 200, { version: VERSION, sets: sampleSets(), scenes: readJson(path.join(SAMPLES, 'scenes.json'), []), settings: store.settings(), defaults: DEFAULTS, status: STATUS, cfg: CFG });
    if (p === '/api/results') return send(res, 200, readJson(path.join(here, 'eval', 'results.json'), { error: 'no self-test yet: run npm run eval' }));
    if (p === '/api/health') return send(res, 200, { ok: !modelError, modelError: modelError?.message, version: VERSION, offline: true, gate: gate(store.settings(), new Date()) });
    if (p === '/api/settings') {
      if (req.method === 'POST') return send(res, 200, store.saveSettings(await jsonBody(req)));
      return send(res, 200, { settings: store.settings(), gate: gate(store.settings(), new Date()), now: Date.now() });
    }
    if (p === '/api/analyze') {
      if (modelError) throw fail(503, `本机模型没有加载成功：${modelError.message}（看启动窗口里的修复命令）`);
      const camera = /^C(0[1-9]|10)$/.test(url.searchParams.get('camera')) ? url.searchParams.get('camera') : 'C01';
      const atQ = Number(url.searchParams.get('at'));
      const at = Number.isFinite(atQ) && atQ > 0 ? Math.min(atQ, Date.now() + MAX_FUTURE_MS) : Date.now();
      const sample = url.searchParams.get('sample');
      let buf = null, res2;
      if (sample) {
        res2 = await analyzeSample(sample, url.searchParams.get('nocache') === '1');
        buf = fs.readFileSync(path.join(SAMPLES, sample));
      } else {
        if (req.method !== 'POST') throw fail(405, 'POST a JPEG, or ?sample=<built-in image>');
        buf = await readBody(req, MAX_UPLOAD_BYTES);
        if (buf[0] !== 0xff || buf[1] !== 0xd8) throw fail(415, '请上传 JPEG 图片（网页会自动转换）/ JPEG only');
        res2 = await detect(buf);
      }
      const name = (sample || String(url.searchParams.get('name') || '上传图片').replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 60)) || 'upload';
      const out = await handleFrame({ buf, res: res2, camera, at, source: sample ? `sample:${sample}` : `upload:${name}` });
      return send(res, 200, { ...res2, ...out, at, camera });
    }
    if (p === '/api/reset' && req.method === 'POST') { const b = await jsonBody(req); cams.reset(b.camera); return send(res, 200, { ok: true }); }
    if (p === '/api/log') return send(res, 200, store.logs(Number(url.searchParams.get('limit')) || 500));
    if (p === '/api/prompts') return send(res, 200, store.prompts());
    const m = p.match(/^\/api\/prompts\/(P[a-z0-9]+)$/);
    if (m && req.method === 'POST') { const b = await jsonBody(req); return send(res, 200, store.setStatus(m[1], b.status)); }
    if (p.startsWith('/api/snap/')) {
      const f = path.basename(p);
      if (!/^P[a-z0-9]+\.jpg$/.test(f)) throw fail(404, 'not found');
      return fs.createReadStream(store.snapPath(f)).on('error', () => send(res, 404, { error: 'not found' })).on('open', () => res.writeHead(200, { 'content-type': 'image/jpeg' })).pipe(res);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw fail(405, 'method not allowed');
    return serveStatic(res, ROUTES[p] || p.slice(1));
  } catch (e) {
    return send(res, Number.isInteger(e.code) ? e.code : 500, { error: String(e.message || e) });
  }
});

let modelError = null;
server.listen(PORT, HOST, () => console.log(`\n已启动 http://localhost:${PORT} （版本 ${VERSION}，样例缓存 ${cache.size} 张）\nStarted http://localhost:${PORT} (version ${VERSION})\n`));
if (HOST === '127.0.0.1') http.createServer(server.listeners('request')[0]).on('error', () => {}).listen(PORT, '::1');
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `端口 ${PORT} 已被占用 / port in use: PORT=5765 ./run-mac.sh` : e); process.exit(1); });
load().then(() => console.log('模型已加载 / model loaded')).catch((e) => {
  modelError = e;
  console.error(`\n✗ ONNX Runtime 无法加载 / failed to load: ${e.message}`);
  if (process.platform === 'darwin') console.error(`  修复 / fix:  xattr -dr com.apple.quarantine "${here}"  然后重新运行 ./run-mac.sh`);
});
(async () => {
  if (process.env.WARM === '0') return;
  try { await load(); } catch { return; }
  const sets = sampleSets();
  const scenes = readJson(path.join(SAMPLES, 'scenes.json'), []).flatMap((s) => s.frames.map((f) => f.sample));
  const rest = process.env.WARM === 'all' ? Object.keys(sets).flatMap((set) => sets[set].items.map((i) => `${set}/${i.file}`)) : [];
  for (const name of [...new Set([...scenes, ...rest])]) {
    if (cache.has(name)) continue;
    while (pending() > 0) await new Promise((r) => setTimeout(r, WARM_IDLE_POLL_MS));
    try { await analyzeSample(name); } catch (err) { console.warn(`样例预热失败 / warm-up failed: ${name}: ${err.message}`); }
    await new Promise((r) => setTimeout(r, WARM_PAUSE_MS));
  }
  console.log(`样例缓存已就绪 ${cache.size} 张 / sample cache ready: ${cache.size}`);
})();
