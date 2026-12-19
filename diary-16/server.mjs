import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { PERSONAS, PERSONA_IDS, personaPrompt } from './lib/personas.mjs';
import { defaultStyle, EMOJI_PALETTE, ENDING_PALETTE, STYLE_LIMITS, LOCKED_NEVER } from './lib/style-spec.mjs';
import { replyInStyle, previewInStyle } from './lib/chat.mjs';
import { checkStyle } from './lib/style-guard.mjs';
import { checkLine as styleCheck, identify } from './lib/style-check.mjs';
import { SCENARIOS, customScenario, PLACES, FOODS, PEOPLE } from './lib/world.mjs';
import { negotiate, cast as castOf, validateLog } from './lib/negotiate.mjs';
import { voiceLog } from './lib/voice.mjs';
import { makeDiary, receipt, verifyDiary, diaryHeadline } from './lib/diary.mjs';
import { describe } from './lib/story.mjs';
import { keyFacts } from './lib/facts.mjs';
import { plantErrors } from './lib/plant.mjs';
import { askJson, flushCache, stats as llmStats, cacheSize } from './lib/llm.mjs';
import { blindJudge } from './lib/judge.mjs';
import { EVAL_PROMPTS } from './lib/prompts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5762);
const HOST = process.env.HOST || '127.0.0.1';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.ico': 'image/x-icon' };
const ROUTES = { '/': 'index.html', '/judge': 'index.html', '/lab': 'lab.html', '/guide': 'guide.html' };
const LIB_OK = new Set(['personas.mjs', 'style-check.mjs', 'style-spec.mjs', 'world.mjs']);

const VERSION = (() => {
  const versionFile = path.join(here, 'VERSION');
  if (fs.existsSync(versionFile)) return fs.readFileSync(versionFile, 'utf8').trim();
  const h = crypto.createHash('sha1');
  for (const dir of ['public', 'lib']) for (const f of fs.readdirSync(path.join(here, dir)).sort()) { const p = path.join(here, dir, f); if (fs.statSync(p).isFile()) h.update(f).update(fs.readFileSync(p)); }
  return h.digest('hex').slice(0, 10);
})();
const stamp = (text, v = VERSION) => text
  .replace(/(\b(?:src|href)=")(\/[\w./-]+\.(?:m?js|css))"/g, `$1$2?v=${v}"`)
  .replace(/(\bfrom\s*|\bimport\(\s*)'((?:\/|\.\/)[\w./-]+\.m?js)'/g, `$1'$2?v=${v}'`);

const LIMITS = {
  bodyBytes: 64 * 1024,
  aiRequestsPerWindow: 60,
  rateWindowMs: 10 * 60 * 1000,
  maxAnswers: 8,
  sayChars: 200,
  identifyChars: 300,
  liveLinesMin: 2,
  liveLinesMax: 6,
  liveLinesDefault: 4,
  diaryEntriesMax: 20,
  entryRefsMax: 40,
  entryZhChars: 1200,
  entryEnChars: 1600,
};
const TIMEOUTS_MS = { voice: 12000, say: 15000, liveConsistency: 20000, diary: 22000, preview: 12000 };
const fail = (code, zh, en) => Object.assign(new Error(en || zh), { status: code, zh, en: en || zh });
function send(res, code, body, { type = 'application/json; charset=utf-8', cache = 'no-store' } = {}) {
  let data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  const headers = { 'content-type': type, 'cache-control': `${cache}, no-transform`, 'x-content-type-options': 'nosniff' };
  if (data.length > 1024 && /\bgzip\b/.test(res.req?.headers['accept-encoding'] || '')) { data = zlib.gzipSync(data); headers['content-encoding'] = 'gzip'; headers.vary = 'accept-encoding'; }
  res.writeHead(code, headers); res.end(res.req?.method === 'HEAD' ? undefined : data);
}
function readJson(req, limit = LIMITS.bodyBytes) {
  return new Promise((resolve, reject) => {
    const parts = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { if (!req.tooBig) { req.tooBig = true; parts.length = 0; reject(fail(413, '内容太长了，请少于 500 字', 'Too long, please keep it under 500 characters')); } } else parts.push(c); });
    req.on('end', () => { if (req.tooBig) return; try { resolve(n ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {}); } catch { reject(fail(400, '请求格式不对', 'Invalid request')); } });
    req.on('error', reject);
  });
}
function serveStatic(req, res, rel) {
  let base = path.join(here, 'public');
  if (rel.startsWith('lib/')) { if (!LIB_OK.has(rel.slice(4))) return send(res, 404, { error: 'not found' }); base = here; }
  const p = path.normalize(path.join(base, rel));
  if (!p.startsWith(base + path.sep)) return send(res, 403, { error: 'forbidden' });
  const ext = path.extname(p).toLowerCase();
  if (['.html', '.js', '.mjs', '.css'].includes(ext)) {
    const cache = ext !== '.html' && new URL(req.url, 'http://x').searchParams.get('v') === VERSION ? 'public, max-age=86400, immutable' : 'no-cache';
    return fs.readFile(p, 'utf8', (err, text) => (err ? send(res, 404, { error: '未找到 / not found' }) : send(res, 200, stamp(text), { type: TYPES[ext], cache: cache })));
  }
  fs.stat(p, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, { error: '未找到 / not found' });
    res.writeHead(200, { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': 'public, max-age=3600, no-transform', 'content-length': st.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(p).pipe(res);
  });
}

