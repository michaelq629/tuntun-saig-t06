// #10 统一预警看板与人工复核闭环 — zero-dependency Node server. Fully offline: no outbound network calls.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from './lib/store.mjs';
import { seed, OFFICERS } from './lib/seed.mjs';
import { TYPES, LEVELS, STATUS, ACTIONS, CAMERAS, dutyDayOf } from './lib/common.mjs';
import { buildReport, reportSheets } from './lib/report.mjs';
import { buildXlsx } from './lib/xlsx.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5744);
const HOST = process.env.HOST || '0.0.0.0';
const DATA = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const MAX_SNAPSHOT = 600 * 1024; // decoded bytes
const MAX_BODY = 1024 * 1024;

const store = new Store(DATA);
if (store.isEmpty() && process.env.NO_SEED !== '1') console.log(`seeded ${seed(store)} simulated alerts`);

// ---------- live push (SSE) ----------
// 为什么用 SSE：只需服务器→看板单向推送，浏览器原生支持、断线自动重连，不引入任何依赖；前端另有 20 秒轮询兜底。
const clients = new Set();
function broadcast(type, data) { const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`; for (const c of clients) c.write(msg); }
// 每 20 秒发一行注释作心跳，防止代理/CDN 因空闲断开长连接。
setInterval(() => { for (const c of clients) c.write(': ping\n\n'); }, 20000);

// ---------- helpers ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.md': 'text/markdown; charset=utf-8', '.ico': 'image/x-icon' };
function send(res, code, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body) || typeof body === 'string';
  res.writeHead(code, { 'content-type': isBuf ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(isBuf ? body : JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(Object.assign(new Error('请求体过大（上限 1MB）'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(Object.assign(new Error('JSON 格式错误'), { code: 400 })); } });
    req.on('error', reject);
  });
}
const officerOf = (req) => { try { return decodeURIComponent(req.headers['x-officer'] || '').trim().slice(0, 30); } catch { return ''; } };
const publicAlert = (a) => ({ ...a, history: a.history });

// Identity-like content is refused (red line: no identity output anywhere).
// 红线：身份证号、手机号、“姓名：”“人脸比对/身份比对”一律拒收——看板只处理“事件提示”，不承载任何身份信息。
const IDENTITY_RE = /(\d{17}[\dXx])|(\b1[3-9]\d{9}\b)|身份证|姓名[:：]|人脸比对|身份比对/;

// 入口校验：子系统送来的数据不可信，逐字段检查类型、范围和长度；type/camera 禁止引号尖括号，从源头杜绝页面注入（XSS）。
// 返回全部错误而不是遇到第一个就停，方便对接方一次改完。
function validateAlert(b) {
  const errs = [];
  if (!/^0[1-9]$/.test(String(b.source))) errs.push('source 必须是 "01"–"09"');
  if (typeof b.type !== 'string' || !b.type.trim() || b.type.length > 40 || /[<>"'`]/.test(b.type)) errs.push('type 必须是 1–40 字的字符串');
  if (!LEVELS[b.level]) errs.push('level 必须是 blue|yellow|orange|red|info');
  if (typeof b.camera !== 'string' || !/^[\p{L}\p{N} _\-·.()（）]{1,40}$/u.test(b.camera.trim())) errs.push('camera 必须是 1–40 字的编号或名称（字母、数字、中文、空格、-_·.()）');
  const t = Date.parse(b.time);
  if (!b.time || Number.isNaN(t)) errs.push('time 必须是 ISO8601 时间'); else if (t > Date.now() + 10 * 60e3) errs.push('time 不能晚于当前时间 10 分钟以上');
  const loc = b.location;
  if (!loc || typeof loc.x !== 'number' || typeof loc.y !== 'number' || loc.x < 0 || loc.x > 1 || loc.y < 0 || loc.y > 1) errs.push('location.x / location.y 必须是 0–1 的数字');
  if (typeof b.title !== 'string' || !b.title.trim() || b.title.length > 120) errs.push('title 必须是 1–120 字的中文说明');
  if (b.confidence !== undefined && b.confidence !== null && !(typeof b.confidence === 'number' && b.confidence >= 0 && b.confidence <= 1)) errs.push('confidence 必须是 0–1');
  if (b.count !== undefined && b.count !== null && !(Number.isFinite(b.count) && b.count >= 0 && b.count < 100000)) errs.push('count 必须是非负数字或 null');
  let snap = null;
  if (b.snapshot !== undefined && b.snapshot !== null && b.snapshot !== '') {
    const m = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(b.snapshot));
    if (!m) errs.push('snapshot 必须是 data:image/jpeg;base64,... 格式');
    else { snap = { ext: m[1] === 'png' ? 'png' : m[1] === 'webp' ? 'webp' : 'jpg', buf: Buffer.from(m[2], 'base64') }; if (snap.buf.length > MAX_SNAPSHOT) errs.push(`snapshot 过大（${Math.round(snap.buf.length / 1024)}KB，上限 ${MAX_SNAPSHOT / 1024}KB）`); }
  }
  if (IDENTITY_RE.test(`${b.title} ${b.type} ${b.camera}`)) errs.push('提示内容疑似含身份信息（身份证号/手机号/姓名/人脸比对），按红线拒收');
  return { errs, snap };
}

