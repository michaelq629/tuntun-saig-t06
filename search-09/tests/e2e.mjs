// End-to-end check against a running server: clicks every button and link on every screen (tabs, examples,
// filters, lightbox, export, upload, self-test, judge demo, tutorial, 说明) and saves screenshots.
// Usage: node tests/e2e.mjs [http://localhost:5753]   (exit code 1 on any failure)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const BASE = process.argv[2] || 'http://localhost:5753';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CH = process.env.CHROME_PATH || `${os.homedir()}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`;
const SHOTS = path.join(HERE, '..', 'shots');
const fails = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
const zipNames = (f) => JSON.parse(execFileSync('python3', ['-I', '-c', 'import sys,zipfile,json; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(json.dumps(z.namelist()))', f]).toString());

const b = await chromium.launch({ executablePath: CH, headless: true });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const p = await ctx.newPage();
const errs = [];
// run an action that triggers a search and wait until its results are rendered
const searched = async (action) => { await Promise.all([p.waitForResponse((r) => r.url().endsWith('/api/search')), action()]); await p.waitForFunction(() => !document.querySelector('#results').classList.contains('loading')); };
p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));

// first visit: the tutorial starts by itself and runs the order's example
await p.goto(BASE);
await p.waitForSelector('#tour:not([hidden])', { timeout: 30000 });
check(await p.isVisible('.tour-hl'), 'tutorial highlights an element on first visit');
for (let i = 0; i < 5; i++) await p.click('#tourNext');
check(await p.isHidden('#tour'), 'tutorial: 5 steps then closes');
await p.click('#btnTour'); await p.waitForSelector('#tour:not([hidden])'); await p.click('#tourSkip');
check(await p.isHidden('#tour'), '演示教程 replays, 跳过 closes');

// search with an example chip
await searched(() => p.click('#examples .chip >> nth=0'));
const n = await p.locator('#results .res').count();
check(n > 0, `example chip runs a search (${n} results)`);
check((await p.inputValue('#fFrom')) === '15:00', 'time phrase "下午3点后" fills the 时间段 filter');
check(/秒/.test(await p.textContent('#qTime')), `query time shown: ${await p.textContent('#qTime')}`);
const times = await p.locator('#results .when').allTextContents();
check(times.every((t) => t >= '15:00'), 'all results at or after 15:00');

// tooltip on a number
await p.hover('#qTime');
check(await p.isVisible('#tip'), 'hover on query time shows tooltip');
await p.mouse.move(5, 5);
check(await p.isHidden('#tip'), 'tooltip closes on mouseleave');

// camera filter + clear
await searched(() => p.click('#fCams .cam[data-cam="C02"]'));
const cams = await p.locator('#results .cam-n').allTextContents();
check(cams.length > 0 && cams.every((c) => c.startsWith('C02')), `camera chip C02 filters (${cams.length})`);
await searched(() => p.click('#btnClear'));
check((await p.inputValue('#fFrom')) === '' && (await p.locator('#fCams .cam.on').textContent()) === '全部', '清除筛选 resets filters');

// typed search with time range + camera in the sentence
await p.fill('#q', '上午在地铁站口穿橙色外套、蓝色牛仔裤的人'); await searched(() => p.click('#btnSearch'));
check((await p.inputValue('#fTo')) === '12:00' && (await p.locator('#fCams .cam.on').textContent()).startsWith('C01'), 'sentence "上午…地铁站口" sets time and camera');

const nMain = await p.locator('#results .res').count();
check(nMain > 0 || ((await p.isVisible('#emptyState')) && (await p.isVisible('#possible'))), `no padding: ${nMain} main results, otherwise honest empty state + 可能相关`);
await p.click('#possible summary'); check(await p.locator('#possibleGrid .res').count() > 0, '可能相关 section opens');

