// SAIG #07 人与物图片轨迹溯源（跨摄像头）— local web server. Fully offline: YOLOX-s + Chinese-CLIP run
// in-process on ONNX Runtime; appearance only (whole-body crop + clothing colours), never faces or identity.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { load } from './lib/models.mjs';
import { decode } from './lib/image.mjs';
import { detect, indexRegions, normalizeLight, ZH } from './lib/track.mjs';
import { loadLibrary, track, TH } from './lib/library.mjs';
import { evaluate, targetRegions, queryOf as queryFrom } from './lib/evaluate.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5747);
const VERSION = (() => { try { return fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim().slice(0, 7); } catch { return String(Date.now()).slice(-7); } })();
const LIBRARY = process.env.LIBRARY_DIR || path.join(ROOT, 'library');
const lib = loadLibrary(LIBRARY);
const truth = JSON.parse(fs.readFileSync(path.join(LIBRARY, 'targets.json'), 'utf8'));
const models = await load();
const selftest = evaluate(lib, truth);
console.log(`self-test recall ${(selftest.recall * 100).toFixed(1)}% precision ${(selftest.precision * 100).toFixed(1)}%`);

const camName = (id) => lib.cameras.find((c) => c.id === id)?.name || id;
const pub = (e) => ({ id: e.id, url: e.url, camera: e.camera, cameraName: camName(e.camera), time: e.time, w: e.w, h: e.h, regions: e.regions.map((r) => ({ kind: r.kind, box: r.box })) });
const round = (v) => Math.round(v * 1000) / 1000;
const hit = (h) => ({ ...pub(h.e), region: h.region, box: h.e.regions[h.region].box, score: round(h.score), z: Math.round(h.z * 100) / 100, clip: round(h.clip), colour: round(h.colour), layout: round(h.layout ?? 0) });

// uploaded query images live in memory only (never written to disk, never leave the machine), last 20 kept
const uploads = new Map();

/** Demo starting points: the first sighting of each target, with the target box (what a user would click). */
const demos = truth.targets.map((t) => {
  const r = targetRegions(lib, truth, t)?.[0];
  return r && { target: t.id, zh: t.zh, kind: t.kind, image: r.e.id, region: r.i, url: r.e.url, box: r.e.regions[r.i].box, w: r.e.w, h: r.e.h };
}).filter(Boolean);

async function runTrack(body) {
  const t0 = performance.now();
  let q, from;
  if (body.upload) {
    const u = uploads.get(body.upload);
    if (!u) throw Object.assign(new Error('上传的图片已过期，请重新上传'), { code: 404 });
    const i = Number(body.region);
    if (!u.regions[i]) throw Object.assign(new Error('请选择目标'), { code: 400 });
    q = queryFrom(u, i);
    from = { upload: true, url: u.url, box: u.regions[i].box, kind: u.regions[i].kind, w: u.w, h: u.h };
  } else {
    const e = lib.byId.get(body.image), i = Number(body.region);
    if (!e || !e.regions[i]) throw Object.assign(new Error('图片或目标不存在'), { code: 404 });
    q = queryFrom(e, i);
    from = { ...pub(e), region: i, box: e.regions[i].box, kind: e.regions[i].kind };
  }
  const strict = Math.max(1, Math.min(5, Number(body.threshold) || TH.z));
  const r = track(lib, q, { exclude: body.upload ? undefined : body.image, th: { ...TH, z: strict, zPossible: Math.min(strict, TH.zPossible) } });
  // the query sighting itself belongs on the route (it is where the target was seen)
  const route = [...r.hits.map(hit)];
  if (!body.upload) route.push({ ...from, score: 1, clip: 1, colour: 1, query: true });
  route.sort((a, b) => a.time.localeCompare(b.time));
  return { query: from, kindZh: ZH[q.kind], route, possible: r.possible.slice(0, 12).map(hit), compared: r.compared, images: lib.images.length, threshold: strict, ms: Math.round(performance.now() - t0) };
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.md': 'text/markdown; charset=utf-8' };
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store, no-transform' });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}
function file(res, f, cache = 'no-cache') {
  if (!fs.existsSync(f) || !fs.statSync(f).isFile()) return send(res, 404, { error: '文件不存在' });
  let body = fs.readFileSync(f);
  if (f.endsWith('.html')) body = body.toString().replace(/(src|href)="(\/[\w./-]+\.(?:js|css))"/g, `$1="$2?v=${VERSION}"`);
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': `${cache}, no-transform` });
  res.end(body);
}
const readBody = (req, limit) => new Promise((resolve, reject) => {
  const chunks = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > limit) { reject(new Error('文件太大（上限 20 MB）')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks))); req.on('error', reject);
});
const json = async (req) => JSON.parse((await readBody(req, 1e6)).toString() || '{}');
const inside = (base, rel) => { const f = path.resolve(base, '.' + path.sep + rel); return f.startsWith(base + path.sep) ? f : null; };

