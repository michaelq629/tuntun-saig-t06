import os from 'node:os';
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const [, , BASE = 'http://localhost:5762', size = '390x844', lang = 'zh', outDir = 'shots/smoke'] = process.argv;
const [W, H] = size.split('x').map(Number);
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || `${os.homedir()}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--renderer-process-limit=1', '--disable-gpu'] });
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: W < 500 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
  await page.addInitScript((l) => { if (sessionStorage.getItem('smoke')) return; sessionStorage.setItem('smoke', '1'); localStorage.clear(); localStorage.setItem('lang16', l); localStorage.setItem('onboard16', '1'); }, lang);
  await page.goto(`${BASE}/#chat`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#chat .msg.them .bub', { timeout: 15000 });
  const tabSel = (t) => (W > 760 ? `.tabs-top [data-tab="${t}"]` : `.tabbar [data-tab="${t}"]`);
  for (const t of ['chat', 'diary', 'me']) {
    await page.click(tabSel(t)); await page.waitForTimeout(600);
    const hs = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    console.log(`${t}: no-hscroll=${hs}`);
    await page.screenshot({ path: `${outDir}/${t}-${lang}-${size}.png`, fullPage: false });
  }
} finally { await browser.close(); }
console.log(errors.length ? `PAGE ERRORS: ${errors.join(' | ')}` : 'no page errors');
process.exit(errors.length ? 1 : 0);