// lightbox (on the order's example, which has main results)
await searched(() => p.click('#examples .chip >> nth=0'));
check(await p.isVisible('#legend'), 'legend explains the neutral match box');
check((await p.locator('#results .box em >> nth=0').textContent()).startsWith('匹配区域'), 'match box caption 匹配区域');
await p.click('#results .thumb >> nth=0');
check(await p.isVisible('#lightbox'), 'click result opens lightbox');
const w = await p.evaluate(() => document.querySelector('#lbImg').getBoundingClientRect().width);
check(w > 600, `lightbox image is large (${Math.round(w)} px wide)`);
await p.click('#lbNext'); check((await p.textContent('#lbRank')).includes('第 2 名'), 'lightbox next');
await p.keyboard.press('ArrowLeft'); check((await p.textContent('#lbRank')).includes('第 1 名'), 'lightbox prev (arrow key)');
check(Boolean(await p.getAttribute('#lbDownload', 'href')), 'lightbox download link');
await p.click('#btnAlert'); await p.waitForFunction(() => !/推送中/.test(document.querySelector('#alertMsg').textContent));
check((await p.textContent('#alertMsg')).length > 0, `push to #10 board: ${await p.textContent('#alertMsg')}`);
await p.keyboard.press('Escape'); check(await p.isHidden('#lightbox'), 'Esc closes lightbox');
await p.click('#results .thumb >> nth=0'); await p.click('#lbClose'); check(await p.isHidden('#lightbox'), '关闭 button closes lightbox');

// export all + export selected
let [dl] = await Promise.all([p.waitForEvent('download'), p.click('#btnExport')]);
let f = await dl.path(); let names = zipNames(f);
check(names.includes('结果清单.csv') && names.some((x) => x.startsWith('原图/')) && names.some((x) => x.startsWith('标注/')), `一键导出 zip (${names.length} files)`);
await p.check('#results [data-pick] >> nth=0'); await p.check('#results [data-pick] >> nth=1');
[dl] = await Promise.all([p.waitForEvent('download'), p.click('#btnExportSel')]);
names = zipNames(await dl.path());
check(names.filter((x) => x.startsWith('原图/')).length === 2, '导出已勾选 exports exactly the 2 ticked images');

// upload: new camera, upload two images, search finds them, delete
await p.click('#tabLibrary');
p.once('dialog', (d) => d.accept('测试路口'));
await p.click('#btnNewCam'); await p.waitForFunction(() => document.querySelector('#upCam').value !== 'C01', null, { timeout: 30000 });
const camOpt = await p.inputValue('#upCam');
check(/^C\d\d$/.test(camOpt) && camOpt !== 'C01', `新建摄像头 creates ${camOpt}`);
const lib = path.join(HERE, '..', 'library', 'images');
await p.setInputFiles('#upFiles', [path.join(lib, 'C02-059.jpg'), path.join(lib, 'C03-022.jpg')]);
await p.fill('#upTime', '2026-12-19T09:30:00');
await p.click('#btnUpload');
await p.waitForFunction(() => document.querySelectorAll('#upLog li.ok, #upLog li.bad').length >= 2, null, { timeout: 120000 });
const log = await p.locator('#upLog li').allTextContents();
check(log.every((l) => l.startsWith('✓')), `upload + index: ${log.join(' | ')}`);
await p.waitForFunction(() => document.querySelectorAll('#upList .tcell').length >= 2, null, { timeout: 30000 });
check(true, 'uploaded images listed');
await p.click('#upList [data-up] >> nth=0'); check(await p.isVisible('#lightbox'), 'uploaded thumbnail opens lightbox'); await p.keyboard.press('Escape');
await p.click('#tabSearch');
await p.fill('#q', '推婴儿车的人'); await searched(() => p.click('#btnSearch'));
await searched(() => p.click(`#fCams .cam[data-cam="${camOpt}"]`));
const upTop = await p.locator('#results .cam-n >> nth=0').textContent();
check(upTop.includes('上传') && upTop.startsWith(camOpt), `uploaded image is found by camera filter (${upTop})`);
await p.click('#tabLibrary');
for (let i = 0; i < 2; i++) { p.once('dialog', (d) => d.accept()); await p.click('#upList [data-del] >> nth=0'); await p.waitForTimeout(500); }
check(await p.locator('#upList .tcell').count() === 0, '删除 removes uploads');

