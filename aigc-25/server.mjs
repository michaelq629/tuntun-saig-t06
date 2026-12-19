import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { LabelPreservationError, UnsupportedImageError } from './lib/implicit.mjs';
import { exportProof, roundTripProof } from './lib/judge.mjs';
import { ocrModelsPresent } from './lib/ocr.mjs';
import { checkImage, labelImage } from './lib/pipeline.mjs';
import { createLedgerStore, LedgerInputError, summarise, toCsv, toXlsx } from './lib/register.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const SAMPLES_DIR = path.join(ROOT, 'samples');
const DATA_DIR = process.env.DATA_DIR ?? path.join(ROOT, 'data');
const PORT = Number(process.env.PORT ?? 5797);
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_JSON_BYTES = Math.ceil(MAX_IMAGE_BYTES * 1.4);
const ROUND_TRIP_SOURCE = path.join(SAMPLES_DIR, 'demo', 'demo-001.jpg');
const LABEL_REMOVAL_WORDS = /remove|strip|erase|delete|clean|wipe|unlabel|去除|删除|清除|抹掉/i;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml'
};

sharp.cache(false);
sharp.concurrency(2);

const ledger = createLedgerStore(DATA_DIR);
const assetVersions = new Map();
let workQueue = Promise.resolve();

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function inQueue(task) {
  const run = workQueue.then(task, task);
  workQueue = run.catch(() => undefined);
  return run;
}

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store, no-transform' });
  response.end(body);
}

function sendFile(response, body, contentType, downloadName) {
  response.writeHead(200, {
    'content-type': contentType,
    'cache-control': 'no-store, no-transform',
    'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(downloadName)}`
  });
  response.end(body);
}

async function readBody(request, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= limit) {
      chunks.push(chunk);
    }
  }
  if (size > limit) {
    const megabytes = Math.round(limit / 1024 / 1024);
    throw new HttpError(413, `文件太大，上限 ${megabytes} MB · File too large: the limit is ${megabytes} MB`);
  }
  return Buffer.concat(chunks);
}

async function readJson(request) {
  const raw = await readBody(request, MAX_JSON_BYTES);
  try {
    return raw.length === 0 ? {} : JSON.parse(raw.toString('utf8'));
  } catch {
    throw new HttpError(400, '请求格式不对 · The request body is not valid JSON');
  }
}

function imageFromBase64(value) {
  const buffer = Buffer.from(String(value ?? ''), 'base64');
  if (buffer.length === 0) {
    throw new HttpError(400, '没有收到图片 · No image was sent');
  }
  return buffer;
}

function slimCheck(result) {
  return { ...result, implicit: { ...result.implicit, pngText: result.implicit.pngText.slice(0, 8) } };
}

async function handleCheck(request, response, url) {
  const buffer = await readBody(request, MAX_IMAGE_BYTES);
  if (buffer.length === 0) {
    throw new HttpError(400, '没有收到图片 · No image was sent');
  }
  const fileName = (url.searchParams.get('name') ?? 'image').slice(0, 120);
  sendJson(response, 200, slimCheck(await inQueue(() => checkImage(buffer, fileName))));
}

async function handleLabel(request, response) {
  const payload = await readJson(request);
  const buffer = imageFromBase64(payload.imageBase64);
  const result = await inQueue(() => labelImage(buffer, { explicit: payload.explicit ?? {}, implicit: payload.implicit ?? {} }));
  sendJson(response, 200, {
    imageBase64: result.buffer.toString('base64'),
    format: result.after.format,
    before: slimCheck(result.before),
    after: slimCheck(result.after),
    explicitStep: result.explicitStep,
    implicitStep: result.implicitStep
  });
}

async function handleWorks(request, response, url) {
  const workMatch = url.pathname.match(/^\/api\/works\/([\w-]+)$/);
  if (url.pathname === '/api/works' && request.method === 'GET') {
    const works = await ledger.list();
    sendJson(response, 200, { works, summary: summarise(works) });
    return;
  }
  if (url.pathname === '/api/works' && request.method === 'POST') {
    sendJson(response, 201, { work: await ledger.add(await readJson(request)) });
    return;
  }
  if (url.pathname === '/api/works/reset' && request.method === 'POST') {
    sendJson(response, 200, { works: await ledger.reset() });
    return;
  }
  if (workMatch && request.method === 'PATCH') {
    const work = await ledger.update(workMatch[1], await readJson(request));
    if (!work) {
      throw new HttpError(404, '没有这个登记编号 · No work with that registration number');
    }
    sendJson(response, 200, { work });
    return;
  }
  throw new HttpError(404, 'Unknown register endpoint');
}

function exportName(extension) {
  return `作品登记表-AIGC-${new Date().toISOString().slice(0, 10)}.${extension}`;
}

