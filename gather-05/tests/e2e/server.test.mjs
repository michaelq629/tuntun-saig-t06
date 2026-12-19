import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateSequence } from '../../lib/sequence.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const STARTUP_TIMEOUT_MS = 60000;
const hasModels = fs.existsSync(path.join(ROOT, 'models', 'DM-Count_SHB.int8.onnx'));
const hasSamples = fs.existsSync(path.join(ROOT, 'samples', 'surge', 'index.json'));
const needsAssets = { skip: hasModels && hasSamples ? false : 'models/ 或 samples/ 不存在 / models or samples missing' };
let server;
let base;
let dataDir;

const freePort = () => new Promise((resolve) => {
  const probe = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});
const zonesOf = (set) => JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', set, 'index.json'), 'utf8')).zones;
const getJson = async (url) => (await fetch(base + url)).json();
const postAlert = (body, headers = {}) => fetch(`${base}/api/alerts`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gather-e2e-'));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, BOARD_URL: '', WARM_SAMPLES: '0' }, stdio: 'ignore' });
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const health = await fetch(`${base}/api/health`).then((r) => r.json()).catch(() => null);
    if (health && (health.ok || !hasModels)) return;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error('server did not start');
});

after(() => {
  server.kill();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('the home page is the gathering product, with its own title and no #01 links', async () => {
  const response = await fetch(`${base}/`);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /<title>异常聚集识别/);
  assert.match(html, /评审演示/);
  assert.doesNotMatch(html, /#01|大客流|\/gathering/);
  assert.match(response.headers.get('cache-control'), /no-transform/);
  assert.match(html, /src="\/app\.js\?v=[^"]+"/);
});

test('the old /gathering link redirects to the home page', async () => {
  const response = await fetch(`${base}/gathering`, { redirect: 'manual' });
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('location'), '/');
});

test('the guide covers every part of criterion ⑤ and the admin page opens', async () => {
  const guide = await (await fetch(`${base}/guide`)).text();
  for (const needed of ['硬件要求', '部署步骤', '许可证', '误报', 'SOP', 'How it works']) assert.ok(guide.includes(needed), needed);
  assert.doesNotMatch(guide, /大客流|#01/);
  assert.equal((await fetch(`${base}/admin`)).status, 200);
});

test('boot data lists only the four #05 sample sets and a false-alarm rate within the rubric', needsAssets, async () => {
  const boot = await getJson('/api/boot');
  assert.deepEqual(Object.keys(boot.sets).sort(), ['normal5', 'perf', 'queue', 'surge']);
  assert.ok(boot.selftest.falseAlarm.perHour <= 3);
});

test('end to end: the gathering sample raises both a sudden rise and a long gathering', needsAssets, async () => {
  const { frames } = await getJson('/api/analyze?set=surge&size=768');
  assert.equal(frames.length, 12);
  const types = new Set(evaluateSequence(frames, zonesOf('surge')).events.filter((e) => e.fired).map((e) => e.type));
  assert.deepEqual([...types].sort(), ['dwell', 'surge']);
});

test('end to end: the ticket queue and street show are held by the zone whitelist', needsAssets, async () => {
  for (const set of ['queue', 'perf']) {
    const { frames } = await getJson(`/api/analyze?set=${set}&size=768`);
    const { events } = evaluateSequence(frames, zonesOf(set));
    assert.equal(events.filter((e) => e.fired).length, 0, set);
    assert.ok(events.some((e) => !e.fired), `${set} should record a held gathering`);
  }
});

test('end to end: normal walking crowds raise no prompt', needsAssets, async () => {
  const { frames } = await getJson('/api/analyze?set=normal5&size=768');
  assert.equal(evaluateSequence(frames, zonesOf('normal5')).events.filter((e) => e.fired).length, 0);
});

test('an uploaded JPEG is counted, and non-JPEG uploads are refused', needsAssets, async () => {
  const jpegBytes = fs.readFileSync(path.join(ROOT, 'samples', 'surge', 'f_08.jpg'));
  const counted = await fetch(`${base}/api/analyze`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: jpegBytes });
  assert.equal(counted.status, 200);
  const result = await counted.json();
  assert.ok(result.count > 0 && result.density.b64.length > 0);
  const png = await fetch(`${base}/api/analyze`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: Buffer.from([0x89, 0x50, 0x4e, 0x47]) });
  assert.equal(png.status, 415);
});

test('unknown sample sets are 404, including #01-only ones', needsAssets, async () => {
  assert.equal((await fetch(`${base}/api/analyze?set=ds`)).status, 404);
  assert.equal((await fetch(`${base}/api/analyze?set=gate`)).status, 404);
});

test('a #05 prompt is logged for human review and its snapshot is served', async () => {
  const snapshot = `data:image/jpeg;base64,${fs.readFileSync(path.join(ROOT, 'shots', '05-home.jpg')).subarray(0, 1000).toString('base64')}`;
  const response = await postAlert({ source: '05', type: '长时间围聚', level: 'yellow', title: '围聚测试', count: 20, snapshot });
  assert.equal(response.status, 201);
  const alert = await response.json();
  assert.equal(alert.status, '待人工复核');
  assert.equal(alert.board, 'off');
  const snap = await fetch(base + alert.snap);
  assert.equal(snap.headers.get('content-type'), 'image/jpeg');
  assert.ok((await getJson('/api/alerts')).some((a) => a.id === alert.id));
});

test('prompts from #01, cross-site posts and non-JSON bodies are refused', async () => {
  assert.equal((await postAlert({ source: '01', level: 'red' })).status, 400);
  assert.equal((await postAlert({ source: '05', level: 'yellow' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await fetch(`${base}/api/alerts`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'x' })).status, 415);
});

test('files outside public/ cannot be read', async () => {
  const response = await fetch(`${base}/..%2fserver.mjs`);
  assert.ok([403, 404].includes(response.status));
});
