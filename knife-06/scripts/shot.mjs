// 截图检查（开发用）：node scripts/shot.mjs <url> <out.png> [width] [height] [action]
import os from 'node:os';
import { chromium } from 'playwright-core';
const [url, out, W = 1512, H = 982, action = ''] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || `${os.homedir()}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`, headless: true, args: ['--renderer-process-limit=1'] });
const p = await b.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1 });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await p.goto(url, { waitUntil: 'networkidle' });
if (action) await p.evaluate(action);
await p.waitForTimeout(Number(process.env.WAIT || 4000));
await p.screenshot({ path: out, fullPage: !!process.env.FULL });
console.log('errors:', errs.length ? errs : 'none');
await b.close();
