import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { detect, load, pending, CFG, mergeTiles, needsTiles, modelLabel } from './lib/detect.mjs';
import { createAlert, listAlerts } from './lib/alerts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5748);
const HOST = process.env.HOST || '127.0.0.1';
const DATA = process.env.DATA_DIR || path.join(here, 'data');
const SAMPLES = path.join(here, 'samples');
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const MAX_ALERT_BYTES = 600 * 1024;
const GZIP_MIN_BYTES = 1024;
const WARM_UP_POLL_MS = 300;
const SAMPLE_FRAME = /^f\d+\.jpg$/;
fs.mkdirSync(DATA, { recursive: true });

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.tgz': 'application/gzip' };
const ROUTES = { '/': 'index.html', '/guide': 'guide.html', '/admin': 'admin.html' };
const EVAL_DETS = path.join(here, 'eval', 'dets.json');
const VERSION = (() => {
  const hash = crypto.createHash('sha1');
  for (const file of fs.readdirSync(path.join(here, 'public')).filter((name) => /\.(js|css|html)$/.test(name)).sort()) hash.update(file).update(fs.readFileSync(path.join(here, 'public', file)));
  return hash.digest('hex').slice(0, 10);
})();
const BUILD = (() => { try { return fs.readFileSync(path.join(here, 'VERSION'), 'utf8').trim(); } catch { return 'dev'; } })();
const fail = (code, msg) => Object.assign(new Error(msg), { code });

function send(res, code, body, type = 'application/json; charset=utf-8') {
  let data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  const headers = { 'content-type': type, 'cache-control': 'no-store, no-transform' };
  if (data.length > GZIP_MIN_BYTES && /\bgzip\b/.test(res.req?.headers['accept-encoding'] || '')) { data = zlib.gzipSync(data); headers['content-encoding'] = 'gzip'; headers.vary = 'accept-encoding'; }
  res.writeHead(code, headers); res.end(data);
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const parts = []; let received = 0;
    req.on('data', (chunk) => { received += chunk.length; if (received > limit) { reject(fail(413, '太大 / too large')); req.destroy(); } else parts.push(chunk); });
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

const readJson = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } };
const sampleSets = () => Object.fromEntries((fs.existsSync(SAMPLES) ? fs.readdirSync(SAMPLES) : [])
  .map((d) => [d, readJson(path.join(SAMPLES, d, 'index.json'), null)]).filter(([, v]) => v));
const CACHE_FILE = path.join(DATA, `sample-cache-rtmo-${CFG.size}-${CFG.conf}${CFG.tiles ? '-tiles' : ''}.json`);
const byHash = new Map();
const EVAL_TILES = path.join(here, 'eval', 'tiles.json');
const evalTiles = CFG.tiles ? readJson(EVAL_TILES, {}) : {};
const cache = new Map([...Object.entries(readJson(EVAL_DETS, {})).filter(([k]) => !k.includes(':'))
  .map(([key, det]) => {
    const tiled = needsTiles(det.people, det.h);
    return [key, { ...det, people: tiled ? mergeTiles(det.people, evalTiles[key] || []) : det.people, ms: tiled && det.msTiles ? { ...det.ms, model: det.ms.model + det.msTiles, total: det.ms.total + det.msTiles } : det.ms, model: modelLabel(tiled) }];
  }), ...readJson(CACHE_FILE, [])]);
async function analyzeSample(name, nocache) {
  if (!/^[a-z0-9_]+\/[a-z0-9_]+\.jpg$/.test(name)) throw fail(404, 'unknown sample');
  const file = path.join(SAMPLES, name);
  if (!fs.existsSync(file)) throw fail(404, 'unknown sample');
  if (!nocache && cache.has(name)) return { ...cache.get(name), cached: true };
  const buf = fs.readFileSync(file);
  const contentHash = crypto.createHash('sha1').update(buf).digest('hex');
  if (!nocache && byHash.has(contentHash)) { cache.set(name, byHash.get(contentHash)); return { ...byHash.get(contentHash), cached: true }; }
  const result = await detect(buf); byHash.set(contentHash, result);
  cache.set(name, result);
  fs.writeFile(CACHE_FILE, JSON.stringify([...cache]), (error) => { if (error) console.error(`样例缓存未写入 / sample cache not saved: ${error.message}`); });
  return { ...result, cached: false };
}

