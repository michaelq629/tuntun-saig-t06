import { createServer } from 'node:http';
import { readFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, timingSafeEqual } from 'node:crypto';
import { createStore, StoreError } from './lib/store.js';
import { ownerFirstCache, demoBook, refreshDemoBook, addEntries, updateEntry, deleteEntry, bookCache, sampleCache, BookError, checkEntries } from './lib/books.js';
import { extractEntries, MAX_TEXT_CHARS } from './lib/extract.js';
import { normalizeText } from './lib/rules.js';
import { transcribe, SttError, STT_MAX_BYTES } from './lib/stt.js';
import { dailyReport, weeklyReport, ledgerSpan } from './lib/reports.js';
import { prepSuggestions, DEFAULT_WEEKS } from './lib/prep.js';
import { dayWorkbook, weekWorkbook } from './lib/xlsx.js';
import { SALE_ITEMS, INGREDIENTS } from './lib/catalog.js';
import { WEATHER_KINDS } from './lib/weather.js';
import { todayCst, addDays, isDay } from './lib/dates.js';
import { sameEntry } from './lib/validate.js';
import { hasLlm, usage, MODEL } from './lib/llm.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(ROOT, 'public');
const AUDIO_DIR = join(ROOT, 'eval', 'audio');
const DATA_DIR = process.env.BOOKS18_DATA ?? join(ROOT, 'data');
const PORT = Number(process.env.PORT ?? 5796);
const DEMO_NAME = '陶仙居';
const DEMO_PIN = '1818';
const TEST_KEY_FILE = process.env.BOOKS18_TEST_KEY_FILE;
const TEST_KEY = TEST_KEY_FILE && existsSync(TEST_KEY_FILE) ? readFileSync(TEST_KEY_FILE, 'utf8').trim() : '';
const JSON_LIMIT = 40_000;
const RATE_PER_MINUTE = { login: 10, signup: 5, stt: 12, parse: 30, judge: 40 };
const BAD_LOGIN_LIMIT = 8;
const BAD_LOGIN_WINDOW_MS = 10 * 60_000;

mkdirSync(DATA_DIR, { recursive: true });
const store = createStore(DATA_DIR);
const samples = sampleCache(join(ROOT, 'seed', 'sample-cache.json'), join(DATA_DIR, 'sample-cache.json'));
const groundTruth = JSON.parse(readFileSync(join(ROOT, 'eval', 'sentences.json'), 'utf8')).sentences;
const measured = existsSync(join(ROOT, 'eval', 'results.json')) ? JSON.parse(readFileSync(join(ROOT, 'eval', 'results.json'), 'utf8')) : null;

function ensureDemoOwner() {
  if (store.findOwnerByName(DEMO_NAME)) return;
  store.createOwner(DEMO_NAME, DEMO_PIN, { demo: true, book: demoBook(todayCst()) });
}
ensureDemoOwner();

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp3': 'audio/mpeg', '.json': 'application/json' };
const SECURITY_HEADERS = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'x-frame-options': 'SAMEORIGIN' };

function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store, no-transform', ...SECURITY_HEADERS, ...extra });
  res.end(body);
}
const json = (res, status, value) => send(res, status, JSON.stringify(value));
const fail = (res, status, zh, en, extra = {}) => json(res, status, { error: { zh, en }, ...extra });

const assetHashes = new Map(readdirSync(PUBLIC_DIR).filter((f) => /\.(js|css|svg|png)$/.test(f)).map((f) => [f, createHash('sha256').update(readFileSync(join(PUBLIC_DIR, f))).digest('hex').slice(0, 10)]));

