import { createServer } from 'node:http';
import QRCode from 'qrcode';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { staticServer, safeChild, CONTENT_TYPES } from './lib/static-files.mjs';
import { JsonStore } from './lib/store.mjs';
import { PlanInputError } from './lib/plan.mjs';
import { createEvent, replan, tick, moveClock, addFeedback, setActuals, deleteNow, publicSnapshot, organiserSnapshot, eventNow, newSlug } from './lib/events.mjs';
import { register, cancel, checkIn, findByCode, participantView, SignupError } from './lib/signup.mjs';
import { polishCopy, copyChecks, LIMITS } from './lib/copy.mjs';
import { buildPoster, POSTER_THEMES } from './lib/poster.mjs';
import { verifyPoster } from './lib/poster-check.mjs';
import { renderPng } from './lib/pdf-render.mjs';
import { buildPlanPdf } from './lib/plan-pdf.mjs';
import { buildSummaryPdf, computeSummary } from './lib/summary.mjs';
import { SCHEDULER_TICK_MS } from './lib/reminders.mjs';
import { maskName } from './lib/masking.mjs';
import { isLlmAvailable, chatJson, MODEL } from './lib/llm.mjs';
import { Gate, FailureLimiter, cookieToken, sessionCookie } from './lib/auth.mjs';
import { SAMPLE_ID, SAMPLE_SLUG, SAMPLE_INPUT, seedSignups, seedEventDay } from './lib/sample-event.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 5808);
const HOST = process.env.HOST ?? '127.0.0.1';
const DATA_DIR = process.env.DATA_DIR ?? join(ROOT, 'data');
const PUBLIC_URL = (process.env.PUBLIC_URL ?? `http://127.0.0.1:${PORT}`).replace(/\/$/, '');
const MAX_BODY_BYTES = 32 * 1024;
const MAX_USER_EVENTS = 40;
const DEMO_TTL_MS = 3 * 60 * 60 * 1000;
const MAX_REGISTRATIONS_PER_EVENT = 400;
const POSTER_CACHE_SIZE = 6;
const PREVIEW_DPI = 48;

const assets = staticServer(join(ROOT, 'public'));
const eventsStore = new JsonStore(DATA_DIR, 'events.json');
const llmCacheStore = new JsonStore(DATA_DIR, 'llm-cache.json');
const bundledLlmCache = JSON.parse(readFileSync(join(ROOT, 'content', 'llm-cache.json'), 'utf8'));
const llmCache = new Map(Object.entries({ ...bundledLlmCache, ...(llmCacheStore.value ?? {}) }));
const events = new Map(Object.entries(eventsStore.value ?? {}));
const posterCache = new Map();
const pdfCache = new Map();
const PDF_CACHE_SIZE = 12;
const scheduler = { lastRunAt: null, runs: 0, sent: 0 };
const ORGANISER_PIN = process.env.ORGANISER_PIN ?? '2026';
const DEMO_PIN_HINT = process.env.ORGANISER_PIN ? null : ORGANISER_PIN;
const gate = new Gate(ORGANISER_PIN);
const codeGuard = new FailureLimiter();

class HttpError extends Error {
  constructor(status, zh, en) {
    super(en);
    this.status = status;
    this.zh = zh;
  }
}

function persist() {
  eventsStore.save(Object.fromEntries(events));
}

async function applyCachedPolish(event) {
  const cacheOnly = async () => {
    throw new Error('not cached');
  };
  try {
    event.copy = await polishCopy(event, { cache: { get: (key) => llmCache.get(key), set: () => null }, chat: cacheOnly });
  } catch (error) {
    if (error.message !== 'not cached') throw error;
  }
}

async function seedSample(now = Date.now()) {
  const event = createEvent(SAMPLE_INPUT, { id: SAMPLE_ID, slug: SAMPLE_SLUG, now, publicUrl: PUBLIC_URL, kind: 'sample' });
  await applyCachedPolish(event);
  seedSignups(event, now);
  events.set(SAMPLE_ID, event);
  persist();
  return event;
}

