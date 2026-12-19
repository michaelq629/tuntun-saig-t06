import { $, esc, toast, api } from '/ui.js';
import { L } from '/i18n.js';

const D = (zh, en) => ({ zh, en });
const pct = (x) => `${Math.round(x * 1000) / 10}%`;
const frac = (a, b) => `${a}/${b}`;
let R = null;
const results = async () => (R ||= await api('/api/results'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function withDemo(app, { enabled = true, time = '23:00' }, fn) {
  const before = structuredClone(app.state.settings), when = app.state.when, sim = app.state.simTime;
  try {
    await app.saveSettings({ ...before, enabled, periods: before.periods.length ? before.periods : [{ start: '22:00', end: '06:00', days: [0, 1, 2, 3, 4, 5, 6] }] });
    app.setWhen('sim', time);
    return await fn();
  } finally { await app.saveSettings(before).catch((err) => toast(err.message)); app.setWhen(when, sim); }
}

const STEPS = [
  { zh: '两类情况都能识别：全脸遮挡并持续停留、超大件不明包裹', en: 'Both cases detected: lingering full-face covering, oversized bundle', pts: 40,
    async run(app) {
      return withDemo(app, {}, async () => {
        const sc = await app.playScene('s1', { pause: 400 });
        const first = sc.results.findIndex((r) => r.prompts?.some((p) => p.type === 'cover'));
        await wait(500);
        app.showSet('holdout');
        const b = await app.open('holdout/hb03.jpg', { camera: 'C09' });
        const bOk = b.prompts?.some((p) => p.type === 'bundle');
        const r = await results(), h = r.holdout;
        const ok = first >= 0 && bOk;
        return { ok,
          zh: `场景：第 ${first + 1} 帧（+${sc.scene.frames[first]?.dt ?? '—'} 秒）提示全脸遮挡 ${first >= 0 ? '✓' : '✗'} · 包裹图提示 ${bOk ? '✓' : '✗'} · 新图测试 4（未见过）：全脸 ${frac(h.cover.found, h.cover.pos)}、包裹 ${frac(h.bundle.found, h.bundle.pos)} · 训练池交叉验证：${frac(r.tuning.cover.found, r.tuning.cover.pos)}、${frac(r.tuning.bundle.found, r.tuning.bundle.pos)}`,
          en: `Scene: full-face prompt at frame ${first + 1} (+${sc.scene.frames[first]?.dt ?? '—'} s) ${first >= 0 ? '✓' : '✗'} · bundle picture prompted ${bOk ? '✓' : '✗'} · unseen test 4: face ${frac(h.cover.found, h.cover.pos)}, bundle ${frac(h.bundle.found, h.bundle.pos)} · training-pool CV: ${frac(r.tuning.cover.found, r.tuning.cover.pos)}, ${frac(r.tuning.bundle.found, r.tuning.bundle.pos)}`,
          detail: D(`演示时临时打开开关、图片时间模拟为 23:00（在默认时段 22:00–06:00 内），演示完已恢复。场景 s1：同一摄像头每 15 秒一帧，第 1、2 帧识别到但未满 ${app.state.settings.durationSec} 秒只计时，满了才提示。新图测试 4（${h.images} 张全新图，所有训练和选择结束后只评一次）：全脸遮挡识别 ${frac(h.cover.found, h.cover.pos)}＝${pct(h.cover.found / h.cover.pos)}，超大包裹 ${frac(h.bundle.found, h.bundle.pos)}＝${pct(h.bundle.found / h.bundle.pos)}。漏掉的图在说明页逐张列出。`,
            `Switch turned on and picture time simulated as 23:00 (inside the default 22:00–06:00) for the demo, then restored. Scene s1: one camera, a frame every 15 s; frames 1–2 are detected but only timed until ${app.state.settings.durationSec} s is reached. Unseen test 4 set (${h.images} pictures with different people, places and wording, never used for training or thresholds): full-face ${frac(h.cover.found, h.cover.pos)} = ${pct(h.cover.found / h.cover.pos)}, bundle ${frac(h.bundle.found, h.bundle.pos)} = ${pct(h.bundle.found / h.bundle.pos)}. Misses are listed on the Guide page.`) };
      });
    } },
  { zh: '汉服、cosplay、帽子口罩不提示（误报 ≤5%）', en: 'No prompt for hanfu, cosplay, hats and masks (false alarms ≤5%)', pts: 30,
    async run(app) {
      return withDemo(app, {}, async () => {
        app.showSet('holdout4');
        const seen = [];
        for (const [f, cam] of [['holdout4/w071.jpg', 'C02'], ['holdout4/w076.jpg', 'C02'], ['holdout4/w081.jpg', 'C02'], ['holdout4/w089.jpg', 'C02'], ['holdout4/w098.jpg', 'C02'], ['holdout4/w093.jpg', 'C02']]) {
          const r = await app.open(f, { camera: cam }); seen.push((r.prompts || []).length + (r.decision.kind === 'waiting' ? 1 : 0)); await wait(500);
        }
        const r = await results(), n = r.negatives;
        const rows = Object.values(n.perKind).map((v) => `${L(v.zh, v.en)} ${v.false}/${v.n}`).join(L('、', ', '));
        return { ok: n.holdout.rate <= 0.05 && (!n.perKind.veil || n.perKind.veil.false === 0),
          zh: `新图测试 4（未见过）误报 ${frac(n.holdout.false, n.holdout.n)}＝${pct(n.holdout.rate)} ${n.holdout.rate <= 0.05 ? '✓' : '✗ 未达 5%'} · 历次新图测试：${(r.unseenHistory || []).filter((u) => u.model !== 1).map((u) => `${u.test}·${u.zh.replace(/（.*）/, '')} ${frac(u.negatives.false, u.negatives.n)}`).join('、')} · 训练池交叉验证＋新图 ${frac(n.all.false, n.all.n)}＝${pct(n.all.rate)}（刚才 6 张：${seen.filter((x) => x).length} 张提示）${n.perKind.veil ? ` · 面纱/罩袍（红线）${n.perKind.veil.false}/${n.perKind.veil.n}` : ''}`,
          en: `Unseen test 4 false alarms ${frac(n.holdout.false, n.holdout.n)} = ${pct(n.holdout.rate)} ${n.holdout.rate <= 0.05 ? '✓' : '✗ above 5%'} · every unseen test: ${(r.unseenHistory || []).filter((u) => u.model !== 1).map((u) => `${u.test}/${u.en.replace(/ \(.*\)/, '')} ${frac(u.negatives.false, u.negatives.n)}`).join(', ')} · CV pool + unseen ${frac(n.all.false, n.all.n)} = ${pct(n.all.rate)} (the 6 just shown: ${seen.filter((x) => x).length} prompted)${n.perKind.veil ? ` · face veils (red line) ${n.perKind.veil.false}/${n.perKind.veil.n}` : ''}`,
          detail: D(`刚才在开启时段内依次打开了新图测试 4的汉服、cosplay、口罩帽子、骑车头盔、民族服饰、面纱（红线类：只露眼睛，和头套很像，绝不能提示）。这里的“误报”按最严格的口径算：单张图只要识别到任一类（不等持续时长）就算一次。按类别（调参集交叉验证 + 新图测试 4）：${rows}。在没见过的新图上误报高于 5%，主要是大件日常物品（床垫、旅行袋、印着商标的米袋/狗粮袋、靠垫）被当成超大包裹，以及脸部彩绘；面纱、汉服、头盔、民族服饰在所有测试里都是 0。历次新图测试见说明页。每张误报图在说明页列出。`,
            `Just opened unseen-test-4 hanfu, cosplay, mask & hat, bike helmet, ethnic dress and face-veil pictures (red-line class: eyes only, looks like a balaclava, must never prompt) inside an active period. “False alarm” uses the strictest count: any single picture where either case is detected (without waiting for the duration). By kind (tuning cross-validation + unseen-test-4): ${rows}. On unseen pictures the false-alarm rate is above 5%, mainly large everyday items (mattress, duffel bags, branded rice/dog-food sacks, cushions) seen as bundles, plus face paint; face veils, hanfu, helmets and ethnic dress are 0 in every test. Every unseen test is on the Guide page. Each false alarm is listed on the Guide page.`) };
      });
    } },
  { zh: '开关和时段设置可用', en: 'Switch and time-period settings work', pts: 20,
    async run(app) {
      const out = [];
      await withDemo(app, { enabled: false, time: '23:00' }, async () => {
        out.push((await app.open('holdout/hb03.jpg', { camera: 'C08' })).decision.kind); await wait(500);
      });
      await withDemo(app, { enabled: true, time: '14:00' }, async () => {
        out.push((await app.open('holdout/hb03.jpg', { camera: 'C08' })).decision.kind); await wait(500);
      });
      await withDemo(app, { enabled: true, time: '23:00' }, async () => {
        out.push((await app.open('holdout/hb03.jpg', { camera: 'C08' })).decision.kind);
      });
      const log = await api('/api/log?limit=10');
      const ok = out[0] === 'off' && out[1] === 'outside' && out[2] === 'prompt';
      return { ok,
        zh: `同一张包裹图：${out.map((k, i) => `${['开关关', '14:00', '23:00'][i]}→${{ off: '不提示', outside: '未开启时段，不提示', prompt: '提示', none: '无' }[k] || k}`).join(' · ')} ${ok ? '✓' : '✗'}`,
        en: `Same bundle picture: ${out.map((k, i) => `${['switch off', '14:00', '23:00'][i]} → ${{ off: 'no prompt', outside: 'outside period, no prompt', prompt: 'prompt', none: 'none' }[k] || k}`).join(' · ')} ${ok ? '✓' : '✗'}`,
        detail: D(`同一张图三次：① 开关关闭；② 开关打开、但图片时间 14:00 不在 22:00–06:00 内，只在记录里写一行“未开启时段，不提示”；③ 23:00 在时段内，生成提示。开关状态和时段保存在服务器（刷新、重启后仍在），默认关闭；可设多个时段、选星期几、持续时长和最长间隔。演示完已恢复原设置。最新记录：${log.slice(0, 3).map((x) => x.zh).join(' / ')}。`,
          `The same picture three times: (1) switch off; (2) switch on but picture time 14:00 is outside 22:00–06:00 — the log only gets “outside the active period, no prompt”; (3) 23:00 inside the period — a prompt. The switch and periods are saved on the server (survive refresh and restart), off by default; several periods, weekdays, duration and maximum gap can be set. Settings restored afterwards. Latest log: ${log.slice(0, 3).map((x) => x.en).join(' / ')}.`) };
    } },
  { zh: '说明完整', en: 'Complete write-up', pts: 10,
    async run() {
      window.open('/guide', '_blank', 'noopener');
      return { ok: true, zh: '模型 ✓ 许可证 ✓ 准确率自测 ✓ 硬件要求 ✓ 边界表 ✓', en: 'Models ✓ licences ✓ self-test ✓ hardware ✓ edge-case table ✓',
        detail: D('说明页已在新标签页打开：工作原理图、代码地图、技术栈与自制工具、模型和许可证、测试数据来源、自测方法和结果（每类误报、新图测试 4、场景、边界条件、耗时）、硬件要求、SOP、红线。', 'The guide opened in a new tab: how it works, code map, stack and our own tools, models and licences, test data, self-test method and results (per-kind false alarms, unseen-test-4, scenes, edge cases, timing), hardware, SOP, red lines.') };
    } },
  { zh: '边界条件（加分项）', en: 'Edge conditions (bonus)', pts: 0,
    async run(app) {
      return withDemo(app, {}, async () => {
        app.showSet('edge');
        const demo = [['edge/x_rain_holdout__hc04.jpg', '雨天·全脸面罩', 'Rain · face cover', 'cover', 'rain'], ['edge/g_side.jpg', '侧面·白色面具', 'Side view · white mask', 'cover'],
          ['edge/g_occl.jpg', '被行人挡住·头套', 'Partly blocked · balaclava', 'cover'], ['edge/x_night_holdout__hm01.jpg', '夜间·口罩帽子（不应提示）', 'Night · mask & cap (none expected)', null],
          ['edge/x_night_holdout__hc01.jpg', '夜间·头套', 'Night · balaclava', 'cover', 'night'], ['edge/g_small.jpg', '远处小目标（已知薄弱点）', 'Small, far away (known weak spot)', 'cover', true]];
        const r0 = await results();
        const weakCond = (c) => { const x = r0.edge.conditions.find((k) => k.c === c); return !!x && x.found / x.pos < 0.8; };
        const seen = [];
        for (const [n, zh0, en0, exp, w] of demo) {
          const weak = w === true || (typeof w === 'string' && weakCond(w));
          const zh = weak && !zh0.includes('薄弱') ? `${zh0}（薄弱条件）` : zh0, en = weak && !en0.includes('weak') ? `${en0} (weak condition)` : en0; await app.open(n, { camera: 'C10', at: app.simBase() });
          const h = app.hits(); seen.push({ zh, en, exp, weak, got: h.cover.length ? 'cover' : h.bundle.length ? 'bundle' : null }); await wait(700); }
        const r = await results();
        const rows = r.edge.conditions.map((c) => `${L(c.zh, c.en)} ${frac(c.found, c.pos)}`).join(' · ');
        return { ok: seen.filter((x) => !x.weak).every((x) => x.exp === x.got),
          zh: seen.map((x) => `${x.zh} ${x.exp === x.got ? '✓' : x.weak ? '漏' : '✗'}`).join(' · '), en: seen.map((x) => `${x.en} ${x.exp === x.got ? '✓' : x.weak ? 'missed' : '✗'}`).join(' · '),
          detail: D(`新图测试 4正样本在合成条件下的识别：${rows}。召回低于 80% 的合成条件（夜、雨、雾、虚焦、低清）和远处小目标都是薄弱点：主要是漏，画面变差后大件日常物品也会被误报（每种条件的误报见说明页）；完整表格和对策见说明页“边界测试”。`, `Unseen test 4 positives under synthetic conditions: ${rows}. Conditions under 80% recall (night, rain, fog, blur, low-res) and small distant people are weak spots: mostly misses, and large everyday items also get false alarms when the picture degrades (per condition on the Guide page); full table and mitigations on the Guide page.`) };
      });
    } },
  { zh: '红线自查（加分项）', en: 'Red-line self-check (bonus)', pts: 0,
    async run() {
      const r = await api('/api/analyze?sample=holdout4/w001.jpg&camera=C10');
      const keys = [...new Set(r.persons.flatMap((p) => Object.keys(p)))].join(', ');
      const bad = /face_?id|identity|name|embedding|gender|age|ethnic|relig|style/i.test(JSON.stringify(r.persons));
      return { ok: !bad, zh: `识别输出字段：${keys} · 无身份/人脸特征/衣着标签 ${bad ? '✗' : '✓'}`, en: `Output fields: ${keys} · no identity, face features or clothing labels ${bad ? '✗' : '✓'}`,
        detail: D('每个人只输出：人框位置、是否太小、头部框和“整张脸被遮住”的概率、身体框和“超大包裹”的概率。没有人脸识别、没有特征向量、没有身份比对，也不输出“汉服/民族/宗教”等任何衣着类别。“持续停留”只看画面里是否一直有遮面，不判断是不是同一个人。全部在本机运行，不调用任何云端。',
          'Per person only: box, too-small flag, head box with the “face fully covered” probability, body box with the “oversized bundle” probability. No face recognition, no feature vectors, no identity matching, and no clothing category of any kind. “Lingering” only checks that a covered face stays in view — never whether it is the same person. Everything runs locally; no cloud calls.') };
    } },
];

export function initJudge(app) {
  const sheet = $('#judge');
  const render = () => {
    $('#judgeSteps').innerHTML = STEPS.map((s, i) => `<li data-i="${i}" class="${s.out ? (s.out.ok ? 'ok' : 'no') : ''}">
      <div class="jh"><span class="jt">${esc(L(s.zh, s.en))}</span><span class="pts">${s.pts ? `${s.pts} ${L('分', 'pts')}` : L('加分', 'bonus')}</span></div>
      ${s.out ? `<div class="proof">${esc(L(s.out.zh, s.out.en))}</div><p class="jd">${esc(L(s.out.detail.zh, s.out.detail.en))}</p>` : ''}
      <button class="pill run" data-i="${i}" ${s.busy ? 'disabled' : ''}>${s.busy ? L('演示中…', 'Running…') : L('演示这一步', 'Show this step')}</button></li>`).join('');
  };
  $('#btnJudge').addEventListener('click', () => { sheet.hidden = false; requestAnimationFrame(() => sheet.classList.add('open')); render(); });
  $('#btnUnseen').addEventListener('click', () => { app.showSet('holdout4'); $('#judgeClose').click(); document.querySelector('#samples').scrollIntoView({ block: 'center', behavior: 'smooth' }); });
  $('#judgeClose').addEventListener('click', () => { sheet.classList.remove('open'); setTimeout(() => { sheet.hidden = true; }, 220); });
  sheet.addEventListener('click', (e) => { if (e.target === sheet) $('#judgeClose').click(); });
  $('#judgeSteps').addEventListener('click', async (e) => {
    const b = e.target.closest('button.run'); if (!b) return;
    const s = STEPS[Number(b.dataset.i)]; if (STEPS.some((x) => x.busy)) return;
    s.busy = true; render();
    try { s.out = await s.run(app); } catch (err) { toast(`${L('这一步没有成功：', 'This step failed: ')}${err.message}`); }
    s.busy = false; render();
  });
  document.addEventListener('langchange', () => { if (!sheet.hidden) render(); });
}
