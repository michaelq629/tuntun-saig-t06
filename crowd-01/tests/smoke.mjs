import { chromium } from 'playwright-core';
const URL = process.argv[2] || 'http://localhost:5751';
const CH = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`;
const b = await chromium.launch({ executablePath: CH, headless: true });
for (const [w, h, tag] of [[1512, 982, 'mbp14'], [1440, 900, 'mac'], [390, 844, 'phone']]) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto(URL + '/#notour'); await p.waitForTimeout(500);
  await p.click('#samples button:nth-child(4)');
  await p.waitForFunction(() => document.querySelector('#kCount').textContent !== '—', null, { timeout: 30000 });
  await p.screenshot({ path: `shots/_${tag}.png`, fullPage: tag === 'phone' });
  console.log(tag, await p.textContent('#kCount'), await p.textContent('#kCountX'), await p.textContent('#kTime'), errs);
  await p.close();
}
await b.close();