async function cloneSampleForDemo(now) {
  const id = `demo-${now.toString(36)}`;
  const event = createEvent(SAMPLE_INPUT, { id, slug: newSlug(new Set([...events.values()].map((item) => item.slug))), now, publicUrl: PUBLIC_URL, kind: 'demo' });
  await applyCachedPolish(event);
  seedSignups(event, now);
  events.set(id, event);
  return event;
}

function pruneEvents(now) {
  for (const [id, event] of events) if (event.kind === 'demo' && now - event.createdAt > DEMO_TTL_MS) events.delete(id);
  const userEvents = [...events.values()].filter((event) => event.kind === 'user').sort((a, b) => a.createdAt - b.createdAt);
  for (const event of userEvents.slice(0, Math.max(0, userEvents.length - MAX_USER_EVENTS))) events.delete(event.id);
}

function runScheduler() {
  const now = Date.now();
  let changed = false;
  for (const event of events.values()) {
    const result = tick(event, now);
    scheduler.sent += result.sent.length;
    changed ||= result.changed;
  }
  const before = events.size;
  pruneEvents(now);
  if (changed || events.size !== before) persist();
  scheduler.lastRunAt = now;
  scheduler.runs += 1;
}

function send(response, status, body, headers = {}) {
  const merged = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers };
  merged['Cache-Control'] = `${merged['Cache-Control']}, no-transform`;
  response.writeHead(status, merged);
  response.end(body);
}

function sendJson(response, status, value) {
  send(response, status, JSON.stringify(value), { 'Content-Type': CONTENT_TYPES['.json'] });
}

function sendFile(response, bytes, type, fileName, isDownload) {
  send(response, 200, Buffer.from(bytes), { 'Content-Type': type, 'Content-Disposition': `${isDownload ? 'attachment' : 'inline'}; filename="event.${fileName.split('.').pop()}"; filename*=UTF-8''${encodeURIComponent(fileName)}` });
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, '提交内容太长', 'Request too large');
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, '请求格式不对', 'Malformed JSON');
  }
}

function clientKey(request) {
  return String(request.headers['cf-connecting-ip'] ?? request.headers['x-forwarded-for'] ?? request.socket.remoteAddress ?? '').split(',')[0].trim();
}

function isOrganiser(request) {
  return gate.isValid(cookieToken(request.headers.cookie), Date.now());
}

function requireOrganiser(request) {
  if (!isOrganiser(request)) throw new HttpError(401, '这是主办方后台，请先输入主办方 PIN', 'Organiser area: please enter the organiser PIN first');
}

function isHttps(request) {
  return request.headers['x-forwarded-proto'] === 'https' || PUBLIC_URL.startsWith('https://');
}

async function sessionRoute(request, response, action) {
  if (action === 'session' && request.method === 'GET') return sendJson(response, 200, { isOrganiser: isOrganiser(request), demoPin: DEMO_PIN_HINT });
  if (action === 'login' && request.method === 'POST') {
    const result = gate.login(String((await readJson(request)).pin ?? ''), clientKey(request), Date.now());
    if (result.status === 'locked') throw new HttpError(429, '错误次数太多，请 10 分钟后再试', 'Too many wrong PINs; try again in 10 minutes');
    if (result.status === 'wrong') throw new HttpError(403, 'PIN 不对', 'Wrong PIN');
    return send(response, 200, JSON.stringify({ isOrganiser: true }), { 'Content-Type': CONTENT_TYPES['.json'], 'Set-Cookie': sessionCookie(result.token, { isSecure: isHttps(request) }) });
  }
  if (action === 'logout' && request.method === 'POST') {
    gate.logout(cookieToken(request.headers.cookie));
    return send(response, 200, JSON.stringify({ isOrganiser: false }), { 'Content-Type': CONTENT_TYPES['.json'], 'Set-Cookie': sessionCookie('', { isSecure: isHttps(request), maxAgeMs: 0 }) });
  }
  throw new HttpError(404, '没有这个接口', 'No such endpoint');
}

