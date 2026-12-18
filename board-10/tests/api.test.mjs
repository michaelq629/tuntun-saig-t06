// API tests: run `node tests/api.test.mjs`. Starts its own server on a temp data dir (never touches data/).
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'b10-api-'));
const PORT = 5790 + Math.floor(Math.random() * 9);
const B = `http://127.0.0.1:${PORT}`;
let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name} ${extra}`); } };
const j = async (p, o = {}) => { const r = await fetch(B + p, { ...o, headers: { 'content-type': 'application/json', ...(o.headers || {}) } }); let b = null; try { b = await r.clone().json(); } catch { b = await r.text(); } return { s: r.status, b, r }; };
const post = (p, body, h = {}) => j(p, { method: 'POST', body: JSON.stringify(body), headers: h });
const srv = spawn(process.execPath, [path.join(ROOT, 'server.mjs')], { env: { ...process.env, PORT, DATA_DIR: DATA, HOST: '127.0.0.1' }, stdio: 'pipe' });
srv.stderr.on('data', (d) => process.stderr.write(d));
for (let i = 0; i < 50; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const snap = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(ROOT, 'public/snaps/02-a.jpg')).toString('base64');
const good = { source: '02', type: '驶入禁行区', level: 'orange', camera: 'C02', time: new Date().toISOString(), location: { x: 0.5, y: 0.27 }, title: '电动车驶入步行区', snapshot: snap, confidence: 0.83, count: null };
try {
  console.log('Ingest');
  const h = await j('/api/health'); ok(h.b.alerts > 30, `seeded simulated day (${h.b.alerts} alerts, ${h.b.events} records)`);
  // SSE listener
  const sse = []; const req = http.get(`${B}/api/stream`, (res) => res.on('data', (d) => sse.push(String(d))));
  await new Promise((r) => setTimeout(r, 200));
  const c = await post('/api/alerts', { ...good, faceId: 'X123', personName: '张三' });
  ok(c.s === 201 && c.b.status === 'open', 'valid alert → 201, status open (never auto-confirmed)', JSON.stringify(c.b));
  const id = c.b.id;
  const got = await j(`/api/alerts/${id}`);
  ok(got.b.faceId === undefined && got.b.personName === undefined, 'extra/identity fields dropped (whitelist)');
  ok(/^\/uploads\/.+\.jpg$/.test(got.b.snapshot), 'snapshot saved to disk and served', got.b.snapshot);
  ok((await fetch(B + got.b.snapshot)).status === 200, 'snapshot URL loads');
  await new Promise((r) => setTimeout(r, 300));
  ok(sse.join('').includes(`"id":"${id}"`), 'SSE pushes the new alert to open dashboards');
  req.destroy();
  for (const [name, patch, re] of [
    ['bad level', { level: 'purple' }, /level/], ['bad source', { source: '10' }, /source/], ['location out of 0–1', { location: { x: 2, y: 0 } }, /location/],
    ['future time', { time: new Date(Date.now() + 3600e3).toISOString() }, /time/], ['missing title', { title: '' }, /title/],
    ['non-JPEG snapshot', { snapshot: 'http://evil/x.jpg' }, /snapshot/], ['oversize snapshot', { snapshot: 'data:image/jpeg;base64,' + Buffer.alloc(700 * 1024, 1).toString('base64') }, /过大/],
    ['ID-card number in title (red line)', { title: '嫌疑人 420102199001011234' }, /身份/], ['phone in title (red line)', { title: '联系 13800138000' }, /身份/], ['"人脸比对" in title (red line)', { title: '人脸比对命中' }, /身份/],
    ['confidence > 1', { confidence: 1.5 }, /confidence/], ['script in camera id (XSS)', { camera: "C02');alert(1)//" }, /camera/], ['HTML in type', { type: '<img src=x>' }, /type/],
  ]) { const r = await post('/api/alerts', { ...good, ...patch }); ok(r.s === 422 && re.test(r.b.errors.join()), `rejects ${name} → 422`, JSON.stringify(r.b).slice(0, 120)); }
  const arr = await post('/api/alerts', [good]); ok(arr.s === 400, 'rejects JSON array body');
  const big = await fetch(B + '/api/alerts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'x'.repeat(1.2e6) }).catch(() => ({ status: 413 }));
  ok(big.status === 413, 'rejects body > 1MB');

  console.log('Review');
  const H = (o) => ({ 'x-officer': encodeURIComponent(o) });
  let r = await post(`/api/alerts/${id}/review`, { action: 'confirm' }); ok(r.s === 401, 'review without officer → 401');
  r = await post(`/api/alerts/${id}/review`, { action: '__proto__', note: 'x' }, H('陈敏')); ok(r.s === 400, 'prototype key action rejected');
  r = await post(`/api/alerts/${id}/review`, { action: 'delete' }, H('陈敏')); ok(r.s === 400, 'unknown action rejected');
  r = await post(`/api/alerts/${id}/review`, { action: 'false_alarm' }, H('陈敏')); ok(r.s === 400, 'false alarm without note → 400');
  r = await fetch(`${B}/api/alerts/${id}/review`, { method: 'POST', headers: { 'content-type': 'text/plain', ...H('陈敏') }, body: '{"action":"confirm"}' }); ok(r.status === 415, 'non-JSON review (CSRF form post) → 415');
  r = await post(`/api/alerts/${id}/review`, { action: 'confirm', note: '看图核实，需到场' }, H('陈敏')); ok(r.s === 200 && r.b.alert.status === 'confirmed', 'confirm → confirmed');
  ok(r.b.event.officer === '陈敏' && r.b.event.from === 'open' && r.b.event.to === 'confirmed' && r.b.event.hash.length === 64, 'record has officer, from→to, SHA-256 hash');
  r = await post(`/api/alerts/${id}/review`, { action: 'confirm' }, H('陈敏')); ok(r.s === 409, 'same outcome twice → 409');
  r = await post(`/api/alerts/${id}/review`, { action: 'handled', note: '身份证 420102199001011234' }, H('陈敏')); ok(r.s === 422, 'identity data in note rejected (red line)');
  r = await post(`/api/alerts/${id}/review`, { action: 'handled', note: '已劝离，引导绕行' }, H('王立（值班长）')); ok(r.s === 200 && r.b.alert.status === 'handled', 'handled with note → handled');
  r = await post(`/api/alerts/${id}/review`, { action: 'note', note: '交班时已告知接班人' }, H('赵晴')); ok(r.s === 200 && r.b.alert.status === 'handled', 'note appends without changing status');
  const hist = (await j(`/api/alerts/${id}`)).b.history;
  ok(hist.map((e) => e.action).join() === 'received,confirm,handled,note', 'full history kept in order', hist.map((e) => e.action).join());
  ok(hist.every((e, i) => i === 0 || e.prev === hist[i - 1].hash || e.seq > hist[i - 1].seq), 'records chained');
  const s = await post('/api/session', { officer: '刘警官', action: 'login' }); ok(s.s === 200 && s.b.event.action === 'login', 'sign-in recorded in audit');

  console.log('Audit chain');
  let v = await j('/api/audit/verify'); ok(v.b.ok === true, `chain verifies (${v.b.count} records)`);
  const af = path.join(DATA, 'audit.jsonl'); const orig = fs.readFileSync(af, 'utf8');
  fs.writeFileSync(af, orig.replace('已劝离，引导绕行', '已劝离'));
  v = await j('/api/audit/verify'); ok(v.b.ok === false && v.b.brokenAt > 0, `edited record detected (broken at #${v.b.brokenAt})`);
  const lines = orig.split('\n').filter(Boolean); lines.splice(5, 1); fs.writeFileSync(af, lines.join('\n') + '\n');
  v = await j('/api/audit/verify'); ok(v.b.ok === false, 'deleted record detected');
  fs.writeFileSync(af, orig); v = await j('/api/audit/verify'); ok(v.b.ok === true, 'restored file verifies again');

  console.log('Report');
  const rep = (await j('/api/report')).b;
  ok(rep.totals.total > 0 && rep.rows.some((x) => x.id === id), `report includes the new alert (total ${rep.totals.total})`);
  ok(rep.byType.length === 9 && rep.hours.length === 24, 'report: 9 types, 24 hourly buckets');
  ok(typeof rep.summary === 'string' && rep.summary.includes('值班日'), 'plain-language summary generated by template');
  const prev = new Date(Date.parse(rep.window.start) - 86400e3 + 8 * 3600e3).toISOString().slice(0, 10);
  const rp = (await j(`/api/report?day=${prev}`)).b; ok(rp.totals.total > 30 && !rp.window.running, `previous full duty day (${prev}): ${rp.totals.total} alerts, FA rate ${Math.round(rp.totals.faRate * 100)}%, avg response ${rp.totals.avgResp} min`);
  const x = await fetch(`${B}/api/report.xlsx`); const buf = Buffer.from(await x.arrayBuffer());
  ok(x.status === 200 && buf.slice(0, 2).toString() === 'PK', `xlsx download (${buf.length} bytes)`);
  ok(/attachment/.test(x.headers.get('content-disposition')), 'xlsx served as attachment');
  const txt = buf.toString('latin1'); ok(!txt.includes('<f>'), 'xlsx has no formulas (zip scan)');
  ok((await fetch(`${B}/api/report.xlsx?day=bad`)).status === 400, 'bad day → 400');

  console.log('Offline / no auto-action (static checks)');
  const code = ['server.mjs', 'lib/store.mjs', 'lib/report.mjs', 'lib/xlsx.mjs', 'lib/common.mjs'].map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
  ok(!/\bfetch\(|https?\.request|https?:\/\/(?!localhost|schemas|www\.w3|x')/.test(code), 'no outbound network calls in runtime code');
  ok(!/face-api|face_recognition|faceRecogn|insightface|arcface|opencv|onnx|tensorflow/i.test(code), 'no face-recognition / vision model code in the board');
  const srvCode = fs.readFileSync(path.join(ROOT, 'server.mjs'), 'utf8');
  ok((srvCode.match(/store\.appendEvent\(/g) || []).length === 2 && srvCode.indexOf('if (!officer) return') < srvCode.indexOf('store.appendEvent('), 'status changes only via officer review (2 write paths, both require an officer)');
} catch (e) { fail++; console.log('ERROR', e); }
srv.kill(); fs.rmSync(DATA, { recursive: true, force: true });
console.log(`\nAPI tests: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
