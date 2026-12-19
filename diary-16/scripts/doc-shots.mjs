import os from 'node:os';
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const [, , BASE = 'http://localhost:5762', OUT = 'docs/screenshots'] = process.argv;
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || `${os.homedir()}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--renderer-process-limit=1', '--disable-gpu'] });
const errors = [];

async function page(viewport, prefs) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: viewport.width < 500 });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript((kv) => { if (sessionStorage.getItem('shots')) return; sessionStorage.setItem('shots', '1'); localStorage.clear(); for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, v); }, prefs);
  return p;
}
const shot = (p, name, full = false) => p.screenshot({ path: `${OUT}/${name}.png`, fullPage: full, animations: 'disabled' });

try {
  const intro = await page(PHONE, { lang16: 'zh' });
  await intro.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await intro.waitForSelector('.onboard .ob-card');
  await shot(intro, '00-onboarding');

  const p = await page(PHONE, { lang16: 'zh', onboard16: '1', persona16: 'yuanqi' });
  await p.goto(`${BASE}/#me`, { waitUntil: 'networkidle' });
  await p.waitForSelector('#specCard .sp-q:not(.thinking)', { timeout: 30000 }).catch(() => {});
  await p.evaluate(() => document.querySelector('#specCard').scrollIntoView({ block: 'start' }));
  await p.evaluate(() => scrollBy(0, -72));
  await shot(p, '01-personality');

  await p.click('.tabbar [data-tab="chat"]');
  await p.click('#quick .chip[data-q="lunch"]');
  await p.waitForSelector('#askCard', { timeout: 60000 });
  await p.waitForTimeout(400);
  await shot(p, '02-negotiate-owner-confirm');
  for (let i = 0; i < 3; i++) { await p.waitForSelector('#askCard', { timeout: 60000 }); await p.click('#btnYes'); }
  await p.waitForSelector('.diary-msg', { timeout: 90000 });
  await p.waitForTimeout(400);
  await shot(p, '06-chat-diary-card');

  await p.click('.diary-msg .dm-open');
  await p.waitForSelector('#journal > .jr');
  await p.click('#journal .jr-more summary');
  await p.evaluate(() => scrollTo(0, 0));
  await shot(p, '03-my-diary');
  await p.click('#journal .jr-share');
  await p.waitForSelector('.sheet .share-img');
  await p.waitForTimeout(600);
  await shot(p, '04-share-image-phone');

  const judge = await page(DESKTOP, { lang16: 'zh', onboard16: '1' });
  await judge.goto(`${BASE}/judge`, { waitUntil: 'networkidle' });
  await judge.waitForSelector('#jSamples .j-sample', { timeout: 15000 });
  await judge.evaluate(() => document.querySelector('#j-samples').scrollIntoView({ block: 'center' }));
  await shot(judge, '05-judge-demo');

  const desk = await page(DESKTOP, { lang16: 'zh', onboard16: '1', persona16: 'yuanqi', journal16: await p.evaluate(() => localStorage.getItem('journal16')) });
  await desk.goto(`${BASE}/#diary`, { waitUntil: 'networkidle' });
  await desk.waitForSelector('#journal > .jr');
  await shot(desk, '07-desktop-diary');
} finally { await browser.close(); }
console.log(errors.length ? `PAGE ERRORS: ${errors.join(' | ')}` : 'shots done, no page errors');
