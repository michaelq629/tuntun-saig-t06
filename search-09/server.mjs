// SAIG #09 用一句话查抓拍图片 — local web server. Fully offline: models run in-process on ONNX Runtime,
// no request ever leaves the machine except the optional, officer-initiated post to the local #10 board.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Library } from './lib/library.mjs';
import { parseQuery } from './lib/query.mjs';
import { evaluate } from './lib/evaluate.mjs';
import { load } from './lib/models.mjs';
import { exportZip } from './lib/export.mjs';
import { snapshotForBoard } from './lib/snapshot.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5743);
const BOARD_URL = process.env.BOARD_URL ?? 'http://localhost:5744';
const VERSION = (() => { try { return fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim().slice(0, 7); } catch { return String(Date.now()).slice(-7); } })();

const LIBRARY = process.env.LIBRARY_DIR || path.join(ROOT, 'library');
const lib = new Library({ builtinDir: LIBRARY, dataDir: process.env.DATA_DIR || path.join(ROOT, 'data') }).init();
const queries = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval/queries.json'), 'utf8')).queries;
const truth = new Map(JSON.parse(fs.readFileSync(path.join(LIBRARY, 'manifest.json'), 'utf8')).images.map((im) => [im.id, im]));
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch { return null; } };
const results = () => readJson('eval/results.json');
const models = await load();
await lib.search('预热', {});

const camName = (id) => lib.cameras.find((c) => c.id === id)?.name || id;
const pub = (e) => ({ id: e.id, url: e.url, camera: e.camera, cameraName: camName(e.camera), time: e.time, w: e.w, h: e.h, people: e.persons.length, source: e.source, name: e.name || '' });

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.md': 'text/markdown; charset=utf-8' };
function send(res, code, body, type = 'application/json; charset=utf-8', headers = {}) {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', ...headers });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}
function file(res, f, cache = 'no-cache') {
  if (!fs.existsSync(f) || !fs.statSync(f).isFile()) return send(res, 404, { error: '文件不存在' });
  let body = fs.readFileSync(f);
  // ?v=<version> on local js/css so caches (Cloudflare keeps js/css for hours) pick up every release
  if (f.endsWith('.html')) body = body.toString().replace(/(src|href)="(\/[\w./-]+\.(?:js|css))"/g, `$1="$2?v=${VERSION}"`);
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': cache });
  res.end(body);
}
const readBody = (req, limit) => new Promise((resolve, reject) => {
  const chunks = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > limit) { reject(new Error('文件太大（上限 20 MB）')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks))); req.on('error', reject);
});
const json = async (req) => JSON.parse((await readBody(req, 1e6)).toString() || '{}');
const inside = (base, rel) => { const f = path.resolve(base, '.' + path.sep + rel); return f.startsWith(base + path.sep) ? f : null; };

/** Search: the sentence is parsed for time / camera; explicit filters from the UI override what was parsed. */
async function search(body) {
  const t0 = performance.now();
  const p = parseQuery(String(body.q || '').slice(0, 200), lib.cameras);
  const useParsed = body.useParsed !== false;
  const f = {
    from: body.from || (useParsed ? p.from : null), to: body.to || (useParsed ? p.to : null), date: body.date || null,
    source: ['builtin', 'upload'].includes(body.source) ? body.source : null,
    cameras: body.cameras?.length ? body.cameras : useParsed && p.camera ? [p.camera] : [],
  };
  const ranked = await lib.search(p.text, f);
  const limit = Math.min(60, Number(body.limit) || 24);
  const out = (r, i) => ({ rank: i + 1, ...pub(r.e), score: Math.round(r.score * 1000) / 1000, box: r.region ? r.e.persons[r.region - 1].box : null, colors: r.colors });
  return {
    parsed: p, filters: f, candidates: ranked.length, ms: Math.round(performance.now() - t0),
    results: ranked.filter((r) => r.main).map(out),
    possible: ranked.filter((r) => !r.main).slice(0, limit).map(out),
  };
}

