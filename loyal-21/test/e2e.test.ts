import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 15000 + Math.floor(Math.random() * 5000);
const BASE = `http://127.0.0.1:${PORT}`;
const dataDir = mkdtempSync(join(tmpdir(), 'loyal21-e2e-'));
let server: ChildProcess;

async function call(path: string, body?: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(`${BASE}${path}`, body === undefined ? { headers } : { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { status: response.status, json: await response.json() as any };
}

before(async () => {
  server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], { env: { ...process.env, PORT: String(PORT), LOYAL_DATA: dataDir, LOYAL_TEST_KEY_FILE: '' }, stdio: 'ignore' });
  for (let attempt = 0; attempt < 100; attempt++) {
    try { if ((await fetch(`${BASE}/healthz`)).ok) return; } catch { await new Promise((resolve) => setTimeout(resolve, 200)); }
  }
  throw new Error('server did not start');
});
after(() => { server.kill(); rmSync(dataDir, { recursive: true, force: true }); });

test('main flow over HTTP: order, join in one step, agree, receive, unsubscribe in one step, blocked afterwards', async () => {
  const order = await call('/api/order', { lines: [{ itemId: 'yuzi-zhajiang', specId: 'l', qty: 1 }] });
  assert.equal(order.json.order.paid, 1900);
  const joined = await call('/api/join', { claim: order.json.claim });
  assert.equal(joined.json.member.points, 19);
  assert.equal(joined.json.member.consent.wechat.on, false);
  const memberKey = { 'x-member-key': joined.json.key };
  const staffKey = { 'x-staff-key': (await call('/api/staff/login', { pin: '2026' })).json.k };
  const beforeConsent = await call('/api/admin/send', { member: joined.json.member.id }, staffKey);
  assert.equal(beforeConsent.json.sent, 0);
  await call('/api/me/consent', { ch: 'wechat', on: true }, memberKey);
  const sent = await call('/api/admin/send', { member: joined.json.member.id }, staffKey);
  assert.equal(sent.json.sent, 1);
  const inbox = await call('/api/me/messages', undefined, memberKey);
  const unsubscribed = await call('/api/unsub', { token: inbox.json.messages[0].unsub });
  assert.equal(unsubscribed.json.member.consent.wechat.on, false);
  const afterUnsubscribe = await call('/api/admin/send', { member: joined.json.member.id }, staffKey);
  assert.deepEqual([afterUnsubscribe.json.sent, afterUnsubscribe.json.reasons], [0, { revoked: 1 }]);
  const redline = await call('/api/judge/redline');
  assert.equal(redline.json.violations.length, 0);
});

test('dashboard repurchase rate equals a recount from the member table', async () => {
  const staffKey = { 'x-staff-key': (await call('/api/staff/login', { pin: '2026' })).json.k };
  const range = 'from=2026-06-01&to=2026-12-18';
  const dashboard = await call(`/api/admin/dashboard?${range}`, undefined, staffKey);
  const members = await call(`/api/admin/members?${range}`, undefined, staffKey);
  const visited = members.json.rows.filter((row: any) => row.visitsIn >= 1).length;
  const returned = members.json.rows.filter((row: any) => row.visitsIn >= 2).length;
  assert.deepEqual([dashboard.json.repurchase.num, dashboard.json.repurchase.den], [returned, visited]);
});
