// 浏览器检查（每个按钮都点一遍，两种语言）+ 截图：Mac 1512×982 与手机 390×844。
// 用法：node scripts/ui-check.mjs [http://localhost:5758]  截图写到 shots/
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE = process.argv[2] || 'http://localhost:5758';
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'shots');
fs.mkdirSync(OUT, { recursive: true });
const exe = ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--disable-gpu'] });
const fails = [];
const check = (ok, msg) => { console.log(ok ? '✓' : '✗', msg); if (!ok) fails.push(msg); };

async function page(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1 });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => fails.push(`page error: ${e.message}`));
  return p;
}

// ---- Mac 尺寸：主流程 ----
const p = await page(1512, 982);
await p.goto(`${BASE}/`);
check(await p.locator('#tour').isVisible(), 'first visit shows the guided tour');
await p.screenshot({ path: `${OUT}/_tour.jpg`, quality: 80 });
await p.click('#tourSkip');
check(!(await p.locator('#tour').isVisible()), 'tour can be skipped');
await p.click('#samples button[data-i="0"]');
await p.waitForSelector('#cv:not([hidden])', { timeout: 120000 });
await p.click('#btnSpeed'); await p.click('#btnSpeed'); // 8×
await p.waitForSelector('.prompt', { timeout: 60000 });
check(await p.locator('.status.alarm').count() === 1, 'status turns to 疑似倒地 after the hold time');
const card = await p.locator('.prompt').first().innerText();
check(/C0\d/.test(card) && /🕒/.test(card), `prompt card has time and camera: ${card.replace(/\n/g, ' | ').slice(0, 120)}`);
await p.waitForTimeout(1500);
await p.screenshot({ path: `${OUT}/hero.jpg`, quality: 82 });
// 阈值滑块：调到 20 秒，当前序列不再提示
await p.locator('#hold').fill('20');
check((await p.locator('#holdVal').innerText()) === '20', 'hold slider updates the label');
await p.locator('#hold').fill('10');
// 正常动作：蹲拍照，不应提示
const n = await p.locator('.prompt').count();
const idx = await p.evaluate(() => [...document.querySelectorAll('#samples button')].findIndex((b) => b.title.includes('拍照')));
await p.click(`#samples button[data-i="${idx}"]`);
await p.waitForFunction(() => document.querySelector('#frameNo')?.textContent.startsWith('22/'), null, { timeout: 120000 });
check((await p.locator('.prompt').count()) === n, 'crouching for a photo creates no prompt');
await p.screenshot({ path: `${OUT}/normal.jpg`, quality: 82 });
// 语言切换
await p.click('#btnLang');
check((await p.locator('#btnJudge').innerText()) === 'Judge demo', 'English switch works');
await p.screenshot({ path: `${OUT}/_en.jpg`, quality: 80 });
await p.click('#btnLang');
// 评审演示：第 4 步（提示信息完整）
await p.click('#btnJudge');
await p.waitForSelector('.jsheet');
await p.locator('#judgeSteps button.run').nth(3).click();
await p.waitForSelector('#judgeSteps li.ok, #judgeSteps li.no', { timeout: 120000 });
check(await p.locator('#judgeSteps li').nth(3).evaluate((li) => li.classList.contains('ok')), 'judge step 4 (complete prompt) passes');
await p.keyboard.press('Escape');
await p.screenshot({ path: `${OUT}/judge.jpg`, quality: 82 });
await p.click('#judgeClose');
// 教程重放
await p.click('#btnTour');
check(await p.locator('#tour').isVisible(), '演示教程 replays the tour');
await p.click('#tourSkip');

// ---- 其他页面 ----
for (const [url, name] of [['/guide', 'guide'], ['/admin', 'admin']]) {
  await p.goto(`${BASE}${url}`);
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${OUT}/${name}.jpg`, quality: 80, fullPage: name === 'guide' });
  await p.click('#btnLang');
  check(/Guide|Prompt log/.test(await p.locator('h1').innerText()), `${url} switches to English`);
  await p.click('#btnLang');
}
check((await p.locator('#rows tr').count()) >= 1, 'prompt log lists prompts');

// ---- 手机 ----
const m = await page(390, 844);
await m.goto(`${BASE}/?notour`);
await m.screenshot({ path: `${OUT}/_phone-empty.jpg`, quality: 80 });
await m.click('#btnSample');
await m.waitForSelector('#cv:not([hidden])', { timeout: 120000 });
await m.waitForTimeout(2500);
await m.screenshot({ path: `${OUT}/_phone.jpg`, quality: 80, fullPage: true });
const sw = await m.evaluate(() => document.documentElement.scrollWidth);
check(sw <= 390, `phone has no horizontal scroll (${sw}px)`);

await browser.close();
console.log(fails.length ? `\n${fails.length} FAILED:\n${fails.join('\n')}` : '\nALL UI CHECKS PASSED');
process.exit(fails.length ? 1 : 0);
