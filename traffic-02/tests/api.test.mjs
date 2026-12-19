// End-to-end API test on a throw-away server: sample → boxes by class → save zone → prompt (run: npm test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { zoneHits } from '../public/rules.js';

// A free port picked by the OS, so the test never talks to another server on this machine.
const PORT = await new Promise((resolve) => { const probe = net.createServer().listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)); }); });
const BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'traffic02-'));
let srv;
test.before(async () => {
  srv = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, BOARD_URL: '' }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { await (await fetch(`${BASE}/api/health`)).json(); return; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 250)); }
  throw new Error('server did not start');
});
test.after(() => { srv.kill(); fs.rmSync(DATA, { recursive: true, force: true }); });

const json = async (p, o) => { const r = await fetch(BASE + p, o); return { status: r.status, body: await r.json() }; };

test('a sample car scene gives class-labelled boxes, within 1 s when the machine is not busy', { skip: !fs.existsSync('samples/street/s01_car_enters.jpg') || (!fs.existsSync('models/yolox_m.onnx') && 'models/yolox_m.onnx missing') }, async () => {
  await json('/api/analyze?sample=street/s01_car_enters.jpg&nocache=1'); // first run warms up ONNX Runtime
  const { status, body } = await json('/api/analyze?sample=street/s01_car_enters.jpg&nocache=1');
  assert.equal(status, 200);
  assert.ok(body.dets.some((d) => d.cls === 'motor'), 'finds the car');
  assert.ok(body.dets.filter((d) => d.cls === 'person').length >= 5, 'finds pedestrians');
  // The demo host is shared: when other jobs keep the CPUs busy, only check that it stays in the same order.
  const busy = os.loadavg()[0] > os.cpus().length * 0.6;
  assert.ok(body.ms.total <= (busy ? 3000 : 1000), `processing ${body.ms.total} ms (load ${os.loadavg()[0].toFixed(1)})`);
  const zone = { type: 'noentry', points: [[0.38, 0.45], [0.62, 0.45], [0.78, 1], [0.2, 1]] };
  assert.equal(zoneHits(body, [zone]).length, 1, 'the car is inside the no-entry zone');
});

test('zones are saved per camera and survive a reload', async () => {
  const zones = [{ type: 'noentry', points: [[0.1, 0.1], [0.5, 0.1], [0.5, 0.5]] }];
  const put = await json('/api/zones', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ camera: 'C05', zones }) });
  assert.equal(put.status, 200);
  const all = (await json('/api/boot')).body.zones;
  assert.deepEqual(all.C05.zones[0].points, zones[0].points);
  const bad = await json('/api/zones', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ camera: 'X', zones }) });
  assert.equal(bad.status, 400);
});

test('a prompt is stored for human review, never auto-handled', async () => {
  const p = { type: '驶入禁行区', level: 'red', camera: 'C01', time: new Date().toISOString(), location: { x: 0.5, y: 0.6 }, title: 'test', confidence: 0.9 };
  const r = await json('/api/alerts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) });
  assert.equal(r.status, 201);
  assert.equal(r.body.status, '待人工复核');
  assert.equal(r.body.source, '02');
  const list = (await json('/api/alerts')).body;
  assert.equal(list[0].id, r.body.id);
});
