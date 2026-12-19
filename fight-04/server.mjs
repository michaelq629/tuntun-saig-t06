import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { analyze as detect, load, CFG, scoreFrame, modelLabel } from './lib/detect.mjs';
import { createAlert, listAlerts } from './lib/alerts.mjs';
import { isFp32, loadFp32Scores } from './lib/scorefile.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5746);
const HOST = process.env.HOST || '127.0.0.1';
const DATA = process.env.DATA_DIR || path.join(here, 'data');
const SAMPLES = path.join(here, 'samples');
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const MAX_ALERT_BYTES = 2 * 1024 * 1024;
const GZIP_MIN_BYTES = 1024;
const CACHE_SAVE_DELAY_MS = 1000;
const IPV6_UNAVAILABLE = new Set(['EADDRNOTAVAIL', 'EAFNOSUPPORT']);
fs.mkdirSync(DATA, { recursive: true });

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.tgz': 'application/gzip', '.onnx': 'application/octet-stream' };
const ROUTES = { '/': 'index.html', '/guide': 'guide.html', '/admin': 'admin.html' };
const fail = (code, msg) => Object.assign(new Error(msg), { code });

const VERSION = (() => {
  const versionFile = path.join(here, 'VERSION');
  if (fs.existsSync(versionFile)) return fs.readFileSync(versionFile, 'utf8').trim();
  const hash = crypto.createHash('sha1');
  for (const file of fs.readdirSync(path.join(here, 'public')).sort()) { const full = path.join(here, 'public', file); if (fs.statSync(full).isFile()) hash.update(file).update(fs.readFileSync(full)); }
  return hash.digest('hex').slice(0, 10);
})();

function send(res, code, body, type = 'application/json; charset=utf-8', cache = 'no-store') {
  let data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  const headers = { 'content-type': type, 'cache-control': `${cache}, no-transform` };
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
export const stamp = (text, v = VERSION) => text
  .replace(/(\b(?:src|href)=")(\/[\w./-]+\.(?:js|css))"/g, `$1$2?v=${v}"`)
  .replace(/(\bfrom\s*|\bimport\(\s*)'((?:\/|\.\/)[\w./-]+\.js)'/g, `$1'$2?v=${v}'`);
function serveStatic(req, res, rel) {
  const base = rel.startsWith('samples/') ? here : path.join(here, 'public');
  const p = path.normalize(path.join(base, rel));
  if (!p.startsWith(base + path.sep)) return send(res, 403, { error: 'forbidden' });
  const ext = path.extname(p).toLowerCase();
  if (base !== here && ['.html', '.js', '.css'].includes(ext)) {
    const cache = ext !== '.html' && new URL(req.url, 'http://x').searchParams.get('v') === VERSION ? 'public, max-age=86400, immutable' : 'no-cache';
    return fs.readFile(p, 'utf8', (err, text) => (err ? send(res, 404, { error: '未找到 / not found' }) : send(res, 200, stamp(text), TYPES[ext], cache)));
  }
  fs.stat(p, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, { error: '未找到 / not found' });
    const head = { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': base === here ? 'max-age=3600, no-transform' : 'no-cache, no-transform', 'accept-ranges': 'bytes' };
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, st.size - Number(range[2])), end = range[1] && range[2] ? Math.min(Number(range[2]), st.size - 1) : st.size - 1;
      if (start >= st.size || start > end) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { ...head, 'content-range': `bytes ${start}-${end}/${st.size}`, 'content-length': end - start + 1 });
      return fs.createReadStream(p, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...head, 'content-length': st.size });
    fs.createReadStream(p).pipe(res);
  });
}

const readJson = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } };
const sequences = () => Object.fromEntries((fs.existsSync(SAMPLES) ? fs.readdirSync(SAMPLES).sort() : [])
  .map((d) => [d, readJson(path.join(SAMPLES, d, 'index.json'), null)]).filter(([, v]) => v && (!v.aug || v.demo))
  .map(([k, v]) => [k, { title: v.title, label: v.label, split: v.split, cond: v.cond, camera: v.camera, interval: v.interval, thumb: v.thumb, frames: v.frames, source: v.source, aug: v.aug }]));
const LIB_HASH = (() => { const hash = crypto.createHash('sha1'); for (const file of fs.readdirSync(path.join(here, 'lib')).sort()) hash.update(fs.readFileSync(path.join(here, 'lib', file))); return hash.digest('hex').slice(0, 8); })();
const CACHE_FILE = path.join(DATA, `sample-cache-${CFG.detModel}-${CFG.visModel}-${LIB_HASH}.json`);
const cache = new Map(readJson(CACHE_FILE, []));
let saveTimer = null;
const writeCache = () => fs.writeFile(CACHE_FILE, JSON.stringify([...cache]), (error) => { if (error) console.error(`样例缓存未写入 / sample cache not saved: ${error.message}`); });
const saveCache = () => { clearTimeout(saveTimer); saveTimer = setTimeout(writeCache, CACHE_SAVE_DELAY_MS); };
async function analyzeSample(name, nocache) {
  if (!/^[a-z0-9_]+\/[a-z0-9_]+\.jpg$/.test(name)) throw fail(404, 'unknown sample');
  const file = path.join(SAMPLES, name);
  if (!fs.existsSync(file)) throw fail(404, 'unknown sample');
  if (!nocache && cache.has(name)) return { ...cache.get(name), cached: true };
  const result = await detect(fs.readFileSync(file));
  cache.set(name, result); saveCache();
  return { ...result, cached: false };
}

