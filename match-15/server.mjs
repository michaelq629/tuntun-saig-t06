import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { CLASSMATES, byId, DEFAULT_REQUESTER } from './lib/classmates.mjs';
import { PLACES, hhmm } from './lib/campus.mjs';
import { CATEGORIES, CAMPUS_NOW_MIN, FEE_CAP, isValidRequest, describeRequest } from './lib/request.mjs';
import { WEIGHT_PRESETS, PRESET_IDS, DISTANCE_ZERO_AT_MIN, KEEN_RATE, LUKEWARM_RATE } from './lib/scoring.mjs';
import { dispatch, dispatchBaselines, MAX_PER_ROUND, RINGS_MIN, BROADCAST_SIZE } from './lib/dispatch.mjs';
import * as simulator from './lib/simulate.mjs';
import { understand } from './lib/understand.mjs';
import { measure, generateWorkload, BATCH_SIZE, BATCH_SEED, CAMPUS_DAY_SHAPE } from './lib/workload.mjs';
import { JUDGE_SAMPLES } from './lib/samples.mjs';
import { PERSONAS } from './lib/voices.mjs';
import { flushCache, stats as llmStats, llmOff } from './lib/llm.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5789);
const HOST = process.env.HOST || '127.0.0.1';
const PAGES = { '/': 'index.html', '/admin': 'admin.html', '/guide': 'guide.html' };
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml; charset=utf-8' };
const BODY_LIMIT_BYTES = 16 * 1024;

const fail = (status, zh, en) => Object.assign(new Error(en), { status, zh, en });

const VERSION = (() => {
  const versionFile = path.join(here, 'VERSION');
  if (fs.existsSync(versionFile)) return fs.readFileSync(versionFile, 'utf8').trim();
  const h = crypto.createHash('sha1');
  for (const dir of ['public', 'lib']) for (const f of fs.readdirSync(path.join(here, dir)).sort()) { const p = path.join(here, dir, f); if (fs.statSync(p).isFile()) h.update(f).update(fs.readFileSync(p)); }
  return h.digest('hex').slice(0, 10);
})();

export const stamp = (text, version = VERSION) => text
  .replace(/(\b(?:src|href)=")(\/[\w./-]+\.(?:js|css|svg))"/g, `$1$2?v=${version}"`)
  .replace(/(\bfrom\s*|\bimport\(\s*)'(\/[\w./-]+\.js)'/g, `$1'$2?v=${version}'`);

function send(res, code, body, { type = MIME['.json'], cache = 'no-store' } = {}) {
  let data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  const headers = { 'content-type': type, 'cache-control': `${cache}, no-transform`, 'x-content-type-options': 'nosniff' };
  if (data.length > 1024 && /\bgzip\b/.test(res.req?.headers['accept-encoding'] || '')) { data = zlib.gzipSync(data); headers['content-encoding'] = 'gzip'; headers.vary = 'accept-encoding'; }
  res.writeHead(code, headers);
  res.end(res.req?.method === 'HEAD' ? undefined : data);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size <= BODY_LIMIT_BYTES) parts.push(chunk);
    });
    req.on('end', () => {
      if (size > BODY_LIMIT_BYTES) return reject(fail(413, '内容太长（上限 16 KB）', 'Too long (16 KB max)'));
      const text = Buffer.concat(parts).toString('utf8');
      if (!text) return resolve({});
      try { resolve(JSON.parse(text)); } catch { reject(fail(400, '不是有效的 JSON', 'Body is not valid JSON')); }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, rel) {
  const base = path.join(here, 'public');
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base + path.sep)) return send(res, 403, { zh: '禁止访问', en: 'Forbidden' });
  const ext = path.extname(file).toLowerCase();
  if (['.html', '.js', '.css'].includes(ext)) {
    const isVersioned = ext !== '.html' && new URL(req.url, 'http://x').searchParams.get('v') === VERSION;
    return fs.readFile(file, 'utf8', (err, text) => (err ? send(res, 404, { zh: '没有这个页面', en: 'Not found' }) : send(res, 200, stamp(text), { type: MIME[ext], cache: isVersioned ? 'public, max-age=86400, immutable' : 'no-cache' })));
  }
  fs.readFile(file, (err, buf) => (err ? send(res, 404, { zh: '没有这个文件', en: 'Not found' }) : send(res, 200, buf, { type: MIME[ext] || 'application/octet-stream', cache: 'public, max-age=3600' })));
}

