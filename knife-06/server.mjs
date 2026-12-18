// #06 管制刀具类物品识别 — 本机离线服务。没有任何云端调用；唯一的外发请求是可选的、发往本机 #10 统一预警看板的 POST。
// Local offline server. No cloud calls; the only outbound request is the optional POST to the local #10 alert board.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { analyze as detect, load, pending, CFG } from './lib/detect.mjs';
import { createAlert, listAlerts } from './lib/alerts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5749);
const HOST = process.env.HOST || '127.0.0.1'; // local only; the public demo reaches it through the tunnel on localhost
const DATA = process.env.DATA_DIR || path.join(here, 'data');
const SAMPLES = path.join(here, 'samples');
fs.mkdirSync(DATA, { recursive: true });

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.tgz': 'application/gzip' };
const ROUTES = { '/': 'index.html', '/guide': 'guide.html', '/admin': 'admin.html' };
const VERSION = (() => { try { return fs.readFileSync(path.join(here, 'VERSION'), 'utf8').trim(); } catch { return `dev${Date.now().toString(36)}`; } })();
const fail = (code, msg) => Object.assign(new Error(msg), { code });

// Text responses are gzipped when the browser accepts it (slow mobile links).
function send(res, code, body, type = 'application/json; charset=utf-8') {
  let data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  const headers = { 'content-type': type, 'cache-control': 'no-store' };
  if (data.length > 1024 && /\bgzip\b/.test(res.req?.headers['accept-encoding'] || '')) { data = zlib.gzipSync(data); headers['content-encoding'] = 'gzip'; headers.vary = 'accept-encoding'; }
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
// Every local script/style URL and ES-module import gets ?v=<version> at serve time, so a CDN or browser that keeps
// .js/.css for hours (Cloudflare) can never mix a new page with old code.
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
    res.writeHead(200, { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': base === here ? 'max-age=3600' : 'no-cache', 'content-length': st.size });
    fs.createReadStream(p).pipe(res);
  });
}

// ---- samples: analysed by name (nothing uploaded over slow links), results cached on disk ----
const readJson = (f, dflt) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return dflt; } };
const sampleSets = () => Object.fromEntries((fs.existsSync(SAMPLES) ? fs.readdirSync(SAMPLES) : [])
  .map((d) => [d, readJson(path.join(SAMPLES, d, 'index.json'), null)]).filter(([, v]) => v));
// 缓存文件名带上模型和版本：换模型或改提示词后旧结果自动作废
const CACHE_FILE = path.join(DATA, `sample-cache-${CFG.detModel}-${CFG.visModel}-${CFG.cacheKey}.json`);
const cache = new Map(readJson(CACHE_FILE, []));
async function analyzeSample(name, nocache) {
  if (!/^[a-z0-9_]+\/[a-z0-9_]+\.jpg$/.test(name)) throw fail(404, 'unknown sample');
  const file = path.join(SAMPLES, name);
  if (!fs.existsSync(file)) throw fail(404, 'unknown sample');
  if (!nocache && cache.has(name)) return { ...cache.get(name), cached: true };
  const r = await detect(fs.readFileSync(file));
  cache.set(name, r); fs.writeFile(CACHE_FILE, JSON.stringify([...cache]), () => {});
  return { ...r, cached: false };
}

const sameOrigin = (req) => { const o = req.headers.origin; return !o || new URL(o).host === req.headers.host; };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p === '/api/boot') return send(res, 200, { version: VERSION, sets: sampleSets(), cfg: CFG });
    if (p === '/api/results') return send(res, 200, readJson(path.join(here, 'eval', 'results.json'), { error: 'no self-test yet: run npm run eval' }));
    if (p === '/api/health') return send(res, 200, { ok: !modelError, modelError: modelError?.message, version: VERSION, cfg: CFG, offline: true });
    if (p === '/api/analyze') {
      if (modelError) throw fail(503, `本机模型没有加载成功：${modelError.message}（看启动窗口里的修复命令）`);
      const sample = url.searchParams.get('sample');
      if (sample) return send(res, 200, await analyzeSample(sample, url.searchParams.get('nocache') === '1'));
      if (req.method !== 'POST') throw fail(405, 'POST a JPEG, or ?sample=<built-in image>');
      const buf = await readBody(req, 12 * 1024 * 1024);
      if (buf[0] !== 0xff || buf[1] !== 0xd8) throw fail(415, '请上传 JPEG 图片（网页会自动转换）/ JPEG only');
      return send(res, 200, await detect(buf));
    }
    if (p === '/api/alerts' && req.method === 'POST') {
      if (!String(req.headers['content-type'] || '').startsWith('application/json') || !sameOrigin(req)) throw fail(403, '需要同源 JSON');
      return send(res, 201, await createAlert(DATA, JSON.parse((await readBody(req, 600 * 1024)).toString('utf8'))));
    }
    if (p === '/api/alerts') return send(res, 200, listAlerts(DATA));
    if (p.startsWith('/api/snap/')) {
      const f = path.basename(p);
      if (!/^A[a-z0-9]+\.jpg$/.test(f)) throw fail(404, 'not found');
      return fs.createReadStream(path.join(DATA, 'snaps', f)).on('error', () => send(res, 404, { error: 'not found' })).on('open', () => res.writeHead(200, { 'content-type': 'image/jpeg' })).pipe(res);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw fail(405, 'method not allowed');
    return serveStatic(res, ROUTES[p] || p.slice(1));
  } catch (e) {
    return send(res, Number.isInteger(e.code) ? e.code : 500, { error: String(e.message || e) });
  }
});

// Start serving at once; the model loads in the background. If ONNX Runtime cannot load, the pages still open,
// /api/analyze answers 503, and the console prints the exact fix.
let modelError = null;
server.listen(PORT, HOST, () => console.log(`\n已启动 http://localhost:${PORT} （版本 ${VERSION}，样例缓存 ${cache.size} 张）\nStarted http://localhost:${PORT} (version ${VERSION}, ${cache.size} cached sample results)\n`));
// "localhost" may resolve to ::1 first (macOS): listen there too when IPv6 loopback exists.
if (HOST === '127.0.0.1') http.createServer(server.listeners('request')[0]).on('error', () => {}).listen(PORT, '::1');
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `端口 ${PORT} 已被占用 / port in use: PORT=5769 ./run-mac.sh` : e); process.exit(1); });
load().then(() => console.log('模型已加载 / model loaded')).catch((e) => {
  modelError = e;
  console.error(`\n✗ ONNX Runtime 无法加载 / failed to load: ${e.message}`);
  if (process.platform === 'darwin') console.error(`  修复 / fix:  xattr -dr com.apple.quarantine "${here}"  然后重新运行 ./run-mac.sh`);
});
// Warm the sample cache in the background (users first) so the first demo click answers at once.
(async () => {
  if (process.env.WARM === '0') return; // 共享机器忙时可关掉预热
  try { await load(); } catch { return; }
  const sets = sampleSets();
  for (const set of ['demo', ...Object.keys(sets).filter((s) => s !== 'demo')].filter((s) => sets[s])) {
    for (const f of fs.readdirSync(path.join(SAMPLES, set)).filter((x) => x.endsWith('.jpg')).sort()) {
      while (pending() > 0) await new Promise((r) => setTimeout(r, 300));
      try { await analyzeSample(`${set}/${f}`); } catch { /* skip */ }
    }
  }
  console.log(`样例缓存已就绪 ${cache.size} 张 / sample cache ready: ${cache.size}`);
})();
