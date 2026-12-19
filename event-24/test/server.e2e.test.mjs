import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 5900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const dataDir = mkdtempSync(join(tmpdir(), 'event24-'));
let server;
let cookie = '';

async function call(path, { method = 'GET', body, isAnonymous = false, headers = {} } = {}) {
  const sendHeaders = { ...(body ? { 'content-type': 'application/json' } : {}), ...(isAnonymous ? {} : { cookie }), ...headers };
  const response = await fetch(BASE + path, { method, headers: sendHeaders, body: body ? JSON.stringify(body) : undefined });
  const type = response.headers.get('content-type') ?? '';
  return { status: response.status, type, body: type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()) };
}

before(async () => {
  server = spawn(process.execPath, ['server.mjs'], { cwd: new URL('..', import.meta.url), env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, EVENT_NO_LLM: '1', PUBLIC_URL: BASE }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve) => server.stdout.on('data', (chunk) => String(chunk).includes('culture-event-24 on') && resolve()));
  const response = await fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pin: '2026' }) });
  cookie = response.headers.get('set-cookie').split(';')[0];
});

after(() => {
  server.kill();
  rmSync(dataDir, { recursive: true, force: true });
});

test('end to end: theme in → plan, copy, poster and sign-up page out', async () => {
  const created = await call('/api/events', { method: 'POST', body: { theme: '江岸扎染体验工作坊', date: '2027-02-20', time: '10:00', capacity: 12, budget: 3000 } });
  assert.equal(created.status, 201);
  const event = created.body;
  assert.deepEqual(event.plan.formats, ['workshop']);
  assert.ok(event.copy.zh.sms.length > 0);
  const poster = await call(`/api/events/${event.id}/poster.pdf`);
  assert.equal(poster.type, 'application/pdf');
  const check = await call(`/api/events/${event.id}/poster-check`);
  assert.equal(check.body.passed, check.body.total);
  assert.equal(check.body.decodedUrl, `${BASE}/s/${event.slug}`);
  const page = await call(`/s/${event.slug}`);
  assert.equal(page.status, 200);
  assert.match(page.body.toString(), /signup-page\.js\?v=/);
  const bad = await call('/api/events', { method: 'POST', body: { theme: '', date: '2027-02-20', time: '10:00', capacity: 12, budget: 3000 } });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /主题/);
});

test('end to end: sign-up, waitlist, cancel, reminders by the scheduler, wrap-up, deletion', async () => {
  const event = (await call('/api/events', { method: 'POST', body: { theme: '汉口老照片分享会', date: '2027-02-20', time: '19:00', capacity: 5, budget: 8000 } })).body;
  const base = `/api/s/${event.slug}`;
  const sign = (index, partySize = 1, extra = {}) => call(`${base}/register`, { method: 'POST', body: { name: `访客${index}`, phone: `1370000${1000 + index}`, partySize, hasConsent: true, ...extra } });
  const first = (await sign(1, 3)).body.registration;
  assert.equal(first.status, 'confirmed');
  assert.equal((await sign(2, 2)).body.registration.status, 'confirmed');
  const waiting = (await sign(3, 1)).body.registration;
  assert.equal(waiting.status, 'waitlist');
  const noConsent = await sign(4, 1, { hasConsent: false });
  assert.equal(noConsent.status, 400);
  assert.equal(noConsent.body.field, 'hasConsent');
  assert.deepEqual((await sign(1, 3)).body, { isDuplicate: true });
  const cancelled = await call(`${base}/cancel`, { method: 'POST', body: { code: first.code } });
  assert.equal(cancelled.body.promoted, 1);
  const results = {};
  for (const action of ['t24', 't2', 'end']) results[action] = (await call(`/api/events/${event.id}/clock`, { method: 'POST', body: { action } })).body;
  assert.equal(results.t24.sentByKind.t24, 2);
  assert.equal(results.t2.sentByKind.t2, 2);
  assert.equal(results.end.sentByKind.thanks, 2);
  const inbox = (await call(`${base}/me?code=${waiting.code}`)).body.registration.messages.map((message) => message.kind);
  assert.deepEqual(inbox, ['waitlist', 'promoted', 't24', 't2', 'thanks']);
  const feedback = await call(`${base}/feedback`, { method: 'POST', body: { rating: 5, comment: '很好' } });
  assert.equal(feedback.status, 201);
  const summary = await call(`/api/events/${event.id}/summary.pdf`);
  assert.equal(summary.type, 'application/pdf');
  const purged = (await call(`/api/events/${event.id}/clock`, { method: 'POST', body: { action: 'purge' } })).body;
  assert.equal(purged.event.personalRecords, 0);
  const late = await sign(9);
  assert.equal(late.status, 410);
});

