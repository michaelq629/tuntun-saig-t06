import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';

let BASE = '';
const dataDir = mkdtempSync(join(tmpdir(), 'books18-http-'));
let server;

async function call(path, { token, body, raw, method } = {}) {
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  const init = raw ? { method: 'POST', headers: { ...headers, 'content-type': 'application/octet-stream' }, body: raw }
    : body !== undefined ? { method: method ?? 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) }
      : { headers };
  const response = await fetch(`${BASE}${path}`, init);
  const type = response.headers.get('content-type') ?? '';
  return { status: response.status, data: type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()) };
}

before(async () => {
  server = spawn(process.execPath, ['server.js'], { cwd: fileURLToPath(new URL('..', import.meta.url)), env: { ...process.env, PORT: '0', BOOKS18_DATA: dataDir, BOOKS18_NO_LLM: '1', WHISPER_URL: 'http://127.0.0.1:9/none' }, stdio: ['ignore', 'pipe', 'ignore'] });
  BASE = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server did not start')), 20000);
    server.stdout.on('data', (chunk) => {
      const match = /on (http:\/\/127\.0\.0\.1:\d+)/.exec(String(chunk));
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
});

after(() => {
  server.kill();
  rmSync(dataDir, { recursive: true, force: true });
});

const login = async () => (await call('/api/login', { body: { name: '陶仙居', pin: '1818' } })).data.token;

test('main flow: sign in, say a sentence, record it, the daily report grows', async () => {
  const token = await login();
  const me = (await call('/api/me', { token })).data;
  assert.equal(me.span.days, 30);
  const before = (await call(`/api/report/day?day=${me.today}`, { token })).data.totals.revenue;
  const parsed = (await call('/api/parse', { token, body: { text: '热干面卖了二十三碗，进了三十斤碱水面，一共九十块' } })).data;
  assert.equal(parsed.method, 'rules');
  assert.equal(parsed.entries.length, 2);
  const saved = (await call('/api/entries/add', { token, body: { entries: parsed.entries, said: parsed.text, source: 'text', day: me.today } })).data.saved;
  assert.equal(saved.length, 2);
  const report = (await call(`/api/report/day?day=${me.today}`, { token })).data;
  assert.equal(report.totals.revenue - before, 32200);
  assert.ok(report.totals.cost >= 9000);
  for (const entry of saved) assert.equal((await call('/api/entries/delete', { token, body: { id: entry.id } })).status, 200);
});

test('a second owner cannot see the first owner\'s ledger by any route', async () => {
  const demo = await login();
  const owner = (await call('/api/privacy', { token: demo })).data.owner;
  const other = (await call('/api/signup', { body: { name: '隔壁王记', pin: '246810' } })).data.token;
  const me = (await call('/api/me', { token: other })).data;
  assert.equal(me.span.entries, 0);
  const ledger = (await call(`/api/ledger?owner=${owner.id}&ownerId=${owner.id}`, { token: other })).data;
  assert.equal(ledger.entries.length, 0);
  assert.equal((await call('/api/ledger')).status, 401);
  assert.equal((await call(`/data/owners/${owner.id}/book.enc`)).status, 404);
  assert.equal((await call('/data/accounts.json')).status, 404);
  assert.equal((await call('/api/account/delete', { token: other, body: {} })).status, 200);
  assert.equal((await call('/api/me', { token: other })).status, 401);
  assert.equal((await call('/api/account/delete', { token: demo, body: {} })).status, 400);
});

test('bad input gets a readable error, never a crash', async () => {
  const token = await login();
  const expectError = async (path, options, status) => {
    const result = await call(path, { token, ...options });
    assert.equal(result.status, status, path);
    assert.ok(result.data.error?.zh && result.data.error?.en, path);
  };
  await expectError('/api/parse', { body: { text: '' } }, 400);
  await expectError('/api/parse', { body: { text: '面'.repeat(301) } }, 400);
  await expectError('/api/parse', { body: '{not json' }, 400);
  await expectError('/api/parse', { body: { text: 'x'.repeat(50_000) } }, 413);
  await expectError('/api/stt', { raw: Buffer.from('definitely not audio') }, 422);
  await expectError('/api/entries/add', { body: { entries: [{ kind: 'sale', itemId: 'yuzi-zhajiang', specId: 's', qty: 1 }], day: '2999-01-01' } }, 400);
  await expectError('/api/entries/add', { body: { entries: [{ kind: 'sale', itemId: 'crayfish', qty: 1 }] } }, 422);
  await expectError('/api/entries/add', { body: { entries: [] } }, 400);
  await expectError('/api/entries/delete', { body: { id: 'nope' } }, 404);
  await expectError('/api/nope', {}, 404);
  const odd = (await call('/api/parse', { token, body: { text: '卖了五千碗小龙虾面' } })).data;
  assert.ok(odd.entries.every((e) => !e.ok) || odd.entries.length === 0);
});

test('the daily export is a clean spreadsheet: summary first, raw ledger last', async () => {
  const token = await login();
  const me = (await call('/api/me', { token })).data;
  for (const [view, firstSheet] of [['day', '日报汇总'], ['week', '周报汇总']]) {
    const file = await call(`/api/export.xlsx?view=${view}&day=${me.simThrough}`, { token });
    assert.equal(file.status, 200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(file.data);
    const names = workbook.worksheets.map((s) => s.name);
    assert.equal(names[0], firstSheet);
    assert.equal(names[names.length - 1], '原始流水');
    workbook.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell((cell) => assert.ok(!cell.formula, `${sheet.name} has a formula`))));
    assert.equal(workbook.worksheets[1].views[0].state, 'frozen');
  }
  const english = await call(`/api/export.xlsx?view=day&day=${me.simThrough}&lang=en`, { token });
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(english.data);
  assert.equal(workbook.worksheets[0].name, 'Daily summary');
});

test('prep endpoint explains itself and respects the weather choice', async () => {
  const token = await login();
  const sunny = (await call('/api/prep?weather=sunny&temp=10', { token })).data;
  const rain = (await call('/api/prep?weather=heavy-rain&temp=10', { token })).data;
  const noodle = (p) => p.items.find((i) => i.id === 'noodle');
  assert.ok(noodle(rain).suggestion < noodle(sunny).suggestion);
  assert.match(noodle(rain).reason.zh, /大雨/);
  assert.equal(sunny.weather.simulated, true);
});
