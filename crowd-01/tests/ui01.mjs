// Browser test for #01 + admin + guide: clicks every control and checks it did what it says.
// Usage: node tests/ui01.mjs [baseUrl]   (default staging http://localhost:5751)
import { chromium } from 'playwright-core';
import { check, done, chromePath, shot } from './util.mjs';

const BASE = process.argv[2] || 'http://localhost:5751';
const browser = await chromium.launch({ executablePath: chromePath() });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const reqs = []; page.on('request', (r) => reqs.push(r.url()));
const counted = () => page.waitForFunction(() => !window.__c01.S.busy && window.__c01.S.frames.length > 0, null, { timeout: 120000 });
const txt = (s) => page.textContent(s);

// tutorial on first visit
await page.goto(BASE + '/');
await page.waitForSelector('.tour-card');
check('tour opens on first visit', (await txt('.tour-card h3')).includes('第 1 步'));
await page.click('.tour-card [data-t=next]'); await counted();
check('tour step 1 "替我点一下" analyses a sample', (await txt('#kCount')) !== '—');
await page.click('.tour-card [data-t=back]');
check('tour back returns to step 1', (await txt('.tour-card h3')).includes('第 1 步'));
await page.click('.tour-card [data-t=skip]');
check('tour skip closes it', !(await page.$('.tour-card')));
await page.reload(); await page.waitForFunction(() => window.__c01);
check('tour not shown again after skip', !(await page.$('.tour-card')));
await page.click('#btnTour'); check('新手教程 button replays tour', !!(await page.$('.tour-card')));
await page.click('.tour-card [data-t=skip]');

// empty forecast tile offers a one-click demo sequence
await page.click('#samples button:nth-child(1)'); await counted();
check('empty 10-minute tile shows a button', await page.isVisible('#kpiFore [data-act=seq]'));
await page.click('#kpiFore [data-act=seq]'); await page.waitForFunction(() => !window.__c01.S.busy && window.__c01.S.frames.length === 12, null, { timeout: 120000 });
check('button produces a 10-minute forecast', /^\d+$/.test(await txt('#kFore')), await txt('#kFore'));

// samples: each one analyses and shows error vs label
const n = await page.$$eval('#samples button', (b) => b.length);
for (let i = 1; i <= n; i++) {
  await page.click(`#samples button:nth-child(${i})`); await counted();
  const x = await txt('#kCountX');
  check(`sample ${i} shows count + error vs label`, /人工标注 \d+，误差 [+-]?\d/.test(x), x);
}
check('processing time shown in seconds', /秒/.test(await txt('#kTime')));

// a ~60-person street scene with default thresholds must read 正常, with no red badge anywhere
await page.click('#samples button:nth-child(3)'); await counted();
check('default thresholds: street sample → 正常 badge on the picture', (await txt('#imgBadge .level')) === '正常', await txt('#imgBadge'));
check('no red/orange alert badge shown', !(await page.$('#imgBadge .level.red, #imgBadge .level.orange, #bigLevel.red')));
await page.hover('#legend');
check('legend explains colours = alert level from current thresholds, density sums to the count', (await txt('#tip')).includes('预警等级') && (await txt('#tip')).includes('加起来'));
await page.mouse.move(5, 880);
check('person boxes drawn by default (显示人框 on)', (await page.evaluate(() => window.__c01.S.frames[0].res.boxes.length)) > 0);
const withBoxes = await page.evaluate(() => document.querySelector('#cv').toDataURL().length);
await page.click('#btnBoxes');
check('隐藏人框 removes boxes', (await txt('#btnBoxes')) === '显示人框' && withBoxes !== (await page.evaluate(() => document.querySelector('#cv').toDataURL().length)));
await page.click('#btnBoxes');
check('显示人框 brings them back', (await txt('#btnBoxes')) === '隐藏人框');
await page.hover('#kpiTime');
check('time tooltip separates queue/round-trip from processing', (await txt('#tip')).includes('排队') && (await txt('#tip')).includes('不计入'));
await page.mouse.move(5, 880);
await page.click('#samples button:nth-child(2)'); await counted();