// self-test
await p.click('#tabSelftest'); await p.click('#btnRun10');
await p.waitForSelector('#kpiHits', { timeout: 60000 });
const hits = await p.textContent('#kpiHits .v');
check(Number(hits.split('/')[0]) >= 7, `跑前 10 条: ${hits}`);
await p.click('#btnRun20'); await p.waitForFunction(() => document.querySelectorAll('.strow').length === 20, null, { timeout: 60000 });
check(true, `跑全部 20 条: ${await p.textContent('#kpiHits .v')}`);
await p.click('.st5 button >> nth=0'); check(await p.isVisible('#lightbox'), 'self-test thumbnail opens lightbox'); await p.keyboard.press('Escape');

// judge demo: every step
await p.click('#btnJudge');
check(await p.isVisible('#judge'), '评审演示 opens');
for (let i = 0; i < 5; i++) {
  const step = p.locator(`#jstep${i}`);
  const [popup] = await Promise.all([i === 4 ? ctx.waitForEvent('page') : Promise.resolve(null), i === 3 ? p.waitForEvent('download') : Promise.resolve(null), step.locator('button').click()]);
  await p.waitForFunction((k) => { const t = document.querySelector(`#jstep${k} .proof`).textContent; return t && !/正在演示/.test(t); }, i, { timeout: 60000 });
  const proof = await step.locator('.proof').textContent();
  check(await step.evaluate((el) => el.classList.contains('done')), `judge step ${i + 1}: ${proof}`);
  if (popup) { await popup.waitForSelector('#perQuery tr:nth-child(2)', { timeout: 15000 }); check((await popup.textContent('#rHits')).includes('/'), `说明 page shows accuracy: ${await popup.textContent('#rHits')}`); await popup.close(); }
}
await p.click('#jUpload'); check(await p.isVisible('#paneLibrary'), 'judge 打开上传 switches to upload tab');
await p.click('#judgeClose'); check(await p.isHidden('#judge'), 'judge drawer closes');

// 说明 link + back link
const [g] = await Promise.all([ctx.waitForEvent('page'), p.click('#lnkGuide')]);
await g.waitForSelector('#variants tr:nth-child(2)');
await g.click('.back'); await g.waitForSelector('#q'); check(true, '说明 page back link returns to search'); await g.close();

// screenshots at the three sizes
fs.mkdirSync(SHOTS, { recursive: true });
for (const [vw, vh, tag] of [[1512, 982, 'mbp14'], [1440, 900, 'mac'], [390, 844, 'phone']]) {
  const q = await ctx.newPage();
  await q.setViewportSize({ width: vw, height: vh });
  await q.goto(`${BASE}/?notour`); await q.waitForSelector('#examples .chip');
  await q.screenshot({ path: `${SHOTS}/_${tag}-home.png` });
  await q.click('#examples .chip >> nth=0'); await q.waitForSelector('#results .res img'); await q.waitForTimeout(1200);
  await q.screenshot({ path: `${SHOTS}/_${tag}-results.png` });
  await q.click('#results .thumb >> nth=0'); await q.waitForTimeout(800);
  await q.screenshot({ path: `${SHOTS}/_${tag}-lightbox.png` }); await q.keyboard.press('Escape');
  await q.click('#btnJudge'); await q.locator('#jstep0 button').click(); await q.waitForSelector('#kpiHits', { timeout: 60000 }); await q.waitForTimeout(1500);
  await q.screenshot({ path: `${SHOTS}/_${tag}-judge.png` });
  const overflow = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check(overflow <= 0, `${tag}: no horizontal scroll (${overflow})`);
  const g2 = await ctx.newPage(); await g2.setViewportSize({ width: vw, height: vh }); await g2.goto(`${BASE}/guide`); await g2.waitForSelector('#perQuery tr:nth-child(2)');
  await g2.screenshot({ path: `${SHOTS}/_${tag}-guide.png`, fullPage: true }); await g2.close();
  await q.close();
}

check(errs.length === 0, `no page errors ${errs.join(' | ')}`);
await b.close();
console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL PASSED');
process.exit(fails.length ? 1 : 0);