const routes = {
  'GET /api/health': () => ({ ok: true, version: VERSION, images: lib.images.length }),
  'GET /api/meta': () => ({
    version: VERSION, cameras: lib.cameras.map((c) => ({ ...c, count: lib.images.filter((e) => e.camera === c.id).length })),
    images: lib.images.length, regions: lib.images.reduce((s, e) => s + e.regions.length, 0), targetImages: truth.images.length,
    demos, th: TH, buildMs: lib.buildMs, modelLoadMs: models.loadMs,
    crossval: (() => { try { const c = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval/crossval.json'), 'utf8')); return { recall: c.recall, precision: c.precision, found: c.found, want: c.want, hits: c.hits }; } catch { return null; } })(),
    selftest: { ...selftest, rows: selftest.rows.map(({ ms, ...r }) => ({ ...r, ms: Math.round(ms * 10) / 10 })) },
  }),
  'GET /api/images': (req, url) => {
    const cam = url.searchParams.get('camera');
    return { images: lib.images.filter((e) => !cam || e.camera === cam).sort((a, b) => a.time.localeCompare(b.time)).map(pub) };
  },
  'GET /api/edge': () => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'eval/edge.json'), 'utf8')); } catch { return { rows: [] }; } },
  'POST /api/track': async (req) => runTrack(await json(req)),
  'POST /api/upload': async (req) => {
    const buf = await readBody(req, 20e6);
    const t0 = performance.now();
    // same light correction as the library (dark / orange street light / fog), see lib/track.mjs normalizeLight
    const light = normalizeLight(decode(buf)), img = light.img;
    const regions = await detect(img, { minHeight: 0.05 });
    if (!regions.length) throw Object.assign(new Error('图中没有检测到行人或行李箱 / 背包 / 电动车，请换一张'), { code: 422 });
    const { vectors, colours, layouts } = await indexRegions(img, regions, { tight: lib.tight });
    const id = crypto.randomBytes(6).toString('hex');
    const url = `data:${buf[0] === 0xff ? 'image/jpeg' : 'image/png'};base64,${buf.toString('base64')}`;
    uploads.set(id, { regions, vectors, colours, layouts, w: img.w, h: img.h, url });
    while (uploads.size > 20) uploads.delete(uploads.keys().next().value);
    return { upload: id, light: light.reason, w: img.w, h: img.h, regions: regions.map((r) => ({ kind: r.kind, kindZh: ZH[r.kind], box: r.box })), ms: Math.round(performance.now() - t0) };
  },
};

const server = http.createServer(async (req, res) => {
  let url, p;
  try { url = new URL(req.url, 'http://x'); p = decodeURIComponent(url.pathname); } catch { return send(res, 400, { error: '路径无效' }); }
  if (p.includes('..') || p.includes('\\') || p.includes('\0')) return send(res, 400, { error: '路径无效' });
  const origin = req.headers.origin;
  if (req.method !== 'GET' && origin && origin.replace(/^https?:\/\//, '') !== req.headers.host) return send(res, 403, { error: '仅允许本页面操作' });
  try {
    const route = routes[`${req.method} ${p}`];
    if (route) return send(res, 200, await route(req, url));
    if (req.method !== 'GET') return send(res, 404, { error: '接口不存在' });
    if (p.startsWith('/library/images/')) return file(res, inside(path.join(LIBRARY, 'images'), p.slice('/library/images/'.length)) || '', 'public, max-age=86400');
    if (p === '/README.md') return file(res, path.join(ROOT, 'README.md'));
    if (p.startsWith('/shots/')) return file(res, inside(path.join(ROOT, 'shots'), p.slice(7)) || '');
    const f = inside(path.join(ROOT, 'public'), p === '/' ? 'index.html' : p === '/guide' ? 'guide.html' : p.slice(1));
    return file(res, f || '');
  } catch (err) {
    send(res, err.code || 500, { error: String(err.message || err) });
  }
});
process.on('unhandledRejection', (e) => console.error('unhandled', e));
server.listen(PORT, process.env.HOST || '127.0.0.1', () => console.log(`#07 跨摄像头轨迹溯源 http://localhost:${PORT}  (${lib.images.length} 张图片)`));