function findOwnBooking(request, event, code) {
  const key = clientKey(request);
  const now = Date.now();
  if (codeGuard.isLockedOut(key, now)) throw new HttpError(429, '查询次数太多，请 10 分钟后再试', 'Too many tries; please wait 10 minutes');
  const registration = findByCode(event, code);
  if (!registration) {
    codeGuard.recordFailure(key, now);
    throw new HttpError(404, '没找到这个确认码', 'No booking with that code');
  }
  return registration;
}

function requestOrigin(request) {
  if (process.env.PUBLIC_URL) return PUBLIC_URL;
  const host = request.headers['x-forwarded-host'] ?? request.headers.host;
  const proto = request.headers['x-forwarded-proto'] ?? 'http';
  return host ? `${proto}://${host}` : PUBLIC_URL;
}

function findEvent(id) {
  const event = events.get(id);
  if (!event) throw new HttpError(404, '没找到这个活动（演示活动 3 小时后会自动清理）', 'Event not found (demo events are cleaned up after 3 hours)');
  return event;
}

function findBySlug(slug) {
  const event = [...events.values()].find((item) => item.slug === slug);
  if (!event) throw new HttpError(404, '没找到这个报名页', 'Sign-up page not found');
  return event;
}

function organiserJson(event) {
  const snapshot = organiserSnapshot(event, Date.now(), { schedulerLastRunAt: scheduler.lastRunAt });
  const names = new Map(event.registrations.map((item) => [item.id, item.name]));
  snapshot.outbox = snapshot.outbox.map((item) => {
    const name = names.get(item.registrationId);
    return name && item.text ? { ...item, text: item.text.split(name).join(maskName(name)) } : item;
  });
  return snapshot;
}

function posterKey(event) {
  return `${event.id}:${event.posterTheme}:${event.plan.createdAt}:${event.slug}:${event.publicUrl}`;
}

async function posterFor(event) {
  const key = posterKey(event);
  if (posterCache.has(key)) return posterCache.get(key);
  const poster = await buildPoster(event);
  const verification = await verifyPoster(event, poster);
  const preview = await renderPng(poster.bytes, PREVIEW_DPI);
  const entry = { poster, verification, preview };
  posterCache.set(key, entry);
  if (posterCache.size > POSTER_CACHE_SIZE) posterCache.delete(posterCache.keys().next().value);
  return entry;
}

async function cachedPdf(key, build) {
  if (pdfCache.has(key)) return pdfCache.get(key);
  const bytes = (await build()).bytes;
  pdfCache.set(key, bytes);
  if (pdfCache.size > PDF_CACHE_SIZE) pdfCache.delete(pdfCache.keys().next().value);
  return bytes;
}

function eventList(now) {
  return [...events.values()].filter((event) => event.kind !== 'demo').sort((a, b) => (a.kind === 'sample' ? -1 : b.kind === 'sample' ? 1 : b.createdAt - a.createdAt)).map((event) => {
    const snapshot = organiserSnapshot(event, now);
    return { id: event.id, kind: event.kind, theme: event.plan.input.theme, startAt: event.plan.startAt, capacity: event.plan.input.capacity, seatsTaken: snapshot.seatsTaken, sent: snapshot.stats.sent, signupState: snapshot.signupState, isSimulated: snapshot.clock.isSimulated, purgedAt: event.purgedAt, nextDueAt: snapshot.nextDueAt, personalRecords: snapshot.personalRecords };
  });
}

function infoJson() {
  return {
    version: assets.version,
    llm: { isAvailable: isLlmAvailable(), model: MODEL, cached: llmCache.size },
    scheduler: { tickMs: SCHEDULER_TICK_MS, lastRunAt: scheduler.lastRunAt, runs: scheduler.runs, sent: scheduler.sent },
    sampleId: SAMPLE_ID,
    publicUrl: PUBLIC_URL,
    posterThemes: Object.fromEntries(Object.entries(POSTER_THEMES).map(([key, value]) => [key, { name: value.name, accent: value.accent }])),
    copyLimits: LIMITS,
  };
}

