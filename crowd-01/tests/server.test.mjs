import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const GATHER_URL = 'https://gather-t01.besafr.app';
const STARTUP_TIMEOUT_MS = 60000;
const hasAssets = fs.existsSync(path.join(ROOT, 'models', 'DM-Count_SHB.int8.onnx')) && fs.existsSync(path.join(ROOT, 'samples', 'ds', 'index.json'));
const needsAssets = { skip: hasAssets ? false : 'models/ 或 samples/ 不存在 / models or samples missing' };
let server;
let base;
let dataDir;

const freePort = () => new Promise((resolve) => {
  const probe = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});
const page = async (url) => (await fetch(base + url)).text();
const postAlert = (body) => fetch(`${base}/api/alerts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crowd01-test-'));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, BOARD_URL: '' }, stdio: 'ignore' });
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const health = await fetch(`${base}/api/health`).then((r) => r.json()).catch(() => null);
    if (health && (health.ok || !hasAssets)) return;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error('server did not start');
});

after(() => {
  server.kill();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('home page is #01 only: no #05 link, no gathering page', async () => {
  const html = await page('/');
  assert.match(html, /<title>大客流风险识别与预警/);
  assert.doesNotMatch(html, /#05|\/gathering|异常聚集/);
  assert.match(html, /src="\/app01\.js\?v=[^"]+"/);
});

test('old /gathering links redirect to the #05 site, keeping the query', async () => {
  const response = await fetch(`${base}/gathering?x=1`, { redirect: 'manual' });
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('location'), `${GATHER_URL}?x=1`);
  assert.equal((await fetch(`${base}/gathering/`, { redirect: 'manual' })).status, 301);
  assert.equal((await fetch(`${base}/app05.js`)).status, 404);
});

test('guide and admin pages are about #01 only', async () => {
  for (const url of ['/guide', '/admin']) {
    const html = await page(url);
    assert.doesNotMatch(html, /href="\/gathering"|#05 异常聚集|gather-rules|app05/, url);
  }
  const guide = await page('/guide');
  for (const needed of ['硬件要求', '部署步骤', '许可证', 'SOP', '演示脚本']) assert.ok(guide.includes(needed), needed);
});

test('pages carry no-transform caching and versioned scripts', async () => {
  const response = await fetch(`${base}/`);
  assert.match(response.headers.get('cache-control'), /no-transform/);
  assert.match(await page('/app01.js'), /from '\/common\.js\?v=/);
});

test('boot data has the public-dataset samples and no #05 false-alarm block', needsAssets, async () => {
  const boot = await (await fetch(`${base}/api/boot`)).json();
  assert.ok(boot.sets.ds.length > 0);
  assert.equal(boot.selftest.falseAlarm, undefined);
  for (const gone of ['surge', 'queue', 'perf', 'normal5']) assert.equal(boot.sets[gone], undefined, gone);
});

test('a built-in sample is counted by the local models', needsAssets, async () => {
  const boot = await (await fetch(`${base}/api/boot`)).json();
  const sample = boot.sets.ds[0];
  const result = await (await fetch(`${base}/api/analyze?sample=${sample.file.replace(/^samples\//, '')}`)).json();
  assert.ok(Math.abs(result.count - sample.gt) / sample.gt <= 0.25, `counted ${result.count}, labelled ${sample.gt}`);
});

test('alerts accept #01 prompts and refuse #05 ones', async () => {
  const ok = await postAlert({ source: '01', level: 'red', title: '测试', count: 300 });
  assert.equal(ok.status, 201);
  assert.equal((await ok.json()).status, '待人工复核');
  assert.equal((await postAlert({ source: '05', level: 'orange', title: '测试' })).status, 400);
});
