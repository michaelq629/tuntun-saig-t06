import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 20000 + Math.floor(Math.random() * 20000);
const BASE = `http://127.0.0.1:${PORT}`;
let server;

async function waitForServer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(`${BASE}/api/health`);
      if (response.ok) {
        return;
      }
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error('server did not start');
}

before(async () => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aigc-api-'));
  await fs.copyFile(path.join(ROOT, 'data', 'seed-register.json'), path.join(dataDir, 'seed-register.json'));
  server = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir }, stdio: 'ignore' });
  await waitForServer();
});

after(() => server.kill());

test('end to end: check a sample, label it, check the result, register it and export the register', async () => {
  const sample = await fs.readFile(path.join(ROOT, 'samples', 'demo', 'demo-002.jpg'));
  const checked = await (await fetch(`${BASE}/api/check?name=demo-002.jpg`, { method: 'POST', body: sample })).json();
  assert.equal(checked.explicit.hasExplicitLabel, false);
  assert.equal(checked.implicit.hasStandardLabel, false);

  const labelResponse = await fetch(`${BASE}/api/label`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ imageBase64: sample.toString('base64'), explicit: { enabled: true, text: 'AI生成' }, implicit: { enabled: true, contentProducer: '江岸区墨以文化' } }) });
  const labelled = await labelResponse.json();
  assert.equal(labelResponse.status, 200);
  assert.equal(labelled.after.explicit.hasExplicitLabel, true);
  assert.equal(labelled.after.implicit.standardLabel.ContentProducer, '江岸区墨以文化');

  const recheck = await (await fetch(`${BASE}/api/check?name=labelled.jpg`, { method: 'POST', body: Buffer.from(labelled.imageBase64, 'base64') })).json();
  assert.equal(recheck.explicit.hasExplicitLabel, true);
  assert.equal(recheck.implicit.standardLabel.ContentProducer, '江岸区墨以文化');

  const created = await fetch(`${BASE}/api/works`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: '测试作品', aiShare: 'generated', explicitLabel: 'yes', implicitLabel: 'yes', materials: [{ name: '主图', licence: 'ai-generated' }] }) });
  assert.equal(created.status, 201);
  const exported = await fetch(`${BASE}/api/export.xlsx`);
  assert.match(exported.headers.get('content-disposition'), /attachment/);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(await exported.arrayBuffer()));
  assert.equal(workbook.worksheets[1].actualRowCount, 8);
  const csv = await (await fetch(`${BASE}/api/export.csv`)).text();
  assert.equal(csv.trim().split('\r\n').length, 8);
});

test('judge proofs pass: round trip in 3 formats and export re-read', async () => {
  const roundTrip = await (await fetch(`${BASE}/api/judge/round-trip`)).json();
  assert.equal(roundTrip.allPassed, true);
  assert.deepEqual(roundTrip.rows.map((row) => `${row.format}:${row.fieldsMatched}/${row.fieldsTotal}`), ['png:7/7', 'jpeg:7/7', 'webp:7/7']);
  const exportProof = await (await fetch(`${BASE}/api/judge/export`)).json();
  assert.equal(exportProof.allPassed, true);
  assert.equal(exportProof.formulaCells, 0);
});

test('red line: every label-removal style request is refused with 403', async () => {
  for (const route of ['/api/labels/remove', '/api/strip', '/api/remove-label', '/api/label/delete', '/api/%E5%8E%BB%E9%99%A4%E6%A0%87%E8%AF%86', '/api/clean-metadata', '/api/erase']) {
    const response = await fetch(`${BASE}${route}`, { method: 'POST', body: 'x' });
    assert.equal(response.status, 403, route);
    assert.equal((await response.json()).policy, 'label-removal-forbidden');
  }
});

test('the API surface has no route that can remove labels', async () => {
  const source = await fs.readFile(path.join(ROOT, 'server.mjs'), 'utf8');
  const routes = [...source.matchAll(/'(GET|POST|PATCH|PUT|DELETE) (\/api\/[^']+)'/g)].map((match) => match[0]);
  assert.ok(routes.length >= 5);
  assert.ok(routes.every((route) => !/DELETE|remove|strip|erase/i.test(route)), routes.join(', '));
  const libraries = await Promise.all(['implicit.mjs', 'stamp.mjs', 'pipeline.mjs'].map((file) => fs.readFile(path.join(ROOT, 'lib', file), 'utf8')));
  assert.ok(libraries.every((code) => !/export (async )?function (remove|strip|erase|clear)/i.test(code)));
});

test('bad input gets a readable error, not a crash', async () => {
  const garbage = await fetch(`${BASE}/api/check`, { method: 'POST', body: 'not an image' });
  assert.equal(garbage.status, 400);
  assert.match((await garbage.json()).error, /PNG/);
  const empty = await fetch(`${BASE}/api/check`, { method: 'POST' });
  assert.equal(empty.status, 400);
  const huge = await fetch(`${BASE}/api/check`, { method: 'POST', body: Buffer.alloc(21 * 1024 * 1024) });
  assert.equal(huge.status, 413);
  const noTitle = await fetch(`${BASE}/api/works`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"title":""}' });
  assert.equal(noTitle.status, 400);
  const badJson = await fetch(`${BASE}/api/works`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
  assert.equal(badJson.status, 400);
  const traversal = await fetch(`${BASE}/samples/../server.mjs`);
  assert.equal(traversal.status, 404);
});

test('pages and assets are served with cache-busting versions', async () => {
  const html = await (await fetch(`${BASE}/`)).text();
  assert.match(html, /\/app\.js\?v=[0-9a-f]{10}/);
  assert.match(html, /\/app\.css\?v=[0-9a-f]{10}/);
  assert.equal((await fetch(`${BASE}/guide`)).status, 200);
});