const sameOrigin = (req) => { const origin = req.headers.origin; try { return !origin || new URL(origin).host === req.headers.host; } catch { return false; } };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p === '/api/boot') return send(res, 200, { version: VERSION, seqs: sequences(), cfg: CFG });
    if (p === '/api/results') return send(res, 200, readJson(path.join(here, 'eval', isFp32(CFG.visModel) ? 'results.json' : 'results-int8.json'), { error: 'no self-test yet: run npm run eval' }));
    if (p === '/api/health') return send(res, 200, { ok: !modelError, modelError: modelError?.message, version: VERSION, model: modelLabel(), cfg: CFG, offline: true, cached: cache.size });
    if (p === '/api/analyze') {
      if (modelError) throw fail(503, `本机模型没有加载成功：${modelError.message}（看启动窗口里的修复命令）`);
      const sample = url.searchParams.get('sample');
      if (sample) return send(res, 200, await analyzeSample(sample, url.searchParams.get('nocache') === '1'));
      if (req.method !== 'POST') throw fail(405, 'POST a JPEG, or ?sample=<built-in frame>');
      const buf = await readBody(req, MAX_UPLOAD_BYTES);
      if (buf[0] !== 0xff || buf[1] !== 0xd8) throw fail(415, '请上传 JPEG 图片（网页会自动转换）/ JPEG only');
      return send(res, 200, await detect(buf));
    }
    if (p === '/api/alerts' && req.method === 'POST') {
      if (!String(req.headers['content-type'] || '').startsWith('application/json') || !sameOrigin(req)) throw fail(403, '需要同源 JSON');
      return send(res, 201, await createAlert(DATA, JSON.parse((await readBody(req, MAX_ALERT_BYTES)).toString('utf8'))));
    }
    if (p === '/api/alerts') return send(res, 200, listAlerts(DATA));
    const snap = p.match(/^\/api\/snap\/(F[a-z0-9]+)\/([abt]\d{4}|sheet)\.jpg$/);
    if (snap) {
      return fs.createReadStream(path.join(DATA, 'snaps', snap[1], `${snap[2]}.jpg`)).on('error', () => send(res, 404, { error: 'not found' }))
        .on('open', () => res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'max-age=86400' })).pipe(res);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw fail(405, 'method not allowed');
    return serveStatic(req, res, ROUTES[p] || p.slice(1));
  } catch (error) {
    return send(res, Number.isInteger(error.code) ? error.code : 500, { error: String(error.message || error) });
  }
});

let modelError = null;
server.listen(PORT, HOST, () => console.log(`\n已启动 http://localhost:${PORT} （版本 ${VERSION}，样例缓存 ${cache.size} 帧）\nStarted http://localhost:${PORT} (version ${VERSION}, ${cache.size} cached frames)\n`));
if (HOST === '127.0.0.1') {
  http.createServer(server.listeners('request')[0])
    .on('error', (error) => { if (!IPV6_UNAVAILABLE.has(error.code)) console.error(`::1 未监听 / not listening on ::1: ${error.message}`); })
    .listen(PORT, '::1');
}
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `端口 ${PORT} 已被占用 / port in use: PORT=5786 ./run-mac.sh` : e); process.exit(1); });
load().then(() => console.log('模型已加载 / model loaded')).catch((e) => {
  modelError = e;
  console.error(`\n✗ ONNX Runtime 无法加载 / failed to load: ${e.message}`);
  if (process.platform === 'darwin') console.error(`  修复 / fix:  xattr -dr com.apple.quarantine "${here}"  然后重新运行 ./run-mac.sh`);
});
const JPEG_NON_FRAME_MARKERS = [0xc4, 0xc8, 0xcc];
function jpegSize(bytes) {
  for (let i = 2; i + 9 < bytes.length;) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1], segmentLength = bytes.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && !JPEG_NON_FRAME_MARKERS.includes(marker)) return { h: bytes.readUInt16BE(i + 5), w: bytes.readUInt16BE(i + 7) };
    i += 2 + segmentLength;
  }
  return null;
}
(() => {
  const featuresFile = path.join(here, 'eval', 'features.jsonl');
  if (!fs.existsSync(featuresFile) || cache.size) return;
  const FP32 = isFp32(CFG.visModel) ? loadFp32Scores() : null;
  if (isFp32(CFG.visModel) && !FP32) return;
  let unreadable = 0;
  for (const line of fs.readFileSync(featuresFile, 'utf8').split('\n')) {
    if (!line) continue;
    try {
      const { name, emb, ...saved } = JSON.parse(line);
      if (!name.startsWith('samples/')) continue;
      const groups = saved.groups.slice(0, CFG.maxGroups).map(({ box, n, wide }) => ({ box, n, wide }));
      if (FP32) { const fp32Score = FP32.get(name.slice(8)); if (fp32Score) Object.assign(groups[0] || {}, fp32Score); else groups.length = 0; }
      else scoreFrame(emb.slice(0, groups.length).map((embedding) => Float32Array.from(embedding)), groups);
      cache.set(name.slice(8), { ...saved, groups, ms: { ...saved.ms, crops: groups.length }, model: modelLabel() });
    } catch { unreadable++; }
  }
  if (unreadable) console.error(`features.jsonl 有 ${unreadable} 行无法读取，已跳过 / unreadable lines skipped`);
  if (FP32) for (const [name, fp32Score] of FP32) {
    if (cache.has(name) || !fs.existsSync(path.join(SAMPLES, name))) continue;
    const size = jpegSize(fs.readFileSync(path.join(SAMPLES, name)));
    if (size) cache.set(name, { ...size, persons: null, groups: fp32Score ? [{ ...fp32Score, wide: false }] : [], ms: { detect: 0, verify: 0, total: 0, crops: fp32Score ? 1 : 0 }, model: `${modelLabel()} (precomputed)` });
  }
  if (cache.size) { saveCache(); console.log(`样例缓存已从自测结果导入 ${cache.size} 帧`); }
})();
