import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { World, CLOCK_START } from './lib/world.mjs';
import { PROTOCOL, TYPES, TYPE_NAMES, schemaFor, validate, verify, ENVELOPE } from './lib/protocol.mjs';
import { PLACES, FEE_RULE, WALK_M_PER_MIN } from './lib/campus.mjs';
import { NEARBY, COUNTER_GAP, CAP_PTS, REASONS } from './lib/rules.mjs';
import { PERSONAS } from './lib/personas.mjs';
import { runSim, summarize, parseScore, consentAudit, schemaAudit, adversarial, PEAKS } from './lib/sim.mjs';
import { understand } from './lib/understand.mjs';
import { flushCache, stats as llmStats, llmOff } from './lib/llm.mjs';
import { JOIN_CODE, newJoinCode, makeDuoWorld, claimHost, joinDuo, mayActAs, duoSummary, qrSvg } from './lib/duo.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5768);
const HOST = process.env.HOST || '127.0.0.1';
const DATA = process.env.DATA_DIR || path.join(here, 'data');
fs.mkdirSync(DATA, { recursive: true });
const BUS = `http://127.0.0.1:${PORT}`;

const TYPES_MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.gz': 'application/gzip' };
const ROUTES = { '/': 'index.html', '/protocol': 'protocol.html', '/admin': 'admin.html', '/guide': 'guide.html', '/duo': 'duo.html', '/me': 'duo.html', '/board': 'board.html' };
const fail = (status, zh, en, code) => Object.assign(new Error(en || zh), { status, zh, en: en || zh, code });