const buckets = new Map();
function limit(req, n = 1) {
  const ip = String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '');
  const now = Date.now(); const b = buckets.get(ip) || { t: now, n: 0 };
  if (now - b.t > LIMITS.rateWindowMs) { b.t = now; b.n = 0; }
  b.n += n; buckets.set(ip, b);
  if (b.n > LIMITS.aiRequestsPerWindow) throw fail(429, '太快了，休息一下再试（每 10 分钟最多 60 次 AI 请求）', 'Slow down a little (max 60 AI requests per 10 minutes)');
}

function scenarioFrom(b) {
  let sc;
  if (b.scenario === 'custom') sc = customScenario(b.custom || {});
  else sc = SCENARIOS[b.scenario] || SCENARIOS.lunch;
  sc = structuredClone(sc);
  if (PERSONAS[b.mePersona]) sc.me.persona = b.mePersona;
  if (PERSONAS[b.helperPersona]) sc.helpers = sc.helpers.map((h) => ({ ...h, persona: b.helperPersona }));
  return sc;
}
const answersFrom = (b) => (Array.isArray(b.answers) ? b.answers.slice(0, LIMITS.maxAnswers).filter((a) => a === 'yes' || a === 'no') : []);
function castView(sc) {
  const c = castOf(sc);
  return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, { id: k, person: v.person, persona: v.persona, owner: v.owner, tuntun: v.tuntun, rules: v.rules || null }]));
}
function chips(log, sc) {
  const c = castOf(sc);
  return Object.fromEntries(log.events.map((e) => [e.id, { zh: describe(e, c, 'zh'), en: describe(e, c, 'en') }]));
}

async function meSpecFrom(b, persona) {
  if (!b.style) return null;
  const verdict = await checkStyle(persona, b.style);
  if (!verdict.ok) throw fail(400, `说话习惯没法用：${verdict.problems[0].zh}`, `These speaking habits can't be used: ${verdict.problems[0].en}`);
  return verdict.isDefault ? null : verdict.spec;
}

function diaryView(sc, log, rawDiary, { meSpec = null, ...extra } = {}) {
  const c = castOf(sc);
  const diary = { ...rawDiary, headline: rawDiary.headline || diaryHeadline(log, sc) };
  const v = verifyDiary(diary, log, sc, meSpec);
  const miss = new Set(v.zh.missing.map((m) => `${m.ev}:${m.k}:${m.v}`));
  const LBL = { fee: ['跑腿费', 'fee'], amount: ['金额', 'amount'], time: ['时间', 'time'], place: ['地点', 'place'], food: ['饭菜', 'food'], person: ['同学', 'classmate'], decision: ['主人决定', 'owner decision'] };
  const fmt = (k, val, l) => (k === 'place' ? PLACES[val]?.[l] : k === 'food' ? FOODS[val]?.[l] : k === 'person' ? PEOPLE[val]?.[l] : k === 'decision' ? val.replace(':yes', l === 'zh' ? '：同意' : ': yes').replace(':no', l === 'zh' ? '：不同意' : ': no').replace(/^spend/, l === 'zh' ? '付钱' : 'payment').replace(/^meet/, l === 'zh' ? '见面' : 'meet').replace(/^receive/, l === 'zh' ? '收货' : 'receipt') : (k === 'fee' || k === 'amount') ? `¥${val}` : val);
  const ROLE = { maxFee: ['跑腿费上限', 'fee limit'], open: ['开价', 'opening offer'] };
  const keys = keyFacts(log, c).map((k) => ({ ev: k.ev, k: k.k, v: k.v, covered: !miss.has(`${k.ev}:${k.k}:${k.v}`), zh: `${(ROLE[k.role] || LBL[k.k])[0]} ${fmt(k.k, k.v, 'zh')}`, en: `${(ROLE[k.role] || LBL[k.k])[1]} ${fmt(k.k, k.v, 'en')}` }));
  return { diary, check: summarizeCheck(v), keys, receipt: receipt(log, sc), cast: castView(sc), log, chips: chips(log, sc), sc: { id: sc.id, date: sc.date, title: sc.title }, ...extra };
}