test('red line: there is no way to export sign-up data', async () => {
  for (const path of ['/api/events/sample/export', '/api/events/sample/registrations.csv', '/api/events/sample/registrations', '/api/s/lhp-walk/list', '/api/export']) {
    assert.equal((await call(path)).status, 404, path);
  }
  const sample = (await call('/api/events/sample')).body;
  assert.ok(sample.registrations.length > 0);
  assert.ok(sample.registrations.every((item) => /^\d{3}\*{4}\d{4}$/.test(item.phone)));
  assert.ok(sample.outbox.every((item) => !/1390000\d{4}/.test(JSON.stringify(item))));
  const publicView = (await call('/api/s/lhp-walk')).body;
  assert.equal(publicView.registrations, undefined);
  assert.match(publicView.redLine.zh, /只用于本次活动/);
});

test('with AI off, the sample still gets its cached AI copy and other events keep the template', async () => {
  const sandbox = await call('/api/demo/sandbox', { method: 'POST' });
  assert.equal(sandbox.status, 201);
  assert.equal(sandbox.body.kind, 'demo');
  assert.equal(sandbox.body.copy.source, 'ai');
  assert.ok(sandbox.body.copyChecks.zh.social.isOk);
  const other = (await call('/api/events', { method: 'POST', body: { theme: '社区读书会', date: '2027-03-06', time: '15:00', capacity: 20, budget: 3000 } })).body;
  const polish = await call(`/api/events/${other.id}/polish`, { method: 'POST' });
  assert.equal(polish.status, 503);
  assert.match(polish.body.error, /模板文案/);
  const list = (await call('/api/events')).body.events;
  assert.ok(list.every((item) => item.kind !== 'demo'));
});

const ORGANISER_ENDPOINTS = [
  ['GET', '/api/events'], ['POST', '/api/events'], ['GET', '/api/events/sample'], ['PUT', '/api/events/sample'], ['DELETE', '/api/events/sample'],
  ['PUT', '/api/events/sample/copy'], ['POST', '/api/events/sample/polish'], ['POST', '/api/events/sample/poster-theme'], ['GET', '/api/events/sample/poster-check'],
  ['GET', '/api/events/sample/poster.pdf'], ['GET', '/api/events/sample/plan.pdf'], ['GET', '/api/events/sample/summary.pdf'], ['POST', '/api/events/sample/clock'],
  ['POST', '/api/events/sample/rain'], ['POST', '/api/events/sample/checkin'], ['POST', '/api/events/sample/event-day'], ['PUT', '/api/events/sample/actuals'],
  ['POST', '/api/events/sample/purge'], ['POST', '/api/events/sample/reset'], ['POST', '/api/demo/sandbox'], ['GET', '/api/events/sample/export'],
];

test('red line: every organiser endpoint refuses requests without the PIN session', async () => {
  for (const [method, path] of ORGANISER_ENDPOINTS) {
    const result = await call(path, { method, body: method === 'GET' || method === 'DELETE' ? undefined : {}, isAnonymous: true });
    assert.equal(result.status, 401, `${method} ${path}`);
  }
  const forged = await call('/api/events', { isAnonymous: true, headers: { cookie: 'ev24_session=forged' } });
  assert.equal(forged.status, 401);
  assert.equal((await call('/api/events/sample', { isAnonymous: true })).body.registrations, undefined);
  assert.ok((await call('/api/events/sample')).body.registrations.length > 0);
});

test('PIN login: wrong PIN is 403, the cookie is HttpOnly, logout ends the session', async () => {
  const wrong = await fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.9' }, body: JSON.stringify({ pin: '0000' }) });
  assert.equal(wrong.status, 403);
  const right = await fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.9' }, body: JSON.stringify({ pin: '2026' }) });
  const setCookie = right.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  const session = setCookie.split(';')[0];
  assert.equal((await call('/api/session', { isAnonymous: true, headers: { cookie: session } })).body.isOrganiser, true);
  await call('/api/logout', { method: 'POST', isAnonymous: true, headers: { cookie: session } });
  assert.equal((await call('/api/events', { isAnonymous: true, headers: { cookie: session } })).status, 401);
});

test('PIN guessing is locked out after 10 wrong tries', async () => {
  let last = 0;
  for (let attempt = 0; attempt < 11; attempt += 1) {
    last = (await fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.77' }, body: JSON.stringify({ pin: String(attempt) }) })).status;
  }
  assert.equal(last, 429);
});

test('guests only see their own booking: duplicates reveal nothing and code guessing is locked out', async () => {
  const body = { name: '访客甲', phone: '13700005555', partySize: 1, hasConsent: true };
  const first = await call('/api/s/lhp-walk/register', { method: 'POST', body, isAnonymous: true });
  assert.equal(first.status, 201);
  const again = await call('/api/s/lhp-walk/register', { method: 'POST', body: { ...body, name: '别人' }, isAnonymous: true });
  assert.deepEqual(again.body, { isDuplicate: true });
  let last = 0;
  for (let attempt = 0; attempt < 11; attempt += 1) last = (await call(`/api/s/lhp-walk/me?code=ZZZZZ${attempt}`, { isAnonymous: true, headers: { 'x-forwarded-for': '10.0.0.88' } })).status;
  assert.equal(last, 429);
  const own = await call(`/api/s/lhp-walk/me?code=${first.body.registration.code}`, { isAnonymous: true });
  assert.equal(own.body.registration.code, first.body.registration.code);
});
