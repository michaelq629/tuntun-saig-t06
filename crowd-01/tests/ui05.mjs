// Browser test for #05: every control, the whitelist logic and every judge step.
// Usage: node tests/ui05.mjs [baseUrl]   (default staging http://localhost:5751)
import { chromium } from 'playwright-core';
import { check, done, chromePath, shot } from './util.mjs';

const BASE = process.argv[2] || 'http://localhost:5751';
const browser = await chromium.launch({ executablePath: chromePath() });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const txt = (s) => page.textContent(s);
const idle = (n) => page.waitForFunction((n) => !window.__c05.S.busy && window.__c05.S.frames.length === n, n, { timeout: 180000 });
const fired = () => page.evaluate(() => window.__c05.S.events.filter((e) => e.fired).map((e) => e.type));
const held = () => page.evaluate(() => window.__c05.S.events.filter((e) => !e.fired).length);

// tutorial
await page.goto(BASE + '/gathering');
await page.waitForSelector('.tour-card');
check('tour opens on first visit', (await txt('.tour-card h3')).includes('第 1 步'));
await page.click('.tour-card [data-t=next]'); await idle(12);
check('tour "替我点一下" runs the gathering sample', (await fired()).length > 0);
await page.click('.tour-card [data-t=skip]');
await page.click('#btnTour'); check('新手教程 replays the tour', !!(await page.$('.tour-card'))); await page.click('.tour-card [data-t=skip]');

// every sample sequence button
const seqs = await page.$$eval('#seqBtns button', (b) => b.map((x) => x.dataset.seq));
check('4 sample sequences offered', seqs.length === 4, seqs.join(','));
await page.click('[data-seq=surge]'); await idle(12);
const f1 = await fired();
check('突然聚集: both 人数突增 and 长时间围聚 prompted', f1.includes('surge') && f1.includes('dwell'), f1.join(','));
check('status badge shows the latest prompt', (await txt('#bigLevel')).startsWith('疑似'));
await page.click('[data-seq=queue]'); await idle(12);
check('排队区（白名单）: gathering held, no prompt', (await fired()).length === 0 && (await held()) > 0);
await page.click('[data-seq=perf]'); await idle(12);
check('表演区（白名单）: gathering held, no prompt', (await fired()).length === 0 && (await held()) > 0);
await page.click('[data-seq=normal5]'); await idle(12);
check('正常人流: no prompt', (await fired()).length === 0 && (await txt('#bigLevel')) === '无异常聚集');
check('误报自测 tile shows the self-test rate ≤3', Number(await txt('#kFa')) <= 3, await txt('#kFa'));