async function run(b, req) {
  const sc = scenarioFrom(b);
  const answers = answersFrom(b);
  const log = negotiate(sc, answers, { auto: !!b.auto });
  const useLlm = b.llm !== false;
  const meSpec = await meSpecFrom(b, sc.me.persona);
  if (useLlm) limit(req);
  const lines = await voiceLog(log, sc, { llm: useLlm, timeoutMs: TIMEOUTS_MS.voice, meSpec });
  const summary = { lines: Object.keys(lines).length, llm: Object.values(lines).filter((l) => l.src !== 'tpl').length, stylePass: Object.values(lines).filter((l) => l.check.style.pass).length, factsOk: Object.values(lines).filter((l) => l.check.facts.ok && l.check.factsEn.ok).length };
  const slim = Object.fromEntries(Object.entries(lines).map(([id, l]) => [id, { zh: l.zh, en: l.en, speaker: l.speaker, persona: l.persona, src: l.src, style: { pass: l.check.style.pass, len: l.check.style.len, lenRange: l.check.style.lenRange, emojis: l.check.style.emojis, catchHit: l.check.style.catchHit, mustOk: l.check.style.mustOk, banned: l.check.style.bannedHits.map((x) => x.match) }, facts: { ok: l.check.facts.ok && l.check.factsEn.ok, missing: l.check.facts.missing.length, wrong: l.check.facts.wrong.length + l.check.factsEn.wrong.length, invented: l.check.facts.invented.length + l.check.factsEn.invented.length } }]));
  return { sc: { id: sc.id, date: sc.date, title: sc.title, say: sc.say, request: sc.request }, cast: castView(sc), log, logErrors: validateLog(log), lines: slim, chips: chips(log, sc), receipt: receipt(log, sc), summary, keyFacts: keyFacts(log, castOf(sc)).length };
}

function samples() {
  const dir = path.join(here, 'samples'); const out = [];
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => /^diary-\d\.json$/.test(x)).sort() : []) { try { out.push(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))); } catch (error) { console.error(`skipping unreadable sample ${f}: ${error.message}`); } }
  return out;
}
const evalReport = () => { try { return JSON.parse(fs.readFileSync(path.join(here, 'eval', 'report.json'), 'utf8')); } catch { return null; } };

function meta() {
  const ev = evalReport();
  return {
    version: VERSION,
    personas: Object.fromEntries(PERSONA_IDS.map((id) => { const p = PERSONAS[id]; return [id, { id, zh: p.zh, en: p.en, tagline: p.tagline, catchphrases: p.catchphrases, catchEn: p.catchEn, len: p.len, maxClause: p.maxClause || null, emoji: p.emoji, mustHave: p.mustHaveDesc, banned: p.banned.map((b) => ({ zh: b.zh, en: b.en })), examples: p.examples, examplesEn: p.examplesEn, color: p.color, tint: p.tint, style: defaultStyle(id), preview: (ev?.consistency?.[id]?.sample || []).slice(0, 8) }]; })),
    scenarios: Object.fromEntries(Object.entries(SCENARIOS).map(([id, s]) => [id, { id, title: s.title, say: s.say, me: s.me, helpers: s.helpers.map((h) => ({ person: h.person, persona: h.persona })), script: s.script || null, date: s.date }])),
    places: Object.fromEntries(Object.entries(PLACES).filter(([k]) => !['east_canteen', 'west_canteen', 'snack_street'].includes(k)).map(([k, v]) => [k, v])),
    foods: FOODS, people: PEOPLE,
    styleOptions: { emoji: EMOJI_PALETTE, endings: ENDING_PALETTE, limits: STYLE_LIMITS, locked: LOCKED_NEVER.map((x) => ({ zh: x.zh, en: x.en })) },
    eval: ev ? { at: ev.at, consistency: Object.fromEntries(PERSONA_IDS.map((id) => [id, { ...ev.consistency[id], results: undefined, sample: undefined }])), blind: ev.blind ? { ...ev.blind, items: undefined } : null, diary: ev.diary, plant: ev.plant ? { ...ev.plant, cases: undefined } : null, share: ev.share || null } : null,
  };
}