function ingest(b, snap) {
  const now = new Date().toISOString();
  const id = store.nextId(Date.now());
  let snapshot = null;
  if (snap) { const f = `${id}.${snap.ext}`; fs.writeFileSync(path.join(DATA, 'uploads', f), snap.buf); snapshot = `/uploads/${f}`; }
  // Whitelist fields only — anything else the sender includes is dropped.
  // 白名单：只取已知字段，子系统多带的字段（如 faceId、姓名）直接丢弃，不落盘、不显示。
  const alert = { id, source: String(b.source), type: b.type.trim(), level: b.level, camera: b.camera.trim(), time: new Date(Date.parse(b.time)).toISOString(),
    location: { x: +b.location.x.toFixed(4), y: +b.location.y.toFixed(4) }, title: b.title.trim(), snapshot, confidence: b.confidence ?? null, count: b.count ?? null, demo: !!b.demo };
  // 新提示一律是“待复核”(open)：服务端没有任何自动确认/自动处置的路径，结论只能由值班员人工给出。
  const a = store.addAlert(alert, { at: now });
  broadcast('alert', publicAlert(a));
  return a;
}

// 按来源限流：某个子系统故障刷屏时，不至于淹没其他子系统的提示和值班员的注意力。
const rate = new Map(); // simple per-source rate limit: 60 alerts / minute
function rateOk(src) { const now = Date.now(); const arr = (rate.get(src) || []).filter((t) => now - t < 60e3); if (arr.length >= 60) return false; arr.push(now); rate.set(src, arr); return true; }