const publicClassmate = (c) => ({ id: c.id, zh: c.zh, en: c.en, tag: c.tag, persona: c.persona, building: c.building, online: c.online, trait: c.trait, credit: c.credit, asked30: c.asked30, accepted30: c.accepted30, willing: c.willing, rating: c.rating, jobs: c.jobs, rules: c.rules });

function worldInfo() {
  return {
    version: VERSION,
    classmates: CLASSMATES.map(publicClassmate),
    places: Object.fromEntries(Object.entries(PLACES).map(([id, p]) => [id, { zh: p.zh, en: p.en, kind: p.kind, x: p.x, y: p.y }])),
    categories: CATEGORIES,
    presets: WEIGHT_PRESETS,
    personas: PERSONAS,
    constants: { MAX_PER_ROUND, RINGS_MIN: RINGS_MIN.map((r) => (Number.isFinite(r) ? r : null)), BROADCAST_SIZE, CAMPUS_NOW: hhmm(CAMPUS_NOW_MIN), FEE_CAP, DISTANCE_ZERO_AT_MIN, KEEN_RATE, LUKEWARM_RATE, REPLY_WINDOW_MIN: simulator.REPLY_WINDOW_MIN, MOOD_RANGE: simulator.MOOD_RANGE, NO_REPLY_SHARE: simulator.NO_REPLY_SHARE, FREE_TIME_FLOOR: simulator.FREE_TIME_FLOOR, DISTANCE_PENALTY: simulator.DISTANCE_PENALTY, LOAD_PENALTY: simulator.LOAD_PENALTY, CREDIT_WEIGHT: simulator.CREDIT_WEIGHT, LOW_FEE_FLOOR: simulator.LOW_FEE_FLOOR, BATCH_SIZE, BATCH_SEED },
    dayShape: CAMPUS_DAY_SHAPE,
    defaultRequester: DEFAULT_REQUESTER,
    samples: JUDGE_SAMPLES,
    llm: { off: llmOff() },
  };
}

function readOptions(body) {
  const requesterId = byId[body.requesterId] ? body.requesterId : DEFAULT_REQUESTER;
  const preset = PRESET_IDS.includes(body.preset) ? body.preset : 'balanced';
  const nowMin = Number.isInteger(body.nowMin) && body.nowMin >= 0 && body.nowMin < 1440 ? body.nowMin : CAMPUS_NOW_MIN;
  const seed = typeof body.seed === 'string' && body.seed.length <= 40 ? body.seed : '';
  return { requesterId, preset, perRound: body.perRound, nowMin, seed };
}

const seedFor = (text, options) => options.seed || `live|${text}|${options.requesterId}`;

function matchWithStats(request, options, seed) {
  const result = dispatch({ request, requesterId: options.requesterId, preset: options.preset, perRound: options.perRound, seed });
  return { ...result, summary: describeRequest(request), baselines: dispatchBaselines({ request, requesterId: options.requesterId, seed }) };
}

async function handleAsk(body) {
  if (typeof body.text !== 'string') throw fail(400, '请写一句求助', 'Please type a request');
  const options = readOptions(body);
  const parsed = await understand(body.text, { requesterBuilding: byId[options.requesterId].building, nowMin: options.nowMin, useModel: body.useModel !== false });
  if (parsed.note === 'empty') throw fail(400, '求助是空的：写一句你需要什么，例如“帮我带份饭到3号楼”', 'The request is empty: say what you need, e.g. "bring me lunch to Dorm 3"');
  return { parsed, result: matchWithStats(parsed.request, options, seedFor(parsed.text, options)) };
}

function handleMatch(body) {
  const options = readOptions(body);
  const request = body.request && { ...body.request, item: String(body.request.item ?? '').slice(0, 24) };
  if (!isValidRequest(request)) throw fail(400, '求助内容不完整或超出范围（跑腿费 ¥0–50）', 'The request is incomplete or out of range (fee ¥0–50)');
  return { result: matchWithStats(request, options, options.seed || `edit|${JSON.stringify(request)}|${options.requesterId}`) };
}