function renderPage(name) {
  const html = readFileSync(join(PUBLIC_DIR, name), 'utf8');
  const withHashes = html.replace(/(src|href)="\/([\w.-]+\.(?:js|css|svg|png))"/g, (match, attr, file) => (assetHashes.has(file) ? `${attr}="/${file}?v=${assetHashes.get(file)}"` : match));
  const boot = { demoName: DEMO_NAME, demoPin: DEMO_PIN, today: todayCst(), menu: SALE_ITEMS, ingredients: INGREDIENTS.map(({ id, name, units }) => ({ id, name, units })), weather: WEATHER_KINDS, hasLlm: hasLlm() };
  return withHashes.replace('<!--BOOT-->', `<script id="boot" type="application/json">${JSON.stringify(boot).replace(/</g, '\\u003c')}</script>`);
}

const isTest = (req) => {
  const header = req.headers['x-books18-test'];
  return Boolean(TEST_KEY) && typeof header === 'string' && header.length === TEST_KEY.length && timingSafeEqual(Buffer.from(header), Buffer.from(TEST_KEY));
};
const clientIp = (req) => {
  const peer = req.socket.remoteAddress ?? '';
  const isLocal = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(peer);
  const forwarded = req.headers['cf-connecting-ip'];
  return isLocal && typeof forwarded === 'string' && forwarded ? forwarded : peer;
};
const hits = new Map();
function rateLimited(req, bucket) {
  if (isTest(req)) return false;
  const key = `${bucket}|${clientIp(req)}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.delete(hits.keys().next().value);
  return recent.length > RATE_PER_MINUTE[bucket];
}
const badLogins = new Map();
function loginLocked(req) {
  const now = Date.now();
  const list = (badLogins.get(clientIp(req)) ?? []).filter((t) => now - t < BAD_LOGIN_WINDOW_MS);
  badLogins.set(clientIp(req), list);
  return !isTest(req) && list.length >= BAD_LOGIN_LIMIT;
}
const noteBadLogin = (req) => badLogins.set(clientIp(req), [...(badLogins.get(clientIp(req)) ?? []), Date.now()]);

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new BookError(413, '内容太大了。', 'That is too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function readJson(req) {
  const raw = (await readBody(req, JSON_LIMIT)).toString('utf8');
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    throw new BookError(400, '请求格式不对。', 'Malformed request.');
  }
}

function sessionOf(req) {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  return store.readToken(token);
}

function requireSession(req) {
  const session = sessionOf(req);
  if (!session) throw new BookError(401, '请先登录你的账本。', 'Please sign in to your ledger first.');
  return session;
}

function openBook(session) {
  const owner = store.ownerOf(session);
  const book = store.readBook(session);
  return { owner, book };
}

async function freshBook(session) {
  const owner = store.ownerOf(session);
  if (owner?.demo) await store.updateBook(session, (book) => refreshDemoBook(book, todayCst()));
  return openBook(session);
}

const dayParam = (url, fallback) => {
  const day = url.searchParams.get('day');
  return isDay(day) ? day : fallback;
};

function compareToTruth(entries, expect) {
  const matched = expect.map((e) => entries.some((g) => sameEntry(g, e)));
  return { correct: matched.every(Boolean) && entries.length === expect.length, matched };
}

const routes = {
  'GET /healthz': async (req, res) => json(res, 200, { ok: true, llm: hasLlm(), model: MODEL }),

  'POST /api/signup': async (req, res) => {
    if (rateLimited(req, 'signup')) return fail(res, 429, '操作太频繁，请一分钟后再试。', 'Too many attempts - try again in a minute.');
    const body = await readJson(req);
    json(res, 200, store.createOwner(body.name, body.pin));
  },

  'POST /api/login': async (req, res) => {
    if (rateLimited(req, 'login') || loginLocked(req)) return fail(res, 429, '试错太多次了，请 10 分钟后再试。', 'Too many wrong tries - wait 10 minutes.');
    const body = await readJson(req);
    try {
      json(res, 200, store.login(body.name, body.pin));
    } catch (error) {
      if (error.status === 401) noteBadLogin(req);
      throw error;
    }
  },

  'GET /api/me': async (req, res) => {
    const session = requireSession(req);
    const { owner, book } = await freshBook(session);
    json(res, 200, { owner, today: todayCst(), span: ledgerSpan(book), settings: book.settings, simThrough: book.simThrough ?? null });
  },

  'POST /api/stt': async (req, res) => {
    requireSession(req);
    if (rateLimited(req, 'stt')) return fail(res, 429, '说得太快了，请稍等一下再说。', 'Too many recordings - wait a moment.');
    const audio = await readBody(req, STT_MAX_BYTES);
    json(res, 200, await transcribe(audio));
  },

  'POST /api/parse': async (req, res) => {
    const session = requireSession(req);
    if (rateLimited(req, 'parse')) return fail(res, 429, '太快了，请稍等一下。', 'Too fast - wait a moment.');
    const { text } = await readJson(req);
    const clean = String(text ?? '').trim();
    if (!clean) throw new BookError(400, '没有内容，请说一句或打一句。', 'Nothing to read - say or type a sentence.');
    if (clean.length > MAX_TEXT_CHARS) throw new BookError(400, `一次最多 ${MAX_TEXT_CHARS} 个字，请分几句说。`, `At most ${MAX_TEXT_CHARS} characters at a time - split it up.`);
    const result = await store.updateBook(session, (book) => extractEntries(clean, { cache: ownerFirstCache(bookCache(book), samples) }));
    const corrected = normalizeText(clean);
    json(res, 200, { text: corrected, raw: corrected === clean ? null : clean, ...result });
  },

  'POST /api/entries/check': async (req, res) => {
    requireSession(req);
    const { entries } = await readJson(req);
    try {
      json(res, 200, { entries: checkEntries(entries) });
    } catch (error) {
      if (error instanceof BookError && error.extra.entries) return json(res, 200, { entries: error.extra.entries });
      throw error;
    }
  },

  'POST /api/entries/add': async (req, res) => {
    const session = requireSession(req);
    const body = await readJson(req);
    const day = isDay(body.day) ? body.day : todayCst();
    if (day > todayCst()) throw new BookError(400, '不能记明天以后的账。', 'You cannot record days in the future.');
    const saved = await store.updateBook(session, (book) => addEntries(book, body.entries, { day, said: body.said, source: body.source }));
    json(res, 200, { saved });
  },

  'POST /api/entries/update': async (req, res) => {
    const session = requireSession(req);
    const body = await readJson(req);
    json(res, 200, { entry: await store.updateBook(session, (book) => updateEntry(book, String(body.id ?? ''), body.entry ?? {})) });
  },

  'POST /api/entries/delete': async (req, res) => {
    const session = requireSession(req);
    const body = await readJson(req);
    await store.updateBook(session, (book) => deleteEntry(book, String(body.id ?? '')));
    json(res, 200, { ok: true });
  },

  'GET /api/ledger': async (req, res, url) => {
    const session = requireSession(req);
    const { book } = await freshBook(session);
    const from = dayParam(url, '0000-00-00');
    const to = isDay(url.searchParams.get('to')) ? url.searchParams.get('to') : '9999-99-99';
    json(res, 200, { entries: book.entries.filter((e) => e.day >= from && e.day <= to), days: book.days });
  },

  'GET /api/report/day': async (req, res, url) => {
    const session = requireSession(req);
    const { book } = await freshBook(session);
    json(res, 200, dailyReport(book, dayParam(url, todayCst())));
  },

  'GET /api/report/week': async (req, res, url) => {
    const session = requireSession(req);
    const { book } = await freshBook(session);
    json(res, 200, weeklyReport(book, dayParam(url, todayCst())));
  },

  'GET /api/prep': async (req, res, url) => {
    const session = requireSession(req);
    const { book } = await freshBook(session);
    const temp = url.searchParams.get('temp');
    const buffer = Number(url.searchParams.get('buffer'));
    const weeks = Number(url.searchParams.get('weeks'));
    json(res, 200, prepSuggestions(book, {
      targetDay: dayParam(url, addDays(todayCst(), 1)),
      weatherId: url.searchParams.get('weather') || undefined,
      tempC: temp !== null && temp !== '' && Number.isFinite(Number(temp)) ? Math.max(-15, Math.min(45, Math.round(Number(temp)))) : undefined,
      bufferPct: Number.isFinite(buffer) && url.searchParams.has('buffer') ? Math.max(0, Math.min(50, Math.round(buffer))) : book.settings.bufferPct,
      weeks: Number.isInteger(weeks) && weeks >= 1 && weeks <= 8 ? weeks : DEFAULT_WEEKS,
    }));
  },

  'POST /api/settings': async (req, res) => {
    const session = requireSession(req);
    const body = await readJson(req);
    const bufferPct = Math.max(0, Math.min(50, Math.round(Number(body.bufferPct))));
    if (!Number.isFinite(bufferPct)) throw new BookError(400, '余量要填 0 到 50 之间的数。', 'The buffer must be between 0 and 50.');
    json(res, 200, { settings: await store.updateBook(session, (book) => { book.settings.bufferPct = bufferPct; return book.settings; }) });
  },

  'GET /api/export.xlsx': async (req, res, url) => {
    const session = requireSession(req);
    const { owner, book } = await freshBook(session);
    const day = dayParam(url, todayCst());
    const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'zh';
    const view = url.searchParams.get('view') === 'week' ? 'week' : 'day';
    let buffer;
    if (view === 'week') {
      const report = weeklyReport(book, day);
      buffer = await weekWorkbook(report, book.entries.filter((e) => e.day >= report.start && e.day <= report.end), owner.name, lang);
    } else {
      buffer = await dayWorkbook(dailyReport(book, day), owner.name, lang);
    }
    const fileName = encodeURIComponent(`${owner.name}-${view === 'week' ? (lang === 'en' ? 'week' : '周报') : (lang === 'en' ? 'day' : '日报')}-${day}.xlsx`);
    send(res, 200, Buffer.from(buffer), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', { 'content-disposition': `attachment; filename*=UTF-8''${fileName}` });
  },

  'GET /api/export.json': async (req, res) => {
    const session = requireSession(req);
    const { owner, book } = openBook(session);
    const fileName = encodeURIComponent(`${owner.name}-all-data.json`);
    send(res, 200, JSON.stringify({ owner, exportedAt: new Date().toISOString(), entries: book.entries, days: book.days, settings: book.settings }, null, 1), 'application/json; charset=utf-8', { 'content-disposition': `attachment; filename*=UTF-8''${fileName}` });
  },

  'GET /api/privacy': async (req, res) => {
    const session = requireSession(req);
    json(res, 200, { owner: store.ownerOf(session), storage: store.storageFacts(session), llm: { model: MODEL, sends: 'one-sentence' } });
  },

  'POST /api/account/delete': async (req, res) => {
    const session = requireSession(req);
    const owner = store.ownerOf(session);
    if (owner?.demo) throw new BookError(400, '演示账本不能删除，可以“重置演示数据”。', 'The demo ledger cannot be deleted - reset it instead.');
    store.deleteOwner(session);
    json(res, 200, { ok: true });
  },

  'POST /api/demo/reset': async (req, res) => {
    const session = requireSession(req);
    if (!store.ownerOf(session)?.demo) throw new BookError(400, '只有演示账本能重置。', 'Only the demo ledger can be reset.');
    await store.updateBook(session, (book) => {
      const fresh = demoBook(todayCst());
      Object.assign(book, { ...fresh, llmCache: book.llmCache, settings: fresh.settings });
    });
    json(res, 200, { ok: true });
  },

  'GET /api/judge/samples': async (req, res) => {
    json(res, 200, { samples: groundTruth.map(({ id, text, judge, expect }) => ({ id, text, judge, expect, audio: `/samples/${id}.mp3` })), measured });
  },

  'POST /api/judge/voice': async (req, res) => {
    requireSession(req);
    if (rateLimited(req, 'judge')) return fail(res, 429, '太快了，请稍等一下。', 'Too fast - wait a moment.');
    const { id } = await readJson(req);
    const sample = groundTruth.find((s) => s.id === id);
    if (!sample) throw new BookError(404, '没有这条示例。', 'No such sample.');
    const heard = await transcribe(readFileSync(join(AUDIO_DIR, `${sample.id}.mp3`)));
    const parsed = await extractEntries(heard.text, { cache: samples });
    json(res, 200, { id, said: sample.text, heard: normalizeText(heard.text), rawHeard: heard.text, sttMs: heard.ms, ...parsed, expect: sample.expect, ...compareToTruth(parsed.entries, sample.expect) });
  },

  'GET /api/judge/llm': async (req, res) => json(res, 200, { usage, model: MODEL, llm: hasLlm() }),
};

const PAGES = { '/': 'index.html', '/judge': 'judge.html', '/guide': 'guide.html' };

async function serveStatic(req, res, url) {
  if (PAGES[url.pathname]) return send(res, 200, renderPage(PAGES[url.pathname]), TYPES['.html']);
  const sample = url.pathname.match(/^\/samples\/(s\d{2})\.mp3$/);
  if (sample && existsSync(join(AUDIO_DIR, `${sample[1]}.mp3`))) return send(res, 200, readFileSync(join(AUDIO_DIR, `${sample[1]}.mp3`)), TYPES['.mp3'], { 'cache-control': 'public, max-age=86400, no-transform' });
  if (url.pathname === '/dl/books18-mic.wav' && existsSync(join(ROOT, 'eval', 'mic.wav'))) return send(res, 200, readFileSync(join(ROOT, 'eval', 'mic.wav')), 'audio/wav', { 'cache-control': 'public, max-age=600, no-transform' });
  const shot = url.pathname.match(/^\/shots\/([1-5])\.png$/);
  if (shot && existsSync(join(ROOT, 'shots', `${shot[1]}.png`))) return send(res, 200, readFileSync(join(ROOT, 'shots', `${shot[1]}.png`)), TYPES['.png'], { 'cache-control': 'public, max-age=600, no-transform' });
  const file = url.pathname.slice(1);
  if (/^[\w.-]+\.(js|css|svg|png)$/.test(file) && assetHashes.has(file)) {
    const cache = url.searchParams.get('v') === assetHashes.get(file) ? 'public, max-age=31536000, immutable, no-transform' : 'no-cache, no-transform';
    return send(res, 200, readFileSync(join(PUBLIC_DIR, file)), TYPES[file.slice(file.lastIndexOf('.'))], { 'cache-control': cache });
  }
  send(res, 404, renderPage('404.html'), TYPES['.html']);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const route = routes[`${req.method} ${url.pathname}`];
  try {
    if (route) return await route(req, res, url);
    if (url.pathname.startsWith('/api/')) return fail(res, 404, '没有这个接口。', 'No such endpoint.');
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, '不支持这个操作。', 'Method not allowed.');
    await serveStatic(req, res, url);
  } catch (error) {
    if (error instanceof BookError || error instanceof StoreError || error instanceof SttError) return fail(res, error.status, error.zh, error.en, error.extra ?? {});
    process.stderr.write(`books18 error ${req.method} ${url.pathname}: ${error.message}\n`);
    if (!res.headersSent) fail(res, 500, '出了点问题，请再试一次。', 'Something went wrong - please try again.');
  }
});

server.requestTimeout = 60_000;
server.listen(PORT, '127.0.0.1', () => process.stdout.write(`books-18 on http://127.0.0.1:${server.address().port} (llm ${hasLlm() ? 'on' : 'off'})\n`));
