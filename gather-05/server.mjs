import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, load, pending, providerName, CFG } from './lib/infer.mjs';
import { send, redirect, readBody, serveFile, readVersion, stampVersion, resolveInside, httpError, CONTENT_TYPES } from './lib/http.mjs';
import { createAlertLog } from './lib/alerts.mjs';
import { createSampleCache, readSampleSets } from './lib/samples.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const SAMPLES_DIR = path.join(ROOT, 'samples');
const PORT = Number(process.env.PORT || 5816);
const HOST = process.env.HOST || '127.0.0.1';
const BOARD_URL = process.env.BOARD_URL ?? 'http://localhost:5744/api/alerts';
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const ACCESS_KEY = process.env.ACCESS_KEY || '';
const VERSION = readVersion(ROOT);
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const MAX_ALERT_BYTES = 600 * 1024;
const PAGES = { '/': 'index.html', '/guide': 'guide.html', '/admin': 'admin.html' };
const OLD_PATHS = { '/gathering': '/' };
const UPLOAD_SIZES = [768, 1024];
const MODES = ['auto', 'dense', 'street'];
const PROTECTED = (p) => p.startsWith('/api/alerts') || p.startsWith('/api/snap/') || p === '/admin';

fs.mkdirSync(DATA_DIR, { recursive: true });
const alertLog = createAlertLog({ dataDir: DATA_DIR, boardUrl: BOARD_URL });
const samples = createSampleCache({ samplesDir: SAMPLES_DIR, dataDir: DATA_DIR, cfg: CFG, analyze, pending });
let modelError = null;

const hasAccess = (req) => !ACCESS_KEY || (req.headers.cookie || '').split(/;\s*/).includes(`ck=${encodeURIComponent(ACCESS_KEY)}`);

function serveStatic(res, relative) {
  const fromSamples = relative.startsWith('samples/');
  const base = fromSamples ? ROOT : PUBLIC_DIR;
  const file = resolveInside(base, relative);
  if (!file) return send(res, 403, { error: '禁止访问 / forbidden' });
  const ext = path.extname(file).toLowerCase();
  if (!fromSamples && ['.html', '.js', '.css', '.json'].includes(ext)) {
    return fs.readFile(file, 'utf8', (error, text) => (error ? send(res, 404, { error: '未找到 / not found' }) : send(res, 200, stampVersion(text, VERSION), CONTENT_TYPES[ext])));
  }
  return serveFile(res, file, fromSamples ? 'max-age=3600' : 'no-cache');
}

function analyzeOptions(params) {
  const mode = MODES.includes(params.get('mode')) ? params.get('mode') : 'auto';
  const size = Number(params.get('size'));
  return { mode, maxSide: UPLOAD_SIZES.includes(size) ? size : CFG.densityMaxSide, boxes: params.get('boxes') !== '0' };
}

async function handleAnalyze(req, res, params) {
  if (modelError) return send(res, 503, { error: `本机模型没有加载成功：${modelError.message} / models failed to load` });
  const options = analyzeOptions(params);
  if (params.get('set')) return send(res, 200, await samples.analyzeSet(params.get('set'), options));
  if (params.get('sample')) return send(res, 200, await samples.analyzeSample(params.get('sample'), options, { nocache: params.get('nocache') === '1' }));
  if (req.method !== 'POST') return send(res, 405, { error: '请 POST 一张 JPEG，或用 ?sample= / POST a JPEG, or ?sample=' });
  const image = await readBody(req, MAX_UPLOAD_BYTES);
  if (image[0] !== 0xff || image[1] !== 0xd8) return send(res, 415, { error: '请上传 JPEG 图片 / please upload a JPEG' });
  return send(res, 200, await analyze(image, options));
}

async function handlePostAlert(req, res) {
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) return send(res, 415, { error: '需要 application/json' });
  const origin = req.headers.origin;
  if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: '跨站请求被拒绝 / cross-site request refused' });
  return send(res, 201, await alertLog.record(await readBody(req, MAX_ALERT_BYTES)));
}

async function route(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  if (ACCESS_KEY && url.searchParams.get('key') === ACCESS_KEY) res.setHeader('set-cookie', `ck=${encodeURIComponent(ACCESS_KEY)}; HttpOnly; SameSite=Strict; Path=/`);
  else if (!hasAccess(req) && PROTECTED(p)) return send(res, 401, { error: '需要访问密钥（ACCESS_KEY）/ access key required' });
  if (OLD_PATHS[p]) return redirect(res, OLD_PATHS[p]);
  if (p === '/api/boot') return send(res, 200, { version: VERSION, sets: readSampleSets(SAMPLES_DIR), selftest: JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'selftest.json'), 'utf8')) });
  if (p === '/api/health') return send(res, 200, { ok: !modelError, modelError: modelError && modelError.message, version: VERSION, provider: providerName(), cfg: CFG, board: BOARD_URL || 'off', offline: true });
  if (p === '/api/analyze') return handleAnalyze(req, res, url.searchParams);
  if (p === '/api/alerts' && req.method === 'POST') return handlePostAlert(req, res);
  if (p === '/api/alerts' && req.method === 'GET') return send(res, 200, alertLog.list());
  if (p.startsWith('/api/snap/')) {
    const file = alertLog.snapPath(path.basename(p));
    return file ? serveFile(res, file, 'no-store') : send(res, 404, { error: '未找到 / not found' });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') throw httpError(405, 'method not allowed');
  return serveStatic(res, PAGES[p] || p.slice(1));
}

const server = http.createServer(async (req, res) => {
  try {
    await route(req, res);
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 500;
    if (status === 500) console.error(error);
    if (!res.headersSent) send(res, status, { error: String(error.message || error) });
  }
});

server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `端口 ${PORT} 已被占用 / port in use: PORT=5817 ./run-mac.sh` : error);
  process.exit(1);
});
server.listen(PORT, HOST, () => console.log(`已启动 / started http://localhost:${PORT} (${VERSION})`));
if (HOST === '127.0.0.1') http.createServer(server.listeners('request')[0]).on('error', () => undefined).listen(PORT, '::1');

try {
  await load();
  console.log(`模型已加载 / models loaded (${providerName()})`);
} catch (error) {
  modelError = error;
  console.error(`ONNX Runtime 无法加载 / failed to load: ${error.message}`);
  if (process.platform === 'darwin') console.error(`修复 / fix: xattr -dr com.apple.quarantine "${ROOT}"`);
}
if (!modelError && process.env.WARM_SAMPLES !== '0') {
  samples.warmUp({ mode: 'auto', maxSide: CFG.densityMaxSide, boxes: true })
    .then((retimed) => console.log(`样例缓存 ${samples.size()} 张，本机重新计时 ${retimed} 张 / sample cache ready`))
    .catch((error) => console.error(`样例预热失败 / sample warm-up failed: ${error.message}`));
}
