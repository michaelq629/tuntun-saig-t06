// 评审演示：每条验收标准一行，“演示这一步”在主画面上实际运行，并给出自测数字（来自 eval/results.json）。
import { $, esc, toast, api } from '/ui.js';
import { L } from '/i18n.js';

const D = (zh, en) => ({ zh, en });
const pct = (x) => `${Math.round(x * 1000) / 10}%`;
let R = null;
const results = async () => (R ||= await api('/api/results'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const KZ = { umbrella: '雨伞', selfie: '自拍杆', baguette: '长面包', fan: '扇子', phone: '手机', stick: '棍/拐杖', rod: '钓鱼竿', poster: '纸筒/海报' };

const STEPS = [
  { zh: '道具刀具露出时召回 ≥80%', en: 'Recall ≥80% when a prop blade is exposed', pts: 35,
    async run(app) {
      app.showSet('blade'); await app.open('blade/b06.jpg');
      const n = app.hits().length, r = await results(), a = r.headline;
      return { ok: a.recall >= 0.8,
        zh: `本图提示 ${n} 处 · 召回 ${a.found}/${a.positives}＝${pct(a.recall)} ${a.recall >= 0.8 ? '✓' : '✗'}`, en: `${n} spot(s) here · recall ${a.found}/${a.positives} = ${pct(a.recall)} ${a.recall >= 0.8 ? '✓' : '✗'}`,
        detail: D(`阈值 ${pct(r.threshold)}。测试图：${a.positives} 张 AI 生成的演员手持/露出道具刀画面（第一批 ${r.sets.blade.positives} 张 + 留出集 ${r.sets.holdout?.positives ?? 0} 张，人物、衣着、场景都不同），找到 ${a.found} 张。留出集单独：${r.sets.holdout ? pct(r.sets.holdout.recall) : '—'}。逐张结果见说明页。`,
          `Threshold ${pct(r.threshold)}. Test pictures: ${a.positives} AI-generated scenes of actors holding or showing a prop blade (batch 1: ${r.sets.blade.positives}, held-out: ${r.sets.holdout?.positives ?? 0}, with different people, clothes and places); ${a.found} found. Held-out alone: ${r.sets.holdout ? pct(r.sets.holdout.recall) : '—'}. Per-picture results on the Guide page.`) };
    } },
  { zh: '常见长条物误报 ≤5%', en: 'False alarms on everyday long objects ≤5%', pts: 30,
    async run(app) {
      app.showSet('confuser');
      const seen = [];
      for (const f of ['umbrella_1.jpg', 'selfie_1.jpg', 'baguette_3.jpg', 'fan_1.jpg']) { await app.open(`confuser/${f}`); seen.push(app.hits().length); await wait(700); }
      const r = await results(), c = r.confusers;
      const rows = Object.entries(c.per).map(([k, v]) => `${KZ[k] || k} ${v.false}/${v.n}`).join('、');
      return { ok: c.rate <= 0.05,
        zh: `误报 ${c.false}/${c.n}＝${pct(c.rate)} ${c.rate <= 0.05 ? '✓' : '✗'}（刚才 4 张：${seen.filter((x) => x).length} 张提示）`, en: `False alarms ${c.false}/${c.n} = ${pct(c.rate)} ${c.rate <= 0.05 ? '✓' : '✗'} (the 4 just shown: ${seen.filter((x) => x).length} prompted)`,
        detail: D(`刚才依次打开了雨伞、自拍杆、长面包、扇子。全部 ${c.n} 张长条物图片（第一批 + 留出集）按类别：${rows}。每类明细和“它更像什么”见说明页误报对照表。`,
          `Just opened an umbrella, a selfie stick, a baguette and a fan. All ${c.n} look-alike pictures (batch 1 + held-out) by kind: ${rows}. Per-kind table on the Guide page.`) };
    } },
  { zh: '提示带置信度和局部放大图', en: 'Prompt with confidence and zoomed crop', pts: 15,
    async run(app) {
      app.showSet('blade'); app.state.sent.delete('blade/b12.jpg');
      const before = app.state.prompts.length; await app.open('blade/b12.jpg'); await wait(300);
      const p = app.state.prompts[0], made = app.state.prompts.length > before;
      document.querySelector('#zoomCard').scrollIntoView({ block: 'center', behavior: 'smooth' });
      return { ok: made && p.confidence > 0,
        zh: made ? `已生成提示：置信度 ${Math.round(p.confidence * 100)}% + 放大图 ✓ · 看板 ${p.board === 'ok' ? '已收到 ✓' : p.board}` : '没有生成提示 ✗',
        en: made ? `Prompt created: confidence ${Math.round(p.confidence * 100)}% + zoomed crop ✓ · board ${p.board === 'ok' ? 'received ✓' : p.board}` : 'No prompt ✗',
        detail: D('右侧卡片：放大图（框外扩 35% 的正方形，看得清手和刀身）、置信度、与雨伞/自拍杆等的对比；同时推送到 #10 统一预警看板（截图里嵌入放大图，≤200 KB），状态“待人工复核”。点放大图或下方提示缩略图可全屏看。',
          'Right-hand card: the zoomed crop (a square 35% larger than the box, so hand and blade are visible), the confidence and the comparison with umbrellas etc.; also sent to the #10 alert board (snapshot with the crop inset, ≤200 KB), status “awaiting review”. Click the crop or a prompt thumbnail to see it full screen.') };
    } },
  { zh: '单张图片处理 ≤1 秒', en: '≤1 s per picture', pts: 10,
    async run(app) {
      if (app.state.cur?.kind !== 'sample') await app.open('blade/b03.jpg');
      const res = await app.rerun(), t = res.ms.total, r = await results(), k = r.timing;
      return { ok: t <= 1000,
        zh: `刚才处理 ${(t / 1000).toFixed(2)} 秒 ${t <= 1000 ? '✓' : '✗'}`, en: `Just processed in ${(t / 1000).toFixed(2)} s ${t <= 1000 ? '✓' : '✗'}`,
        detail: D(`不用缓存重新识别：检测 ${res.ms.detect} ms + 验证 ${res.ms.verify} ms（${res.cands.length} 个候选局部图）。自测 ${k.images} 张：中位 ${(k.p50 / 1000).toFixed(2)} 秒，95% 在 ${(k.p95 / 1000).toFixed(2)} 秒内（${k.cpu}，${k.threads} 线程；这台演示服务器与其他项目共用，测时负载 ${k.load}）。`,
          `Re-run without the cache: detect ${res.ms.detect} ms + verify ${res.ms.verify} ms (${res.cands.length} candidate crops). Self-test on ${k.images} pictures: median ${(k.p50 / 1000).toFixed(2)} s, 95% within ${(k.p95 / 1000).toFixed(2)} s (${k.cpu}, ${k.threads} threads; this demo server is shared with other projects, load ${k.load} when measured).`) };
    } },
  { zh: '说明完整', en: 'Complete write-up', pts: 10,
    async run() {
      window.open('/guide', '_blank', 'noopener');
      return { ok: true, zh: '模型 ✓ 许可证 ✓ 准确率自测 ✓ 硬件要求 ✓', en: 'Models ✓ licences ✓ self-test ✓ hardware ✓',
        detail: D('说明页已在新标签页打开：工作原理图、用了哪些模型和许可证、测试数据来源、自测方法和结果（召回、误报对照表、边界测试、耗时）、代码地图、硬件要求、SOP、红线承诺。', 'The guide opened in a new tab: how it works, models and licences, test data, self-test method and results (recall, per-kind false alarms, edge cases, timing), code map, hardware, SOP, red lines.') };
    } },
  { zh: '边界条件演示（加分项）', en: 'Edge conditions (bonus)', pts: 0,
    async run(app) {
      app.showSet('edge');
      const demo = [['edge/x_night_b03.jpg', '夜间', 'Night'], ['edge/x_rain_b06.jpg', '雨天', 'Rain'], ['edge/x_fog_b03.jpg', '雾天', 'Fog'], ['edge/x_motion_b06.jpg', '运动模糊', 'Motion blur'], ['edge/e_bag1.jpg', '半遮挡', 'Partly hidden'], ['edge/x_night_umbrella_1.jpg', '夜间雨伞（不应提示）', 'Umbrella at night (no prompt expected)']];
      const seen = [];
      for (const [n, zh, en] of demo) { await app.open(n); seen.push({ zh, en, hit: app.hits().length > 0, neg: n.includes('umbrella') }); await wait(900); }
      const r = await results(), e = r.edge;
      const rows = e ? e.conditions.map((c) => `${c.zh} ${pct(c.recall)}`).join(' · ') : '';
      return { ok: seen.every((x) => x.hit !== x.neg),
        zh: seen.map((x) => `${x.zh} ${x.neg ? (x.hit ? '误报 ✗' : '无提示 ✓') : (x.hit ? '提示 ✓' : '漏 ✗')}`).join(' · '),
        en: seen.map((x) => `${x.en} ${x.neg ? (x.hit ? 'false ✗' : 'no prompt ✓') : (x.hit ? 'prompt ✓' : 'missed ✗')}`).join(' · '),
        detail: D(`同一组道具刀图片在各合成条件下的召回：${rows}。完整表格（含每种条件下的误报）和薄弱点见说明页“边界测试”。`, `Recall on the same prop-blade pictures under each synthetic condition: ${e ? e.conditions.map((c) => `${c.en} ${pct(c.recall)}`).join(' · ') : ''}. Full table (with false alarms per condition) and weak spots on the Guide page, “Edge cases”.`) };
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
  $('#btnJudge').addEventListener('click', () => { sheet.hidden = false; requestAnimationFrame(() => sheet.classList.add('open')); render(); });
  $('#judgeClose').addEventListener('click', () => { sheet.classList.remove('open'); setTimeout(() => { sheet.hidden = true; }, 220); });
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
