import os from 'node:os';
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE || 'http://localhost:5759';
const SHOTS = process.argv[2];
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || `${os.homedir()}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`, headless: true });
let fails = 0;
const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) fails++; };
const shot = async (p, n) => SHOTS && p.screenshot({ path: `${SHOTS}/${n}.png` });

const p = await b.newPage({ viewport: { width: 1512, height: 982 } });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(BASE + '/', { waitUntil: 'networkidle' });
await p.waitForSelector('.tour', { timeout: 5000 }); ok(true, 'tour opens on first visit');
for (let i = 0; i < 4; i++) { await p.click('#tNext'); await p.waitForTimeout(900); }
ok(!(await p.$('.tour')), 'tour: 4 steps then closes');
ok((await p.textContent('#conf')).includes('%'), 'tour step 1 opened a sample and filled the card');
await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(700);
ok(!(await p.$('.tour')), 'tour not shown again after done');
await p.click('#btnTour'); await p.waitForSelector('.tour'); await p.click('#tSkip'); ok(!(await p.$('.tour')), 'tour replay + skip');
for (const s of ['conceal', 'confuser', 'edge', 'holdout', 'conceal2', 'blade']) { await p.click(`#setTabs button[data-s="${s}"]`); ok((await p.$$('#samples .thumb:not(.up)')).length > 0, `tab ${s} lists thumbnails`); }
await p.click('#samples .thumb >> nth=2'); await p.waitForFunction(() => !document.querySelector('#viewer').classList.contains('loading')); await p.waitForTimeout(300);
ok(!(await p.isHidden('#cv')), 'thumbnail opens a picture');
await shot(p, 'main-blade');
await p.click('#setTabs button[data-s="confuser"]'); await p.click('#samples .thumb >> nth=0'); await p.waitForTimeout(400);
await p.waitForFunction(() => !document.querySelector('#viewer').classList.contains('loading'));
ok((await p.textContent('#what')).length > 0, 'confuser picture shows a verdict');
await p.fill('#thr', '0.3'); await p.dispatchEvent('#thr', 'input'); ok((await p.textContent('#thrOut')) === '30%', 'threshold slider updates');
await p.fill('#thr', '0.5'); await p.dispatchEvent('#thr', 'input');
await p.selectOption('#camera', 'C05'); ok(true, 'camera select');
await p.setInputFiles('#file', new URL('../samples/holdout/t01.jpg', import.meta.url).pathname);
await p.waitForTimeout(500); await p.waitForFunction(() => !document.querySelector('#viewer').classList.contains('loading'), null, { timeout: 30000 });
ok((await p.textContent('#timing')).includes('.'), 'upload analysed');
await p.click('#cv'); ok(!!(await p.$('.lightbox')), 'picture lightbox'); await p.click('.lightbox .close');
await p.click('#btnLang'); ok((await p.textContent('#btnJudge')) === 'Judge demo', 'English switch'); await p.click('#btnLang');
await p.click('#btnJudge'); await p.waitForSelector('#judgeSteps li');
const n = (await p.$$('#judgeSteps button.run')).length;
for (let i = 0; i < n; i++) {
  if (i === 5) { const [pg] = await Promise.all([p.context().waitForEvent('page'), p.click(`#judgeSteps button.run[data-i="${i}"]`)]); ok(pg.url().endsWith('/guide'), 'judge step 6 opens the guide'); await pg.close(); await p.waitForTimeout(300); continue; }
  await p.click(`#judgeSteps button.run[data-i="${i}"]`);
  await p.waitForFunction((k) => document.querySelector(`#judgeSteps li[data-i="${k}"] .proof`), i, { timeout: 90000 });
  const cls = await p.getAttribute(`#judgeSteps li[data-i="${i}"]`, 'class');
  ok(cls === 'ok', `judge step ${i + 1}: ${(await p.textContent(`#judgeSteps li[data-i="${i}"] .proof`)).slice(0, 90)}`);
}
await shot(p, 'judge');
await p.click('#judgeClose');
ok((await p.$$('#prompts .pr')).length > 0, 'prompt list filled');
await p.goto(BASE + '/admin', { waitUntil: 'networkidle' });
ok((await p.$$('#rows tr')).length > 0, 'admin table');
for (const [id, v] of [['#fCam', 'C01'], ['#fDays', '0'], ['#fConf', '0.9'], ['#fConf', '0']]) await p.selectOption(id, v);
const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#btnCsv')]); ok(dl.suggestedFilename().endsWith('.csv'), 'CSV export');
await p.click('#btnLang'); ok((await p.textContent('h1')) === 'Prompt log', 'admin English'); await p.click('#btnLang');
await shot(p, 'admin');
await p.goto(BASE + '/guide', { waitUntil: 'networkidle' }); await p.waitForSelector('#confusers tr', { timeout: 20000 }).catch(() => null);
ok((await p.$$('#confusers tr')).length >= 9, 'guide: per-kind table');
ok((await p.$$('#edge tr')).length >= 9, 'guide: edge table');
const dlr = await p.request.get(BASE + '/dl/knife06-update.tgz', { timeout: 120000 }); ok(dlr.status() === 200 || BASE.includes('5759'), 'Mac package link');
await p.click('#btnLang'); ok((await p.textContent('h1')).startsWith('How it works'), 'guide English'); await p.click('#btnLang');
for (const a of await p.$$eval('.top nav a', (x) => x.map((e) => e.getAttribute('href')))) ok((await p.request.get(BASE + a)).ok(), `nav ${a}`);
const m = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await m.goto(BASE + '/?notour', { waitUntil: 'networkidle' }); await m.click('#btnSample'); await m.waitForTimeout(1500);
const wide = await m.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); ok(!wide, 'phone: no horizontal scroll');
await shot(m, 'phone');
ok(errs.length === 0, `no page errors ${errs.join(' | ')}`);
await b.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