async function handleApi(request, response, url) {
  if (LABEL_REMOVAL_WORDS.test(decodeURIComponent(url.pathname))) {
    sendJson(response, 403, {
      error: '本工具不提供去除、清洗或修改他人标识的功能。This tool never removes or alters anyone\'s AI labels.',
      policy: 'label-removal-forbidden',
      basis: '《人工智能生成合成内容标识办法》第十条：任何组织和个人不得恶意删除、篡改、伪造、隐匿标识。'
    });
    return;
  }
  const route = `${request.method} ${url.pathname}`;
  if (route === 'GET /api/health') {
    sendJson(response, 200, { ok: true, ocrModels: ocrModelsPresent() });
    return;
  }
  if (route === 'POST /api/check') {
    await handleCheck(request, response, url);
    return;
  }
  if (route === 'POST /api/label') {
    await handleLabel(request, response);
    return;
  }
  if (url.pathname.startsWith('/api/works')) {
    await handleWorks(request, response, url);
    return;
  }
  if (route === 'GET /api/export.csv') {
    sendFile(response, toCsv(await ledger.list()), 'text/csv; charset=utf-8', exportName('csv'));
    return;
  }
  if (route === 'GET /api/export.xlsx') {
    sendFile(response, await toXlsx(await ledger.list()), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', exportName('xlsx'));
    return;
  }
  if (route === 'GET /api/judge/round-trip') {
    sendJson(response, 200, await inQueue(async () => roundTripProof(await fs.readFile(ROUND_TRIP_SOURCE))));
    return;
  }
  if (route === 'GET /api/judge/export') {
    sendJson(response, 200, await exportProof(await ledger.list()));
    return;
  }
  throw new HttpError(404, 'Unknown API endpoint');
}

async function versionOf(file) {
  if (!assetVersions.has(file)) {
    const content = await fs.readFile(path.join(PUBLIC_DIR, file));
    assetVersions.set(file, crypto.createHash('sha256').update(content).digest('hex').slice(0, 10));
  }
  return assetVersions.get(file);
}

async function renderPage(file) {
  const html = await fs.readFile(path.join(PUBLIC_DIR, file), 'utf8');
  const assets = [...new Set([...html.matchAll(/(?:src|href)="\/([\w.-]+\.(?:js|css|svg))"/g)].map((match) => match[1]))];
  let rendered = html;
  for (const asset of assets) {
    rendered = rendered.replaceAll(`"/${asset}"`, `"/${asset}?v=${await versionOf(asset)}"`);
  }
  return rendered;
}

async function serveStatic(request, response, url) {
  const pathname = decodeURIComponent(url.pathname);
  const pages = { '/': 'index.html', '/guide': 'guide.html' };
  if (pages[pathname]) {
    response.writeHead(200, { 'content-type': MIME_TYPES['.html'], 'cache-control': 'no-cache, no-transform' });
    response.end(await renderPage(pages[pathname]));
    return;
  }
  const baseDir = pathname.startsWith('/samples/') ? ROOT : PUBLIC_DIR;
  const resolved = path.resolve(baseDir, `.${pathname}`);
  const allowedRoot = pathname.startsWith('/samples/') ? SAMPLES_DIR : PUBLIC_DIR;
  if (!resolved.startsWith(`${allowedRoot}${path.sep}`)) {
    throw new HttpError(404, 'Not found');
  }
  const stat = await fs.stat(resolved).catch(() => null);
  if (!stat?.isFile()) {
    throw new HttpError(404, 'Not found');
  }
  const cacheControl = url.searchParams.has('v') ? 'public, max-age=31536000, immutable, no-transform' : 'public, max-age=300, no-transform';
  response.writeHead(200, { 'content-type': MIME_TYPES[path.extname(resolved)] ?? 'application/octet-stream', 'cache-control': cacheControl });
  response.end(await fs.readFile(resolved));
}

function readableMessage(error, status) {
  if (status !== 400 || error instanceof HttpError || error instanceof RangeError) {
    return error.message;
  }
  if (error instanceof LedgerInputError) {
    return `登记内容不完整 · ${error.message}`;
  }
  return '这不是可读取的 PNG、JPG 或 WebP 图片 · This is not a readable PNG, JPG or WebP image';
}

function statusFor(error) {
  if (error instanceof HttpError) {
    return error.status;
  }
  if (error instanceof LabelPreservationError) {
    return 409;
  }
  if (error instanceof UnsupportedImageError || error instanceof LedgerInputError || error instanceof RangeError || error instanceof URIError) {
    return 400;
  }
  return /unsupported image|corrupt|Input buffer|marker|chunk/i.test(error.message) ? 400 : 500;
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) {
      await handleApi(request, response, url);
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      throw new HttpError(405, 'Method not allowed');
    }
    await serveStatic(request, response, url);
  } catch (error) {
    const status = statusFor(error);
    if (status === 500) {
      process.stderr.write(`${new Date().toISOString()} ${request.method} ${url.pathname} ${error.stack}\n`);
    }
    if (!response.headersSent) {
      sendJson(response, status, { error: status === 500 ? '服务器出错了，请再试一次 · Something went wrong on the server. Please try again.' : readableMessage(error, status) });
    }
  }
});

server.listen(PORT, () => {
  process.stdout.write(`AIGC label tool on http://localhost:${PORT}\n`);
});
