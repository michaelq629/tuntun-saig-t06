import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const seen = [];
const RUDE_REPLY = { zh: '超级开心！🎉🎉🎉🥳 今天想吃什么呀', en: 'Super happy!!! 🎉🎉 What do you want today' };
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const payload = JSON.parse(body); seen.push(payload);
    const system = payload.messages[0].content;
    const content = system.includes('{"lines"') ? { lines: [] } : system.includes('"entries"') ? {} : RUDE_REPLY;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }));
  });
});
const mockUrl = await new Promise((resolve) => mock.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${mock.address().port}`)));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diary16-'));
fs.writeFileSync(path.join(tmp, 'key'), 'test-key');
Object.assign(process.env, { DIARY_LLM_OFF: '0', XAI_BASE_URL: mockUrl, XAI_TOKEN_FILE: path.join(tmp, 'key'), DIARY_LLM_CACHE: path.join(tmp, 'cache.json') });

const { server } = await import('../server.mjs');
const { checkLine } = await import('../lib/style-check.mjs');
const { defaultStyle, specFromStyle, enforceLine, lineFollowsStyle, sameStyle, normalizeStyle } = await import('../lib/style-spec.mjs');
const { checkStyle } = await import('../lib/style-guard.mjs');
const { personaPrompt, PERSONAS } = await import('../lib/personas.mjs');
const { EVAL_PROMPTS } = await import('../lib/prompts.mjs');

const base = await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`)));
test.after(() => { server.close(); mock.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };

const EDITED = { ...defaultStyle('yuanqi'), catchphrases: ['哼哼', '好嘞'], alwaysCatchphrase: true, len: [6, 30], emoji: { set: ['🍙'], max: 1 }, endings: ['。'], never: ['超级', '耶', '！'] };
const ADVERSARIAL = {
  'gaoleng without 呵': ['gaoleng', { ...defaultStyle('gaoleng'), catchphrases: ['行吧', '就这', '别磨叽', '凑合'], never: [...defaultStyle('gaoleng').never, '呵'] }],
  'yuanqi no emoji': ['yuanqi', { ...defaultStyle('yuanqi'), emoji: { set: [], max: 0 } }],
  'yuanqi max 20': ['yuanqi', { ...defaultStyle('yuanqi'), len: [8, 20] }],
  'wenrou catchphrase every line': ['wenrou', { ...defaultStyle('wenrou'), alwaysCatchphrase: true }],
  'wenrou bans —— and …': ['wenrou', { ...defaultStyle('wenrou'), endings: ['呢', '吧', '～'], never: [...defaultStyle('wenrou').never, '——', '…'] }],
};

test('edited style reaches the model prompt, and the shown reply follows it even when the model ignores it', async () => {
  seen.length = 0;
  const r = await post('/api/say', { persona: 'yuanqi', style: EDITED, text: '今天好累' });
  assert.equal(r.status, 200);
  const system = seen[0].messages[0].content;
  assert.match(system, /哼哼、好嘞。每句话都必须带其中一个/);
  assert.match(system, /“超级”/);
  assert.match(system, /每句 6–30 个汉字/);
  assert.equal(seen.length, 3, 'two regenerations before fixing in code');
  const spec = specFromStyle('yuanqi', EDITED);
  assert.ok(checkLine(r.body.zh, spec).pass, r.body.zh);
  assert.doesNotMatch(r.body.zh, /超级|耶|！|🎉|🥳/);
  assert.match(r.body.zh, /哼哼|好嘞/);
  assert.ok(lineFollowsStyle(r.body.en, spec, { lang: 'en' }), r.body.en);
});

test('edited style is used for negotiation lines and new diaries', async () => {
  seen.length = 0;
  const params = { scenario: 'lunch', mePersona: 'yuanqi', helperPersona: 'wenrou', answers: ['yes', 'yes', 'yes'], style: EDITED };
  const run = await post('/api/run', params);
  assert.equal(run.status, 200);
  assert.ok(seen.some((p) => p.messages[0].content.includes('哼哼、好嘞')), 'edited style in the negotiation prompt');
  const spec = specFromStyle('yuanqi', EDITED);
  const mine = Object.values(run.body.lines).filter((l) => l.speaker === 'me');
  assert.ok(mine.length >= 5);
  for (const l of mine) { assert.ok(checkLine(l.zh, spec).pass, l.zh); assert.ok(l.facts.ok, l.zh); }
  const diary = await post('/api/diary', params);
  assert.equal(diary.status, 200);
  assert.ok(diary.body.check.ok, JSON.stringify(diary.body.check.style));
  for (const e of diary.body.diary.entries) assert.ok(lineFollowsStyle(e.zh, spec, { kind: 'diary' }), e.zh);
  assert.match(diary.body.diary.headline.zh, /一共 ¥\d+/);
});

test('checker applies the edited rules, not the defaults', () => {
  const spec = specFromStyle('yuanqi', EDITED);
  const line = '冲鸭！今天也超级开心，饭饭包在我身上！✨';
  assert.equal(checkLine(line, 'yuanqi').pass, true);
  assert.equal(checkLine(line, spec).pass, false);
  assert.equal(checkLine('哼哼，今天的饭交给我吧。🍙', spec).pass, true);
  assert.equal(checkLine('今天的饭交给我吧，放心等着。', spec).pass, false, 'catchphrase required on every line');
  assert.equal(checkLine('哼哼，今天的饭交给我吧。🍜', spec).pass, false, 'emoji outside the chosen set');
  assert.equal(checkLine('哼哼，你这个笨蛋。', spec).pass, false, 'insults stay banned');
});

test('restore default: the default habits mean "no custom style"', async () => {
  for (const id of ['yuanqi', 'gaoleng', 'wenrou']) {
    const v = await checkStyle(id, defaultStyle(id));
    assert.equal(v.isDefault, true); assert.equal(v.spec, PERSONAS[id]);
  }
  const shuffled = { ...defaultStyle('wenrou'), never: [...defaultStyle('wenrou').never].reverse() };
  assert.ok(sameStyle(shuffled, defaultStyle('wenrou')));
  const r = await post('/api/style/check', { persona: 'wenrou', style: defaultStyle('wenrou') });
  assert.equal(r.body.isDefault, true);
  const edited = await post('/api/style/check', { persona: 'yuanqi', style: EDITED });
  assert.deepEqual([edited.body.ok, edited.body.isDefault], [true, false]);
});

test('empty, contradictory or fact-breaking settings are rejected with a reason', async () => {
  const bad = [
    { ...EDITED, catchphrases: [] },
    { ...EDITED, len: [30, 10] },
    { ...EDITED, endings: ['。'], never: ['。'] },
    { ...EDITED, never: ['哼哼'] },
    { ...EDITED, never: ['同意'] },
    { ...EDITED, never: ['12'] },
    { ...EDITED, emoji: { set: [], max: 2 } },
  ];
  for (const s of bad) {
    const v = await checkStyle('yuanqi', s);
    assert.equal(v.ok, false, JSON.stringify(s));
    assert.ok(v.problems[0].zh.length > 4);
  }
  const r = await post('/api/say', { persona: 'yuanqi', style: { ...EDITED, catchphrases: [] }, text: '你好' });
  assert.equal(r.status, 400);
});

test('every adversarial setting is accepted and code enforcement always produces a compliant line', async () => {
  const pieces = [...EVAL_PROMPTS.map((p) => p.zh), ...Object.values(PERSONAS).flatMap((p) => p.examples), '——好的……我马上去！！！🎉🎉🎉🥳😆', '呵，行吧。', '嗯…那个…没关系的呢～🌸🌸', ''];
  for (const [name, [id, style]] of Object.entries(ADVERSARIAL)) {
    const v = await checkStyle(id, style);
    assert.ok(v.ok, `${name}: ${JSON.stringify(v.problems)}`);
    const spec = normalizeStyle(style) && specFromStyle(id, style);
    assert.match(personaPrompt(spec), new RegExp(spec.catchphrases[0]));
    for (let i = 0; i < pieces.length; i++) for (let j = 0; j < 4; j++) {
      const raw = `${pieces[i]}${pieces[(i * 7 + j) % pieces.length]}`;
      const zh = enforceLine(raw, spec);
      assert.ok(checkLine(zh, spec).pass, `${name}: "${raw}" → "${zh}"`);
      const en = enforceLine(`Sure!!! ${raw} ... 🎉 —— ok`, spec, { lang: 'en' });
      assert.ok(lineFollowsStyle(en, spec, { lang: 'en' }), `${name} en: ${en}`);
    }
  }
});