async function say(b, req) {
  const persona = PERSONAS[b.persona] ? b.persona : 'yuanqi';
  const text = String(b.text || '').trim().slice(0, LIMITS.sayChars);
  if (!text) throw fail(400, '先输入一句话', 'Type something first');
  const spec = (await meSpecFrom(b, persona)) || PERSONAS[persona];
  limit(req);
  const out = await replyInStyle({ spec, text, timeoutMs: TIMEOUTS_MS.say });
  return { persona, ...out, guess: identify(out.zh) };
}

async function stylePreview(b, req) {
  const persona = PERSONAS[b.persona] ? b.persona : 'yuanqi';
  const verdict = await checkStyle(persona, b.style || defaultStyle(persona));
  if (!verdict.ok) return { ok: false, problems: verdict.problems };
  if (b.llm !== false) limit(req);
  const out = await previewInStyle({ persona, spec: verdict.spec, llm: b.llm !== false, timeoutMs: TIMEOUTS_MS.preview });
  return { ok: true, isDefault: verdict.isDefault, ...out };
}

async function liveConsistency(b, req) {
  const n = Math.max(LIMITS.liveLinesMin, Math.min(LIMITS.liveLinesMax, Number(b.n) || LIMITS.liveLinesDefault));
  limit(req, 3);
  const pick = [...EVAL_PROMPTS].sort(() => Math.random() - 0.5).slice(0, n);
  const lines = [];
  await Promise.all(PERSONA_IDS.map(async (persona) => {
    const sys = `${personaPrompt(persona)}\n\n下面每个情境，你各说一句话。只输出 JSON：{"lines":["…","…"]}，顺序与情境一致。`;
    const r = await askJson({ system: sys, user: pick.map((p, i) => `${i + 1}. ${p.zh}`).join('\n'), noCache: true, timeoutMs: TIMEOUTS_MS.liveConsistency, temperature: 0.9 });
    (r.data.lines || []).slice(0, n).forEach((t, i) => lines.push({ persona, prompt: pick[i], text: String(t) }));
  }));
  const judged = await blindJudge(lines.map((l) => l.text), { noCache: true });
  return {
    n, lines: lines.map((l, i) => ({ ...l, style: styleCheck(l.text, l.persona), det: identify(l.text).guess, llm: judged[i] })),
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (p === '/api/health') return send(res, 200, { ok: true, version: VERSION, llm: llmStats, cache: cacheSize() });
      if (p === '/api/meta') return send(res, 200, meta());
      if (p === '/api/samples') return send(res, 200, samples().map((s) => { const sc = scenarioFrom({ scenario: s.scenario, mePersona: s.mePersona, helperPersona: s.helperPersona }); return diaryView(sc, negotiate(sc, s.answers, {}), s.diary, { sample: s.id, attempts: s.attempts, plant: { total: s.plant.total, caught: s.plant.caught }, params: { scenario: s.scenario, mePersona: s.mePersona, helperPersona: s.helperPersona, answers: s.answers } }); }));
      if (p === '/api/eval') return send(res, 200, evalReport() || {});
      if (p.startsWith('/samples/') && /^\/samples\/diary-\d\.(png|md|json)$/.test(p)) { const f = path.join(here, p); return fs.existsSync(f) ? send(res, 200, fs.readFileSync(f), { type: TYPES[path.extname(f)], cache: 'public, max-age=600' }) : send(res, 404, { error: 'not found' }); }
      if (/^\/docs\/screenshots\/0[0-9]-[a-z0-9-]+\.png$/.test(p)) { const f = path.join(here, p); return fs.existsSync(f) ? send(res, 200, fs.readFileSync(f), { type: 'image/png', cache: 'public, max-age=600' }) : send(res, 404, { error: 'not found' }); }
      if (p === '/docs/event-log.md' || p === '/README.md') { const f = path.join(here, p); return send(res, 200, fs.readFileSync(f), { type: 'text/plain; charset=utf-8', cache: 'no-cache' }); }
      if (ROUTES[p]) return serveStatic(req, res, ROUTES[p]);
      return serveStatic(req, res, p.slice(1));
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'method' });
    const b = await readJson(req);
    if (p === '/api/run') return send(res, 200, await run(b, req));
    if (p === '/api/diary') {
      const sc = scenarioFrom(b); const log = negotiate(sc, answersFrom(b), { auto: !!b.auto });
      if (log.outcome === 'pending') throw fail(409, '还有一步等主人确认，确认完再写日记', 'One step still needs the owner\'s answer');
      const meSpec = await meSpecFrom(b, sc.me.persona);
      if (b.llm !== false) limit(req);
      const r = await makeDiary(log, sc, { llm: b.llm !== false, timeoutMs: TIMEOUTS_MS.diary, meSpec });
      return send(res, 200, diaryView(sc, log, r.diary, { attempts: r.attempts, params: { scenario: b.scenario, custom: b.custom, mePersona: sc.me.persona, helperPersona: b.helperPersona, answers: answersFrom(b), style: meSpec ? b.style : undefined }, meSpec }));
    }
    if (p === '/api/say') return send(res, 200, await say(b, req));
    if (p === '/api/style/check') { limit(req, 2); const persona = PERSONAS[b.persona] ? b.persona : 'yuanqi'; const v = await checkStyle(persona, b.style); return send(res, 200, { ok: v.ok, isDefault: !!v.isDefault, problems: v.problems || [] }); }
    if (p === '/api/style/preview') return send(res, 200, await stylePreview(b, req));
    if (p === '/api/identify') { const t = String(b.text || '').slice(0, LIMITS.identifyChars); return send(res, 200, { text: t, guess: identify(t), checks: Object.fromEntries(PERSONA_IDS.map((id) => [id, styleCheck(t, id)])) }); }
    if (p === '/api/judge/consistency') return send(res, 200, await liveConsistency(b, req));
    if (p === '/api/judge/diary') {
      const out = [];
      for (const s of samples()) {
        const sc = scenarioFrom({ scenario: s.scenario, mePersona: s.mePersona, helperPersona: s.helperPersona });
        const log = negotiate(sc, s.answers, {});
        const v = verifyDiary(s.diary, log, sc);
        out.push({ id: s.id, title: s.diary.title, persona: s.mePersona, check: summarizeCheck(v), plant: plantErrors(s.diary, log, sc) });
      }
      return send(res, 200, { samples: out });
    }
    if (p === '/api/check-diary') {
      const sc = scenarioFrom(b); const log = negotiate(sc, answersFrom(b), {});
      const d = b.diary; if (!d || !Array.isArray(d.entries) || d.entries.length > LIMITS.diaryEntriesMax) throw fail(400, '没有日记内容', 'No diary');
      const meSpec = await meSpecFrom(b, sc.me.persona);
      const clean = { ...d, headline: undefined, entries: d.entries.map((x) => ({ refs: (x.refs || []).slice(0, LIMITS.entryRefsMax).map(String), zh: String(x.zh || '').slice(0, LIMITS.entryZhChars), en: String(x.en || '').slice(0, LIMITS.entryEnChars), at: x.at })) };
      return send(res, 200, diaryView(sc, log, clean, { params: { scenario: b.scenario, custom: b.custom, mePersona: sc.me.persona, helperPersona: b.helperPersona, answers: answersFrom(b), style: meSpec ? b.style : undefined }, meSpec }));
    }
    return send(res, 404, { error: 'not found' });
  } catch (e) {
    if (/LLM disabled/.test(String(e.message))) return send(res, 503, { error: { zh: 'AI 暂时不可用（服务器没有配置 xAI 密钥），样例和模板功能照常可用', en: 'AI is unavailable (no xAI key configured); samples and templates still work' } });
    const status = e.status || (/abort/i.test(String(e.message)) ? 504 : 500);
    if (status >= 500) console.error(new Date().toISOString(), p, e.message);
    return send(res, status, { error: { zh: e.zh || (status === 504 ? 'AI 这次回得太慢，已经用模板兜底；请再试一次' : '服务器出了点问题，请再试一次'), en: e.en || (status === 504 ? 'The AI was too slow; please try again' : 'Something went wrong on the server, please try again') } });
  }
});
function summarizeCheck(v) {
  const sl = (c) => ({ keyTotal: c.keyTotal, covered: c.covered, missing: c.missing.map((m) => ({ ev: m.ev, k: m.k, v: m.v })), wrong: c.wrong.map((w) => ({ where: w.where, what: w.what, why: w.why })), invented: c.invented.map((w) => ({ where: w.where, what: w.what, why: w.why })), ok: c.ok });
  return { ok: v.ok, zh: sl(v.zh), en: sl(v.en), style: v.style };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, HOST, () => process.stdout.write(`diary-16 on http://${HOST}:${PORT} v=${VERSION}\n`));
  const bye = () => { flushCache(); process.exit(0); };
  process.on('SIGTERM', bye); process.on('SIGINT', bye);
}
export { server };
