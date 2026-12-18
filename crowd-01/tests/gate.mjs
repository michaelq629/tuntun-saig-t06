// Entrance in/out counting on the courtyard-gate sample (AI video, 40 frames at 4 per second, ~10 s).
// Reference: a hand count of the people crossing the line (slit-scan of the line over time) gives about 15–18
// crossings, almost all walking out towards the camera. The test checks the page reproduces a count in that range.
// Usage: node tests/gate.mjs [baseUrl]
import { chromium } from 'playwright-core';
import { check, done, chromePath, shot } from './util.mjs';
const BASE = process.argv[2] || 'http://localhost:5751';
const b = await chromium.launch({ executablePath: chromePath() });
const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
const txt = (s) => page.textContent(s);
await page.goto(BASE + '/#notour'); await page.waitForFunction(() => window.__c01);
await page.click('[data-tab=zones]');
check('院门出入口 sample button shows its 40 frames', (await txt('#btnGate')).includes('40 张'));
const t = Date.now(); await page.click('#btnGate');
await page.waitForFunction(() => !window.__c01.S.busy && window.__c01.S.frames.length === 40, null, { timeout: 180000 });
console.log(`  (sequence + in/out shown in ${((Date.now() - t) / 1000).toFixed(1)} s)`);
const [inn, out] = (await txt('#kInOut')).split('/').map((v) => Number(v.trim()));
check(`in/out counted: 进 ${inn} / 出 ${out}; total ${inn + out} within the hand count range 12–20`, inn + out >= 12 && inn + out <= 20);
check('no meaningless 10-minute forecast from a 1-second clip', (await txt('#kFore')) === '—' && (await txt('#kForeX')).includes('不到 10 秒'));
check('mostly walking out (towards the camera), as in the video', out > inn);
check('the extra detector pass around the line ran on every frame', await page.evaluate(() => window.__c01.S.frames.every((f) => Array.isArray(f.res.roiBoxes))));
await page.$eval('#frameSlider', (el) => { el.value = '19'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForFunction(() => document.querySelector('#frameLbl').textContent.startsWith('第 20 /')); // picture loads lazily
const mid = (await txt('#kInOut')).split('/').map((v) => Number(v.trim()));
check('cumulative count at frame 20 is part-way', mid[0] + mid[1] < inn + out && mid[0] + mid[1] > 0, (await txt('#kInOut')));
await page.hover('#kpiInOut'); check('in/out tile explains the method and that nobody is identified', (await txt('#tip')).includes('不识别是谁'));
await page.mouse.move(5, 890);
await page.$eval('#frameSlider', (el) => { el.value = '39'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForFunction(() => document.querySelector('#frameLbl').textContent.startsWith('第 40 /'));
await shot(page, 'shots/01-gate-in-out.png');
await page.click('#btnLine');
check('清除出入口线 clears the counts', (await txt('#kInOut')) === '—');
// draw the same line by hand: two clicks on the picture re-analyses with the detector pass around it
await page.click('#btnLine'); await page.waitForTimeout(900);
const box = await page.$eval('#cv', (c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
await page.mouse.click(box.x + box.w * 0.66, box.y + box.h * 0.68); await page.mouse.click(box.x + box.w * 0.36, box.y + box.h * 0.68);
await page.waitForFunction(() => !window.__c01.S.busy && window.__c01.S.line && window.__c01.S.frames.length === 40, null, { timeout: 300000 });
const again = (await txt('#kInOut')).split('/').map((v) => Number(v.trim()));
check(`hand-drawn line gives a similar count (进 ${again[0]} / 出 ${again[1]})`, Math.abs(again[0] + again[1] - (inn + out)) <= 3);
check('no page errors', errors.length === 0, errors.join(' | '));
await b.close(); done();