const cacheAdapter = {
  get: (key) => llmCache.get(key),
  set: (key, value) => {
    llmCache.set(key, value);
    llmCacheStore.save(Object.fromEntries([...llmCache].filter(([cacheKey]) => !(cacheKey in bundledLlmCache))));
  },
};

async function organiserRoute(request, response, event, action, url) {
  const method = request.method;
  const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'zh';
  if (!action && method === 'GET') return sendJson(response, 200, organiserJson(event));
  if (!action && method === 'PUT') {
    replan(event, await readJson(request), Date.now());
    persist();
    return sendJson(response, 200, organiserJson(event));
  }
  if (!action && method === 'DELETE') {
    if (event.kind === 'sample') throw new HttpError(409, '样例活动不能删除，可以「重置样例」', 'The sample cannot be deleted; reset it instead');
    events.delete(event.id);
    persist();
    return sendJson(response, 200, { deleted: true });
  }
  if (action === 'copy' && method === 'PUT') {
    const body = await readJson(request);
    const target = body.lang === 'en' ? 'en' : 'zh';
    for (const part of ['wechat', 'social', 'sms']) if (typeof body[part] === 'string') event.copy[target][part] = body[part].slice(0, 6000);
    event.copy.source = 'edited';
    persist();
    return sendJson(response, 200, { copy: event.copy, copyChecks: copyChecks(event, event.copy) });
  }
  if (action === 'polish' && method === 'POST') {
    if (!isLlmAvailable() && !llmCache.size) throw new HttpError(503, 'AI 暂时不可用，已保留模板文案', 'AI is not available; the template copy is kept');
    try {
      event.copy = await polishCopy(event, { cache: cacheAdapter, chat: chatJson });
    } catch (error) {
      throw new HttpError(503, `AI 润色失败（${error.message}），已保留模板文案`, `AI polish failed (${error.message}); the template copy is kept`);
    }
    persist();
    return sendJson(response, 200, { copy: event.copy, copyChecks: copyChecks(event, event.copy) });
  }
  if (action === 'poster-theme' && method === 'POST') {
    const body = await readJson(request);
    if (!POSTER_THEMES[body.theme]) throw new HttpError(400, '没有这个配色', 'Unknown colour theme');
    event.posterTheme = body.theme;
    persist();
    return sendJson(response, 200, { posterTheme: event.posterTheme });
  }
  if (action === 'poster-check' && method === 'GET') {
    const { verification } = await posterFor(event);
    const { sharePng, ...rest } = verification;
    return sendJson(response, 200, { ...rest, sharePngBytes: sharePng.length });
  }
  if (action === 'poster.pdf') return sendFile(response, (await posterFor(event)).poster.bytes, 'application/pdf', `${event.plan.input.theme}-A3海报-含3mm出血.pdf`, true);
  if (action === 'poster.png') return sendFile(response, (await posterFor(event)).preview, 'image/png', 'poster-preview.png', false);
  if (action === 'poster-share.png') return sendFile(response, (await posterFor(event)).verification.sharePng, 'image/png', `${event.plan.input.theme}-海报分享图.png`, true);
  if (action === 'plan.pdf') return sendFile(response, await cachedPdf(`plan:${event.id}:${event.plan.createdAt}:${event.posterTheme}:${lang}`, () => buildPlanPdf(event, lang, event.plan.createdAt)), 'application/pdf', `${event.plan.input.theme}-${lang === 'en' ? 'plan' : '策划案'}.pdf`, url.searchParams.has('download'));
  if (action === 'summary.pdf') {
    const summary = computeSummary(event, eventNow(event, Date.now()));
    if (!summary.isReady) throw new HttpError(409, '活动结束后才能生成小结', 'The wrap-up is available once the event has ended');
    return sendFile(response, await cachedPdf(`summary:${event.id}:${lang}:${event.posterTheme}:${JSON.stringify(summary)}`, () => buildSummaryPdf(event, summary, lang)), 'application/pdf', `${event.plan.input.theme}-${lang === 'en' ? 'wrap-up' : '活动小结'}.pdf`, url.searchParams.has('download'));
  }
  if (action === 'clock' && method === 'POST') {
    const body = await readJson(request);
    const realNow = Date.now();
    const result = moveClock(event, String(body.action), realNow, { onEventDay: event.kind === 'user' ? null : (target) => seedEventDay(target, realNow) });
    persist();
    return sendJson(response, 200, { sent: result.sent.length, sentByKind: result.sent.reduce((counts, item) => ({ ...counts, [item.kind]: (counts[item.kind] ?? 0) + 1 }), {}), purged: result.purged, event: organiserJson(event) });
  }
  if (action === 'rain' && method === 'POST') {
    const body = await readJson(request);
    event.isRainPlanOn = Boolean(body.isOn) && Boolean(event.plan.rainPlan);
    persist();
    return sendJson(response, 200, organiserJson(event));
  }
  if (action === 'checkin' && method === 'POST') {
    const body = await readJson(request);
    const registration = checkIn(event, body.code, eventNow(event, Date.now()));
    persist();
    return sendJson(response, 200, { code: registration.code, checkedInAt: registration.checkedInAt, event: organiserJson(event) });
  }
  if (action === 'event-day' && method === 'POST') {
    if (eventNow(event, Date.now()) < event.plan.startAt) throw new HttpError(409, '先把模拟时间拨到活动开始之后', 'Move the simulated clock past the start first');
    if (event.purgedAt) throw new HttpError(409, '报名数据已删除，无法再签到', 'Sign-up data is already deleted');
    const result = seedEventDay(event, Date.now());
    persist();
    return sendJson(response, 200, { ...result, event: organiserJson(event) });
  }
  if (action === 'actuals' && method === 'PUT') {
    setActuals(event, (await readJson(request)).lines);
    persist();
    return sendJson(response, 200, organiserJson(event));
  }
  if (action === 'purge' && method === 'POST') {
    const result = deleteNow(event, Date.now());
    persist();
    return sendJson(response, 200, { ...result, event: organiserJson(event) });
  }
  if (action === 'reset' && method === 'POST') {
    if (event.kind !== 'sample') throw new HttpError(409, '只有样例活动可以重置', 'Only the sample can be reset');
    return sendJson(response, 200, organiserJson(await seedSample()));
  }
  throw new HttpError(404, '没有这个接口', 'No such endpoint');
}

