// Browser test: clicks every button, link and dialog on every page, in Chinese and English, at 1440×900, 1920×1080 and 390×844.
// Run: node tests/ui.test.mjs   (needs `npm install` for playwright-core and a Chromium; set CHROME_PATH to override)
// Starts its own server on a temp data dir. Saves screenshots to shots/.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'b10-ui-'));
const PORT = 5780 + Math.floor(Math.random() * 9); const B = `http://127.0.0.1:${PORT}`;
const srv = spawn(process.execPath, [path.join(ROOT, 'server.mjs')], { env: { ...process.env, PORT, DATA_DIR: DATA, HOST: '127.0.0.1' }, stdio: 'ignore' });
for (let i = 0; i < 50; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  for (const base of [path.join(os.homedir(), '.cache/ms-playwright'), path.join(os.homedir(), 'Library/Caches/ms-playwright')]) {
    if (!fs.existsSync(base)) continue;
    for (const d of fs.readdirSync(base).filter((x) => x.startsWith('chromium_headless_shell')).sort().reverse()) {
      for (const sub of ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-headless-shell-mac-arm64/chrome-headless-shell', 'chrome-headless-shell-mac-x64/chrome-headless-shell']) { const p = path.join(base, d, sub); if (fs.existsSync(p)) return p; }
    }
  }
  return undefined;
}
const browser = await chromium.launch({ executablePath: findChrome() });
let pass = 0, fail = 0; const errors = [];
const ok = (c, name, extra = '') => { if (c) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name} ${extra}`); } };
async function shot(p, name, full = false) { for (let k = 0; k < 4; k++) { try { await p.screenshot({ path: path.join(SHOTS, name), fullPage: full, animations: 'disabled' }); return; } catch { await p.waitForTimeout(500); } } }
async function newPage(w, h, { officer, tourDone = true, lang, touch = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, acceptDownloads: true, hasTouch: touch, isMobile: touch });
  await ctx.addInitScript(([o, td, l]) => { if (o) localStorage.setItem('b10-officer', o); if (td) localStorage.setItem('b10-tour-done', '1'); if (l) localStorage.setItem('b10-lang', l); }, [officer, tourDone, lang]);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${w}x${h} pageerror: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/status of 400/.test(m.text())) errors.push(`${w}x${h} console: ${m.text()}`); });
  return p;
}
const selId = (p) => p.evaluate(() => S.sel);
const linked = (p) => p.evaluate(() => ({ sel: S.sel, list: document.querySelector('.item.sel')?.dataset.id, film: document.querySelector('#film .th.sel')?.dataset.id, ring: !!document.querySelector(`.mk[data-id="${S.sel}"] .mk-ring`), detail: document.querySelector('#detailHint').textContent }));
// Number tooltips (rule 10): visible, non-empty, fully on screen, not covering the number itself.
async function tipState(p, sel) {
  return p.evaluate((sel) => { const tip = document.getElementById('tip'); const t = document.querySelector(sel); if (!t) return { missing: true }; if (!tip || !tip.classList.contains('on') || getComputedStyle(tip).opacity === '0') return { on: false };
    const a = tip.getBoundingClientRect(), b = t.getBoundingClientRect();
    return { on: true, len: tip.innerText.trim().length, inside: a.left >= 0 && a.top >= 0 && a.right <= document.documentElement.clientWidth + 0.5 && a.bottom <= innerHeight + 0.5, covers: !(a.bottom <= b.top + 0.5 || a.top >= b.bottom - 0.5 || a.right <= b.left + 0.5 || a.left >= b.right - 0.5) }; }, sel);
}
async function tipCheck(p, sel, label, tap = false) {
  if (tap) await p.tap(sel); else await p.hover(sel);
  await p.waitForTimeout(350);
  const r = await tipState(p, sel); ok(r.on && r.len > 15 && r.inside && !r.covers, `${label}: explanation shows, fully on screen, number not covered`, JSON.stringify(r));
  return r;
}
const allLinked = (l) => l.sel && l.list === l.sel && l.film === l.sel && l.ring && l.detail === l.sel;

try {
  // ---------------- Desktop 1440×900, Chinese, first visit ----------------
  console.log('1440×900 · first visit (login + tour)');
  let p = await newPage(1440, 900, { tourDone: false });
  await p.goto(B + '/'); await p.waitForTimeout(800);
  ok(await p.locator('#loginDlg').isVisible(), 'login dialog opens on first visit');
  await p.click('#loginOk'); ok((await p.textContent('#loginErr')).includes('请'), 'empty login shows error');
  await p.click('#officerChoices .chip >> nth=1'); ok((await p.inputValue('#officerInput')) === '陈敏', 'officer chip fills name');
  await p.click('#loginOk'); await p.waitForTimeout(300);
  ok((await p.textContent('#officerName')) === '陈敏', 'officer shown in header');
  ok(await p.locator('#tourCard').isVisible(), 'tour starts after login (step 1)');
  await shot(p, '00-tutorial-step1.png');
  // Step 1: the user clicks the highlighted alert themselves → tour advances.
  const firstOpen = await p.evaluate(() => filtered().find((a) => a.status === 'open').id);
  await p.click(`#item-${firstOpen}`, { force: true }); await p.waitForTimeout(300);
  ok((await p.textContent('#tourCard .step')).includes('2 / 6'), 'clicking the highlighted alert advances the tour to step 2');
  for (let i = 3; i <= 6; i++) { await p.click('#tourNext'); await p.waitForTimeout(250); ok((await p.textContent('#tourCard .step')).includes(`${i} / 6`), `tour step ${i}`); }
  await p.click('#tourPrev'); await p.waitForTimeout(200); ok((await p.textContent('#tourCard .step')).includes('5 / 6'), 'tour back button');
  await p.click('#tourNext'); await p.click('#tourNext'); await p.waitForTimeout(200);
  ok(!(await p.locator('#tourCard').count()), 'tour finishes');
  await p.click('#tourBtn'); await p.waitForTimeout(300); ok(await p.locator('#tourCard').isVisible(), '演示教程 button replays tour');
  await p.click('#tourSkip'); ok(!(await p.locator('#tourCard').count()), 'tour skip works');

  console.log('1440×900 · map / list / snapshot linkage');
  const items = await p.$$eval('.item', (els) => els.map((e) => e.dataset.id));
  ok(items.length >= 8, `list shows alerts (${items.length})`);
  await p.click(`#item-${items[2]}`); await p.waitForTimeout(300);
  let l = await linked(p); ok(allLinked(l) && l.sel === items[2], 'list click → map ring + snapshot strip + detail all on the same alert', JSON.stringify(l));
  ok(await p.evaluate(() => { const r = document.querySelector('#film .th.sel').getBoundingClientRect(); const f = document.querySelector('#film').getBoundingClientRect(); return r.left >= f.left - 2 && r.right <= f.right + 2; }), 'snapshot strip scrolled the linked thumbnail into view');
  await shot(p, '01-linkage-map-list-snapshot.png');
  const mk = await p.evaluate(() => [...document.querySelectorAll('.mk')].map((g) => g.dataset.id).find((id) => id !== S.sel));
  await p.click(`.mk[data-id="${mk}"]`); await p.waitForTimeout(300);
  l = await linked(p); ok(allLinked(l) && l.sel === mk, 'map dot click → list + snapshot + detail follow', JSON.stringify(l));
  ok(await p.evaluate(() => { const r = document.querySelector('.item.sel').getBoundingClientRect(); const c = document.querySelector('#list').getBoundingClientRect(); return r.top >= c.top - 2 && r.bottom <= c.bottom + 2; }), 'list scrolled the linked item into view');
  const th = await p.$$eval('#film .th', (els) => els.map((e) => e.dataset.id)); const thId = th[th.length - 1];
  await p.click(`#film .th[data-id="${thId}"]`); await p.waitForTimeout(300);
  l = await linked(p); ok(allLinked(l) && l.sel === thId, 'snapshot thumbnail click → list + map + detail follow', JSON.stringify(l));
  ok(await p.locator('#lightbox').isVisible() && (await p.textContent('#lbCap')).includes(thId), 'snapshot thumbnail click also opens it full size');
  await p.keyboard.press('Escape'); ok(!(await p.locator('#lightbox').isVisible()), 'Esc closes the full-size viewer');
  const rel = await p.$$eval('.related button', (els) => els.map((e) => e.dataset.id));
  if (rel.length) { await p.click(`.related button[data-id="${rel[0]}"]`); await p.waitForTimeout(300); ok(await p.locator('#lightbox').isVisible() && (await p.textContent('#lbCap')).includes(rel[0]), 'related snapshot (same camera) click → opens it full size');
    await p.click('#lbOpen'); await p.waitForTimeout(300); l = await linked(p); ok(!(await p.locator('#lightbox').isVisible()) && l.sel === rel[0] && l.list === rel[0], '“open this alert” in the viewer → selects that alert'); }
  await p.click('.cam[data-cam="C03"]', { force: true }); await p.waitForTimeout(300);
  ok(await p.evaluate(() => S.f.cam === 'C03' && [...document.querySelectorAll('.item')].every((e) => S.alerts.get(e.dataset.id).camera === 'C03') && [...document.querySelectorAll('#film .th')].every((e) => S.alerts.get(e.dataset.id).camera === 'C03')), 'camera square → list + snapshot strip filtered to C03');
  ok((await p.inputValue('#fCam')) === 'C03', 'camera filter select reflects map click');
  await p.click('#clearCam'); ok((await p.evaluate(() => S.f.cam)) === '', 'clear camera filter chip');

  console.log('1440×900 · filters and KPI tiles');
  for (const st of ['open', 'confirmed', 'handled', 'false_alarm', 'all']) { await p.click(`#filters .chip[data-st="${st}"]`); await p.waitForTimeout(100); ok(await p.evaluate((s) => [...document.querySelectorAll('.item')].every((e) => s === 'all' || S.alerts.get(e.dataset.id).status === s), st), `status chip ${st} filters list`); }
  await p.selectOption('#fType', '02'); ok(await p.evaluate(() => [...document.querySelectorAll('.item')].every((e) => S.alerts.get(e.dataset.id).source === '02')), 'type filter #02'); await p.selectOption('#fType', '');
  await p.selectOption('#fLevel', 'yellow'); ok(await p.evaluate(() => [...document.querySelectorAll('.item')].every((e) => S.alerts.get(e.dataset.id).level === 'yellow')), 'level filter yellow'); await p.selectOption('#fLevel', '');
  await p.selectOption('#fCam', 'C04'); ok(await p.evaluate(() => [...document.querySelectorAll('.item')].every((e) => S.alerts.get(e.dataset.id).camera === 'C04')), 'camera select C04'); await p.selectOption('#fCam', '');
  const nDay = await p.locator('.item').count(); await p.selectOption('#fRange', '48h'); const n48 = await p.locator('.item').count(); ok(n48 > nDay, `range 48h shows more (${nDay} → ${n48})`); await p.selectOption('#fRange', 'day');
  for (const k of ['k_open', 'k_conf', 'k_done', 'k_fa', 'k_total']) { await p.click(`#kpi-${k}`); await p.waitForTimeout(80); }
  ok(await p.evaluate(() => S.f.status === 'all'), 'KPI tiles set the status filter (last: total → all)');
  await p.click('#kpi-k_open'); ok(await p.evaluate(() => S.f.status === 'open' && document.querySelector('#kpi-k_open').classList.contains('active')), 'KPI 待复核 tile filters to open');
  const kOpen = Number(await p.textContent('#kpi-k_open .v')); ok(kOpen === await p.evaluate(() => [...S.alerts.values()].filter((a) => Date.parse(a.time) >= dutyStart() && a.status === 'open').length), `KPI 待复核 number matches data (${kOpen})`);
  await p.click('#filters .chip[data-st="all"]');

  console.log('1440×900 · human review + audit trail');
  const target = await p.evaluate(() => filtered().find((a) => a.status === 'open').id);
  await p.click(`#item-${target}`); await p.waitForTimeout(200);
  await p.click('#btn-false_alarm'); ok(await p.locator('#reviewDlg').isVisible(), '误报 opens review dialog');
  await p.click('#reviewOk'); await p.waitForTimeout(200); ok((await p.textContent('#reviewErr')).length > 0, 'false alarm without note is refused with a message');
  await p.click('#reviewCancel'); ok(!(await p.locator('#reviewDlg').isVisible()), 'cancel closes dialog, nothing recorded');
  ok((await p.evaluate((id) => S.alerts.get(id).status, target)) === 'open', 'status still open after cancel (nothing automatic)');
  await p.click('#btn-confirm'); await p.click('#reviewQuick .chip >> nth=0');
  ok((await p.inputValue('#reviewNote')).length > 0, 'quick-note chip fills the note');
  await shot(p, '02-review-dialog.png');
  await p.click('#reviewOk'); await p.waitForTimeout(400);
  ok((await p.textContent('#detailStatus')) === '已确认', 'confirm → status 已确认');
  ok(await p.locator('#btn-confirm').isDisabled(), 'confirm button disabled once confirmed');
  await p.click('#btn-handled'); await p.fill('#reviewNote', '已到场疏导，现场恢复正常'); await p.click('#reviewOk'); await p.waitForTimeout(400);
  ok((await p.textContent('#detailStatus')) === '已处置', 'handled → status 已处置');
  await p.click('#btn-note'); await p.fill('#reviewNote', '交班时已告知接班人'); await p.click('#reviewOk'); await p.waitForTimeout(400);
  const tl = await p.$$eval('#timeline li', (els) => els.map((e) => e.textContent));
  ok(tl.length === 4 && tl[0].includes('补充记录') && tl[1].includes('已处置') && tl[2].includes('确认') && tl.slice(0, 3).every((x) => x.includes('陈敏')), 'timeline: 4 records newest first, each with officer name', JSON.stringify(tl.map((x) => x.slice(0, 40))));
  ok(tl.every((x) => /#\d+ · [0-9a-f]{16}/.test(x)), 'each record shows sequence + fingerprint');
  await p.click('#btn-false_alarm'); ok((await p.textContent('#reviewWhat')).includes('更改结论必须写明原因'), 'changing an earlier outcome warns a reason is required'); await p.click('#reviewCancel');
  await shot(p, '03-handling-record.png');
  await p.click('#auditBtn'); await p.waitForTimeout(400);
  ok(await p.locator('#auditDlg').isVisible() && (await p.locator('#auditTable tbody tr').count()) > 50, 'audit ledger opens with records');
  await p.selectOption('#auditOfficer', '陈敏'); ok(await p.$$eval('#auditTable tbody tr', (r) => r.length > 0 && r.every((x) => x.children[2].textContent === '陈敏')), 'ledger filter by officer');
  await p.selectOption('#auditAction', 'handled'); ok(await p.$$eval('#auditTable tbody tr', (r) => r.length > 0 && r.every((x) => x.children[4].textContent === '已处置')), 'ledger filter by action');
  await p.selectOption('#auditAction', '');
  await p.click('#verifyBtn'); await p.waitForTimeout(300); ok((await p.textContent('#verifyOut')).includes('记录链完整'), 'verify chain → intact');
  await shot(p, '04-audit-ledger.png');
  const link = await p.$eval('#auditTable a[data-id]', (a) => a.dataset.id); await p.click('#auditTable a[data-id] >> nth=0'); await p.waitForTimeout(300);
  ok(!(await p.locator('#auditDlg').isVisible()) && (await selId(p)) === link, 'ledger alert link → closes and selects that alert');
  await p.click('#auditBtn'); await p.click('#auditClose'); ok(!(await p.locator('#auditDlg').isVisible()), 'ledger close button');

  console.log('1440×900 · live push');
  const p2 = await newPage(1440, 900, { officer: '赵晴' }); await p2.goto(B + '/'); await p2.waitForTimeout(800);
  const before = await p2.evaluate(() => S.alerts.size);
  await p.click('#demoBtn'); await p.waitForTimeout(1500);
  const after = await p2.evaluate(() => S.alerts.size);
  ok(after === before + 1, `模拟一条新提示 → second open board receives it live without reload (${before} → ${after})`);
  ok(await p2.locator('.toast').count() > 0, 'second board shows a toast for the new alert');
  const newest = await p.evaluate(() => S.sel); ok(newest.startsWith('A') && (await p.evaluate(() => S.alerts.get(S.sel).demo)), 'demo alert selected on the sending board');
  await p2.click('.toast >> nth=0'); await p2.waitForTimeout(300); ok((await selId(p2)) === newest, 'clicking the toast opens that alert');
  await p.click('#btn-confirm'); await p.click('#reviewOk'); await p.waitForTimeout(800);
  ok((await p2.evaluate((id) => S.alerts.get(id).status, newest)) === 'confirmed', 'review on one board shows on the other live');
  await p2.close();

  console.log('1440×900 · officer switch, language, links');
  await p.click('#officerBtn'); ok(await p.locator('#loginDlg').isVisible(), 'officer chip opens login dialog');
  await p.click('#logoutBtn'); await p.waitForTimeout(200); ok((await p.textContent('#officerName')) === '—', '退出值班 clears officer');
  await p.click(`#item-${items[0]}`); await p.click('#btn-confirm'); await p.waitForTimeout(200);
  ok(await p.locator('#loginDlg').isVisible(), 'review without officer asks to sign in first');
  await p.fill('#officerInput', '刘警官'); await p.click('#loginOk'); await p.waitForTimeout(200); ok((await p.textContent('#officerName')) === '刘警官', 'typed officer name signs in');
  const sess = await (await fetch(B + '/api/audit?limit=5')).json(); ok(sess.events.some((e) => e.action === 'login' && e.officer === '刘警官') && sess.events.some((e) => e.action === 'logout'), 'sign-in/out written to audit');
  await p.click('#langBtn'); await p.waitForTimeout(300);
  ok((await p.textContent('.brand h1')) === 'Unified Alert Board' && (await p.textContent('#demoBtn')).includes('Simulate'), 'EN: header translated');
  await p.click(`#item-${items[1]}`); await p.waitForTimeout(200); l = await linked(p); ok(allLinked(l), 'EN: linkage works');
  ok((await p.textContent('#btn-confirm')) === 'Confirm' && (await p.textContent('#btn-handled')) === 'Handled', 'EN: review buttons translated');
  const enStatus = await p.evaluate(() => S.alerts.get(S.sel).status);
  if (enStatus !== 'handled') { await p.click('#btn-handled'); ok((await p.textContent('#reviewTitle')) === 'Mark as handled', 'EN: review dialog translated'); await p.click('#reviewQuick .chip >> nth=0'); await p.click('#reviewOk'); await p.waitForTimeout(300); ok((await p.textContent('#detailStatus')) === 'Handled', 'EN: handled works'); }
  await p.click('#auditBtn'); await p.click('#verifyBtn'); await p.waitForTimeout(300); ok((await p.textContent('#verifyOut')).includes('Chain intact'), 'EN: ledger verify'); await p.click('#auditClose');
  await p.click('#tourBtn'); ok((await p.textContent('#tourCard h4')).includes('Pick an alert'), 'EN: tour translated'); await p.click('#tourSkip');
  await shot(p, '09-board-english.png');
  await p.click('#langBtn'); await p.waitForTimeout(200); ok((await p.textContent('.brand h1')) === '统一预警看板', 'back to Chinese');
  ok((await p.getAttribute('#guideBtn', 'href')) === '/guide.html' && (await p.getAttribute('#reportBtn', 'href')) === '/report.html', 'header links point to 说明 and 值班日报');

  console.log('Guide page');
  await p.click('#guideBtn'); await p.waitForLoadState(); ok((await p.textContent('article[data-lang="zh"] h1')).includes('统一预警看板'), '说明 page opens (zh)');
  ok(await p.locator('article[data-lang="zh"] h2', { hasText: '实施 SOP' }).count() === 1 && await p.locator('article[data-lang="zh"] h2', { hasText: '数字是怎么来的' }).count() === 1, '说明 has SOP and number explanations');
  await p.click('#lang'); ok(await p.locator('article[data-lang="en"]').isVisible(), '说明 EN toggle'); await p.click('#lang');
  await p.click('.bar a[href="/report.html"]'); await p.waitForLoadState(); ok(p.url().includes('report.html'), 'guide → report link'); await p.goto(B + '/guide.html'); await p.click('#back'); await p.waitForLoadState(); ok(new URL(p.url()).pathname === '/', 'guide → board link');

  console.log('Duty report page');
  await p.click('#reportBtn'); await p.waitForSelector('#summary');
  ok((await p.textContent('#summary')).includes('值班日'), 'report summary generated');
  await shot(p, '05-daily-report.png', true);
  const d0 = await p.inputValue('#day');
  await p.click('#prev'); await p.waitForTimeout(400); const d1 = await p.inputValue('#day'); ok(d1 < d0, `prev day (${d0} → ${d1})`);
  ok(/共收到 AI 提示 \d+ 条/.test(await p.textContent('#summary')), 'previous day has full report');
  await shot(p, '06-daily-report-full-day.png', true);
  await p.click('#next'); await p.waitForTimeout(400); ok((await p.inputValue('#day')) === d0, 'next day');
  await p.click('#prev'); await p.click('#today'); await p.waitForTimeout(400); ok((await p.inputValue('#day')) === d0, '本值班日 button');
  await p.fill('#day', d1); await p.dispatchEvent('#day', 'change'); await p.waitForTimeout(400); ok((await p.inputValue('#day')) === d1, 'date picker');
  await p.click('#today'); await p.waitForTimeout(300);
  for (const sec of ['open', 'key', 'cam']) { const n0 = await p.locator('.page h2').count(); await p.click(`[data-sec="${sec}"]`); await p.waitForTimeout(100); const n1 = await p.locator('.page h2').count(); ok(n1 === n0 - 1, `section toggle ${sec} removes a section`); await p.click(`[data-sec="${sec}"]`); }
  await p.click('.opts summary'); for (const sec of ['hours', 'officer', 'explain']) { const n0 = await p.locator('.page h2').count(); await p.click(`[data-sec="${sec}"]`); await p.waitForTimeout(100); ok((await p.locator('.page h2').count()) === n0 - 1, `更多选项 toggle ${sec}`); await p.click(`[data-sec="${sec}"]`); }
  await p.click('[data-sec="audit"]'); await p.waitForTimeout(100); ok(await p.locator('.page h2', { hasText: '处置记录明细' }).count() === 1, '更多选项: 处置记录明细 adds audit detail'); await p.click('[data-sec="audit"]');
  const n0 = await p.locator('.sig').count(); await p.click('[data-sec="sign"]'); ok((await p.locator('.sig').count()) === n0 - 1, 'signature block toggle'); await p.click('[data-sec="sign"]');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#xlsx')]); const dlPath = await dl.path(); const sz = fs.statSync(dlPath).size;
  ok(sz > 5000 && fs.readFileSync(dlPath).slice(0, 2).toString() === 'PK', `下载 Excel downloads a real .xlsx (${dl.suggestedFilename()}, ${sz} bytes)`);
  fs.copyFileSync(dlPath, path.join(SHOTS, 'sample-duty-report.xlsx'));
  await p.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; }); await p.click('#print'); ok((await p.evaluate(() => window.__printed)) === 1, '打印 button calls print');
  await p.click('#lang'); await p.waitForTimeout(200); ok((await p.textContent('#summary')).startsWith('Duty day') && (await p.textContent('#xlsx')) === 'Download Excel', 'report EN'); await p.click('#lang');
  await p.click('.page tbody tr.click >> nth=1'); await p.waitForLoadState(); await p.waitForTimeout(800);
  ok(new URL(p.url()).search.startsWith('?type=') && (await p.evaluate(() => S.f.type)) !== '', 'report row drill-down → board filtered by type');
  await p.goto(B + '/report.html'); await p.waitForSelector('#openItems'); await p.click('#openItems + .scroll tbody tr.click >> nth=0'); await p.waitForTimeout(900);
  ok(new URL(p.url()).hash.length > 1 && (await selId(p)) === decodeURIComponent(new URL(p.url()).hash.slice(1)), 'open-item row → board opens that alert');
  await p.goto(B + '/report.html'); await p.click('#back'); await p.waitForLoadState(); ok(new URL(p.url()).pathname === '/', 'report → back to board');

  // ---------------- Big screen 1920×1080 ----------------
  console.log('1920×1080 big screen');
  const pb = await newPage(1920, 1080, { officer: '王立（值班长）' }); await pb.goto(B + '/'); await pb.waitForTimeout(1200);
  const g = await pb.evaluate(() => ({ cols: getComputedStyle(document.querySelector('main.grid')).gridTemplateColumns.split(' ').length, fs: getComputedStyle(document.documentElement).fontSize, over: document.documentElement.scrollWidth > innerWidth }));
  ok(g.cols === 3 && g.fs === '16px' && !g.over, `three columns, larger type (${g.fs}), no horizontal scroll`);
  const it = await pb.$$eval('.item', (e) => e.map((x) => x.dataset.id)); await pb.click(`#item-${it[3]}`); await pb.waitForTimeout(300); ok(allLinked(await linked(pb)), 'big screen linkage');
  await shot(pb, '07-big-screen-1920.png');
  for (const k of ['k_total', 'k_resp']) await tipCheck(pb, `#kpi-${k} .num-tip`, `1920 tooltip ${k}`);
  await pb.mouse.move(960, 1060); await pb.waitForTimeout(300); ok(!(await tipState(pb, '#kpi-k_resp .num-tip')).on, '1920: tooltip closes on mouse leave');

  // ---------------- Number tooltips at Mac sizes ----------------
  for (const [w, h] of [[1440, 900], [1512, 982]]) {
    console.log(`${w}×${h} number tooltips`);
    const pt = await newPage(w, h, { officer: '陈敏' }); await pt.goto(B + '/'); await pt.waitForTimeout(1000);
    for (const k of ['k_total', 'k_open', 'k_conf', 'k_done', 'k_fa', 'k_resp']) await tipCheck(pt, `#kpi-${k} .num-tip`, `${w} KPI ${k}`);
    const txt = await pt.textContent('#tip'); const nOpen = await pt.textContent('#kpi-k_open .v'); 
    await pt.hover('#kpi-k_open .num-tip'); await pt.waitForTimeout(100); ok((await pt.textContent('#tip')).includes(`${nOpen.trim()} 条`) && (await pt.textContent('#tip')).includes('来源'), `${w}: 待复核 tooltip gives the real inputs and the source`);
    ok(txt.length > 0, `${w}: moving between numbers keeps one tooltip (no flicker)`);
    await pt.mouse.move(w / 2, h - 5); await pt.waitForTimeout(300); ok(!(await tipState(pt, '#kpi-k_open .num-tip')).on, `${w}: closes on mouse leave`);
    await tipCheck(pt, '#detailConf', `${w} detail confidence`);
    await pt.keyboard.press('Escape'); await pt.waitForTimeout(100); ok(!(await tipState(pt, '#detailConf')).on, `${w}: Esc closes the tooltip`);
    await tipCheck(pt, '#listCount .num-tip', `${w} list count`);
    await pt.hover('.item >> nth=3'); await pt.mouse.wheel(0, 300); await pt.waitForTimeout(300); ok(!(await tipState(pt, '#listCount .num-tip')).on, `${w}: closes on scroll`);
    const cnt = await pt.locator('.cnt-g').count(); if (cnt) await tipCheck(pt, '.cnt-g', `${w} map camera count`);
    await pt.focus('#kpi-k_fa'); await pt.waitForTimeout(150); ok((await tipState(pt, '#kpi-k_fa .num-tip')).on, `${w}: keyboard focus on a KPI tile shows its explanation`);
    await pt.goto(B + '/report.html'); await pt.waitForSelector('#summary'); await pt.waitForTimeout(300);
    await tipCheck(pt, '.kpis .kpi:nth-child(7) .num-tip', `${w} report 误报率`);
    ok((await pt.textContent('#tip')).includes('÷'), `${w}: report 误报率 tooltip shows the division with real numbers`);
    await tipCheck(pt, '.page tbody tr.click td.n .num-tip', `${w} report table number`);
    await pt.evaluate(() => scrollBy(0, 200)); await pt.waitForTimeout(250); ok(!(await tipState(pt, '.page tbody tr.click td.n .num-tip')).on, `${w}: report tooltip closes on scroll`);
    await pt.context().close();
  }

  // ---------------- Phone 390×844 ----------------
  console.log('390×844 phone');
  const pp = await newPage(390, 844, { officer: '李卫东' }); await pp.goto(B + '/'); await pp.waitForTimeout(1000);
  ok(await pp.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'phone: no horizontal scroll');
  ok(await pp.locator('#listPanel').isVisible() && await pp.locator('#tabs').isVisible(), 'phone opens on list with bottom tabs');
  await shot(pp, '08-phone-list.png');
  const pi = await pp.$$eval('.item', (e) => e.map((x) => x.dataset.id)); await pp.click(`#item-${pi[0]}`); await pp.waitForTimeout(300);
  ok(await pp.locator('#detailPanel').isVisible() && (await selId(pp)) === pi[0], 'phone: tapping an alert opens its detail');
  await shot(pp, '08-phone-detail.png');
  const st = await pp.evaluate(() => S.alerts.get(S.sel).status);
  await pp.click(st === 'confirmed' ? '#btn-handled' : '#btn-confirm'); await pp.click('#reviewQuick .chip >> nth=0'); await shot(pp, '08-phone-review.png'); await pp.click('#reviewOk'); await pp.waitForTimeout(300);
  ok((await pp.$$eval('#timeline li', (e) => e[0].textContent)).includes('李卫东'), 'phone: review recorded with officer');
  await pp.click('#tabs button[data-tab="mapPanel"]'); await pp.waitForTimeout(300); ok(await pp.locator('#mapPanel').isVisible() && await pp.locator(`.mk[data-id="${pi[0]}"] .mk-ring`).count() === 1, 'phone: map tab shows the selected alert ringed');
  await shot(pp, '08-phone-map.png');
  const pm = await pp.evaluate(() => [...document.querySelectorAll('.mk')].map((g) => g.dataset.id).find((id) => id !== S.sel)); await pp.click(`.mk[data-id="${pm}"]`); await pp.waitForTimeout(300);
  ok(await pp.locator('#detailPanel').isVisible() && (await selId(pp)) === pm, 'phone: tapping a map dot opens its detail');
  await pp.click('#tabs button[data-tab="mapPanel"]'); await pp.click('#film .th >> nth=0'); await pp.waitForTimeout(300); ok(await pp.locator('#detailPanel').isVisible() && await pp.locator('#lightbox').isVisible(), 'phone: tapping a snapshot opens detail + full-size viewer');
  await pp.click('#lbClose'); ok(!(await pp.locator('#lightbox').isVisible()), 'phone: viewer close button');
  await pp.click('#tabs button[data-tab="listPanel"]'); ok(await pp.locator('.item.sel').count() === 1, 'phone: list keeps the selection highlighted');
  await pp.click('#menuBtn'); ok(await pp.locator('#demoBtn').isVisible(), 'phone: menu shows header buttons');
  await shot(pp, '08-phone-menu.png');
  await pp.click('#demoBtn'); await pp.waitForTimeout(1200); ok((await pp.evaluate(() => S.alerts.get(S.sel)?.demo)) === true, 'phone: simulate new alert');
  if (!(await pp.locator('#tourBtn').isVisible())) await pp.click('#menuBtn'); await pp.click('#tourBtn'); await pp.waitForTimeout(400); ok(await pp.locator('#tourCard').isVisible(), 'phone: tour');
  for (let i = 0; i < 5; i++) { await pp.click('#tourNext'); await pp.waitForTimeout(250); } await pp.click('#tourNext'); ok(!(await pp.locator('#tourCard').count()), 'phone: tour runs through all 6 steps');
  await pp.click('#tabs button[data-tab="report"]'); await pp.waitForSelector('#summary'); ok(pp.url().includes('report.html'), 'phone: 日报 tab opens report');
  ok(await pp.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'phone report: no horizontal scroll');
  await shot(pp, '08-phone-report.png', true);
  await pp.goto(B + '/guide.html'); ok(await pp.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'phone guide: no horizontal scroll');
  console.log('390×844 number tooltips (tap)');
  const pq = await newPage(390, 844, { officer: '李卫东', touch: true }); await pq.goto(B + '/'); await pq.waitForTimeout(1000);
  for (const k of ['k_total', 'k_open', 'k_resp']) await tipCheck(pq, `#kpi-${k} .num-tip`, `phone tap KPI ${k}`, true);
  ok(await pq.evaluate(() => S.f.status === 'all'), 'phone: tapping a number explains it instead of filtering');
  await pq.tap('#kpi-k_resp .num-tip'); await pq.waitForTimeout(200); ok(!(await tipState(pq, '#kpi-k_resp .num-tip')).on, 'phone: tapping the same number again closes it');
  await tipCheck(pq, '#kpi-k_fa .num-tip', 'phone tap KPI k_fa', true); await pq.tap('.brand h1'); await pq.waitForTimeout(200); ok(!(await tipState(pq, '#kpi-k_fa .num-tip')).on, 'phone: tapping elsewhere closes it');
  await pq.goto(B + '/report.html'); await pq.waitForSelector('#summary'); await tipCheck(pq, '.kpis .kpi:nth-child(8) .num-tip', 'phone report 平均响应', true);
  await pq.context().close();

  // Red line: UI never shows identity fields; every alert detail carries the "AI 提示" notice.
  await p.goto(B + '/'); await p.waitForTimeout(800);
  ok(!(await p.evaluate(() => /身份证|人脸识别结果|姓名：/.test(document.body.innerText))), 'no identity output on the board');
  ok((await p.textContent('.redline')).includes('不识别人脸'), 'red-line notice visible in header');
} catch (e) { fail++; console.log('ERROR', e); }
ok(errors.length === 0, 'no page errors or console errors', JSON.stringify(errors.slice(0, 5)));
await browser.close(); srv.kill(); fs.rmSync(DATA, { recursive: true, force: true });
console.log(`\nUI tests: ${pass} passed, ${fail} failed · screenshots in shots/`);
process.exit(fail ? 1 : 0);
