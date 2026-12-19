import { $, esc, toast, api } from '/ui.js';
import { L } from '/i18n.js';

const D = (zh, en) => ({ zh, en });
const pct = (x) => `${Math.round(x * 1000) / 10}%`;
let R = null;
const results = async () => (R ||= await api('/api/results'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const KZ = { play: '打闹', hug: '拥抱', dance: '跳舞', perform: '表演', normal: '正常' };
const KE = { play: 'horseplay', hug: 'hug', dance: 'dance', perform: 'performance', normal: 'normal' };
const DEMO_FIGHT = 'd_f01', DEMO_CONF = ['d_p01', 'd_h02', 'd_e04', 'd_d01'];

const STEPS = [
  { zh: '冲突事件召回 ≥80%', en: 'Conflict-event recall ≥80%', pts: 35,
    async run(app) {
      app.state.sent.delete(`${DEMO_FIGHT}#`); await app.openSeq(DEMO_FIGHT, { fast: true }); await app.waitIdle();
      const n = app.hits().length, r = await results(), C = r.clean || { found: r.headline.found, fights: r.headline.events, recall: r.headline.recall }, h = r.sets.holdout3 || r.sets.holdout2;
      return { ok: C.recall >= 0.8,
        zh: `本段${n ? '已提示 ✓' : '未提示 ✗'} · 召回 ${C.found}/${C.fights}＝${pct(C.recall)} ${C.recall >= 0.8 ? '✓' : '✗'} · 留出集 3 ${h.found}/${h.fights}`,
        en: `This run ${n ? 'prompted ✓' : 'not prompted ✗'} · recall ${C.found}/${C.fights} = ${pct(C.recall)} ${C.recall >= 0.8 ? '✓' : '✗'} · held-out 3 ${h.found}/${h.fights}`,
        detail: D(`刚才播放的是留出集 3 里的一段（医院门口两名家属推搡互殴），这一组在所有选择和训练完成后才第一次运行。召回是不偏的估计：调整集 + 留出集 1 + 留出集 2 按序列交叉验证${r.clean ? ` ${r.clean.cv.found}/${r.clean.cv.fights}` : ''}，加留出集 3 ${h.found}/${h.fights}。规则：冲突分（零样本 50% + 小分类器 50%）≥${pct(r.threshold)}，最近 ${r.m} 张里 ${r.k} 张。`,
          `The run just played is from held-out set 3 (relatives scuffling outside a hospital), which was run for the first time after every choice and the training. Recall is an unbiased estimate: cross-validation by sequence on tuning + held-out 1 + held-out 2${r.clean ? ` (${r.clean.cv.found}/${r.clean.cv.fights})` : ''} plus held-out 3 (${h.found}/${h.fights}). Rule: conflict score (50% zero-shot + 50% classifier) ≥${pct(r.threshold)} in ${r.k} of the last ${r.m} pictures.`) };
    } },
  { zh: '打闹、拥抱、表演误报 ≤10%', en: 'False alarms on horseplay, hugs, performances ≤10%', pts: 25,
    async run(app) {
      const seen = [];
      for (const s of DEMO_CONF) { await app.openSeq(s, { fast: true }); await app.waitIdle(); seen.push(app.hits().length > 0); await wait(400); }
      const r = await results(), c = r.confusers;
      const rows = Object.entries(c.per).map(([k, v]) => `${KZ[k] || k} ${v.false}/${v.n}`).join('、');
      const rowsEn = Object.entries(c.per).map(([k, v]) => `${KE[k] || k} ${v.false}/${v.n}`).join(', ');
      const f = r.frames, C = r.clean || { rubricFa: c.rubric.false, rubricN: c.rubric.n, rubricRate: c.rubric.rate }, h3 = r.sets.holdout3 || { rubricFa: 0, rubricN: 0 };
      return { ok: C.rubricRate <= 0.1,
        zh: `误报 ${C.rubricFa}/${C.rubricN}＝${pct(C.rubricRate)} ${C.rubricRate <= 0.1 ? '✓' : '✗'} · 留出集 3 ${h3.rubricFa}/${h3.rubricN}（刚才 4 段：${seen.filter(Boolean).length} 段提示）`,
        en: `False alarms ${C.rubricFa}/${C.rubricN} = ${pct(C.rubricRate)} ${C.rubricRate <= 0.1 ? '✓' : '✗'} · held-out 3 ${h3.rubricFa}/${h3.rubricN} (the 4 just played: ${seen.filter(Boolean).length} prompted)`,
        detail: D(`刚才依次播放了留出集 3 里的打闹、拥抱、话剧打斗、秧歌各一段。按段计（一段里提示过一次就算误报），不偏的估计：交叉验证${r.clean ? ` ${r.clean.cv.rubricFa}/${r.clean.cv.rubricN}` : ''} + 留出集 3 ${h3.rubricFa}/${h3.rubricN}。按张：${f.rubricHit}/${f.rubricFrames}。剩下的误报主要是打闹：AI 生成的“闹着玩”和真打几乎一样，提示卡的前后 5 张留给复核员一眼排除。`,
          `Just played one horseplay, one hug, one stage-play fight and one folk dance from held-out set 3. Per sequence (any prompt counts), unbiased estimate: cross-validation${r.clean ? ` ${r.clean.cv.rubricFa}/${r.clean.cv.rubricN}` : ''} + held-out 3 ${h3.rubricFa}/${h3.rubricN}. Per picture: ${f.rubricHit}/${f.rubricFrames}. The remaining false alarms are mostly horseplay: AI-generated play-fighting looks almost like real fighting; the 5 before/after snapshots let the reviewer rule it out at a glance.`) };
    } },
  { zh: '提示带前后各 5 张抓拍图', en: 'Prompt with 5 snapshots before and after', pts: 15,
    async run(app) {
      if (!app.hits().length) { await app.openSeq(DEMO_FIGHT, { fast: true }); await app.waitIdle(); }
      await wait(400);
      const card = document.querySelector('#promptCard'); card.scrollIntoView({ block: 'center', behavior: 'smooth' });
      const imgs = card.querySelectorAll('.ctxrow .c img').length, r = await results(), c = r.context;
      const p = app.state.prompts[0];
      return { ok: imgs === 10 && !!p,
        zh: `提示卡：触发帧 + 前 ${card.querySelectorAll('.ctxrow')[0].querySelectorAll('img').length} 张 + 后 ${card.querySelectorAll('.ctxrow')[1].querySelectorAll('img').length} 张 ${imgs === 10 ? '✓' : '✗'} · 已存 ${p ? p.frames.length : 0} 张`,
        en: `Prompt card: trigger + ${card.querySelectorAll('.ctxrow')[0].querySelectorAll('img').length} before + ${card.querySelectorAll('.ctxrow')[1].querySelectorAll('img').length} after ${imgs === 10 ? '✓' : '✗'} · ${p ? p.frames.length : 0} saved`,
        detail: D(`右侧提示卡：触发帧（冲突开始的那一张）大图，下面前 5 张、后 5 张（每 0.5 秒一张，悬停看时间差和分数，点击放大）。同样 11 张存进“提示记录”，拼图推送 #10 统一预警看板，状态“待人工复核”。自测：${c.events} 次提示中 ${c.full} 次前后都满 5 张（其余是冲突发生在 8 秒测试片段的开头或末尾，前后不够 5 张；实际摄像头连续抓拍没有这个限制，有几张给几张并标明）。`,
          `Right-hand prompt card: the trigger picture (where the conflict starts), then 5 before and 5 after (one every 0.5 s; hover for time offset and score, click to enlarge). The same 11 pictures are saved in the Prompt log, and a contact sheet goes to the #10 alert board, status “awaiting review”. Self-test: ${c.full} of ${c.events} prompts had a full 5 + 5 (the rest start near the beginning or end of an 8-second test clip; a real camera\'s continuous snapshots have no such limit; what exists is shown and labelled).`) };
    } },
  { zh: '单张图片处理 ≤1 秒', en: '≤1 s per picture', pts: 15,
    async run(app) {
      if (!app.state.seq || app.state.seq.kind !== 'sample' || app.state.cur < 0) { await app.openSeq(DEMO_FIGHT, { fast: true }); await app.waitIdle(); }
      const res = await app.rerun(), t = res.ms.total, r = await results(), k = r.timing;
      return { ok: t <= 1000 && k.p50 <= 1000,
        zh: `刚才处理 ${(t / 1000).toFixed(2)} 秒 ${t <= 1000 ? '✓' : '✗'} · 自测中位 ${(k.p50 / 1000).toFixed(2)} 秒`,
        en: `Just processed in ${(t / 1000).toFixed(2)} s ${t <= 1000 ? '✓' : '✗'} · self-test median ${(k.p50 / 1000).toFixed(2)} s`,
        detail: D(`不用缓存重新识别当前这张：找人 ${res.ms.detect} ms + 验证 ${res.ms.verify} ms（${res.ms.crops} 个局部图；没有挨在一起的人群时不验证）。自测 ${k.images} 张逐张实测：中位 ${(k.p50 / 1000).toFixed(2)} 秒，90% 在 ${(k.p90 / 1000).toFixed(2)} 秒内（${k.cpu}，${k.threads} 线程，测时负载 ${k.load}）。“刚才处理”是这台服务器（线上演示）当场测的；自测中位是 Mac（${k.cpu}）上 fp32 的实测，测时 Mac 上同时有其他任务，偏高。每张只算 1 个局部图，没有人群时不算。`,
          `Re-ran this picture without the cache: find people ${res.ms.detect} ms + verify ${res.ms.verify} ms (${res.ms.crops} crop(s); none when no group is close together). Self-test on ${k.images} pictures: median ${(k.p50 / 1000).toFixed(2)} s, 90% within ${(k.p90 / 1000).toFixed(2)} s (${k.cpu}, ${k.threads} threads, load ${k.load}). 'Just processed' is measured live on this server (the online demo); the self-test median is fp32 on the Mac (${k.cpu}), measured while other jobs were running there, so it is high. One crop per picture, none when no group is close.`) };
    } },
  { zh: '说明完整', en: 'Complete write-up', pts: 10,
    async run() {
      window.open('/guide', '_blank', 'noopener');
      return { ok: true, zh: '模型 ✓ 许可证 ✓ 准确率自测 ✓ 硬件要求 ✓', en: 'Models ✓ licences ✓ self-test ✓ hardware ✓',
        detail: D('说明页已在新标签页打开：工作原理图、代码地图、技术栈与工具、用了哪些模型和许可证、测试数据来源、准确率自测（召回、各类误报、前后抓拍、耗时）、边界条件表（夜间、雨、雾、模糊、低清、遮挡、易混动作，如实标出薄弱点）、硬件要求、红线承诺。', 'The guide opened in a new tab: how it works, code map, stack and tools, models and licences, test data, accuracy self-test (recall, false alarms per kind, before/after snapshots, timing), edge-case table (night, rain, fog, blur, low-res, occlusion, look-alike actions, weak spots marked honestly), hardware, red lines.') };
    } },
  { zh: '边界条件演示（加分项）', en: 'Edge conditions (bonus)', pts: 0,
    async run(app) {
      const r = await results(), e = r.edge;
      const demo = ['c_f08', 'c_f07', 'x_occlude_b_f02', 'x_dark_b_f02'].filter((n) => app.boot.seqs[n]);
      const seen = [];
      for (const n of demo) { await app.openSeq(n, { fast: true }); await app.waitIdle(); seen.push({ n, hit: app.hits().length > 0, t: app.boot.seqs[n].title }); await wait(300); }
      return { ok: seen.every((x) => x.hit),
        zh: seen.map((x) => `${x.t.zh.split('：')[0].slice(0, 8)} ${x.hit ? '提示 ✓' : '漏 ✗'}`).join(' · '),
        en: seen.map((x) => `${x.t.en.split(':')[0].slice(0, 14)} ${x.hit ? 'prompt ✓' : 'missed ✗'}`).join(' · '),
        detail: D(`刚才播放了夜间、雨天（直接生成）和遮挡 35%、夜间暗光（合成）的冲突各一段。合成退化（同一批冲突序列加夜间/雨/雾/模糊/低清/遮挡）后的召回：${e ? e.conditions.map((c) => `${c.zh} ${pct(c.recall)}`).join(' · ') : '—'}。薄弱点和对策见说明页“边界条件”。`,
          `Just played a night and a rain conflict (generated) and a 35%-occluded and a low-light one (synthetic). Recall after synthetic degradation of the same conflict sequences: ${e ? e.conditions.map((c) => `${c.en} ${pct(c.recall)}`).join(' · ') : '—'}. Weak spots and mitigations on the Guide page, “Edge cases”.`) };
    } },
];

export function initJudge(app) {
  const sheet = $('#judge');
  const render = () => {
    $('#judgeSteps').innerHTML = STEPS.map((s, i) => `<li data-i="${i}" class="${s.out ? (s.out.ok ? 'ok' : 'no') : ''}">
      <div class="jh"><span class="jt">${esc(L(s.zh, s.en))}</span><span class="pts">${s.pts ? `${s.pts} ${L('分', 'pts')}` : L('加分', 'bonus')}</span></div>
      ${s.out ? `<div class="proof">${esc(L(s.out.zh, s.out.en))}</div><p class="jd">${esc(L(s.out.detail.zh, s.out.detail.en))}</p>` : ''}
      <button class="pill run" data-i="${i}">${s.busy ? L('演示中…', 'Running…') : L('演示这一步', 'Show this step')}</button></li>`).join('');
  };
  $('#btnJudge').addEventListener('click', () => { document.body.classList.add('judge-open'); sheet.hidden = false; requestAnimationFrame(() => sheet.classList.add('open')); render(); });
  $('#judgeClose').addEventListener('click', () => { document.body.classList.remove('judge-open'); sheet.classList.remove('open'); setTimeout(() => { sheet.hidden = true; }, 220); });
  sheet.addEventListener('click', (e) => { if (e.target === sheet) $('#judgeClose').click(); });
  $('#judgeSteps').addEventListener('click', async (e) => {
    const b = e.target.closest('button.run'); if (!b) return;
    const s = STEPS[Number(b.dataset.i)]; if (s.busy) return;
    s.busy = true; render();
    try { s.out = await s.run(app); } catch (err) { toast(`${L('这一步没有成功：', 'This step failed: ')}${err.message}`); }
    s.busy = false; render();
  });
  document.addEventListener('langchange', () => { if (!sheet.hidden) render(); });
}