// heatmap toggle + lightbox
const before = await page.evaluate(() => document.querySelector('#cv').toDataURL().length);
await page.click('#btnHeat');
check('隐藏热力图 changes image and label', (await txt('#btnHeat')) === '显示热力图' && before !== (await page.evaluate(() => document.querySelector('#cv').toDataURL().length)));
await page.click('#btnHeat');
await page.click('#btnBig');
check('查看大图 opens lightbox', await page.isVisible('#lightbox img'));
await page.keyboard.press('Escape');
check('Esc closes lightbox', !(await page.isVisible('#lightbox')));

// thresholds: unit switch, number input, slider
await page.click('#unitCount');
check('按人数 switches unit', (await txt('#thrNote')).includes('人数'));
const count = await page.evaluate(() => window.__c01.S.frames[0].zc[0]);
await page.fill('[data-thn=blue]', String(Math.max(1, Math.floor(count) - 5))); await page.press('[data-thn=blue]', 'Enter');
await page.fill('[data-thn=yellow]', '9000'); await page.press('[data-thn=yellow]', 'Enter');
await page.waitForTimeout(300);
check('blue threshold below count → 蓝色预警', (await txt('#bigLevel')) === '蓝色预警', await txt('#bigLevel'));
check('raising level creates a 提示', Number(await txt('#alertN')) >= 1);
// lowering 红 below the count turns the badge and picture areas red; raising it back reverts
const redPx = () => page.evaluate(() => { const c = document.querySelector('#cv'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i] > 200 && d[i + 1] < 120 && d[i + 2] < 120) n++; return n; });
const red0 = await redPx();
await page.fill('[data-thn=red]', String(Math.max(1, Math.floor(count) - 2))); await page.press('[data-thn=red]', 'Enter'); await page.waitForTimeout(300);
const red1 = await redPx();
check('红 below count → 红色预警 badge and red areas on the picture', (await txt('#imgBadge .level')) === '红色预警' && red1 > red0 * 2 + 50, `${red0}→${red1}`);
await page.fill('[data-thn=red]', '9500'); await page.press('[data-thn=red]', 'Enter'); await page.waitForTimeout(300);
check('raising 红 back reverts badge and colours', (await txt('#imgBadge .level')) !== '红色预警' && (await redPx()) < red1);
await page.$eval('[data-th=blue]', (el) => { el.value = '8000'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
check('slider moves threshold → 正常', (await txt('#bigLevel')) === '正常');
await page.click('#btnThrReset');
check('恢复默认阈值 → 50/100/200/300 人', (await page.inputValue('[data-thn=blue]')) === '50' && (await page.inputValue('[data-thn=red]')) === '300');
await page.fill('[data-thn=blue]', '355'); await page.press('[data-thn=blue]', 'Enter');
const fresh = await browser.newPage(); await fresh.goto(BASE + '/#notour'); await fresh.waitForFunction(() => window.__c01);
check('a new visit starts from default thresholds (nothing persisted)', await fresh.evaluate(() => window.__c01.S.thr.unit === 'density' && window.__c01.S.thr.count.blue === 50));
await fresh.close();
await page.click('#unitDensity');
check('按密度 switches back', (await txt('#thrNote')).includes('人/㎡'));

// alerts tab: snapshot opens in lightbox
await page.click('[data-tab=alerts]');
const img = await page.$('#alerts img');
check('提示 has a snapshot image', !!img);
if (img) { await img.click(); check('click snapshot → lightbox', await page.isVisible('#lightbox img')); await page.click('[data-lb=close]'); }

// zones: draw, rename, area, delete
await page.click('[data-tab=zones]');
await page.click('#btnZone'); await page.waitForTimeout(900); // draw mode scrolls the picture into view
const box = await page.$eval('#cv', (c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
for (const [fx, fy] of [[0.2, 0.2], [0.6, 0.2], [0.6, 0.7], [0.2, 0.7]]) await page.mouse.click(box.x + box.w * fx, box.y + box.h * fy);
await page.click('#btnDone');
check('画区域 adds a zone row', (await page.$$('#zoneRows tr')).length === 2);
await page.fill('[data-zn="1"]', '测试区'); await page.press('[data-zn="1"]', 'Tab');
check('rename zone', (await page.inputValue('[data-zn="1"]')) === '测试区');
await page.fill('[data-za="1"]', '50'); await page.press('[data-za="1"]', 'Tab');
check('area edit updates density', (await page.$eval('#zoneRows tr:nth-child(2) td:nth-child(4)', (t) => t.textContent)) !== '—');
await page.click('[data-zd="1"]');
check('删除 removes the zone', (await page.$$('#zoneRows tr')).length === 1);
await page.click('#btnZone'); await page.click('#btnCancel');
check('取消画图 leaves draw mode', !(await page.isVisible('#btnDone')));

// entrance line: optional gate demo, then draw a line by two clicks on a 12-frame sequence
if (await page.isVisible('#btnGate')) {
  await page.click('#btnGate'); await page.waitForFunction(() => !window.__c01.S.busy && window.__c01.S.frames.length > 2, null, { timeout: 300000 });
  const io = await txt('#kInOut');
  check('院门出入口 demo counts in/out', /^\d+ \/ \d+$/.test(io) && io !== '0 / 0', io);
}
await page.click('#btnSeq'); await page.waitForFunction(() => !window.__c01.S.busy && window.__c01.S.frames.length === 12, null, { timeout: 300000 });
await page.click('[data-tab=zones]');
if (await page.evaluate(() => !!window.__c01.S.line)) await page.click('#btnLine');
await page.click('#btnLine'); await page.waitForTimeout(900);
const b2 = await page.$eval('#cv', (c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
await page.mouse.click(b2.x + b2.w * 0.1, b2.y + b2.h * 0.75); await page.mouse.click(b2.x + b2.w * 0.9, b2.y + b2.h * 0.75);
await page.waitForFunction(() => !window.__c01.S.busy && window.__c01.S.line && window.__c01.S.frames.length === 12, null, { timeout: 300000 });
check('画出入口线 by two clicks → 进/出 counted over the sequence', /^\d+ \/ \d+$/.test(await txt('#kInOut')), await txt('#kInOut'));
await page.click('#btnLine');
check('清除出入口线', (await txt('#kInOut')) === '—' && (await txt('#btnLine')) === '画出入口线');
await page.$eval('#frameSlider', (el) => { el.value = '3'; el.dispatchEvent(new Event('input', { bubbles: true })); });
check('frame slider selects a frame', (await txt('#frameLbl')).startsWith('第 4 /'));

// sequence: trend + forecast
await page.click('#btnSeq'); await page.waitForFunction(() => !window.__c01.S.busy && window.__c01.S.frames.length === 12, null, { timeout: 300000 });
await page.click('[data-tab=trend]');
check('示例连续画面 → 10-minute forecast', /^\d+$/.test(await txt('#kFore')), await txt('#kFore'));
check('trend chart drawn with forecast', (await page.$$('#chart polyline')).length >= 2);
check('sequence escalates to a warning level', (await txt('#bigLevel')).includes('预警'), await txt('#bigLevel'));

// more options
await page.click('[data-tab=more]');
await page.selectOption('#camera', 'C01'); await page.check('#push'); await page.uncheck('#foreAlert'); await page.check('#foreAlert');
await page.fill('#interval', '30'); await page.press('#interval', 'Tab');
check('interval change re-times frames', (await page.evaluate(() => { const f = window.__c01.S.frames; return Math.round(f[1].t - f[0].t); })) === 30);
await page.selectOption('#size', '1024'); await page.waitForFunction(() => !window.__c01.S.busy, null, { timeout: 300000 });
check('处理尺寸 1024 re-analyses', (await page.evaluate(() => window.__c01.S.frames[0].res.size)) === 1024);
await page.click('#btnReset');
check('恢复默认设置', (await page.inputValue('#size')) === '768' && (await page.inputValue('#interval')) === '60');
await page.click('#btnClear');
check('清空 empties view and alerts', (await txt('#alertN')) === '0' && (await page.isVisible('#empty')));

// upload (3 files → sequence)
const files = ['samples/seq01/f_01.jpg', 'samples/seq01/f_02.jpg', 'samples/seq01/f_03.jpg'];
await page.setInputFiles('#file', files); await page.waitForFunction(() => !window.__c01.S.busy && window.__c01.S.frames.length === 3, null, { timeout: 120000 });
check('上传图片 (3 files) analyses all as a sequence', (await txt('#frameLbl')).startsWith('第 3 / 3'));

// tooltip: show on hover, hide on leave, Esc, scroll
await page.$eval('#kpiCount', (e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(300);
await page.hover('#kpiCount');
check('tooltip shows on hover with explanation', (await page.isVisible('#tip.show')) && (await txt('#tip')).includes('密度图'));
const tipBox = await page.$eval('#tip', (t) => { const r = t.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; });
check('tooltip stays inside the viewport', tipBox);
await page.mouse.move(5, 880);
check('tooltip hides on mouse leave', !(await page.isVisible('#tip.show')));
await page.hover('#kpiTime'); await page.keyboard.press('Escape');
check('tooltip hides on Esc', !(await page.isVisible('#tip.show')));
await page.hover('#bigLevel');
check('tooltip hides on scroll', await page.evaluate(() => { const shown = document.querySelector('#tip').classList.contains('show'); window.dispatchEvent(new Event('scroll')); return shown && !document.querySelector('#tip').classList.contains('show'); }));

// judge demo: every step
await page.evaluate(() => scrollTo(0, 0));
await page.click('#btnJudge');
check('评审演示 panel opens', await page.isVisible('#judge .jd-crit'));
const steps = Number((await txt('#judge .jd-head .hint')).match(/\/ (\d+)/)[1]);
const popupP = page.context().waitForEvent('page', { timeout: 300000 }).catch(() => null);
for (let i = 0; i < steps; i++) {
  await page.click('#judge [data-j=go]');
  await page.waitForSelector('#judge .jd-res > div:first-child', { timeout: 300000 });
  const r = await page.textContent('#judge .jd-res > div:first-child');
  check(`judge step ${i + 1} runs: ${r.trim().slice(0, 70)}`, r.trim().length > 2);
  await page.click('#judge [data-j=next]');
}
const pop = await popupP; if (pop) await pop.close();
check('judge summary lists all criteria', (await page.$$('#judge .jd-sum tbody tr')).length === steps);
await shot(page, 'shots/01-judge-summary.png');
await page.click('#judge [data-j=back]'); check('judge back from summary', !!(await page.$('#judge .jd-go')));
await page.click('#judge [data-j=close]'); check('judge close', !(await page.isVisible('#judge')));

// nav links, admin, guide
for (const [href, want] of [['/gathering', '异常聚集'], ['/admin', '提示记录'], ['/guide', '演示脚本'], ['/', '大客流']]) {
  await page.click(`nav a[href="${href}"]`); await page.waitForLoadState();
  check(`nav ${href} loads`, (await page.title()).includes(want.slice(0, 2)) || (await page.textContent('body')).includes(want));
}
await page.goto(BASE + '/admin#'); await page.waitForTimeout(500);
const rows = await page.$$('#rows tr[data-i]');
check('admin lists alerts', rows.length > 0);
if (rows.length) { await rows[0].click(); check('admin row → detail with snapshot', await page.isVisible('#detail')); }
await page.selectOption('#fSrc', '01'); check('admin filter by source', (await page.$$('#rows tr')).length >= 1);
await page.selectOption('#fLv', 'info'); await page.selectOption('#fLv', '');
await page.fill('#fFrom', '2000-01-01'); await page.fill('#fTo', '2100-01-01'); await page.dispatchEvent('#fTo', 'change');
const dl = page.waitForEvent('download'); await page.click('#btnCsv'); const d = await dl;
check('导出 CSV downloads a file', (await d.suggestedFilename()).endsWith('.csv'));
await page.click('#btnReload'); check('刷新 reloads', (await page.$$('#rows tr')).length >= 1);
await page.goto(BASE + '/guide');
for (const w of ['硬件要求', '部署步骤', '许可证', '准确率自测', 'SOP', '演示脚本']) check(`guide has ${w}`, (await page.textContent('body')).includes(w));
await page.evaluate(() => { window.print = () => { window.__printed = true; }; });
await page.click('#btnPrint'); check('打印本页 calls print', await page.evaluate(() => window.__printed === true));

const host = new URL(BASE).host;
check('every request stays on our own host (no CDN/Google — works in mainland China)', reqs.every((u) => u.startsWith('data:') || u.startsWith('blob:') || new URL(u).host === host), reqs.filter((u) => !u.startsWith('data:') && !u.startsWith('blob:') && new URL(u).host !== host).slice(0, 3).join(' '));
check('every .js/.css request carries the build version (?v=) for cache busting', reqs.filter((u) => /\.(js|css)(\?|$)/.test(u)).every((u) => /[?&]v=/.test(u)));
check('no page or console errors', errors.length === 0, errors.join(' | '));
await browser.close();
done();
