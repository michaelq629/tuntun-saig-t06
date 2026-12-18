// EN / 中文 toggle on every page: English mode leaves no Chinese on screen, switching keeps the analysed state,
// switching back restores Chinese, and the choice survives navigation within the session.
import { chromium } from 'playwright-core';
import { check, done, chromePath, shot } from './util.mjs';
const BASE = process.argv[2] || 'http://localhost:5751';
const b = await chromium.launch({ executablePath: chromePath() });
const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
// visible text (incl. tooltips stored in data-tip and option labels) that still has Chinese characters
const leftovers = (sel = 'body') => page.evaluate((sel) => {
  const out = new Set(); const cjk = /[㐀-鿿]/;
  const root = document.querySelector(sel);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const el = n.parentElement; if (!el || el.closest('script,style,[hidden],.lang-zh,[data-noi18n]')) continue;
    const st = getComputedStyle(el); if (st.display === 'none' || st.visibility === 'hidden') continue;
    if (cjk.test(n.data) && !el.closest('#tip')) out.add(n.data.match(/.{0,12}[\u3400-\u9fff]+.{0,8}/)[0]);
  }
  root.querySelectorAll('[data-tip]').forEach((e) => { const v = e.getAttribute('data-tip'); if (cjk.test(v) && !e.closest('[hidden],.lang-zh')) out.add('tip: ' + v.replace(/<[^>]+>/g, '').match(/.{0,30}[㐀-鿿].{0,20}/)[0]); });
  return [...out];
}, sel);

await page.goto(BASE + '/#notour'); await page.waitForFunction(() => window.__c01);
await page.click('#samples button:nth-child(1)'); await page.waitForFunction(() => !window.__c01.S.busy && window.__c01.S.frames[0]?.img);
const before = await page.textContent('#kCount');
await page.click('#btnLang');
check('EN button switches to English', (await page.textContent('#btnLang')) === '中文' && (await page.textContent('#btnJudge')).includes('Judge demo'));
check('analysed state kept (same count, picture still shown)', (await page.textContent('#kCount')) === before && await page.isVisible('#cv'));
let left = await leftovers('main'); check('#01 single image: no Chinese left in English', left.length === 0, left.join(' | '));
await page.click('#btnSeq'); await page.waitForFunction(() => !window.__c01.S.busy && window.__c01.S.frames.length === 12);
for (const tab of ['trend', 'zones', 'alerts', 'more']) await page.click(`[data-tab=${tab}]`);
await page.click('[data-tab=alerts]');
left = await leftovers('main'); check('#01 sequence + alerts: no Chinese left', left.length === 0, left.join(' | '));
left = await leftovers('header'); check('#01 header: no Chinese left', left.length === 0, left.join(' | '));
await shot(page, 'shots/01-english-mac.png');
await page.click('#btnJudge'); await page.click('#judge [data-j=go]'); await page.waitForSelector('#judge .jd-res > div:first-child', { timeout: 120000 });
left = await leftovers('#judge'); check('judge panel step 1 in English', left.length === 0, left.join(' | '));
await page.click('#judge [data-j=close]');
await page.click('#btnLang');
check('中文 button switches back to Chinese', (await page.textContent('#btnJudge')).includes('评审演示') && (await page.textContent('#kCount')) !== '');
await page.click('#btnLang');
for (const [path, name] of [['/gathering#notour', '#05'], ['/admin', 'admin'], ['/guide', 'guide']]) {
  await page.goto(BASE + path); await page.waitForTimeout(800);
  if (name === '#05') { await page.waitForFunction(() => window.__c05); await page.evaluate(() => window.__c05.runSeq('surge')); await page.click('[data-tab=alerts]'); }
  check(`${name}: English kept across pages`, (await page.textContent('#btnLang')) === '中文');
  left = await leftovers('body'); check(`${name}: no Chinese left`, left.length === 0, left.slice(0, 12).join(' | '));
}
check('no page errors', errors.length === 0, errors.join(' | '));
await b.close(); done();
