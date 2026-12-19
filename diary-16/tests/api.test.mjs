import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DIARY_LLM_OFF = '1';
const { server } = await import('../server.mjs');

const base = await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`)));
test.after(() => server.close());

const post = async (path, body) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};

test('main flow: errand → owner confirmations → diary → share data, all checked', async () => {
  const params = { scenario: 'lunch', mePersona: 'gaoleng', helperPersona: 'wenrou', answers: [], llm: false };
  const first = await post('/api/run', params);
  assert.equal(first.status, 200);
  assert.equal(first.body.log.pending.kind, 'spend');
  assert.ok(!first.body.log.events.some((e) => e.type === 'deal'));

  const done = await post('/api/run', { ...params, answers: ['no', 'yes', 'no', 'yes'] });
  assert.equal(done.body.log.outcome, 'done');
  assert.deepEqual(done.body.logErrors, []);
  for (const line of Object.values(done.body.lines)) assert.ok(line.style.pass && line.facts.ok, line.zh);

  const diary = await post('/api/diary', { ...params, answers: ['no', 'yes', 'no', 'yes'] });
  assert.equal(diary.status, 200);
  assert.ok(diary.body.check.ok);
  assert.equal(diary.body.check.zh.covered, diary.body.check.zh.keyTotal);
  assert.ok(diary.body.receipt.deal.total > 0);

  const edited = structuredClone(diary.body.diary);
  edited.entries[0].zh += '还多给了 9 积分小费。';
  const caught = await post('/api/check-diary', { ...diary.body.params, diary: edited });
  assert.equal(caught.body.check.ok, false);
  assert.ok(caught.body.check.zh.invented.length > 0);
});

test('diary waits for the owner: a pending negotiation cannot be written up', async () => {
  const res = await post('/api/diary', { scenario: 'lunch', answers: [] });
  assert.equal(res.status, 409);
  assert.ok(res.body.error.zh);
});

test('bad input gets a readable error, never a crash', async () => {
  const empty = await post('/api/say', { persona: 'yuanqi', text: '' });
  assert.equal(empty.status, 400);
  const noKey = await post('/api/say', { persona: 'yuanqi', text: '你好' });
  assert.equal(noKey.status, 503);
  assert.match(noKey.body.error.zh, /AI 暂时不可用/);
  const raw = await fetch(`${base}/api/run`, { method: 'POST', body: '{oops' });
  assert.equal(raw.status, 400);
});

test('pages and samples are served with versioned assets', async () => {
  const html = await (await fetch(`${base}/`)).text();
  assert.match(html, /app\.js\?v=[0-9a-f]{10}/);
  assert.match(html, /仅用于本题，不得另作商用/);
  const samples = await (await fetch(`${base}/api/samples`)).json();
  assert.equal(samples.length, 3);
  for (const s of samples) assert.ok(s.check.ok);
});
