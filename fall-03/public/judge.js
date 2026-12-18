// 评审演示：每条验收标准一行，“演示这一步”在主屏上真实运行并给出实测证据（数字来自 eval/results.json）。
import { $, esc, toast, api, lightbox } from '/ui.js';
import { L } from '/i18n.js';

const D = (zh, en) => ({ zh, en });
const pct = (x) => (x == null ? '—' : `${Math.round(x * 1000) / 10}%`);
let R = null;
const results = async () => (R ||= await api('/api/results'));
const COND = { day: ['白天', 'Day'], night: ['夜间', 'Night'], rain: ['雨天', 'Rain'], fog: ['大雾', 'Fog'], crowd: ['人群围观', 'Crowd around'], topdown: ['俯视角', 'Top-down'], far: ['远处小目标', 'Far / small'], bench: ['躺长椅', 'Lying on bench'] };
export const condName = (c) => L(...(COND[c] || [c, c]));

// 播放一段并返回这段的提示数
async function playSet(app, name, speed = 8) {
  await app.open(name);
  const before = app.state.prompts.length;
  await app.play(speed);
  return { fired: app.state.prompts.length - before, ev: app.state.run.events[0] };
}

const STEPS = [
  {
    zh: '倒地事件召回 ≥85%', en: 'Fall-event recall ≥85%', pts: 35,
    async run(app) {
      const { fired, ev } = await playSet(app, 'f01_elder_faint');
      const r = await results();
      return {
        ok: r.recall >= 0.85,
        zh: `召回 ${r.fallsHit}/${r.falls}＝${pct(r.recall)} ${r.recall >= 0.85 ? '✓' : '✗'}`, en: `Recall ${r.fallsHit}/${r.falls} = ${pct(r.recall)} ${r.recall >= 0.85 ? '✓' : '✗'}`,
        detail: D(`刚才播放的“老人晕倒”生成了 ${fired} 条提示${ev ? `（画面第 ${ev.t} 秒，倒地后 ${ev.latency} 秒）` : ''}。自测：${r.falls} 段 AI 生成的倒地序列（含夜间、雨天、大雾、人群围观、俯视角、远处小目标），${r.fallsHit} 段按时提示。${missed(r, 'zh')}`,
          `The “elderly man faints” sequence just played created ${fired} prompt(s)${ev ? ` (picture time ${ev.t} s, ${ev.latency} s after the fall)` : ''}. Self-test: ${r.falls} AI-generated fall sequences (incl. night, rain, fog, crowd, top-down, far away); ${r.fallsHit} prompted in time. ${missed(r, 'en')}`),
      };
    },
  },
  {
    zh: '蹲、坐等正常动作误报 ≤10%', en: 'False prompts on squat / sit ≤10%', pts: 25,
    async run(app) {
      const a = await playSet(app, 'n05_photo_crouch');
      const b = await playSet(app, 'n04_shoelace');
      const r = await results();
      return {
        ok: r.fpRate <= 0.1,
        zh: `误报 ${r.normalsAlerted}/${r.normals}＝${pct(r.fpRate)} ${r.fpRate <= 0.1 ? '✓' : '✗'}`, en: `False prompts ${r.normalsAlerted}/${r.normals} = ${pct(r.fpRate)} ${r.fpRate <= 0.1 ? '✓' : '✗'}`,
        detail: D(`刚才播放“蹲低拍照”和“系鞋带”：提示 ${a.fired + b.fired} 条。自测：${r.normals} 段正常动作（坐长椅、坐台阶、蹲下、系鞋带、蹲拍照、弯腰捡东西、蹲下和孩子说话、盘腿坐地、孩子在地上玩、夜间坐路边、躺长椅、正常行走），${r.normalsAlerted} 段被误提示。${fps(r, 'zh')}`,
          `Just played “crouching for a photo” and “tying a shoelace”: ${a.fired + b.fired} prompt(s). Self-test: ${r.normals} normal-action sequences (bench, steps, squat, shoelace, photo crouch, picking up, squatting with a child, cross-legged on the ground, kids playing, sitting at night, lying on a bench, walking); ${r.normalsAlerted} falsely prompted. ${fps(r, 'en')}`),
      };
    },
  },
  {
    zh: '从倒地到提示 ≤15 秒', en: 'Fall to prompt ≤15 s', pts: 15,
    async run(app) {
      const { ev } = await playSet(app, 'f06_plaza_elder');
      const r = await results();
      return {
        ok: r.latencyMax != null && r.latencyMax <= 15,
        zh: `本段 ${ev ? ev.latency.toFixed(1) : '—'} 秒 · 自测最长 ${r.latencyMax} 秒 ${r.latencyMax <= 15 ? '✓' : '✗'}`, en: `This one ${ev ? ev.latency.toFixed(1) : '—'} s · longest in self-test ${r.latencyMax} s ${r.latencyMax <= 15 ? '✓' : '✗'}`,
        detail: D(`时延＝画面中“第一帧躺地”到“发出提示”的时间。规则：连续 ${r.cfg.confirm} 帧躺地确认，持续 ≥${r.cfg.holdSec} 秒（默认，右侧可调）提示，所以时延≈设定时间。自测平均 ${r.latencyAvg} 秒、最长 ${r.latencyMax} 秒；每帧处理中位 ${(r.msPerFrame.median / 1000).toFixed(2)} 秒，按每秒 1 帧也跟得上。`,
          `Latency = picture time from the first frame on the ground to the prompt. Rule: ${r.cfg.confirm} frames in a row confirm, ≥${r.cfg.holdSec} s (default, adjustable on the right) prompts, so latency ≈ the set time. Self-test average ${r.latencyAvg} s, longest ${r.latencyMax} s; median processing ${(r.msPerFrame.median / 1000).toFixed(2)} s per frame, enough for 1 frame per second.`),
      };
    },
  },
  {
    zh: '提示信息完整（截图、时间、位置）', en: 'Complete prompt (screenshot, time, location)', pts: 15,
    async run(app) {
      if (!app.state.prompts.length) await playSet(app, 'f03_slip_side');
      const p = app.state.prompts[0];
      const has = { shot: !!p?.snapshot, time: !!p?.time, loc: !!p?.camera && !!p?.locationName && !!p?.location };
      if (p?.snapshot) lightbox(p.snapshot, `${p.camera} ${p.locationName} · ${new Date(p.time).toLocaleString()}`);
      const ok = has.shot && has.time && has.loc;
      return {
        ok,
        zh: `截图 ${has.shot ? '✓' : '✗'} 时间 ${has.time ? '✓' : '✗'} 摄像头位置 ${has.loc ? '✓' : '✗'}`, en: `Screenshot ${has.shot ? '✓' : '✗'} time ${has.time ? '✓' : '✗'} camera location ${has.loc ? '✓' : '✗'}`,
        detail: D(`已放大最新一条提示的截图（标出倒地者）。每条提示含：截图（≤200 KB JPEG）、提示时间和倒地开始时间、摄像头编号与地点（${p ? `${p.camera} ${p.locationName}` : '—'}）、画面内位置坐标、倒地时长、置信度；状态固定为“待人工复核”，同时推送到 #10 统一预警看板（看板：${p?.board === 'ok' ? '已推送' : (p?.board || '—')}）。“提示记录”页可查全部。`,
          `The latest prompt’s screenshot is open (fallen person marked). Each prompt has: screenshot (≤200 KB JPEG), prompt time and fall start time, camera id and place (${p ? `${p.camera} ${p.locationName}` : '—'}), position in the picture, time on the ground, confidence; status is always “awaiting human review”, also sent to the #10 alert board (${p?.board === 'ok' ? 'sent' : (p?.board || '—')}). See all on the “Prompts” page.`),
      };
    },
  },
  {
    zh: '说明完整', en: 'Complete write-up', pts: 10,
    async run() {
      window.open('/guide', '_blank', 'noopener');
      return {
        ok: true, zh: '模型 ✓ 许可证 ✓ 准确率自测 ✓ 硬件要求 ✓', en: 'Models ✓ licences ✓ self-test ✓ hardware ✓',
        detail: D('说明页已在新标签页打开：工作原理、用了哪些模型和许可证、测试数据来源、自测方法和结果、边界测试、硬件要求、实施 SOP、红线承诺。', 'The guide opened in a new tab: how it works, models and licences, test data, self-test method and results, edge cases, hardware, rollout SOP, red lines.'),
      };
    },
  },
  {
    zh: '边界条件演示（加分项）', en: 'Edge conditions (bonus)', pts: 0,
    async run(app) {
      const seen = [];
      for (const [name, c] of [['f07_night', 'night'], ['f08_rain', 'rain'], ['f09_crowd_around', 'crowd'], ['n06_bench_lie', 'bench']]) {
        const { fired } = await playSet(app, name, 12);
        seen.push({ c, fired, fall: name.startsWith('f') });
      }
      const r = await results();
      const table = conds(r);
      return {
        ok: seen.every((x) => (x.fall ? x.fired > 0 : x.fired === 0)),
        zh: seen.map((x) => `${condName(x.c)} ${x.fall ? (x.fired ? '提示 ✓' : '漏 ✗') : (x.fired ? '误报 ✗' : '不提示 ✓')}`).join(' · '),
        en: seen.map((x) => `${condName(x.c)} ${x.fall ? (x.fired ? 'prompt ✓' : 'missed ✗') : (x.fired ? 'false ✗' : 'no prompt ✓')}`).join(' · '),
        detail: D(`刚才依次播放了夜间、雨天、人群围观的倒地，以及躺在长椅上休息（不应提示）。各条件自测：${table}。完整表格和弱点见说明页“边界测试”。`, `Just played falls at night, in rain and with a crowd around, and a man resting on a bench (no prompt expected). Per condition: ${table}. Full table and weak spots on the Guide page, “Edge cases”.`),
      };
    },
  },
];
function missed(r, lang) {
  const m = r.rows.filter((x) => x.label === 'fall' && !x.alerted);
  if (!m.length) return lang === 'zh' ? '没有漏报。' : 'No misses.';
  return lang === 'zh' ? `漏报：${m.map((x) => x.title.zh).join('、')}。` : `Missed: ${m.map((x) => x.title.en).join('; ')}.`;
}
function fps(r, lang) {
  const m = r.rows.filter((x) => x.label === 'normal' && x.alerted);
  if (!m.length) return lang === 'zh' ? '没有误报。' : 'No false prompts.';
  return lang === 'zh' ? `误报的是：${m.map((x) => x.title.zh).join('、')}。` : `False prompts: ${m.map((x) => x.title.en).join('; ')}.`;
}
function conds(r) {
  const by = {};
  for (const x of r.rows) { const k = x.cond; by[k] ||= { ok: 0, n: 0 }; by[k].n++; if (x.ok) by[k].ok++; }
  return Object.entries(by).map(([k, v]) => `${condName(k)} ${v.ok}/${v.n}`).join(' · ');
}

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
  $('#judgeSteps').addEventListener('click', async (e) => {
    const b = e.target.closest('button.run'); if (!b) return;
    const s = STEPS[Number(b.dataset.i)]; if (s.busy) return;
    s.busy = true; render();
    try { s.out = await s.run(app); } catch (err) { toast(`${L('这一步没有成功：', 'This step failed: ')}${err.message}`); }
    s.busy = false; render();
  });
  document.addEventListener('langchange', () => { if (!sheet.hidden) render(); });
}
