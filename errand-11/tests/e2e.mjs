import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , piece = 'home', lang = 'zh', size = '1440x900', BASE = 'http://localhost:5768'] = process.argv;
const [W, H] = size.split('x').map(Number);
const isPhone = W < 640;
const tag = `${piece}-${lang}-${size}`;
const shotDir = path.join(root, 'docs', 'e2e');
fs.mkdirSync(shotDir, { recursive: true });
const results = [];
const ok = (cond, label, detail = '') => { results.push({ pass: !!cond, label, detail }); console.log(`${cond ? 'PASS' : 'FAIL'} [${tag}] ${label}${detail ? ` — ${detail}` : ''}`); };
const T = (zh, en) => (lang === 'en' ? en : zh);

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || `${os.homedir()}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--renderer-process-limit=1', '--disable-gpu', '--disable-extensions'] });
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: isPhone, isMobile: isPhone, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_ABORTED/.test(m.text())) errors.push(m.text()); });
const shot = (name) => page.screenshot({ path: path.join(shotDir, `${tag}-${name}.png`), animations: 'disabled', timeout: 60000 });

async function layoutCheck(where) {
  const r = await page.evaluate(() => {
    const visible = (el) => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && b.width > 0 && b.height > 0; };
    const smallText = [...document.querySelectorAll('body *')].filter((el) => visible(el) && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(el).fontSize) < 12).map((el) => el.textContent.trim().slice(0, 20));
    const smallTargets = [...document.querySelectorAll('button, a.btn, a.pill, .chip, select, textarea, details.more > summary')].filter((el) => visible(el) && !el.closest('.terms') && el.getBoundingClientRect().height < 43.5).map((el) => `${el.tagName}.${el.className} "${el.textContent.trim().slice(0, 12)}" ${Math.round(el.getBoundingClientRect().height)}px`);
    return { scrollWidth: document.documentElement.scrollWidth, innerWidth, smallText: smallText.slice(0, 5), smallTargets: smallTargets.slice(0, 5) };
  });
  ok(r.scrollWidth <= r.innerWidth, `${where}: no horizontal scroll`, `${r.scrollWidth}/${r.innerWidth}`);
  ok(!r.smallText.length, `${where}: no text under 12px`, r.smallText.join(' | '));
  ok(!r.smallTargets.length, `${where}: tap targets at least 44px`, r.smallTargets.join(' | '));
}
async function click(selector, label) {
  try { await page.locator(selector).first().click({ timeout: 10000 }); ok(true, `click ${label || selector}`); return true; } catch (e) { ok(false, `click ${label || selector}`, [e.message.split('\n')[0], ...e.message.split('\n').filter((l) => /intercepts|not stable|not visible|outside/.test(l)).slice(-2)].join(' / ')); return false; }
}
async function linksReachable() {
  const hrefs = await page.$$eval('a[href]', (as) => [...new Set(as.map((a) => a.getAttribute('href')).filter((h) => h.startsWith('/') && !h.startsWith('//')))]);
  for (const h of hrefs) { const r = await page.request.get(BASE + h.split('#')[0]); ok(r.status() === 200, `link ${h}`, String(r.status())); }
}
async function closeSheet(label) {
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok(!(await page.$('.mask')), `${label} closes with Esc`);
}
const waitApp = (fn, arg, ms = 45000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);

try {
  await page.addInitScript(([l, keepTour]) => { localStorage.setItem('lang11', l); localStorage.removeItem('wid11'); if (!keepTour) localStorage.setItem('tour11', '1'); }, [lang, piece === 'home']);
  if (piece === 'home') {
    await page.goto(`${BASE}/`, { waitUntil: 'load' }); await page.waitForSelector('#sayBox', { timeout: 30000 });
    for (let i = 0; i < 5; i++) {
      await page.waitForSelector('.tour', { timeout: 15000 }); await page.waitForTimeout(400);
      const g = await page.evaluate(() => { const t = document.querySelector('.tour').getBoundingClientRect(); const r = document.querySelector('.tour-ring').getBoundingClientRect(); return { inView: t.left >= 0 && t.top >= 0 && t.right <= innerWidth + 1 && t.bottom <= innerHeight + 1, overlaps: !(t.bottom <= r.top + 6 || t.top >= r.bottom - 6 || t.right <= r.left + 6 || t.left >= r.right - 6) }; });
      ok(g.inView, `tour step ${i + 1} bubble inside the screen`); ok(!g.overlaps, `tour step ${i + 1} bubble does not cover the highlight`);
      if (i === 0) await shot('tour');
      await page.click('#tNext');
    }
    ok(!(await page.$('.tour')), 'tour closes after the last step');
    await layoutCheck('home');
    const before = await page.textContent('h1'); await click('#btnLang', 'language toggle'); const after = await page.textContent('h1');
    ok(before !== after, 'language toggle changes the heading', `${before} → ${after}`); await click('#btnLang', 'language toggle back');
    await click('#btnSend', 'send empty'); ok(await page.isVisible('.toast'), 'empty send shows a message');
    const samples = await page.$$('[data-sample]');
    for (let i = 0; i < samples.length; i++) { await page.locator(`[data-sample="${i}"]`).click(); const v = await page.inputValue('#sayBox'); ok(v.length > 5, `sample ${i} fills the box`); }
    await click('details.more > summary', 'More options');
    await click('#btnAutoplay', 'Play the whole errand');
    ok(await waitApp(() => window.__app.currentOrder()?.stage === 'rated', null, 90000), 'auto-play finishes one errand (rated)');
    await shot('done');
    await click('#btnAsk', 'Ask where is it'); await page.waitForTimeout(1200);
    for (const f of ['a2a', 'owner', 'x', 'all']) await click(`#busSeg [data-f="${f}"]`, `bus filter ${f}`);
    await click('#bus .msg[data-mid]', 'bus row'); ok(await page.isVisible('.sheet pre.json'), 'bus row opens the JSON'); await closeSheet('message sheet');
    await click('#chipConsent', 'consent chip'); ok(/\d+\/\d+/.test(await page.textContent('#nConsent')), 'consent chip shows n/n'); await closeSheet('consent sheet');
    await click('#chipLedger', 'ledger chip'); ok(await page.isVisible('.sheet table'), 'ledger sheet shows entries'); await page.click('.sheet .x'); ok(!(await page.$('.mask')), 'ledger sheet closes with ×');
    await click('#chipBus', 'bus chip');
    if (isPhone) for (const t of await page.$$eval('[data-tab]', (x) => x.map((b) => b.dataset.tab))) await click(`[data-tab="${t}"]`, `phone tab ${t}`);
    await click('#optAuto', 'auto-answer switch'); ok(await page.waitForSelector('.toast', { timeout: 5000 }).then(() => true, () => false), 'switch confirms with a message'); await click('#optAuto', 'auto-answer switch back');
    await page.fill('#sayBox', T('帮我去快递驿站拿个快递，送到3号楼门口，半小时内，给4积分', '帮我去快递驿站拿个快递，送到3号楼门口，半小时内，给4积分'));
    await click('#btnSend', 'send a parcel request'); ok(await waitApp(() => window.__app.activePrompt('c01')?.body.kind === 'post', null, 15000), 'post question appears on my phone');
    await click('[data-ans="c01"][data-opt="post"]', 'tap Post it'); ok(await waitApp(() => window.__app.currentOrder()?.stage === 'matching', null, 15000), 'errand is posted and matching');
    await layoutCheck('home after errands');
    await click('#btnReset', 'Start over'); ok(await waitApp(() => !window.__app.currentOrder(), null, 15000), 'start over clears the errand');
    await click(isPhone ? '#btnTour2' : '#btnTour', 'Show me how'); await page.waitForSelector('.tour'); await click('#tSkip', 'skip tour'); ok(!(await page.$('.tour')), 'tour skipped');
    await linksReachable();
  }
  if (piece === 'judge') {
    await page.goto(`${BASE}/`, { waitUntil: 'load' }); await page.waitForSelector('#sayBox', { timeout: 30000 });
    await click('#btnJudge', 'Judge demo'); ok(await page.isVisible('.steps'), 'judge panel opens');
    await layoutCheck('judge panel');
    await click('[data-j="run1"]', 'step 1: play one errand');
    ok(await waitApp(() => document.querySelector('#r-s1')?.textContent.length > 10, null, 60000), 'step 1 shows a measured result');
    ok(!(await page.textContent('#r-s1')).includes('✗'), 'step 1 passes', (await page.textContent('#r-s1')).slice(0, 120));
    for (const [k, id] of [['consent', 's2'], ['bad', 's3'], ['talk', 's4'], ['docs', 's5']]) {
      await click(`[data-j="${k}"]`, `judge ${k}`);
      ok(await waitApp((rid) => { const el = document.querySelector(`#r-${rid}`); return el && el.textContent.length > 10 && !el.querySelector('.spin'); }, id, 30000), `judge ${k} shows a result`);
      ok(!(await page.textContent(`#r-${id}`)).includes('✗'), `judge ${k} passes`, (await page.textContent(`#r-${id}`)).slice(0, 120));
    }
    await click('[data-j="ext"]', 'judge: plug in an outside Tuntun');
    ok(await waitApp(() => /tt:ext|ext[0-9a-f]{4}/.test(document.querySelector('#r-s3')?.textContent || ''), null, 20000), 'outside Tuntun registered from the browser');
    if (!isPhone) {
      await click('[data-j="sim"]', 'judge: run 50 random errands');
      ok(await waitApp(() => document.querySelector('#r-s1 table'), null, 150000), 'stress test table appears');
      ok(!(await page.textContent('#r-s1')).includes('✗'), 'stress test all green', (await page.textContent('#r-s1')).slice(0, 160));
    }
    await shot('judge');
    await closeSheet('judge panel');
  }
  if (piece === 'protocol') {
    await page.goto(`${BASE}/protocol`, { waitUntil: 'load' }); await page.waitForTimeout(1500);
    await layoutCheck('protocol');
    ok((await page.$$('#typeList > details')).length === 17, '17 message types listed');
    await click('#t-task_card > summary', 'open task_card'); ok(await page.isVisible('#t-task_card table'), 'task_card fields shown');
    await click('#valSample', 'load sample'); ok(await waitApp(() => /✓/.test(document.querySelector('#valOut').textContent), null, 8000), 'sample validates');
    await click('#valBreak', 'break sample'); ok(await waitApp(() => /✗/.test(document.querySelector('#valOut').textContent), null, 8000), 'broken sample is rejected with reasons');
    await click('#valBtn', 'validate button');
    ok((await page.$$('#exList > details')).length > 50, 'worked example listed');
    await linksReachable();
    await shot('top');
  }
  if (piece === 'admin') {
    await page.goto(`${BASE}/admin`, { waitUntil: 'load' }); await page.waitForTimeout(1500);
    await layoutCheck('admin');
    ok((await page.$$('#tiles .tile')).length === 8, '8 headline tiles');
    for (const v of ['done', 'open', 'cancelled', '']) { await page.selectOption('#fStage', v); ok(true, `stage filter ${v || 'all'}`); }
    await page.selectOption('#fBld', 'd3'); ok((await page.$$('#people tbody tr')).length >= 2, 'dorm filter narrows the list'); await page.selectOption('#fBld', '');
    await page.selectOption('#fPer', 'gaoleng'); await page.selectOption('#fPer', '');
    await click('#people tr[data-p]', 'classmate row'); ok(await page.isVisible('.sheet dl'), 'classmate details open'); await closeSheet('classmate sheet');
    for (const id of ['csvOrders', 'csvPeople']) { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), page.click(`#${id}`)]); ok(!!dl, `${id} downloads a CSV`); }
    if (!isPhone) { await page.selectOption('#simN', '20'); await click('#btnSim', 'run stress test'); ok(await waitApp(() => document.querySelector('#simOut table'), null, 120000), 'stress test result table'); }
    await linksReachable();
    await shot('top');
  }
  if (piece === 'guide') {
    await page.goto(`${BASE}/guide`, { waitUntil: 'load' }); await page.waitForTimeout(1500);
    await layoutCheck('guide');
    ok((await page.$$('#rubric tbody tr')).length >= 5, 'rubric table filled from the test report');
    const shots = await page.$$('#shots [data-zoom]'); ok(shots.length === 5, '5 key screenshots');
    for (let i = 0; i < shots.length; i++) { await page.locator('#shots [data-zoom]').nth(i).click(); ok(await page.isVisible('.lightbox img'), `screenshot ${i + 1} enlarges`); await page.keyboard.press('Escape'); }
    const broken = await page.$$eval('img', (imgs) => imgs.filter((i) => i.complete && i.naturalWidth === 0).length); ok(broken === 0, 'no broken images');
    await linksReachable();
    await shot('top');
  }
  ok(errors.length === 0, 'no console errors', errors.slice(0, 3).join(' | '));
} catch (e) {
  ok(false, 'piece crashed', e.message.split('\n')[0]);
} finally {
  await browser.close();
}
const out = path.join(shotDir, 'results.json');
const all = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {};
all[tag] = { at: new Date().toISOString(), pass: results.filter((r) => r.pass).length, total: results.length, failures: results.filter((r) => !r.pass) };
fs.writeFileSync(out, JSON.stringify(all, null, 2));
console.log(`${tag}: ${all[tag].pass}/${all[tag].total}`);
process.exitCode = all[tag].pass === all[tag].total ? 0 : 1;
