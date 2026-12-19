import os from 'node:os';
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const [, , piece = 'app', lang = 'zh', size = '1440x900', BASE = 'http://localhost:5762'] = process.argv;
const [W, H] = size.split('x').map(Number);
const tag = `${piece}-${lang}-${size}`;
fs.mkdirSync('shots/e2e', { recursive: true });
let pass = 0, fail = 0; const notes = [];
const ok = (c, label, d = '') => { c ? pass++ : fail++; const s = `${c ? 'PASS' : 'FAIL'} [${tag}] ${label}${d ? ` — ${d}` : ''}`; notes.push(s); console.log(s); };

const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || `${os.homedir()}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--renderer-process-limit=1', '--disable-gpu'] });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: W < 500, acceptDownloads: true });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errs.push(m.text()); });
const shot = (n) => p.screenshot({ path: `shots/e2e/${tag}-${n}.png` });
const T = (zh, en) => (lang === 'en' ? en : zh);
async function layoutCheck(where) {
  const r = await p.evaluate(() => {
    const vis = (el) => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && r.width > 0 && r.height > 0; };
    const small = [...document.querySelectorAll('body *')].filter((el) => vis(el) && el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(el).fontSize) < 12).map((el) => el.textContent.trim().slice(0, 20));
    const tiny = [...document.querySelectorAll('button, a.btn, .chip, .seg, summary, select, input')].filter((el) => vis(el) && !el.closest('.tabs-top') && (el.getBoundingClientRect().height < 43.5)).map((el) => `${el.tagName}.${el.className} ${el.textContent.trim().slice(0, 12)} ${Math.round(el.getBoundingClientRect().height)}`);
    return { sw: document.documentElement.scrollWidth, iw: innerWidth, small: small.slice(0, 5), tiny: tiny.slice(0, 5) };
  });
  ok(r.sw <= r.iw, `${where}: 无横向滚动`, `${r.sw}/${r.iw}`);
  ok(!r.small.length, `${where}: 没有小于 12px 的字`, r.small.join(' | '));
  ok(!r.tiny.length, `${where}: 可点元素高度 ≥ 44px`, r.tiny.join(' | '));
}
const click = async (sel, label) => { try { await p.locator(sel).first().click({ timeout: 8000 }); ok(true, `点 ${label || sel}`); return true; } catch (e) { ok(false, `点 ${label || sel}`, e.message.split('\n')[0]); return false; } };
const inView = async (sel) => p.evaluate((s) => { const el = document.querySelector(s); if (!el) return false; const r = el.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; }, sel);

try {
  await p.addInitScript(([l, intro]) => { if (sessionStorage.getItem('e2e')) return; sessionStorage.setItem('e2e', '1'); localStorage.clear(); localStorage.setItem('lang16', l); if (!intro) localStorage.setItem('onboard16', '1'); }, [lang, piece === 'app']);
  const tab = (t) => (W > 760 ? `.tabs-top [data-tab="${t}"]` : `.tabbar [data-tab="${t}"]`);
  if (piece === 'app') {
    await p.goto(BASE + '/', { waitUntil: 'networkidle' });
    await p.waitForSelector('.onboard .ob-card', { timeout: 8000 }).then(() => ok(true, '第一次打开出现开场介绍'), () => ok(false, '第一次打开出现开场介绍'));
    ok(await inView('.ob-card'), '开场介绍在屏幕内'); await layoutCheck('开场介绍'); await shot('onboard1');
    await click('#obNext', '开场：下一步');
    await click('.ob-pick[data-p="wenrou"]', '开场：选温柔慢热'); ok(await p.getAttribute('.ob-pick[data-p="wenrou"]', 'aria-checked') === 'true', '开场：性格被选中');
    await p.fill('#obName', T('布丁', 'Pudding')); await click('#obNext', '开场：重名不让过'); ok((await p.textContent('#obNameErr')).length > 0, '开场：重名给提示');
    await p.fill('#obName', T('小糯', 'Mochi')); await shot('onboard2'); await click('#obNext', '开场：下一步 2');
    await click('#obBack', '开场：上一步'); await click('#obNext', '开场：再下一步'); await shot('onboard3');
    await click('#obNext', '开场：下一步 3'); await shot('onboard4'); await click('#obNext', '开场：开始聊天');
    ok(!(await p.$('.onboard')), '开场介绍关闭');
    const prefs = await p.evaluate(() => [localStorage.getItem('persona16'), localStorage.getItem('buddyName16'), localStorage.getItem('onboard16')]);
    ok(prefs[0] === 'wenrou' && prefs[1] === T('小糯', 'Mochi') && prefs[2] === '1', '开场的选择真的设置了豚豚', prefs.join(' / '));
    ok((await p.textContent('#ctName')) === T('小糯', 'Mochi'), '聊天顶部是新名字');
    const hello = await p.textContent('#chat .msg.them .bub'); ok(hello.includes(T('小糯', 'Mochi')), '豚豚用新名字打招呼', hello);
    ok(!(await p.$('#chat .badge')), '聊天气泡下面没有检查标记');
    await layoutCheck('聊天'); await shot('chat-hello');
    await click('#btnSend', '发送（空）'); ok(await p.isVisible('#toast.show'), '空输入给提示');
    await p.fill('#chatInput', T('今天考试考砸了', 'My exam went badly today')); await click('#btnSend', '发送闲聊');
    await p.waitForFunction(() => document.querySelectorAll('#chat .msg.them').length >= 2 || document.querySelector('#chat .sys.err'), null, { timeout: 40000 }).catch(() => {});
    ok((await p.$$('#chat .msg.them')).length >= 2, 'AI 用这个性格回了一句');
    await click(tab('me'), '导航 我的豚豚'); await layoutCheck('我的豚豚');
    const t1 = await p.textContent('#tab-me h1'); await click('#btnLang', '语言切换'); const t2 = await p.textContent('#tab-me h1');
    ok(t1 !== t2, '语言切换改变标题', `${t1} → ${t2}`); await click('#btnLang', '语言切回');
    for (const id of ['gaoleng', 'yuanqi', 'wenrou']) { await click(`.pick[data-p="${id}"]`, `性格 ${id}`); ok(await p.getAttribute(`.pick[data-p="${id}"]`, 'aria-checked') === 'true', `${id} 被选中`); }
    ok(await p.isVisible('#specCard .spec-row'), '说话习惯直接可见');
    await click('#btnEditStyle', '改说话习惯'); ok(await p.isVisible('.style-editor'), '说话习惯编辑器打开');
    await p.fill('#seCp', T('好嘞', '好嘞')); await click('#seCpAdd', '加口头禅'); ok((await p.textContent('.style-editor .toks')).includes('好嘞'), '口头禅加上了');
    await click('[data-max="0"]', '不用表情'); await click('#seAlways', '每句都带口头禅');
    await p.fill('#seNever', '同意'); await click('#seNeverAdd', '加禁用词');
    await click('#seSave', '保存（会被拒）'); await p.waitForFunction(() => document.querySelector('#seErr')?.textContent.length > 4, null, { timeout: 15000 }).catch(() => {});
    ok(/同意/.test(await p.textContent('#seErr')), '禁掉“同意”被拒并说明原因', await p.textContent('#seErr'));
    const nNever = await p.$$eval('[data-del="never"]', (x) => x.length); await click(`[data-del="never"][data-i="${nNever - 1}"]`, '删掉禁用词');
    await click('#seSave', '保存说话习惯'); await p.waitForSelector('.style-editor', { state: 'detached', timeout: 15000 }).catch(() => {});
    ok(!(await p.$('.style-editor')) && /好嘞/.test(await p.evaluate(() => localStorage.getItem('style16:wenrou') || '')), '说话习惯保存了');
    await layoutCheck('说话习惯（改过）'); await shot('style-edited');
    await click('#btnResetStyle', '恢复默认'); ok(!(await p.evaluate(() => localStorage.getItem('style16:wenrou'))), '恢复默认');
    await click('#btnRename', '改名字'); await p.fill('#renameInput', T('可乐', 'Cola')); await click('#btnRenameSave', '保存重名'); ok(await p.isVisible('.sheet'), '重名不保存');
    await p.fill('#renameInput', T('小糯', 'Mochi')); await click('#btnRenameSave', '保存名字'); ok(!(await p.$('.sheet')), '改名保存后关闭');
    await click('#btnReplayIntro', '重看开场介绍'); ok(await p.isVisible('.onboard'), '开场介绍可以重看'); await click('#obSkip', '跳过开场'); ok(!(await p.$('.onboard')), '跳过后关闭');
    await shot('me');
    await click('details.menu summary', '更多菜单'); ok(await p.isVisible('.menu-pop'), '菜单展开'); ok(await p.isVisible('.menu-pop a[href="/judge"]'), '菜单里有验收清单'); await click('details.menu summary', '收起菜单');
    await click(W > 760 ? '#btnTour' : '#btnTourPhone', '演示教程');
    for (let i = 0; i < 5; i++) {
      await p.waitForSelector('.tour', { timeout: 5000 }); await p.waitForTimeout(450);
      const geo = await p.evaluate(() => { const t = document.querySelector('.tour').getBoundingClientRect(); const r = document.querySelector('.tour-ring').getBoundingClientRect(); const over = !(t.bottom <= r.top + 6 || t.top >= r.bottom - 6 || t.right <= r.left + 6 || t.left >= r.right - 6); return { inView: t.left >= 0 && t.top >= 0 && t.right <= innerWidth && t.bottom <= innerHeight, over }; });
      ok(geo.inView, `引导第 ${i + 1} 步气泡在屏幕内`); ok(!geo.over, `引导第 ${i + 1} 步气泡不盖住高亮`);
      if (i === 0) await shot('tour1');
      await p.click('#tNext');
    }
    ok(!(await p.$('.tour')), '引导走完关闭');
    await click(tab('chat'), '导航 聊天');
    await click('#btnErrandOpts', '任务设置'); ok(await p.isVisible('.sheet #errands'), '任务设置弹层');
    for (const e of ['latenight', 'breakfast', 'lunch']) await click(`.errand[data-e="${e}"]`, `任务 ${e}`);
    await click('#moreOpts summary', '更多选项');
    await p.fill('#cFee', '99'); await click('#btnCustom', '用我出的题（非法跑腿费）'); ok(await p.isVisible('#toast.show'), '非法跑腿费给提示');
    await p.fill('#cFee', '7'); await click('#btnCustom', '用我出的题'); ok(await p.getAttribute('.errand[data-e="custom"]', 'aria-checked') === 'true', '自定义题被选中');
    await shot('errand-settings');
    await p.keyboard.press('Escape'); ok(!(await p.$('.sheet')), 'Esc 关闭任务设置');
    for (const t of ['diary', 'me', 'chat']) { await click(tab(t), `导航 ${t}`); ok(await p.isVisible(`#tab-${t}`), `${t} 页显示`); }
  }
  if (piece === 'flow') {
    await p.goto(BASE + '/#chat', { waitUntil: 'networkidle' });
    await click('#quick .chip[data-q="lunch"]', '午饭任务');
    for (const a of ['no', 'yes', 'no', 'yes']) {
      await p.waitForSelector('#askCard, .diary-msg', { timeout: 45000 }).catch(() => {});
      if (!(await p.$('#askCard'))) break;
      ok(await inView('#askCard'), '同意卡片自动滚进屏幕');
      await click(a === 'yes' ? '#btnYes' : '#btnNo', `主人回答 ${a}`);
    }
    await p.waitForSelector('.diary-msg', { timeout: 90000 }).then(() => ok(true, '日记卡片发到聊天里'), () => ok(false, '日记卡片发到聊天里'));
    const gap = await p.evaluate(() => { const c = document.querySelector('#chat'); return c.scrollHeight - c.scrollTop - c.clientHeight; }); ok(gap < 4, '聊天自动滚到最新', String(gap));
    const nMsg = await p.$$eval('#chat .msg', (x) => x.length); ok(nMsg >= 10, '聊天里有完整对话', `${nMsg} 条`);
    ok((await p.$$('#chat .badge')).length === 0, '聊天气泡下面没有检查标记');
    ok(!/积分|\bpts\b/.test(await p.textContent('#chat')), '聊天里没有“积分”');
    await click('#chat details.nego summary', '展开商量过程'); ok(await p.isVisible('#chat details.nego .msg.mini'), '商量过程可以展开');
    await layoutCheck('聊天'); await shot('chat');
    await click('.diary-msg .dm-open', '看日记');
    await p.waitForSelector('#journal > .jr', { timeout: 10000 }).then(() => ok(true, '日记出现在自己的日记本里'), () => ok(false, '日记出现在自己的日记本里'));
    ok(!(await p.$('#diaryPick, #truthLine, .jr-tag')), '日记页没有样例切换、核对行或示例标签');
    ok(/¥\d+/.test(await p.textContent('#journal .jr .hl-t')), '日记第一行是结果和金额', await p.textContent('#journal .jr .hl-t'));
    await click('#journal .jr-more summary', '看经过'); ok(await p.isVisible('#journal .jr-more .dc-entry'), '经过展开');
    await layoutCheck('日记'); await shot('diary');
    await click('#journal .jr-share', '分享成图片');
    await p.waitForSelector('.sheet .share-img', { timeout: 15000 }).then(() => ok(true, '分享图生成'), () => ok(false, '分享图生成'));
    const nat = await p.$eval('.sheet .share-img', (i) => [i.naturalWidth, i.naturalHeight]); ok(nat[0] === 1080 && nat[1] > 700, '分享图 1080 宽', nat.join('×'));
    ok(await inView('.sheet'), '分享弹层在屏幕内'); await shot('share');
    const [png] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), click('#btnSave', '保存图片')]); ok(!!png, '能保存 PNG');
    await click('.sheet .share-img', '点图放大'); ok(await p.isVisible('.lightbox'), '放大查看'); await click('.lightbox', '关闭大图');
    await p.keyboard.press('Escape'); ok(!(await p.$('.sheet')), 'Esc 关闭弹层');
    await p.reload({ waitUntil: 'networkidle' }); await click(tab('diary'), '刷新后回到日记'); ok((await p.$$('#journal > .jr')).length === 1 && !(await p.$('#journal .jr-empty')), '刷新后日记还在');
    await click(tab('chat'), '回到聊天'); await click('#quick .chip[data-q="diary"]', '聊天里的“看日记”'); ok(await p.isVisible('#journal .jr'), '能从聊天跳到日记');
  }
  if (piece === 'judge') {
    await p.goto(BASE + '/#diary', { waitUntil: 'networkidle' });
    await p.waitForSelector('#journal .jr-empty', { timeout: 15000 });
    ok(!(await p.$('#journal .jr-tag')) || (await p.$$('#journal .jr')).length === 1, '日记页最多一篇“示例”，没有别的性格的样例');
    await p.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await click('#btnJudge', '页脚“验收清单”'); ok(await inView('.sheet'), '验收清单在屏幕内'); await shot('judge');
    for (const id of ['diary', 'share', 'docs', 'consistency']) {
      await click(`[data-run="${id}"]`, `演示这一步：${id}`);
      await p.waitForFunction((i) => { const r = document.querySelector(`#j-${i} .jres`); return r && !r.querySelector('.spin') && r.textContent.length > 10; }, id, { timeout: 90000 }).catch(() => {});
      const txt = await p.textContent(`#j-${id} .jres`); ok(/通过|Pass/.test(txt) && !/未通过|Not passed/.test(txt), `${id} 实测通过`, txt.slice(0, 90).replace(/\s+/g, ' '));
    }
    await p.waitForSelector('#jSamples .j-sample', { timeout: 15000 }); ok((await p.$$('#jSamples .j-sample')).length === 3, '验收清单里有 3 份样例日记');
    await click('[data-sample="2"]', '打开样例 2'); ok(await p.isVisible('#spCard .hl-t'), '样例日记打开');
    await click('#spMark', '标出事实'); ok(await p.$eval('#spCard', (e) => e.classList.contains('facts-on')), '事实高亮');
    await click('#spEdit', '改错一个字试试');
    await p.evaluate(() => { const el = [...document.querySelectorAll('#spCard .dc-text')].find((x) => /[¥￥]\s?\d/.test(x.textContent)); el.textContent = el.textContent.replace(/[¥￥]\s?(\d+)/, '¥99'); });
    await click('#spRecheck', '重新核对'); await p.waitForTimeout(1500);
    ok(/✗/.test(await p.textContent('#spCheck .fx-sum')), '改出来的错被抓到', (await p.textContent('#spCheck .fx-sum b')).slice(0, 60));
    await shot('sample-planted');
    await click('#spBack', '回到验收清单'); await p.waitForSelector('#jSamples', { timeout: 8000 });
    await p.fill('#jLine', '行吧。¥5，12:15。'); await click('#jGuess', '猜一猜');
    await p.waitForTimeout(800); ok(/高冷|Cool/.test(await p.textContent('#j-live .jres')), '现场一句高冷话被认出');
    await shot('judge-done');
    await click('.sheet .close', '关闭验收清单');
    await p.goto(BASE + '/judge', { waitUntil: 'networkidle' }); await p.waitForSelector('.sheet .jstep', { timeout: 8000 }).then(() => ok(true, '/judge 直接打开验收清单'), () => ok(false, '/judge 直接打开验收清单'));
    ok(!(await p.$('.onboard')), '/judge 不被开场介绍挡住');
  }
  if (piece === 'lab') {
    await p.goto(BASE + '/lab', { waitUntil: 'networkidle' }); await p.waitForSelector('#perTbl tbody tr');
    await layoutCheck('测评实验室'); await shot('lab');
    const n0 = (await p.$$('#lineTbl tbody tr')).length; ok(n0 >= 90, '句子表', `${n0} 行`);
    await p.selectOption('#fP', 'gaoleng'); ok((await p.$$('#lineTbl tbody tr')).length < n0, '按性格筛选');
    await p.selectOption('#fK', 'adversarial'); await p.selectOption('#fR', 'ok'); await p.fill('#fQ', '');
    await p.selectOption('#fP', ''); await p.selectOption('#fK', ''); await p.selectOption('#fR', '');
    await click('#lineTbl tbody tr', '点一行看细节'); ok(await p.isVisible('.sheet'), '细节弹层'); await p.keyboard.press('Escape');
    for (const bt of ['#btnCsv', '#btnJson']) { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), click(bt, bt)]); ok(!!d, `${bt} 下载`); }
    const h1 = await p.textContent('h1'); await click('#btnLang', '语言'); ok(h1 !== (await p.textContent('h1')), '实验室语言切换');
    await click('a.btn.ghost', '返回 App'); ok(new URL(p.url()).pathname === '/', '回到首页');
  }
  if (piece === 'guide') {
    await p.goto(BASE + '/guide', { waitUntil: 'networkidle' }); await p.waitForSelector('#rubric tbody tr');
    await layoutCheck('一页说明'); await shot('guide');
    ok((await p.$$('#rubric tbody tr')).length === 4, '验收对照表 4 行'); ok(!!(await p.$('#diagram svg')), '原理图');
    const h1 = await p.textContent('h1'); await click('#btnLang', '语言'); ok(h1 !== (await p.textContent('h1')), '说明页语言切换');
  }
  ok(errs.length === 0, '页面没有报错', errs.slice(0, 3).join(' | '));
} catch (e) { ok(false, '测试异常', e.message.split('\n')[0]); await shot('crash').catch(() => {}); } finally { await b.close(); }
fs.appendFileSync('shots/e2e/results.txt', `${notes.join('\n')}\n`);
console.log(`== ${tag}: PASS ${pass} · FAIL ${fail}`);
process.exit(fail ? 1 : 0);
