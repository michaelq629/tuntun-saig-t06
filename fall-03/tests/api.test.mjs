import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { classify } from '../public/fall.js';

const freePort = () => new Promise((resolve, reject) => {
  const probe = net.createServer().once('error', reject).listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});
const PORT = await freePort();
const BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'fall03-'));
let srv;
test.before(async () => {
  srv = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, BOARD_URL: '', NO_WARM: '1', ORT_THREADS: process.env.ORT_THREADS || '2' }, stdio: 'ignore' });
  let lastError = null;
  for (let attempt = 0; attempt < 80; attempt++) {
    try { if ((await (await fetch(`${BASE}/api/health`)).json()).ok) return; } catch (error) { lastError = error; }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`server did not start: ${lastError?.message ?? 'model not loaded'}`);
});
test.after(() => { srv.kill(); fs.rmSync(DATA, { recursive: true, force: true }); });
const json = async (p, o) => { const r = await fetch(BASE + p, o); return { status: r.status, body: await r.json() }; };
const post = (body) => json('/api/alerts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('boot lists labelled sample sequences', async () => {
  const { body } = await json('/api/boot');
  const sets = Object.values(body.sets);
  assert.ok(sets.length >= 2);
  assert.ok(sets.some((s) => s.label === 'fall') && sets.some((s) => s.label === 'normal'));
});

const FRAME = 'f01_elder_faint/f15.jpg';
test('a fallen person in a sample frame gets 17 joints and is classified as lying', { skip: !fs.existsSync(`samples/${FRAME}`) }, async () => {
  const { status, body } = await json(`/api/analyze?sample=${FRAME}&nocache=1`);
  assert.equal(status, 200);
  assert.ok(body.people.length >= 1);
  assert.equal(body.people[0].kp.length, 17);
  assert.ok(body.people.some((p) => classify(p).pose === 'lie'), 'someone is lying');
});

test('a prompt is stored with screenshot, time, camera and place; never in the future', async () => {
  const snap = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64');
  const future = new Date(Date.now() + 3600e3).toISOString();
  const { status, body } = await post({ type: '疑似倒地', level: 'orange', camera: 'C03', time: future, location: { x: 0.4, y: 0.7 }, title: 't', confidence: 0.8, snapshot: snap, downSec: 10.2, locationName: '巴公房子正门' });
  assert.equal(status, 201);
  assert.equal(body.status, '待人工复核');
  assert.ok(Date.parse(body.time) <= Date.now(), 'time is not in the future');
  assert.equal(body.camera, 'C03');
  assert.equal(body.location_name, '巴公房子正门');
  assert.ok(body.snap);
  const list = (await json('/api/alerts')).body;
  assert.equal(list[0].id, body.id);
  assert.equal((await fetch(BASE + body.snap)).status, 200);
});

test('unknown prompt types and cross-site posts are rejected', async () => {
  assert.equal((await post({ type: 'x', level: 'orange' })).status, 400);
  const r = await fetch(`${BASE}/api/alerts`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: '{}' });
  assert.equal(r.status, 403);
});

test('pages and scripts are served with version stamps', async () => {
  for (const p of ['/', '/guide', '/admin']) {
    const html = await (await fetch(BASE + p)).text();
    assert.match(html, /\.(js|css)\?v=/);
  }
  const app = await (await fetch(`${BASE}/app.js`)).text();
  assert.match(app, /from '\/fall\.js\?v=/);
});