async function publicRoute(request, response, event, action, url) {
  const realNow = Date.now();
  const now = eventNow(event, realNow);
  if (!action && request.method === 'GET') return sendJson(response, 200, publicSnapshot(event, realNow));
  if (action === 'register' && request.method === 'POST') {
    if (event.registrations.length >= MAX_REGISTRATIONS_PER_EVENT) throw new HttpError(429, '报名太多，请联系主办方', 'Too many sign-ups; please contact the organiser');
    const result = register(event, await readJson(request), now);
    persist();
    if (result.isDuplicate) return sendJson(response, 200, { isDuplicate: true });
    return sendJson(response, 201, { isDuplicate: false, registration: participantView(result.registration, event) });
  }
  if (action === 'me' && request.method === 'GET') {
    const registration = findOwnBooking(request, event, url.searchParams.get('code'));
    return sendJson(response, 200, { registration: participantView(registration, event), event: publicSnapshot(event, realNow) });
  }
  if (action === 'cancel' && request.method === 'POST') {
    const result = cancel(event, findOwnBooking(request, event, (await readJson(request)).code).code, now);
    persist();
    return sendJson(response, 200, { registration: participantView(result.registration, event), promoted: result.promoted.length });
  }
  if (action === 'feedback' && request.method === 'POST') {
    const result = addFeedback(event, await readJson(request), realNow);
    persist();
    return sendJson(response, 201, result);
  }
  if (action === 'poster.png') return sendFile(response, (await posterFor(event)).preview, 'image/png', 'poster.png', false);
  if (action === 'qr.svg') return send(response, 200, await QRCode.toString(`${event.publicUrl}/s/${event.slug}`, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 }), { 'Content-Type': CONTENT_TYPES['.svg'] });
  throw new HttpError(404, '没有这个接口', 'No such endpoint');
}

