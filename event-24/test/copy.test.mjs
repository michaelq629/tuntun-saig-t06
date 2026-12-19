import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTemplateCopy, copyChecks, checkText, polishCopy, buildSms, LIMITS } from '../lib/copy.mjs';
import { makeEvent } from './helpers.mjs';

function memoryCache() {
  const map = new Map();
  return { get: (key) => map.get(key), set: (key, value) => map.set(key, value) };
}

test('template copy passes every check in both languages', () => {
  const event = makeEvent();
  const checks = copyChecks(event, buildTemplateCopy(event));
  for (const lang of ['zh', 'en']) for (const part of ['wechat', 'social', 'sms']) assert.ok(checks[lang][part].isOk, `${lang} ${part} ${JSON.stringify(checks[lang][part])}`);
});

test('the SMS stays within one message even for a 60-character theme', () => {
  const event = makeEvent({ theme: '江岸区百年老街区建筑漫步与手工拓印体验工作坊暨社区居民文化记忆口述史分享会第二季特别场次报名进行中欢迎' });
  for (const lang of ['zh', 'en']) {
    const sms = buildSms(event, lang);
    assert.ok([...sms].length <= LIMITS.sms[lang], `${lang}: ${[...sms].length}`);
    assert.match(sms, /event-t04\.besafr\.app\/s\/test01/);
  }
});

test('banned superlatives and invented numbers are caught', () => {
  const result = checkText('史上最美的活动，第一次开放，200 年老楼', 'zh', { limit: 140, facts: 'date: 1月16日 14:00' });
  assert.deepEqual(result.banned.sort(), ['史上', '最美', '第一'].sort());
  assert.deepEqual(result.unknownNumbers, ['200']);
  assert.equal(result.isOk, false);
});

test('AI text that breaks the rules is dropped and the template is kept, with a note', async () => {
  const event = makeEvent();
  const chat = async () => ({ intro_zh: '史上最美的城市漫步，已有 9999 人参加！', intro_en: 'The best walk ever.', social_zh: '1月16日周六 14:00 一起走读老建筑', social_en: 'Walk with us on Sat 16 Jan 14:00' });
  const copy = await polishCopy(event, { cache: memoryCache(), chat });
  const template = buildTemplateCopy(event);
  assert.equal(copy.zh.intro, template.zh.intro);
  assert.equal(copy.en.intro, template.en.intro);
  assert.ok(copy.notes.some((note) => note.lang === 'zh' && note.part === 'intro' && note.unknownNumbers.includes('9999')));
  assert.match(copy.zh.social, /一起走读老建筑/);
});

test('AI answers are cached: the second polish does not call the model', async () => {
  const event = makeEvent();
  let calls = 0;
  const chat = async () => {
    calls += 1;
    return { intro_zh: '1月16日周六 14:00，一起走过黎黄陂路的老建筑，再动手画一张明信片。', intro_en: 'On Sat 16 Jan at 14:00, walk past the old buildings and paint a postcard.', social_zh: '周六一起走读黎黄陂路', social_en: 'Walk Lihuangpi Road with us on Saturday' };
  };
  const cache = memoryCache();
  const first = await polishCopy(event, { cache, chat });
  const second = await polishCopy(event, { cache, chat });
  assert.equal(calls, 1);
  assert.equal(first.isCached, false);
  assert.equal(second.isCached, true);
  assert.ok(copyChecks(event, second).zh.wechat.isOk);
});