// ---------- routes ----------
async function api(req, res, url) {
  const p = url.pathname; const m = req.method;
  if (p === '/api/health') return send(res, 200, { ok: true, alerts: store.alerts.size, events: store.events.length });
  if (p === '/api/meta') return send(res, 200, { types: TYPES, levels: LEVELS, status: STATUS, cameras: CAMERAS, officers: OFFICERS, today: dutyDayOf(Date.now()), now: new Date().toISOString() });
  if (p === '/api/alerts' && m === 'GET') {
    const since = Date.parse(url.searchParams.get('since') || '') || Date.now() - 2 * 86400e3 - 3600e3;
    const list = [...store.alerts.values()].filter((a) => Date.parse(a.time) >= since || ['open', 'confirmed'].includes(a.status));
    list.sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
    return send(res, 200, { alerts: list.slice(0, 800).map(publicAlert), lastSeq: store.events.length });
  }
  if (p === '/api/alerts' && m === 'POST') {
    if (process.env.INGEST_KEY && req.headers['x-ingest-key'] !== process.env.INGEST_KEY) return send(res, 401, { ok: false, errors: ['缺少或错误的 X-Ingest-Key'] });
    const b = await readBody(req);
    if (!b || typeof b !== 'object' || Array.isArray(b)) return send(res, 400, { ok: false, errors: ['请求体必须是 JSON 对象'] });
    const { errs, snap } = validateAlert(b);
    if (errs.length) return send(res, 422, { ok: false, errors: errs });
    if (!rateOk(b.source)) return send(res, 429, { ok: false, errors: ['同一来源每分钟最多 60 条'] });
    const a = ingest(b, snap);
    return send(res, 201, { ok: true, id: a.id, status: a.status });
  }
  let mm;
  if ((mm = /^\/api\/alerts\/([\w-]+)$/.exec(p)) && m === 'GET') {
    const a = store.alerts.get(mm[1]); return a ? send(res, 200, publicAlert(a)) : send(res, 404, { ok: false, errors: ['提示不存在'] });
  }
  if ((mm = /^\/api\/alerts\/([\w-]+)\/review$/.exec(p)) && m === 'POST') {
    const a = store.alerts.get(mm[1]); if (!a) return send(res, 404, { ok: false, errors: ['提示不存在'] });
    if (!String(req.headers['content-type'] || '').includes('application/json')) return send(res, 415, { ok: false, errors: ['需要 application/json'] });
    // 复核规则（为什么这样定）：必须有值班员身份才能留痕；误报/已处置/改结论必须写说明，事后可追溯“为什么”；
    // 重复同一结论返回 409，避免台账里出现无意义的重复记录。
    const officer = officerOf(req); if (!officer) return send(res, 401, { ok: false, errors: ['请先选择值班员身份'] });
    const b = await readBody(req);
    const action = b.action; const note = String(b.note || '').trim().slice(0, 300);
    if (typeof action !== 'string' || !Object.hasOwn(ACTIONS, action)) return send(res, 400, { ok: false, errors: ['action 必须是 confirm|false_alarm|handled|note'] });
    if (action !== 'confirm' && !note) return send(res, 400, { ok: false, errors: ['误报、已处置和补充记录必须填写说明'] });
    const to = ACTIONS[action];
    if (to && to === a.status) return send(res, 409, { ok: false, errors: [`该提示已是“${STATUS[to].zh}”`] });
    if (a.status !== 'open' && to && !note) return send(res, 400, { ok: false, errors: ['更改已复核的结论必须填写原因'] });
    if (IDENTITY_RE.test(note)) return send(res, 422, { ok: false, errors: ['处置说明不得写入身份证号、手机号等身份信息'] });
    // 状态从不覆盖：只往记录链末尾追加一条“谁、何时、从什么改成什么、说明”，当前状态由记录回放得出。
    const e = store.appendEvent({ at: new Date().toISOString(), officer, alertId: a.id, action, from: a.status, to, note });
    broadcast('review', { alert: publicAlert(store.alerts.get(a.id)), event: e });
    return send(res, 200, { ok: true, alert: publicAlert(store.alerts.get(a.id)), event: e });
  }
  if (p === '/api/session' && m === 'POST') {
    const b = await readBody(req); const officer = String(b.officer || '').trim().slice(0, 30);
    if (!officer) return send(res, 400, { ok: false, errors: ['请填写值班员'] });
    const e = store.appendEvent({ at: new Date().toISOString(), officer, action: b.action === 'logout' ? 'logout' : 'login', note: b.action === 'logout' ? '退出值班' : '开始值班' });
    return send(res, 200, { ok: true, event: e });
  }
  if (p === '/api/audit') {
    const id = url.searchParams.get('alertId'); const limit = Math.min(1000, Number(url.searchParams.get('limit') || 200));
    const evs = (id ? store.events.filter((e) => e.alertId === id) : store.events).slice(-limit).reverse();
    return send(res, 200, { events: evs, total: store.events.length });
  }
  // 一键校验：从头重算整条 SHA-256 记录链，任何一行被改、被删都会在这里报出断点序号。
  if (p === '/api/audit/verify') return send(res, 200, store.verify());
  if (p === '/api/report') return send(res, 200, buildReport(store, url.searchParams.get('day') || dutyDayOf(Date.now())));
  if (p === '/api/report.xlsx') {
    // Excel 由自研写出器生成，单元格里只有数值和文字、没有公式，打开即是结果，不会因公式被改而变数。
    const day = url.searchParams.get('day') || dutyDayOf(Date.now());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return send(res, 400, { ok: false, errors: ['day 格式 YYYY-MM-DD'] });
    const buf = buildXlsx(reportSheets(buildReport(store, day)));
    return send(res, 200, buf, { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename="duty-report-${day}.xlsx"; filename*=UTF-8''${encodeURIComponent(`值班日报-${day}.xlsx`)}` });
  }
  if (p === '/api/stream') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no' });
    res.write(`event: hello\ndata: ${JSON.stringify({ lastSeq: store.events.length })}\n\n`);
    clients.add(res); req.on('close', () => clients.delete(res));
    return;
  }
  return send(res, 404, { ok: false, errors: ['接口不存在'] });
}

function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  let base = path.join(ROOT, 'public');
  if (p.startsWith('/uploads/')) { base = path.join(DATA, 'uploads'); p = p.slice('/uploads'.length); }
  // 防目录穿越：规范化后的路径必须仍在 public/ 或 uploads/ 之内，否则 404。
  const f = path.normalize(path.join(base, p));
  if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(res, 404, '404');
  const ext = path.extname(f);
  res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': ext === '.jpg' ? 'public, max-age=3600' : 'no-cache' });
  fs.createReadStream(f).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  // CORS only for the ingest endpoint (sub-systems may post from their own pages). Review/session endpoints get no CORS,
  // so a cross-site page cannot send the X-Officer header (preflight fails) — prevents forged reviews.
  if (url.pathname === '/api/alerts') { res.setHeader('access-control-allow-origin', '*'); res.setHeader('access-control-allow-headers', 'content-type, x-ingest-key'); res.setHeader('access-control-allow-methods', 'GET, POST'); }
  if (req.method === 'OPTIONS') return send(res, 204, '');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    return serveStatic(req, res, url);
  } catch (e) {
    send(res, e.code && Number.isInteger(e.code) ? e.code : 500, { ok: false, errors: [e.message] });
  }
});
server.listen(PORT, HOST, () => console.log(`#10 board on http://localhost:${PORT}  data=${DATA}`));