const VERSION = (() => {
  if (fs.existsSync(path.join(here, 'VERSION'))) return fs.readFileSync(path.join(here, 'VERSION'), 'utf8').trim();
  const h = crypto.createHash('sha1');
  for (const dir of ['public', 'lib']) for (const f of fs.readdirSync(path.join(here, dir)).sort()) { const p = path.join(here, dir, f); if (fs.statSync(p).isFile()) h.update(f).update(fs.readFileSync(p)); }
  return h.digest('hex').slice(0, 10);
})();
export const stamp = (text, v = VERSION) => text
  .replace(/(\b(?:src|href)=")(\/[\w./-]+\.(?:m?js|css|svg))"/g, `$1$2?v=${v}"`)
  .replace(/(\bfrom\s*|\bimport\(\s*)'((?:\/|\.\/)[\w./-]+\.m?js)'/g, `$1'$2?v=${v}'`);

function send(res, code, body, { type = 'application/json; charset=utf-8', cache = 'no-store', headers: extra = {} } = {}) {
  let data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  const headers = { 'content-type': type, 'cache-control': `${cache}, no-transform`, 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*', ...extra };
  if (data.length > 1024 && /\bgzip\b/.test(res.req?.headers['accept-encoding'] || '')) { data = zlib.gzipSync(data); headers['content-encoding'] = 'gzip'; headers.vary = 'accept-encoding'; }
  res.writeHead(code, headers); res.end(res.req?.method === 'HEAD' ? undefined : data);
}
function readBody(req, limit = 32 * 1024) {
  return new Promise((resolve, reject) => {
    const parts = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { if (!req.tooBig) { req.tooBig = true; parts.length = 0; reject(fail(413, '消息太大（上限 32 KB）', 'Message too large (32 KB max)', 'TOO_BIG')); } } else parts.push(c); });
    req.on('end', () => { if (!req.tooBig) resolve(Buffer.concat(parts).toString('utf8')); });
    req.on('error', reject);
  });
}
async function readJson(req) {
  const t = await readBody(req);
  if (!t) return {};
  try { return JSON.parse(t); } catch { throw fail(400, '不是有效的 JSON', 'Body is not valid JSON', 'BAD_JSON'); }
}
function serveStatic(req, res, rel) {
  const base = path.join(here, 'public');
  const p = path.normalize(path.join(base, rel));
  if (!p.startsWith(base + path.sep)) return send(res, 403, { error: 'forbidden' });
  const ext = path.extname(p).toLowerCase();
  if (['.html', '.js', '.mjs', '.css'].includes(ext)) {
    const cache = ext !== '.html' && new URL(req.url, 'http://x').searchParams.get('v') === VERSION ? 'public, max-age=86400, immutable' : 'no-cache';
    return fs.readFile(p, 'utf8', (err, text) => (err ? send(res, 404, { error: '未找到 / not found' }) : send(res, 200, stamp(text), { type: TYPES_MIME[ext], cache: cache })));
  }
  fs.stat(p, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, { error: '未找到 / not found' });
    res.writeHead(200, { 'content-type': TYPES_MIME[ext] || 'application/octet-stream', 'cache-control': 'public, max-age=3600, no-transform', 'content-length': st.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(p).pipe(res);
  });
}

const worlds = new Map();
const WID = /^[a-z0-9]{6,16}$/;
const httpTransport = (w) => async (m) => {
  try {
    const r = await fetch(`${BUS}/a2a/v1/worlds/${w.id}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(m) });
    return await r.json();
  } catch (e) { return { ok: false, code: 'TRANSPORT', detail: e.message }; }
};
const llmFor = () => (llmOff() ? null : (text, ctx) => understand(text, ctx));
function newWorld(opts = {}) {
  if (worlds.size >= 40) { const old = [...worlds.values()].sort((a, b) => a.touched - b.touched)[0]; worlds.delete(old.id); }
  const id = crypto.randomBytes(6).toString('hex');
  const w = new World({ id, pace: 1, humans: ['c01', 'c02', 'c03', 'c04'], llm: llmFor(), seed: id, ...opts });
  w.feature = 3;
  w.transport = httpTransport(w);
  w.touched = Date.now();
  worlds.set(id, w);
  return w;
}
function getWorld(id) {
  const w = WID.test(id || '') && worlds.get(id);
  if (!w) throw fail(404, '这个演示世界已过期，请刷新页面', 'This demo world expired; reload the page', 'NO_WORLD');
  w.touched = Date.now();
  return w;
}
setInterval(() => {
  const cut = Date.now() - 30 * 60e3;
  for (const [id, w] of worlds) if (w.touched < cut && !w.isDemo) worlds.delete(id);
  for (const [code, wid] of duoCodes) if (!worlds.has(wid)) duoCodes.delete(code);
}, 60e3).unref();

const duoCodes = new Map();
function newDuoWorld() {
  const code = newJoinCode((c) => duoCodes.has(c));
  const w = makeDuoWorld(newWorld(), code);
  duoCodes.set(code, w.id);
  return w;
}
function duoWorld(code) {
  const w = JOIN_CODE.test(code || '') && worlds.get(duoCodes.get(code));
  if (!w) throw fail(404, '这个邀请已经过期了，请让同学重新邀请', 'This invite has expired; ask your classmate for a new one', 'NO_DUO');
  w.touched = Date.now();
  return w;
}
const joinUrl = (req, code) => `${req.headers['x-forwarded-proto'] === 'https' || !/^(localhost|127\.)/.test(req.headers.host || '') ? 'https' : 'http'}://${req.headers.host}/j/${code}`;
const notYourPhone = () => fail(403, '这张卡片在另一部手机上，只有那位同学本人能点', 'This card belongs to the other phone; only that classmate can answer it', 'NOT_YOUR_PHONE');

let example = null;
async function buildExample() {
  const w = new World({ pace: 0, humans: [], seed: 'example', id: 'example1' });
  await w.ownerSay('c01', '谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5块', 'o_example1');
  for (let i = 0; i < 400 && w.order('o_example1')?.stage !== 'rated'; i++) await new Promise((r) => setTimeout(r, 5));
  example = { text: '谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5块', order: w.order('o_example1'), messages: w.log, publicKeys: Object.fromEntries([...w.registry].map(([k, v]) => [k, v.publicKey])), reconcile: w.reconcile().ok };
  return example;
}

let simBusy = false, lastSim = null;
async function simulate(n, seed) {
  if (simBusy) throw fail(429, '正在跑另一组测试，请稍等几秒', 'Another test run is in progress; try again in a few seconds');
  simBusy = true;
  try {
    const t0 = Date.now();
    const { w, runs, faults } = await runSim({ n, seed, concurrency: 4, transportFor: (ww) => { worlds.set(ww.id, ww); ww.touched = Date.now(); ww.isDemo = true; return httpTransport(ww); } });
    const adv = await adversarial({ transportFor: (ww) => { ww.id = `adv${crypto.randomBytes(3).toString('hex')}`; worlds.set(ww.id, ww); ww.isDemo = true; return httpTransport(ww); } });
    for (const [id, ww] of worlds) if (ww.isDemo && id !== 'example1') worlds.delete(id);
    const recon = w.reconcile();
    lastSim = {
      at: Date.now(), seed, n, ms: Date.now() - t0, summary: summarize(runs), parse: parseScore(runs), consent: consentAudit(w), schema: schemaAudit(w),
      ledger: { ok: recon.ok, entries: recon.totals.entries, checks: recon.checks.map((c) => ({ id: c.id, ok: c.ok, zh: c.zh, en: c.en })) },
      busRefused: w.refused.length, faults: faults.length, adversarial: adv.map(({ id, zh, en, pass, detail }) => ({ id, zh, en, pass, detail })),
      sample: runs.slice(0, 12).map((x) => ({ text: x.text, outcome: x.outcome, ms: x.ms, simMin: x.simMin })),
    };
    return lastSim;
  } finally { simBusy = false; }
}

function sse(req, res, w, filter = () => true, onClose) {
  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no', 'access-control-allow-origin': '*' });
  res.write(`retry: 2000\n\n`);
  const fn = (ev) => { if (filter(ev)) res.write(`data: ${JSON.stringify(ev)}\n\n`); };
  const ping = setInterval(() => { w.touched = Date.now(); res.write(`: ping\n\n`); }, 20000);
  w.listeners.add(fn);
  req.on('close', () => { clearInterval(ping); w.listeners.delete(fn); onClose?.(); });
  return fn;
}

const publicClassmate = (c, w) => ({ id: c.id, zh: c.zh, en: c.en, tag: c.tag, persona: c.persona, building: c.building, online: c.online, trait: c.trait, rules: c.rules, rating: c.rating, jobs: c.jobs, external: !!c.external, wallet: w ? w.escrow.wallet(c.id) : undefined });

async function route(req, res) {
  const u = new URL(req.url, 'http://x');
  const p = u.pathname; const M = req.method;
  let m;
  if (M === 'OPTIONS') return send(res, 204, '', { type: 'text/plain', cache: 'no-store', headers: { 'access-control-allow-methods': 'GET,POST', 'access-control-allow-headers': 'content-type' } });
  if ((p === '/' || p === '/index.html') && u.searchParams.has('judge') && (M === 'GET' || M === 'HEAD')) {
    res.writeHead(302, { location: '/board?judge=1', 'cache-control': 'no-store' });
    return res.end();
  }
  if (p === '/api/health') return send(res, 200, { ok: true, version: VERSION, worlds: worlds.size, llm: !llmOff(), llmStats });

  if (p === '/.well-known/agent.json' || p === '/a2a/v1') {
    return send(res, 200, {
      name: '豚豚互助单总线 / Tuntun errand bus', protocol: PROTOCOL, description: { zh: '豚豚之间互相找人带饭、跑腿的消息总线。钱从豚豚钱包付，是演示余额，不扣真钱。', en: 'Message bus for Tuntun agents arranging campus errands. Money comes from a demo wallet; nothing real is charged.' },
      docs: '/protocol', markdown: '/PROTOCOL.md', schemas: TYPE_NAMES.map((t) => `/schemas/${t}.schema.json`),
      endpoints: {
        send: 'POST /a2a/v1/worlds/{world}/messages', register: 'POST /a2a/v1/worlds/{world}/agents', inbox: 'GET /a2a/v1/worlds/{world}/agents/{id}/inbox?token=… (SSE)',
        card: 'GET /a2a/v1/worlds/{world}/agents/{id}/card', clock: 'GET /a2a/v1/worlds/{world}/clock', validate: 'POST /a2a/v1/validate', places: 'GET /a2a/v1/places', example: 'GET /a2a/v1/example',
      },
      signature: 'ES384 (ECDSA P-384 + SHA-384, IEEE P1363 r||s, base64url) over canonical JSON of the message without "sig"',
      capabilities: { streaming: true, pushNotifications: false }, version: VERSION,
    });
  }
  if ((m = /^\/schemas\/([a-z_]+)\.schema\.json$/.exec(p)) && TYPES[m[1]]) return send(res, 200, schemaFor(m[1]), { type: 'application/schema+json; charset=utf-8', cache: 'public, max-age=300' });
  if (p === '/a2a/v1/schemas') return send(res, 200, { protocol: PROTOCOL, envelope: ENVELOPE, types: Object.fromEntries(TYPE_NAMES.map((t) => [t, { dir: TYPES[t].dir, consent: TYPES[t].consent || null, zh: TYPES[t].zh, en: TYPES[t].en, schema: schemaFor(t) }])) });
  if (p === '/a2a/v1/places') return send(res, 200, { walk_m_per_min: WALK_M_PER_MIN, places: PLACES });
  if (p === '/a2a/v1/example') return send(res, 200, example || await buildExample());
  if (p === '/PROTOCOL.md') return fs.readFile(path.join(here, 'PROTOCOL.md'), 'utf8', (e, t) => (e ? send(res, 404, { error: 'not found' }) : send(res, 200, t, { type: TYPES_MIME['.md'], cache: 'no-cache' })));
  if (p === '/a2a/v1/validate' && M === 'POST') {
    const raw = await readBody(req);
    let msg; try { msg = JSON.parse(raw); } catch { return send(res, 200, { valid: false, errors: ['$: not valid JSON'] }); }
    const errors = validate(msg);
    let signature = 'not_checked';
    const w = u.searchParams.get('world') && worlds.get(u.searchParams.get('world'));
    if (!errors.length && w) { const reg = w.registry.get(msg.from); signature = !reg ? 'unknown_sender' : verify(msg, reg.publicKey) ? 'ok' : 'bad'; }
    return send(res, 200, { valid: errors.length === 0, errors, signature });
  }
  if ((m = /^\/a2a\/v1\/worlds\/([a-z0-9]+)\/(messages|agents|clock)$/.exec(p))) {
    const w = getWorld(m[1]);
    if (m[2] === 'clock') return send(res, 200, { campus_time: new Date(w.clock + 8 * 3600e3).toISOString().replace('Z', '+08:00'), wall_time: new Date().toISOString() });
    if (M !== 'POST') throw fail(405, '请用 POST', 'Use POST');
    if (m[2] === 'messages') {
      let raw;
      try { raw = await readBody(req); } catch (e) { const r = { ok: false, code: 'TOO_BIG', detail: e.en }; w.refused.push({ ...r, at: Date.now() }); w.emit({ kind: 'refused', refused: { ...r, at: Date.now() } }); return send(res, 413, r); }
      let msg; try { msg = JSON.parse(raw); } catch { const r = { ok: false, code: 'BAD_JSON', detail: 'body is not valid JSON', at: Date.now() }; w.refused.push(r); w.emit({ kind: 'refused', refused: r }); return send(res, 400, r); }
      const r = w.accept(msg);
      return send(res, r.ok ? 202 : r.code === 'CONSENT_MISSING' || r.code === 'NOT_ALLOWED' ? 403 : r.code === 'REPLAY' ? 409 : 400, r.ok ? { ok: true, id: r.id } : { ok: false, code: r.code, detail: r.detail });
    }
    const b = await readJson(req);
    try { return send(res, 201, w.registerExternal(b)); } catch (e) { throw fail(e.status || 400, e.message, e.message); }
  }
  if ((m = /^\/a2a\/v1\/worlds\/([a-z0-9]+)\/agents\/([a-z0-9_-]+)\/(card|inbox)$/.exec(p))) {
    const w = getWorld(m[1]); const id = m[2];
    if (m[3] === 'card') { const c = w.agentCard(id); return c ? send(res, 200, c) : send(res, 404, { error: 'no such agent' }); }
    const ext = w.external.get(id);
    if (!ext || ext.token !== u.searchParams.get('token')) throw fail(401, '收件箱需要注册时拿到的 token', 'Inbox needs the token from registration');
    const push = (msg) => res.write(`data: ${JSON.stringify(msg)}\n\n`);
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no', 'access-control-allow-origin': '*' });
    for (const old of ext.queue.splice(0)) push(old);
    ext.streams.add(push);
    const ping = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => { clearInterval(ping); ext.streams.delete(push); });
    return;
  }

  if (p === '/api/world' && M === 'POST') {
    const b = await readJson(req);
    const w = newWorld(b.solo ? { humans: ['c01'] } : {});
    if (b.solo) { w.feature = 0; w.setHumans([]); }
    return send(res, 201, { wid: w.id, solo: !!b.solo });
  }
  if (p === '/api/admin/overview' && M === 'GET') {
    const worldsOut = [];
    for (const w of worlds.values()) {
      if (w.isDemo) continue;
      worldsOut.push({
        id: w.id,
        duo: w.duo ? w.duo.code : null,
        orders: [...w.orders.values()].map((o) => ({
          id: o.id, what: o.terms?.what, fee: o.terms?.fee, stage: o.stage, t0: o.t0,
          requester: { zh: w.byId[o.requester]?.zh, en: w.byId[o.requester]?.en },
          runner: o.deal?.runner ? { zh: w.byId[o.deal.runner]?.zh, en: w.byId[o.deal.runner]?.en } : null,
        })),
      });
    }
    return send(res, 200, { worlds: worldsOut });
  }
  if (p === '/api/duo' && M === 'POST') { const w = newDuoWorld(); return send(res, 201, { wid: w.id, code: w.duo.code, joinUrl: joinUrl(req, w.duo.code), ...claimHost(w.duo) }); }
  if ((m = /^\/api\/duo\/([a-z0-9]+)\/(join|qr\.svg)$/.exec(p))) {
    const w = duoWorld(m[1]);
    if (m[2] === 'qr.svg') return send(res, 200, qrSvg(joinUrl(req, w.duo.code)), { type: TYPES_MIME['.svg'], cache: 'private, max-age=3600' });
    if (M !== 'POST') throw fail(405, '请用 POST', 'Use POST');
    const b = await readJson(req);
    const r = joinDuo(w.duo, String(b.token || ''));
    if (r.full) return send(res, 409, { ok: false, code: 'DUO_FULL', wid: w.id, zh: '这个世界已经有两位同学了', en: 'This world already has two students' });
    if (!r.rejoined) w.emit({ kind: 'duo', duo: duoSummary(w.duo) });
    return send(res, 200, { wid: w.id, code: w.duo.code, joinUrl: joinUrl(req, w.duo.code), seat: r.seat, token: r.token });
  }
  if (/^\/j\/[a-z0-9]+$/.test(p) && (M === 'GET' || M === 'HEAD')) return serveStatic(req, res, 'duo.html');
  if (p === '/api/meta') {
    return send(res, 200, {
      version: VERSION, clockStart: CLOCK_START, places: PLACES, personas: Object.fromEntries(Object.entries(PERSONAS).map(([k, v]) => [k, { id: k, zh: v.zh, en: v.en, tagline: v.tagline, color: v.color, tint: v.tint }])),
      rules: { nearby: NEARBY, counterGap: COUNTER_GAP, cap: CAP_PTS, fee: FEE_RULE, walk: WALK_M_PER_MIN, reasons: REASONS, peaks: PEAKS }, types: Object.fromEntries(TYPE_NAMES.map((t) => [t, { dir: TYPES[t].dir, consent: TYPES[t].consent || null, zh: TYPES[t].zh, en: TYPES[t].en }])),
      llm: !llmOff(),
    });
  }
  if (p === '/api/report') { try { return send(res, 200, JSON.parse(fs.readFileSync(path.join(here, 'docs', 'test-report.json'), 'utf8'))); } catch { return send(res, 200, null); } }
  if (p === '/api/sim/last') return send(res, 200, lastSim);
  if (p === '/api/sim' && M === 'POST') {
    const b = await readJson(req);
    const n = Math.max(5, Math.min(100, Number(b.n) || 50));
    return send(res, 200, await simulate(n, String(b.seed || `live${Date.now().toString(36)}`).slice(0, 24)));
  }
  if ((m = /^\/api\/world\/([a-z0-9]+)\/(state|stream|say|answer|inject|ledger|audit|feature|reset)$/.exec(p))) {
    const w = getWorld(m[1]); const act = m[2];
    if (act === 'state') return send(res, 200, { ...w.publicState(), classmates: w.classmates.map((c) => publicClassmate(c, w)), feature: w.feature, duo: w.duo ? duoSummary(w.duo) : null });
    if (act === 'stream') return sse(req, res, w);
    if (act === 'ledger') {
      const r = w.reconcile();
      return send(res, 200, { reconcile: { ok: r.ok, checks: r.checks.map(({ id, ok, zh, en, detail }) => ({ id, ok, zh, en, detail })), totals: r.totals }, entries: w.escrow.st.entries.slice(-200), orders: Object.values(w.escrow.st.orders), wallets: Object.fromEntries(w.classmates.map((c) => [c.id, w.escrow.wallet(c.id)])), limits: w.escrow.limits });
    }
    if (act === 'audit') return send(res, 200, { consent: consentAudit(w), schema: schemaAudit(w), refused: w.refused.slice(-50), spends: w.spends.slice(-100) });
    if (M !== 'POST') throw fail(405, '请用 POST', 'Use POST');
    const b = await readJson(req);
    if (w.duo && ['feature', 'inject', 'reset'].includes(act)) throw fail(403, '两部手机的演示里不能这样改', 'Not available in the two-phone demo', 'DUO_LOCKED');
    if (w.duo && ['say', 'answer'].includes(act) && !mayActAs(w.duo, b.uid, String(b.token || ''))) throw notYourPhone();
    if (act === 'say') {
      const text = String(b.text || '').trim();
      if (!text) throw fail(400, '先说一句话', 'Type something first');
      if (!w.byId[b.uid] || w.byId[b.uid].external) throw fail(400, '不认识这位同学', 'Unknown classmate');
      const msg = await w.ownerSay(b.uid, text.slice(0, 300), b.thread);
      return send(res, 200, { ok: true, id: msg.id, thread: msg.thread });
    }
    if (act === 'answer') {
      try { const msg = await w.ownerAnswer(b.uid, String(b.prompt_id || ''), String(b.option || ''), { stars: b.stars }); return send(res, 200, { ok: true, id: msg?.id }); } catch (e) { throw fail(e.status || 400, e.status === 409 ? '这个问题已经回答过了' : e.status === 404 ? '这个问题已经过期了' : `没能提交：${e.message}`, e.message); }
    }
    if (act === 'feature') { w.feature = b.auto ? 0 : 3; if (b.auto) w.setHumans([]); return send(res, 200, { ok: true, feature: w.feature }); }
    if (act === 'reset') { worlds.delete(w.id); const nw = newWorld(); return send(res, 201, { wid: nw.id }); }
    if (act === 'inject') return send(res, 200, injectBad(w, String(b.kind || '')));
  }
  if (M === 'GET' || M === 'HEAD') {
    if (ROUTES[p]) return serveStatic(req, res, ROUTES[p]);
    if (/^\/[\w.-]+\.(js|css|svg|png|json|ico)$/.test(p) || /^\/shots\/[\w.-]+\.png$/.test(p)) return serveStatic(req, res, p.slice(1));
  }
  throw fail(404, '没有这个地址', 'Not found');
}

function injectBad(w, kind) {
  const good = [...w.log].reverse().find((x) => x.type === 'task_card' || x.type === 'offer') || w.log.at(-1);
  const cases = {
    bad_json: () => ({ code: 'BAD_JSON', r: null }),
    missing_field: () => { const { body, ...rest } = good || { a2a: PROTOCOL, id: 'm_x1', type: 'chat', from: 'tt:c01', to: 'owner:c01', thread: 'o_x1', ts: new Date().toISOString(), nonce: '0'.repeat(16), sig: '' }; return w.accept(rest); },
    over_cap: () => w.accept({ ...(good || {}), body: { ...(good?.body || {}), task: { ...(good?.body?.task || {}), fee: 80 } } }),
    bad_signature: () => w.accept({ ...good, id: `m_tamper${crypto.randomBytes(4).toString('hex')}`, nonce: crypto.randomBytes(12).toString('hex'), body: { ...good.body, consent_ref: good.body.consent_ref } , thread: good.thread, ts: good.ts, sig: good.sig.slice(0, -4) + 'AAAA' }),
    replay: () => w.accept(good),
    no_consent: () => {
      const k = w.keys.get('tt:c05');
      const t = { ...good.body.task || good.body.terms, requester: 'tt:c05' };
      const msg = { a2a: PROTOCOL, id: `m_noconsent${crypto.randomBytes(3).toString('hex')}`, type: 'task_card', from: 'tt:c05', to: 'tt:c02', thread: good.thread, ts: new Date(Date.now() + 8 * 3600e3).toISOString().replace('Z', '+08:00'), nonce: crypto.randomBytes(12).toString('hex'), body: { task: t, terms_hash: `sha256:${'0'.repeat(64)}`, escrow: good.body.escrow || { ref: 'HZ-0001', frozen_pts: t.fee }, consent_ref: 'm_madeup000', reply_by: good.body.reply_by || good.body.eta } };
      return w.accept(signWith(msg, k.privateKey));
    },
  };
  if (!good && kind !== 'bad_json') return { ok: false, code: 'NO_SAMPLE', zh: '先跑一单，才有真实消息可以拿来改坏', en: 'Run an errand first so there is a real message to corrupt' };
  const fn = cases[kind]; if (!fn) return { ok: false, code: 'UNKNOWN_CASE' };
  if (kind === 'bad_json') { const r = { ok: false, code: 'BAD_JSON', detail: 'body is not valid JSON', at: Date.now() }; w.refused.push(r); w.emit({ kind: 'refused', refused: r }); return { delivered: false, ...r }; }
  const before = w.log.length;
  const r = fn();
  return { delivered: w.log.length > before, ...r };
}
import { sign as signWith } from './lib/protocol.mjs';

const server = http.createServer(async (req, res) => {
  try { await route(req, res); } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) send(res, status, { ok: false, error: e.en || e.message, zh: e.zh || '服务器出错了，请重试', en: e.en || 'Server error, please retry', code: e.code });
  }
});
server.keepAliveTimeout = 30000;
server.listen(PORT, HOST, () => {
  console.log(`errand-11 on http://${HOST}:${PORT} v=${VERSION}`);
  buildExample().catch((e) => console.error('example failed', e));
});
process.on('SIGTERM', () => { flushCache(); process.exit(0); });
