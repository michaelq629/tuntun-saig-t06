import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPoster, POSTER_THEMES, TRIM_MM, BLEED_MM } from '../lib/poster.mjs';
import { verifyPoster } from '../lib/poster-check.mjs';
import { makeEvent } from './helpers.mjs';

test('rubric 20: the sample poster passes all 8 usability checks and its QR opens the sign-up page', async () => {
  const event = makeEvent({}, { slug: 'lhp-walk' });
  const poster = await buildPoster(event);
  const result = await verifyPoster(event, poster);
  assert.equal(result.passed, result.total, JSON.stringify(result.checks.filter((item) => !item.isOk).map((item) => item.detail.en)));
  assert.equal(result.decodedUrl, 'https://event-t04.besafr.app/s/lhp-walk');
  assert.deepEqual(poster.layout.pageMm, { w: TRIM_MM.w + 2 * BLEED_MM, h: TRIM_MM.h + 2 * BLEED_MM });
});

test('a 60-character theme still fits inside the safe area on every colour theme', async () => {
  const event = makeEvent({ theme: '江岸区百年老街区建筑漫步与手工拓印体验工作坊暨社区居民文化记忆口述史分享会第二季特别场次报名进行中欢迎参加' });
  for (const theme of Object.keys(POSTER_THEMES)) {
    const poster = await buildPoster(event, { theme });
    const result = await verifyPoster(event, poster);
    const failed = result.checks.filter((item) => !item.isOk).map((item) => `${theme}:${item.id}`);
    assert.deepEqual(failed, []);
  }
});

test('a talk-only event gets a run-of-show strip instead of a route', async () => {
  const event = makeEvent({ theme: '汉口老照片分享会', capacity: 60 });
  const poster = await buildPoster(event);
  const strip = poster.layout.items.find((item) => item.role === 'strip');
  assert.match(strip.text, /主题分享/);
  assert.equal((await verifyPoster(event, poster)).passed, 8);
});