const sameOrigin = (req) => { const origin = req.headers.origin; return !origin || new URL(origin).host === req.headers.host; };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p === '/api/boot') return send(res, 200, { version: VERSION, sets: sampleSets(), cfg: CFG });
    if (p === '/api/results') return send(res, 200, readJson(path.join(here, 'eval', 'results.json'), { error: 'no self-test yet: run npm run eval' }));
    if (p === '/api/health') return send(res, 200, { ok: !modelError, modelError: modelError?.message, version: VERSION, build: BUILD, cfg: CFG, offline: true });
    if (p === '/api/analyze') {
      if (modelError) throw fail(503, `本机模型没有加载成功：${modelError.message}（看启动窗口里的修复命令）`);
      const set = url.searchParams.get('set');
      if (set) {
        if (!/^[a-z0-9_]+$/.test(set) || !fs.existsSync(path.join(SAMPLES, set, 'index.json'))) throw fail(404, 'unknown set');
        const files = fs.readdirSync(path.join(SAMPLES, set)).filter((file) => SAMPLE_FRAME.test(file)).sort();
        const frames = []; for (const file of files) frames.push({ file, ...(await analyzeSample(`${set}/${file}`)) });
        return send(res, 200, { set, frames });
      }
      const sample = url.searchParams.get('sample');
      if (sample) return send(res, 200, await analyzeSample(sample, url.searchParams.get('nocache') === '1'));
      if (req.method !== 'POST') throw fail(405, 'POST a JPEG, or ?sample=<built-in image>');
      const buf = await readBody(req, MAX_UPLOAD_BYTES);
      if (buf[0] !== 0xff || buf[1] !== 0xd8) throw fail(415, '请上传 JPEG 图片（网页会自动转换）/ JPEG only');
      return send(res, 200, await detect(buf));
    }
    if (p === '/api/alerts' && req.method === 'POST') {
      if (!String(req.headers['content-type'] || '').startsWith('application/json') || !sameOrigin(req)) throw fail(403, '需要同源 JSON');
      return send(res, 201, await createAlert(DATA, JSON.parse((await readBody(req, MAX_ALERT_BYTES)).toString('utf8'))));
    }
    if (p === '/api/alerts') return send(res, 200, listAlerts(DATA));
    if (p.startsWith('/api/snap/')) {
      const snapFile = path.basename(p);
      if (!/^A[a-z0-9]+\.jpg$/.test(snapFile)) throw fail(404, 'not found');
      return fs.createReadStream(path.join(DATA, 'snaps', snapFile)).on('error', () => send(res, 404, { error: 'not found' })).on('open', () => res.writeHead(200, { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff' })).pipe(res);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw fail(405, 'method not allowed');
    return serveStatic(res, ROUTES[p] || p.slice(1));
  } catch (error) {
    return send(res, Number.isInteger(error.code) ? error.code : 500, { error: String(error.message || error) });
  }
});

let modelError = null;
server.listen(PORT, HOST, () => console.log(`\n已启动 http://localhost:${PORT} （版本 ${VERSION}，样例缓存 ${cache.size} 张）\nStarted http://localhost:${PORT} (version ${VERSION}, ${cache.size} cached sample results)\n`));
const IPV6_UNAVAILABLE = new Set(['EADDRNOTAVAIL', 'EAFNOSUPPORT']);
if (HOST === '127.0.0.1') {
  http.createServer(server.listeners('request')[0])
    .on('error', (error) => { if (!IPV6_UNAVAILABLE.has(error.code)) console.error(`::1 未监听 / not listening on ::1: ${error.message}`); })
    .listen(PORT, '::1');
}
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `端口 ${PORT} 已被占用 / port in use: PORT=5768 ./run-mac.sh` : e); process.exit(1); });
load().then(() => console.log('模型已加载 / model loaded')).catch((e) => {
  modelError = e;
  console.error(`\n✗ ONNX Runtime 无法加载 / failed to load: ${e.message}`);
  if (process.platform === 'darwin') console.error(`  修复 / fix:  xattr -dr com.apple.quarantine "${here}"  然后重新运行 ./run-mac.sh`);
});
(async () => {
  if (process.env.NO_WARM) return;
  try { await load(); } catch { return; }
  const sets = sampleSets();
  for (const set of Object.keys(sets).sort((a, b) => !!sets[a].sequence - !!sets[b].sequence)) {
    for (const file of fs.readdirSync(path.join(SAMPLES, set)).filter((name) => SAMPLE_FRAME.test(name)).sort()) {
      while (pending() > 0) await new Promise((resolve) => setTimeout(resolve, WARM_UP_POLL_MS));
      try { await analyzeSample(`${set}/${file}`); } catch (error) { console.error(`预热跳过 / warm-up skipped ${set}/${file}: ${error.message}`); }
    }
  }
  console.log(`样例缓存已就绪 ${cache.size} 张 / sample cache ready: ${cache.size}`);
})();
