// End-to-end click-through on a running server (default staging :5757): every button on the page.
// Usage: node tests/e2e.mjs [baseUrl]   — needs Chrome/Chromium (CHROME env or /usr/bin/google-chrome).
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const BASE = process.argv[2] || 'http://localhost:5757';
const CH = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const b = await chromium.launch({ executablePath: CH, headless: true });
const fails = [], ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails.push(m); };
for (const [w, h, tag] of [[1440, 900, 'mac'], [390, 844, 'phone']]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(BASE); await p.waitForSelector('.demo');
  ok(await p.isVisible('#tour:not(.hidden)'), `${tag}: first-visit tour opens`);
  await p.click('#tourSkip');
  await p.click('.demo[data-target="T1"]'); await p.waitForSelector('.box.on');
  await p.click('#goBtn'); await p.waitForSelector('.tl');
  const n = await p.$$eval('.tl', (x) => x.length); ok(n >= 3, `${tag}: T1 route has ${n} sightings`);
  ok(await p.$$eval('#map path[marker-end]', (x) => x.length) >= 2, `${tag}: arrows drawn on the street plan`);
  ok(/检索用时/.test(await p.textContent('#stats')), `${tag}: retrieval time shown`);
  await p.click('.tl'); ok(await p.waitForSelector('#lightbox:not(.hidden)', { timeout: 10000 }).then(() => true, () => false), `${tag}: lightbox opens`); await p.click('#lightbox');
  await p.screenshot({ path: `track-07/shots/_${tag}-result.png`, fullPage: false });
  await p.click('.tab[data-tab="browse"]'); await p.waitForSelector('.thumb'); await p.click('.thumb'); await p.waitForSelector('.box'); await p.click('.box');
  ok(!(await p.isDisabled('#goBtn')), `${tag}: browse → click a box enables 查轨迹`);
  await p.click('.tab[data-tab="upload"]'); await p.setInputFiles('#file', 'track-07/library/images/T2-2.jpg'); await p.waitForFunction(() => /检测到|Found/.test(document.querySelector('#drop span').textContent));
  ok(true, `${tag}: upload detects candidates`);
  await p.click('#judgeBtn'); await p.waitForSelector('.sheet.open'); ok((await p.$$('.rub')).length === 6, `${tag}: judge sheet has 5 rubric steps + hard-case bonus`);
  await p.screenshot({ path: `track-07/shots/_${tag}-judge.png` });
  await p.click('.rub:nth-child(2) button'); await p.waitForTimeout(1500); ok((await p.$$('.tl')).length >= 3, `${tag}: rubric 2 demo draws the suitcase route`);
  await p.click('#judgeBtn'); await p.waitForSelector('.sheet.open'); await p.click('.rub:nth-child(6) button'); await p.waitForTimeout(1500); ok((await p.$$('.tl')).length >= 1, `${tag}: hard-case bonus runs T7`);
  await p.goto(BASE + '/guide'); await p.waitForSelector('#code tr'); ok((await p.$$('#edge tr')).length >= 8, `${tag}: guide shows edge-case table`); await p.click('#langBtn'); ok(/How it works/.test(await p.textContent('h1')), `${tag}: guide EN`); await p.click('#langBtn'); await p.goto(BASE); await p.waitForSelector('.demo'); if (await p.isVisible('#tour:not(.hidden)')) await p.click('#tourSkip');
  await p.click('#langBtn'); ok(/Trajectory|Cross-camera/.test(await p.textContent('h1')), `${tag}: EN toggle`); await p.click('#langBtn');
  await p.click('#tourBtn'); ok(await p.isVisible('#tour:not(.hidden)'), `${tag}: tour replays`); await p.click('#tourSkip');
  const sw = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(sw <= 0, `${tag}: no horizontal scroll (${sw})`);
  ok(!errs.length, `${tag}: no page errors ${errs.join(' | ')}`);
  await p.close();
}
await b.close();
console.log(fails.length ? `${fails.length} FAILED` : 'ALL PASS'); process.exit(fails.length ? 1 : 0);
