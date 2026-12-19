import os from 'node:os';
import { chromium } from 'playwright-core';
const [, , url, out, w = '1440', h = '900', full = '0', lang = 'zh', action = ''] = process.argv;
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || `${os.homedir()}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--renderer-process-limit=1', '--disable-gpu'] });
try {
  const p = await b.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 1 });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.addInitScript((l) => { localStorage.setItem('tour16', '1'); localStorage.setItem('lang16', l); }, lang);
  await p.goto(url, { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
  if (action) { await p.evaluate(action); await p.waitForTimeout(Number(process.env.WAIT || 1500)); }
  await p.screenshot({ path: out, fullPage: full === '1', animations: 'disabled' });
  const sw = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  console.log('scrollWidth', sw.join('/'), errs.length ? `ERRORS ${JSON.stringify(errs)}` : 'no errors');
} finally { await b.close(); }