async function apiRoute(request, response, url) {
  const parts = url.pathname.split('/').filter(Boolean).slice(1);
  if (parts[0] === 'info') return sendJson(response, 200, infoJson());
  if (['session', 'login', 'logout'].includes(parts[0])) return sessionRoute(request, response, parts[0]);
  if (parts[0] === 's' && parts[1]) return publicRoute(request, response, findBySlug(parts[1]), parts[2], url);
  requireOrganiser(request);
  if (parts[0] === 'events' && parts.length === 1) {
    if (request.method === 'GET') return sendJson(response, 200, { events: eventList(Date.now()), scheduler });
    if (request.method === 'POST') {
      const body = await readJson(request);
      const now = Date.now();
      const id = `e-${now.toString(36)}`;
      const event = createEvent(body, { id, slug: newSlug(new Set([...events.values()].map((item) => item.slug))), now, publicUrl: requestOrigin(request), posterTheme: body.posterTheme, kind: body.isDemo === true ? 'demo' : 'user' });
      events.set(id, event);
      pruneEvents(now);
      persist();
      return sendJson(response, 201, organiserJson(event));
    }
  }
  if (parts[0] === 'events' && parts[1]) return organiserRoute(request, response, findEvent(parts[1]), parts[2], url);
  if (parts[0] === 'demo' && parts[1] === 'sandbox' && request.method === 'POST') {
    const event = await cloneSampleForDemo(Date.now());
    persist();
    return sendJson(response, 201, organiserJson(event));
  }
  throw new HttpError(404, '没有这个接口', 'No such endpoint');
}

function serveStatic(response, pathname) {
  if (pathname === '/README.md' || pathname.startsWith('/samples/') || pathname.startsWith('/docs/')) {
    const [folder, ...rest] = pathname.slice(1).split('/');
    const path = pathname === '/README.md' ? join(ROOT, 'README.md') : safeChild(join(ROOT, folder, ...rest.slice(0, -1)), rest[rest.length - 1] ?? '');
    if (!path || !existsSync(path)) return send(response, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
    const extension = path.slice(path.lastIndexOf('.'));
    return send(response, 200, readFileSync(path), { 'Content-Type': CONTENT_TYPES[extension] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
  }
  const entry = assets.lookup(/^\/s\/[\w-]+\/?$/.test(pathname) ? '/signup.html' : pathname);
  if (!entry) return send(response, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
  return send(response, 200, entry.body, { 'Content-Type': entry.type, 'Cache-Control': entry.isHtml ? 'no-cache' : 'public, max-age=31536000, immutable' });
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) await apiRoute(request, response, url);
    else serveStatic(response, url.pathname);
  } catch (error) {
    const isKnown = error instanceof HttpError || error instanceof SignupError || error instanceof PlanInputError;
    if (!isKnown) process.stderr.write(`${new Date().toISOString()} ${request.method} ${url.pathname} ${error.stack}\n`);
    if (!response.headersSent) sendJson(response, error.status ?? (error instanceof PlanInputError ? 400 : 500), { error: isKnown ? error.zh : '服务器出错了，请重试', errorEn: isKnown ? error.message : 'Server error, please retry', field: error.field ?? null });
  }
});

if (!events.has(SAMPLE_ID)) await seedSample();
runScheduler();
setInterval(runScheduler, SCHEDULER_TICK_MS).unref();
server.listen(PORT, HOST, () => process.stdout.write(`culture-event-24 on http://${HOST}:${PORT} (public ${PUBLIC_URL})\n`));