let batchCache = null;
function batchReport() {
  if (batchCache) return batchCache;
  const { results, summary } = measure(generateWorkload());
  const perClassmate = Object.fromEntries(CLASSMATES.map((c) => [c.id, { asked: 0, won: 0, acceptedLate: 0, declined: 0, silent: 0, eligible: 0 }]));
  for (const r of results) {
    for (const c of r.result.ranked) perClassmate[c.id].eligible++;
    for (const round of r.result.rounds) for (const resp of round.responses) {
      const s = perClassmate[resp.id];
      s.asked++;
      if (resp.id === round.winnerId) s.won++;
      else if (resp.outcome === 'accept') s.acceptedLate++;
      else if (resp.outcome === 'silent') s.silent++;
      else s.declined++;
    }
  }
  const rows = results.map((r) => ({ id: r.id, requesterId: r.requesterId, request: r.request, roundsUsed: r.result.roundsUsed, messagesSent: r.result.messagesSent, maxAsked: r.result.maxAskedInARound, winnerId: r.result.winnerId, matched: r.result.matched, pool: r.result.ranked.length, naiveRounds: r.baselines.naive.roundsUsed, naiveMessages: r.baselines.naive.messagesSent, naiveMatched: r.baselines.naive.matched, suggestion: r.result.suggestion }));
  batchCache = { summary, perClassmate, rows };
  return batchCache;
}

async function judgeTen(body) {
  const lang = body.lang === 'en' ? 'en' : 'zh';
  const items = [];
  for (const [index, sample] of JUDGE_SAMPLES.entries()) {
    const out = await handleAsk({ text: sample[lang], requesterId: DEFAULT_REQUESTER, useModel: body.useModel !== false });
    const r = out.result;
    items.push({ n: index + 1, text: out.parsed.text, via: out.parsed.via, summary: r.summary, roundsUsed: r.roundsUsed, messagesSent: r.messagesSent, maxAsked: r.maxAskedInARound, winnerId: r.winnerId, matched: r.matched, minutesToAnswer: r.minutesToAnswer, suggestion: r.suggestion });
  }
  const matched = items.filter((i) => i.matched);
  const avg = matched.length ? matched.reduce((s, i) => s + i.roundsUsed, 0) / matched.length : 0;
  return { items, matched: matched.length, avgRounds: Math.round(avg * 100) / 100, maxAsked: Math.max(...items.map((i) => i.maxAsked)), messagesSent: items.reduce((s, i) => s + i.messagesSent, 0), broadcast: BROADCAST_SIZE * items.length };
}

function readReport() {
  try { return JSON.parse(fs.readFileSync(path.join(here, 'docs', 'test-report.json'), 'utf8')); } catch { return null; }
}

const API = {
  'GET /api/health': () => ({ ok: true, version: VERSION, llm: { off: llmOff(), ...llmStats } }),
  'GET /api/world': worldInfo,
  'POST /api/ask': handleAsk,
  'POST /api/match': handleMatch,
  'GET /api/batch': batchReport,
  'POST /api/judge10': judgeTen,
  'GET /api/report': () => readReport() || { missing: true },
};

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const handler = API[`${req.method === 'HEAD' ? 'GET' : req.method} ${url.pathname}`];
  try {
    if (handler) return send(res, 200, await handler(req.method === 'POST' ? await readJson(req) : {}));
    if (url.pathname.startsWith('/api/')) return send(res, 404, { zh: '没有这个接口', en: 'No such API' });
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { zh: '不支持', en: 'Method not allowed' });
    return serveStatic(req, res, PAGES[url.pathname] || url.pathname.slice(1));
  } catch (error) {
    const status = error.status || 500;
    if (status === 500) process.stderr.write(`${error.stack}\n`);
    return send(res, status, { zh: error.zh || '服务器出错了，请再试一次', en: status === 500 ? 'Server error, please try again' : error.en });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, HOST, () => process.stdout.write(`match-15 on http://${HOST}:${PORT} (version ${VERSION})\n`));
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { flushCache(); process.exit(0); });
}
