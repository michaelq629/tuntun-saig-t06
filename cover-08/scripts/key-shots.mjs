import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE || 'http://localhost:5755';
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'shots');
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || `${os.homedir()}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`, headless: true });
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const shot = async (n) => { await p.mouse.move(1, 899); await p.waitForTimeout(200); return p.screenshot({ path: path.join(OUT, `${n}.jpg`), type: 'jpeg', quality: 78 }); };
const setSim = async (pg, t) => { await pg.click('#btnSettings'); await pg.waitForSelector('#settings.open'); if (t) { await pg.click('#whenSeg button[data-w="sim"]'); await pg.fill('#simTime', t); await pg.dispatchEvent('#simTime', 'change'); } else await pg.click('#whenSeg button[data-w="now"]'); await pg.click('#setClose'); await pg.waitForTimeout(300); };
const idle = () => p.waitForFunction(() => !document.querySelector('#viewer').classList.contains('loading') && !document.querySelector('.sc.playing'), null, { timeout: 120000 });
const set = (s) => p.evaluate((x) => fetch('/api/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(x) }), s);
await p.goto(BASE + '/?notour', { waitUntil: 'networkidle' });
await set({ enabled: true }); await p.reload({ waitUntil: 'networkidle' });
await setSim(p, '23:00');
await p.click('[data-play="s1"]');
await p.waitForFunction(() => document.querySelector('#decision').textContent.startsWith('提示：'), null, { timeout: 120000 });
await p.evaluate(() => scrollTo(0, 0)); await shot('01-switch-period');
await idle(); await p.waitForTimeout(600);
await p.evaluate(() => document.querySelector('#viewer').scrollIntoView({ block: 'start' })); await p.evaluate(() => scrollBy(0, -80)); await shot('02-lingering');
await p.click('[data-play="s3"]'); await p.waitForTimeout(400); await idle(); await p.waitForTimeout(600);
await p.evaluate(() => scrollTo(0, 120)); await shot('03-normal-dress');
await setSim(p, '14:00');
await p.click('#btnJudge'); await p.waitForSelector('#judge.open'); await p.click('#btnUnseen'); await p.waitForTimeout(400); await p.click('#samples .thumb[data-n="holdout4/w001.jpg"]'); await idle(); await p.waitForTimeout(600);
await p.evaluate(() => scrollTo(0, 0)); await shot('04-outside-period');
await p.click('#btnJudge'); await p.waitForSelector('#judgeSteps li');
for (const i of [0, 1, 2]) {
  await p.click(`#judgeSteps button.run[data-i="${i}"]`);
  await p.waitForFunction((k) => document.querySelector(`#judgeSteps li[data-i="${k}"] .proof`) && !document.querySelector(`#judgeSteps li[data-i="${k}"] button[disabled]`), i, { timeout: 180000 });
}
await p.evaluate(() => { document.querySelector('.jsheet').scrollTop = 0; }); await p.waitForTimeout(300); await shot('05-judge-demo');
await set({ enabled: false });
await b.close();
console.log('5 shots →', OUT);