const routes = {
  'GET /api/health': () => ({ ok: true, version: VERSION, images: lib.images.length, uploads: lib.uploads.length }),
  'GET /api/meta': () => ({
    version: VERSION, cameras: lib.cameras.map((c) => ({ ...c, count: lib.images.filter((e) => e.camera === c.id).length })), dates: [...new Set(lib.images.map((e) => e.time.slice(0, 10)))].sort(),
    counts: { builtin: lib.builtin.length, uploads: lib.uploads.length, people: lib.images.reduce((s, e) => s + e.persons.length, 0) },
    models: { text: models.textFile, loadMs: models.loadMs }, rssMb: Math.round(process.memoryUsage().rss / 1048576), examples: queries.slice(0, 6).map((q) => q.q), queries: queries.map((q) => ({ id: q.id, q: q.q })), results: results(), colorResults: readJson('eval/color-results.json'), board: Boolean(BOARD_URL),
  }),
  'POST /api/search': async (req) => search(await json(req)),
  'POST /api/selftest': async (req) => {
    const { ids } = await json(req);
    const qs = ids?.length ? queries.filter((q) => ids.includes(q.id)) : queries;
    const r = await evaluate(lib, qs, truth);
    return { ...r, rows: r.rows.map((row) => ({ ...row, top: row.top.map((t) => ({ ...t, ...pub(lib.get(t.id)) })) })) };
  },
  'POST /api/cameras': async (req) => {
    const { name } = await json(req);
    if (!String(name || '').trim()) throw Object.assign(new Error('请填写摄像头名称'), { code: 400 });
    return { camera: lib.addCamera(String(name).trim()), cameras: lib.cameras };
  },
  'GET /api/uploads': () => ({ uploads: lib.uploads.map(pub) }),
  'POST /api/upload': async (req, url) => {
    const buf = await readBody(req, 20e6);
    const time = url.searchParams.get('time');
    if (!time || Number.isNaN(Date.parse(time))) throw Object.assign(new Error('请填写拍摄时间'), { code: 400 });
    const { entry, ms } = await lib.add(buf, { camera: url.searchParams.get('camera'), time, name: url.searchParams.get('name') });
    return { image: pub(entry), people: entry.persons.length, ms };
  },
  'POST /api/alert': async (req) => {
    const { id, box, q, score } = await json(req);
    const e = lib.get(id);
    if (!e) throw Object.assign(new Error('图片不存在'), { code: 404 });
    const cam = lib.cameras.find((c) => c.id === e.camera);
    const alert = {
      // the board refuses times in the future; simulated snapshots run to 22:30 today, so send "now" for those
      source: '09', type: '一句话查图命中', level: 'info', camera: e.camera, time: Date.parse(e.time) > Date.now() ? new Date().toISOString() : e.time,
      location: cam?.location || { x: 0.5, y: 0.5 }, title: `${camName(e.camera)} 抓拍 ${e.time.slice(11, 16)}：疑似“${String(q || '').slice(0, 40)}”（提示，需人工复核）`,
      snapshot: snapshotForBoard(fs.readFileSync(lib.imagePath(e)), box), confidence: Math.max(0, Math.min(1, Math.round(((Number(score) - 0.25) / 0.2) * 100) / 100)), count: null,
    };
    try {
      const r = await fetch(`${BOARD_URL}/api/alerts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(alert), signal: AbortSignal.timeout(4000) });
      return { ok: r.ok, status: r.status, board: BOARD_URL };
    } catch (err) { return { ok: false, error: `看板未连接（${BOARD_URL}）`, board: BOARD_URL }; }
  },
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = decodeURIComponent(url.pathname);
  // Changes only from this page: a cross-site form or script (CSRF) cannot upload, delete or post alerts.
  const origin = req.headers.origin;
  if (req.method !== 'GET' && origin && origin.replace(/^https?:\/\//, '') !== req.headers.host) return send(res, 403, { error: '仅允许本页面操作' });
  try {
    const route = routes[`${req.method} ${p}`];
    if (route) return send(res, 200, await route(req, url));
    let m;
    if (req.method === 'DELETE' && (m = /^\/api\/uploads\/([\w-]+)$/.exec(p))) return send(res, lib.remove(m[1]) ? 200 : 404, { ok: true });
    if (req.method === 'GET' && p === '/api/export') {
      const ids = (url.searchParams.get('ids') || '').split(',').filter(Boolean).slice(0, 100);
      const items = ids.map((id) => lib.get(id)).filter(Boolean);
      if (!items.length) return send(res, 400, { error: '没有可导出的图片' });
      // per image: matched person box and score from the search result, validated (they only decorate the export)
      let hits = {};
      try { hits = JSON.parse(url.searchParams.get('hits') || '{}'); } catch { /* export without boxes */ }
      const box = (b) => (Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) ? b : null);
      const score = (v) => (Number.isFinite(v) ? v : '');
      const zip = exportZip(items.map((e) => ({ ...pub(e), path: lib.imagePath(e), box: box(hits[e.id]?.b), score: score(hits[e.id]?.s) })), url.searchParams.get('q') || '');
      const name = `抓拍查询结果-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}.zip`;
      return send(res, 200, zip, 'application/zip', { 'content-disposition': `attachment; filename="search-results.zip"; filename*=UTF-8''${encodeURIComponent(name)}` });
    }
    if (req.method !== 'GET') return send(res, 404, { error: '接口不存在' });
    if (p.startsWith('/library/images/')) return file(res, inside(LIBRARY, p.slice(9)) || '', 'public, max-age=86400');
    if (p.startsWith('/uploads/images/')) return file(res, inside(lib.dataDir, p.slice(9)) || '', 'public, max-age=86400');
    if (p === '/README.md') return file(res, path.join(ROOT, 'README.md'));
    if (p.startsWith('/shots/')) return file(res, inside(path.join(ROOT, 'shots'), p.slice(7)) || '');
    const f = inside(path.join(ROOT, 'public'), p === '/' ? 'index.html' : p === '/guide' ? 'guide.html' : p.slice(1));
    return file(res, f || '');
  } catch (err) {
    send(res, err.code || 500, { error: String(err.message || err) });
  }
});
// Loopback only by default: the public demo reaches it through the local tunnel; set HOST=0.0.0.0 to share on a LAN.
server.listen(PORT, process.env.HOST || '127.0.0.1', () => console.log(`#09 一句话查抓拍图片 http://localhost:${PORT}  (${lib.images.length} 张图片, 模型加载 ${models.loadMs} ms)`));