// zone whitelist toggle on the queue scene: setting the queue zone to 普通区域 must raise the prompt
await page.click('[data-seq=queue]'); await idle(12);
await page.click('[data-tab=zones]');
await page.selectOption('[data-zw="1"]', 'none');
check('queue zone set to 普通区域 → gathering prompted', (await fired()).includes('dwell'));
await page.selectOption('[data-zw="1"]', 'queue');
check('back to 排队区（白名单） → held again', (await fired()).length === 0);
await page.fill('[data-zn="1"]', '售票排队'); await page.press('[data-zn="1"]', 'Tab');
check('rename zone', (await page.inputValue('[data-zn="1"]')) === '售票排队');
await page.click('#btnZone'); await page.waitForTimeout(900);
const box = await page.$eval('#cv', (c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
for (const [fx, fy] of [[0.6, 0.5], [0.9, 0.5], [0.9, 0.9]]) await page.mouse.click(box.x + box.w * fx, box.y + box.h * fy);
await page.click('#btnDone');
check('画区域 adds a zone', (await page.$$('#zoneRows tr')).length === 3);
await page.click('[data-zd="2"]'); check('删除 removes it', (await page.$$('#zoneRows tr')).length === 2);
await page.click('#btnZone'); await page.click('#btnCancel'); check('取消画图', !(await page.isVisible('#btnDone')));

// time whitelist: the surge sample inside an event period is held
await page.click('[data-seq=surge]'); await idle(12);
await page.click('[data-tab=wl]');
await page.fill('#startTime', '14:10'); await page.dispatchEvent('#startTime', 'change');
check('first frame at 14:10, inside 周末文化活动 14:00–16:00 → no prompt, held', (await fired()).length === 0 && (await held()) > 0);
await page.click('#btnAddPeriod'); check('添加活动时段 adds a row', (await page.$$('#periodRows tr')).length === 2);
await page.fill('[data-pl="1"]', '夜市'); await page.press('[data-pl="1"]', 'Tab');
await page.click('[data-pd="1"]'); check('删除 period', (await page.$$('#periodRows tr')).length === 1);
await page.click('#btnStartNow');
check('改回“现在” → prompts again (outside the period)', (await fired()).length > 0);

// rules
await page.click('[data-tab=rules]');
await page.fill('[data-rule=surgeAbs]', '500'); await page.press('[data-rule=surgeAbs]', 'Enter'); await page.waitForTimeout(200);
check('raising 突增 minimum to 500 people removes the rise prompt', !(await fired()).includes('surge'));
await page.click('#btnRuleReset');
check('恢复默认规则 brings it back', (await fired()).includes('surge'));
await page.fill('#interval', '30'); await page.dispatchEvent('#interval', 'change');
check('frame interval changes timing (30 s → shorter dwell, no 围聚)', !(await fired()).includes('dwell'));
await page.fill('#interval', '90'); await page.dispatchEvent('#interval', 'change');
await page.selectOption('#camera', 'C02'); await page.uncheck('#push'); await page.check('#push');

// curve, prompts with snapshot + curve, lightbox, heatmap, big view
await page.click('[data-tab=curve]');
check('people curve with prompt markers', (await page.$$('#chart polyline')).length >= 1 && (await page.$$('#chart line[stroke="#ef4444"]')).length >= 1);
await page.click('[data-tab=alerts]');
check('prompt list has snapshot and mini curve', !!(await page.$('#alerts img')) && !!(await page.$('#alerts .mini svg')));
await page.click('#alerts img'); check('snapshot opens large', await page.isVisible('#lightbox img')); await page.keyboard.press('Escape');
const h0 = await page.evaluate(() => document.querySelector('#cv').toDataURL().length);
await page.click('#btnHeat'); check('隐藏热力图', (await txt('#btnHeat')) === '显示热力图' && h0 !== (await page.evaluate(() => document.querySelector('#cv').toDataURL().length)));
await page.click('#btnHeat');
await page.click('#btnBig'); check('查看大图 opens all frames', (await txt('#lightbox .lb-n')).endsWith('/ 12'));
await page.click('[data-lb=prev]'); await page.click('[data-lb=next]'); await page.click('[data-lb=close]');
await page.$eval('#frameSlider', (el) => { el.value = '4'; el.dispatchEvent(new Event('input', { bubbles: true })); });
check('frame slider', (await txt('#frameLbl')).startsWith('第 5 /'));
await page.hover('#kpiFa'); check('false-alarm tile explains its numbers', (await txt('#tip')).includes('次/小时'));
await page.mouse.move(5, 890);

// upload two frames of a sequence
await page.setInputFiles('#file', ['samples/surge/f_01.jpg', 'samples/surge/f_02.jpg']); await idle(2);
check('上传连续画面 (2 files) analysed', (await txt('#frameLbl')).includes('/ 2'));

// judge demo: every step must pass
await page.click('#btnJudge');
const steps = Number((await txt('#judge .jd-head .hint')).match(/\/ (\d+)/)[1]);
const popupP = page.context().waitForEvent('page', { timeout: 600000 }).catch(() => null);
for (let i = 0; i < steps; i++) {
  await page.click('#judge [data-j=go]');
  await page.waitForSelector('#judge .jd-res > div:first-child', { timeout: 300000 });
  const r = (await txt('#judge .jd-res > div:first-child')).trim();
  check(`judge step ${i + 1}: ${r.slice(0, 80)}`, r.startsWith('✓'));
  if (await page.isVisible('#lightbox')) await page.keyboard.press('Escape');
  await page.click('#judge [data-j=next]');
}
const pop = await popupP; if (pop) await pop.close();
check('judge summary: all criteria pass', (await page.$$('#judge .jd-sum .ok')).length === steps);
await shot(page, 'shots/05-judge-summary.png');
await page.click('#judge [data-j=close]');
check('no page or console errors', errors.length === 0, errors.join(' | '));
await browser.close(); done();
