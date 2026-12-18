import { $, $$, ZONE_COLORS, CAMERAS, esc, fmt, store, toast, loadImage, fileToJpeg, analyze, zoneCount, inZone, FULL, drawScene, canvasPoint, lineChart, postAlert, tour, initTips, initLightbox, imgTag, judgePanel, flash } from '/common.js';
import { initLang, tr } from '/i18n.js';
import { DEFAULT_RULES, evaluate, stillness } from '/gather-rules.js';

const WL = { none: '普通区域', queue: '排队区（白名单）', stage: '表演区（白名单）' };
const TYPE = { surge: '人数突增', dwell: '长时间围聚' };
const SEQS = ['surge', 'queue', 'perf', 'normal5'];
const RULE_UI = [
  ['surgeWindowMin', '突增：回看时间窗', '分钟', 1, 30, 1], ['surgeAbs', '突增：至少增加', '人', 1, 500, 1], ['surgePct', '突增：且至少增加', '%', 1, 1000, 5],
  ['dwellMin', '围聚：区域内至少', '人', 1, 500, 1], ['dwellStill', '围聚：静止度至少', '(0–1)', 0.1, 1, 0.05], ['dwellMinutes', '围聚：持续至少', '分钟', 1, 120, 1],
  ['confirm', '连续几张都满足才提示', '张', 1, 10, 1], ['cooldownMin', '同一区域同类提示间隔', '分钟', 0, 240, 1],
];
const RULE_WHY = {
  surgeWindowMin: '只和这段时间内的最低人数比，避免把一整天的缓慢增长当成突增。', surgeAbs: '人少时 3→6 也是 +100%，所以同时要求绝对人数增加。', surgePct: '人多的地方 200→215 只是正常波动，所以同时要求增加的比例。',
  dwellMin: '三五个人站着聊天不算围聚。', dwellStill: '静止度＝相邻两张图里区域内密度图的重合程度（1＝完全没动）。排队、围观、聚集都是“人多且不动”。', dwellMinutes: '短暂停留（等红灯、拍照）不提示。',
  confirm: '只有一张图满足可能是误检，连续两张都满足才提示——这是把误报压到每小时 3 次以下的主要手段。', cooldownMin: '同一处聚集持续时不会反复刷屏。',
};
const S = {
  frames: [], cur: -1, seqs: {}, seqKey: null,
  zones: store('c05.zones') || [{ name: '全画面', pts: FULL, wl: 'none', fixed: true }],
  periods: store('c05.periods') || [{ label: '周末文化活动', start: '14:00', end: '16:00' }],
  rules: { ...DEFAULT_RULES, ...(store('c05.rules') || {}) },
  startTime: null, events: [], alerts: [], heat: true, draw: null, draft: [], busy: false, sent: new Set(), selftest: null,
};
initLang();
document.addEventListener('langchange', () => render());
const cv = $('#cv'); const tips = initTips(); const lb = initLightbox();
const tipA = (html) => `data-tip="${esc(html)}" tabindex="0"`;
const interval = () => Math.max(1, Number($('#interval').value) || 90);

$('#camera').innerHTML = CAMERAS.map(([id, zh]) => `<option value="${id}">${id} ${zh}</option>`).join(''); $('#camera').value = 'C04';
function showTab(name) { $$('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name)); $$('.tabpane').forEach((p) => { p.hidden = p.dataset.pane !== name; }); }
$$('.tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

async function loadSeqs() {
  const boot = await (await fetch('/api/boot')).json(); // one round trip: sample lists + self-test numbers
  for (const k of SEQS) if (boot.sets[k]) S.seqs[k] = boot.sets[k];
  $('#seqBtns').innerHTML = SEQS.filter((k) => S.seqs[k]).map((k) => `<button data-seq="${k}" ${tipA(esc(S.seqs[k].about || ''))}>${esc(S.seqs[k].title)}（${S.seqs[k].frames.length} 张）</button>`).join('');
  $$('#seqBtns button').forEach((b) => b.addEventListener('click', () => runSeq(b.dataset.seq)));
  S.selftest = boot.selftest;
}

// ---------- analysis ----------
function frameTimes(n) {
  const step = interval(); let start;
  if (S.startTime) { const [h, m] = S.startTime.split(':').map(Number); const d = new Date(); d.setHours(h, m, 0, 0); start = d.getTime() / 1000; }
  else start = Date.now() / 1000 - (n - 1) * step;
  return Array.from({ length: n }, (_, i) => start + i * step);
}
async function analyzeSeq(items, { zones } = {}) {
  if (S.busy) { toast('正在分析上一批图片，请稍候'); return false; }
  S.busy = true; S.frames = []; S.cur = -1; S.sent = new Set(); S.events = [];
  if (zones) { S.zones = zones; store('c05.zones', S.zones); }
  $('#viewer').classList.add('loading'); $('#empty').hidden = true;
  try {
    for (let i = 0; i < items.length; i++) {
      const it = items[i]; const pre = `第 ${i + 1} / ${items.length} 张：`; const stage = (t) => { $('#viewer .busy span').textContent = pre + t; };
      let input, imgUrl;
      if (it.file) { const jp = await fileToJpeg(it.file, 768); input = { blob: jp.blob }; imgUrl = jp.url; } else { input = { sample: it.sample }; imgUrl = `/samples/${it.sample}`; }
      const res = await analyze(input, { size: 768 }, stage);
      S.frames.push({ name: it.name, sample: it.sample, file: it.file, img: await loadImage(imgUrl), res });
      S.cur = S.frames.length - 1; recompute(); render();
    }
    await sendNewAlerts();
    return true;
  } catch (e) { toast(`分析失败：${e.message}`, 5000); return false; }
  finally { S.busy = false; $('#viewer').classList.remove('loading'); render(); }
}
function runSeq(k) {
  const q = S.seqs[k]; if (!q) return Promise.resolve(false);
  S.seqKey = k; $$('#seqBtns button').forEach((b) => b.classList.toggle('on', b.dataset.seq === k));
  $('#interval').value = q.interval || 90; $('#srcLbl').textContent = q.source || '';
  return analyzeSeq(q.frames.map((f) => ({ sample: f.replace('samples/', ''), name: f.split('/').pop() })), { zones: structuredClone(q.zones) });
}

// counts, stillness and rule events for the whole sequence (re-run whenever a rule, zone or whitelist changes)
function recompute() {
  const ts = frameTimes(S.frames.length);
  // ordinary zones leave out whitelisted areas, so a queue inside "全画面" does not trigger through the back door
// 中文：普通区域（例如“全画面”）要扣掉白名单区域，否则排队区里的人会通过“全画面”触发提示。
  const wlPolys = S.zones.filter((z) => z.wl !== 'none').map((z) => z.pts);
  const excl = (z) => (z.wl === 'none' ? wlPolys : []);
  S.frames.forEach((f, k) => {
    f.t = ts[k];
    f.zc = S.zones.map((z) => zoneCount(f.res, z.pts, excl(z)));
    f.still = S.zones.map((z) => (k ? stillness(S.frames[k - 1].res, f.res, z.pts, inZone, excl(z)) : null));
  });
  S.events = evaluate(S.frames, S.zones, S.periods, S.rules);
}
async function sendNewAlerts() {
  for (const e of S.events.filter((x) => x.fired)) {
    const key = `${e.k}|${e.zone}|${e.type}`; if (S.sent.has(key)) continue; S.sent.add(key);
    const f = S.frames[e.k]; const z = S.zones[e.zone]; const cam = CAMERAS.find((c) => c[0] === $('#camera').value) || CAMERAS[3];
    const snap = alertSnapshot(e);
    const a = {
      source: '05', type: TYPE[e.type], level: e.type === 'surge' ? 'orange' : 'yellow', camera: cam[0], time: new Date(f.t * 1000).toISOString(), location: { x: cam[2], y: cam[3] },
      title: `${cam[1]}·${z.name} 疑似${TYPE[e.type]}（${Math.round(e.count)}人），请复核`, snapshot: snap, confidence: e.type === 'surge' ? 0.75 : 0.7, count: Math.round(e.count), zone: z.name, detail: e.why, forward: $('#push').checked,
    };
    const shown = { ...a, curve: S.frames.slice(0, e.k + 1).map((g) => ({ t: g.t, v: g.zc[e.zone] })) }; S.alerts.push(shown); renderAlerts();
    const r = await postAlert(a); shown.board = a.forward ? (r.board || '失败') : '未推送（已关闭）'; renderAlerts();
  }
}
// snapshot = the frame with zones/heatmap + an inset people-count curve up to that moment (the 提示 must carry both)
// 中文：验收要求提示带截图和人数曲线——直接把曲线画进截图右下角，这样推送到 #10 看板的一张图里两样都有。
function alertSnapshot(e) {
  const keep = S.cur; S.cur = e.k; render(); S.cur = keep;
  const W = 640, sc = W / cv.width, H = Math.round(cv.height * sc);
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.drawImage(cv, 0, 0, W, H);
  const pts = S.frames.slice(0, e.k + 1).map((f) => f.zc[e.zone]); const iw = 250, ih = 96, x0 = W - iw - 8, y0 = H - ih - 8;
  g.fillStyle = 'rgba(10,16,26,.85)'; g.fillRect(x0, y0, iw, ih);
  const vmax = Math.max(5, ...S.frames.map((f) => f.zc[e.zone])) * 1.1; const n = S.frames.length;
  g.strokeStyle = '#e6edf7'; g.lineWidth = 2; g.beginPath();
  pts.forEach((v, i) => { const x = x0 + 8 + (i / Math.max(1, n - 1)) * (iw - 16), y = y0 + ih - 18 - (v / vmax) * (ih - 34); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
  g.fillStyle = '#ef4444'; const lx = x0 + 8 + (e.k / Math.max(1, n - 1)) * (iw - 16); g.fillRect(lx - 1, y0 + 14, 2, ih - 30);
  g.fillStyle = '#cbd5e1'; g.font = '12px sans-serif'; g.fillText(tr(`${S.zones[e.zone].name} 人数曲线（红线＝本提示）`), x0 + 8, y0 + 12);
  g.fillText(tr(`${Math.round(pts[0])} → ${Math.round(pts[pts.length - 1])} 人`), x0 + 8, y0 + ih - 4);
  let q = 0.75, d = c.toDataURL('image/jpeg', q); while (d.length > 260000 && q > 0.3) { q -= 0.1; d = c.toDataURL('image/jpeg', q); }
  render(); return d;
}

// ---------- render ----------
function render() {
  const f = S.frames[S.cur]; const has = !!f;
  cv.hidden = !has; $('#empty').hidden = has || S.busy; $('#frames').hidden = S.frames.length < 2;
  $('#frameSlider').max = Math.max(0, S.frames.length - 1); $('#frameSlider').value = Math.max(0, S.cur);
  $('#btnHeat').textContent = S.heat ? '隐藏热力图' : '显示热力图';
  renderZones(); renderPeriods(); renderRules(); renderChart(); renderStatus();
  if (!has) return;
  $('#frameLbl').textContent = `第 ${S.cur + 1} / ${S.frames.length} 张 · ${new Date(f.t * 1000).toTimeString().slice(0, 5)}`;
  const evNow = S.events.filter((e) => e.k <= S.cur);
  const zones = S.zones.map((z, i) => {
    const hit = evNow.filter((e) => e.zone === i).pop();
    return { ...z, whitelist: z.wl !== 'none', color: z.wl !== 'none' ? '#fde68a' : ZONE_COLORS[i % ZONE_COLORS.length], label: `${z.name} ${fmt(f.zc[i])}人${z.wl !== 'none' ? '（白名单）' : ''}`, levelColor: hit && hit.fired && S.cur - hit.k < 4 ? '#ef4444' : null };
  });
  drawScene(cv, f.img, f.res, { heat: S.heat, opacity: 0.7, boxes: true, zones, draft: S.draw ? S.draft : null });
  tips.refresh();
}
function renderStatus() {
  const fired = S.events.filter((e) => e.fired), wl = S.events.filter((e) => !e.fired);
  const f = S.frames[S.cur];
  $('#kFired').textContent = S.frames.length ? fired.length : '—';
  $('#kFiredX').textContent = S.frames.length ? `突增 ${fired.filter((e) => e.type === 'surge').length} / 围聚 ${fired.filter((e) => e.type === 'dwell').length}` : '突增 / 围聚';
  $('#kpiFired').setAttribute('data-tip', fired.length ? fired.map((e) => `第 ${e.k + 1} 张 · ${esc(S.zones[e.zone].name)} · <b>${TYPE[e.type]}</b>：${esc(e.why)}`).join('<br>') : '本序列没有触发提示。规则见“识别规则”页签。');
  $('#kWl').textContent = S.frames.length ? wl.length : '—';
  $('#kpiWl').setAttribute('data-tip', wl.length ? wl.map((e) => `第 ${e.k + 1} 张 · ${esc(S.zones[e.zone].name)} · ${TYPE[e.type]}：满足条件，但在 <b>${esc(e.suppressed)}</b>，不提示`).join('<br>') : '没有被白名单拦下的聚集。');
  if (f) {
    const zi = S.zones.length > 1 ? 1 : 0;
    $('#kNow').textContent = fmt(f.zc[zi]); $('#kNowX').textContent = `${S.zones[zi].name}${f.still[zi] != null ? ` · 静止度 ${f.still[zi].toFixed(2)}` : ''}`;
    $('#kpiNow').setAttribute('data-tip', `<b>${esc(S.zones[zi].name)} ${fmt(f.zc[zi], 1)} 人</b>（第 ${S.cur + 1} 张）：区域内密度图之和（人少时数检测框脚点）。<br>静止度 ${f.still[zi] == null ? '—（第一张没有上一张可比）' : f.still[zi].toFixed(2)} = 1 − 区域内相邻两张密度图之差 ÷ 两张之和（1＝完全没动）。<span class="src">只看人数分布，不识别是谁。</span>`);
  } else { $('#kNow').textContent = '—'; $('#kNowX').textContent = ''; }
  const st = S.selftest && S.selftest.falseAlarm;
  $('#kFa').textContent = st ? fmt(st.perHour, 1) : '—';
  $('#kpiFa').setAttribute('data-tip', st ? `<b>${fmt(st.perHour, 1)} 次/小时</b> = 正常人流画面上触发的提示 ${st.alerts} 次 ÷ ${fmt(st.hours, 2)} 小时。<br>${esc(st.method)}<span class="src">由 scripts/falsealarm.mjs 用同一套规则和模型跑出，${esc(st.date)}。</span>` : '自测结果未加载。');
  const big = $('#bigLevel');
  if (!S.frames.length) { big.className = 'level none lv'; big.textContent = '—'; $('#bigText').textContent = '等待连续画面'; return; }
  const last = fired.filter((e) => e.k <= S.cur).pop();
  big.className = `level lv ${last ? (last.type === 'surge' ? 'orange' : 'yellow') : 'none'}`;
  big.textContent = last ? `疑似${TYPE[last.type]}` : '无异常聚集';
  big.setAttribute('data-tip', last ? `第 ${last.k + 1} 张 · ${esc(S.zones[last.zone].name)}：${esc(last.why)}` : '到当前这张为止，没有满足突增或围聚规则的区域（白名单区域/时段除外）。'); big.setAttribute('tabindex', '0');
  $('#bigText').innerHTML = last ? `<b>${esc(S.zones[last.zone].name)}</b>：${esc(last.why)}。<br>已生成提示，请人工复核。` : wl.length ? `有 ${wl.length} 次聚集落在白名单里，按设置不提示。` : '到当前这张为止没有异常聚集。';
}
function renderChart() {
  const series = S.zones.map((z, i) => ({ pts: S.frames.map((f) => ({ t: f.t, v: f.zc[i] })), color: z.wl !== 'none' ? '#fde68a' : ZONE_COLORS[i % ZONE_COLORS.length] }));
  const markers = S.events.map((e) => ({ t: S.frames[e.k].t, color: e.fired ? '#ef4444' : '#94a3b8', label: e.fired ? TYPE[e.type] : '白名单' }));
  lineChart($('#chart'), S.frames.length ? series : [], { markers, yLabel: '各区域人数（颜色同画面上的区域框）' });
}
function renderAlerts() {
  $('#alertN').textContent = S.alerts.length;
  $('#alerts').innerHTML = S.alerts.length ? S.alerts.slice().reverse().map((a, i) => `<li>${imgTag(a.snapshot, a.title, 'alerts05')}<div><div class="t"><span class="level ${a.level}">${esc(a.type)}</span> ${esc(a.title)}</div><div class="m">${new Date(a.time).toTimeString().slice(0, 5)} · ${esc(a.detail)} · 待人工复核 · #10 看板：${esc(a.board || '发送中')}</div><div class="mini" id="mini${i}"></div></div></li>`).join('') : '<li class="hint" style="display:block">暂无提示。满足“突增”或“围聚”规则（且不在白名单里）时，这里出现带截图和人数曲线的提示。</li>';
  S.alerts.slice().reverse().forEach((a, i) => { const el = $(`#mini${i}`); if (el) lineChart(el, [{ pts: a.curve, color: '#e6edf7' }], { yLabel: '人数', markers: [{ t: a.curve[a.curve.length - 1].t, color: '#ef4444', label: '提示' }] }); });
}
function renderZones() {
  const f = S.frames[S.cur];
  $('#zoneRows').innerHTML = S.zones.map((z, i) => `<tr><td><span class="swatch" style="background:${z.wl !== 'none' ? '#fde68a' : ZONE_COLORS[i % ZONE_COLORS.length]}"></span><input type="text" data-zn="${i}" value="${esc(z.name)}" aria-label="区域名称"></td><td><select data-zw="${i}" aria-label="区域类型">${Object.entries(WL).map(([k, v]) => `<option value="${k}" ${z.wl === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td><td class="num">${f ? fmt(f.zc[i]) : '—'}</td><td>${z.fixed ? '' : `<button data-zd="${i}">删除</button>`}</td></tr>`).join('');
}
function renderPeriods() {
  $('#periodRows').innerHTML = S.periods.map((p, i) => `<tr><td><input type="text" data-pl="${i}" value="${esc(p.label)}" aria-label="时段名称"></td><td><input type="time" data-ps="${i}" value="${esc(p.start)}" aria-label="开始时间"></td><td><input type="time" data-pe="${i}" value="${esc(p.end)}" aria-label="结束时间"></td><td><button data-pd="${i}">删除</button></td></tr>`).join('') || '<tr><td colspan="4" class="hint">没有活动时段</td></tr>';
  $('#startTime').value = S.startTime || '';
}
function renderRules() {
  if ($('#ruleBox').contains(document.activeElement)) return;
  $('#ruleBox').innerHTML = RULE_UI.map(([k, label, unit, min, max, step]) => `<label class="row rule" ${tipA(RULE_WHY[k])}><span>${label}</span><input type="number" data-rule="${k}" min="${min}" max="${max}" step="${step}" value="${S.rules[k]}"> <span class="hint">${unit}</span></label>`).join('');
}
const refresh = async () => { if (!S.frames.length) return render(); recompute(); render(); await sendNewAlerts(); };

// ---------- controls ----------
$('#ruleBox').addEventListener('change', (e) => { const k = e.target.dataset.rule; if (!k) return; S.rules[k] = Number(e.target.value); store('c05.rules', S.rules); refresh(); });
$('#btnRuleReset').addEventListener('click', () => { S.rules = { ...DEFAULT_RULES }; store('c05.rules', null); refresh(); toast('已恢复默认规则'); });
$('#interval').addEventListener('change', refresh);
$('#zoneRows').addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.zn) S.zones[t.dataset.zn].name = t.value.slice(0, 20) || S.zones[t.dataset.zn].name;
  if (t.dataset.zw) S.zones[t.dataset.zw].wl = t.value;
  store('c05.zones', S.zones); refresh();
});
$('#zoneRows').addEventListener('click', (e) => { const d = e.target.dataset.zd; if (d) { S.zones.splice(Number(d), 1); store('c05.zones', S.zones); refresh(); } });
$('#periodRows').addEventListener('change', (e) => {
  const t = e.target; const i = t.dataset.pl ?? t.dataset.ps ?? t.dataset.pe; if (i == null) return;
  if (t.dataset.pl != null) S.periods[i].label = t.value.slice(0, 20); if (t.dataset.ps != null) S.periods[i].start = t.value; if (t.dataset.pe != null) S.periods[i].end = t.value;
  store('c05.periods', S.periods); refresh();
});
$('#periodRows').addEventListener('click', (e) => { const d = e.target.dataset.pd; if (d != null) { S.periods.splice(Number(d), 1); store('c05.periods', S.periods); refresh(); } });
$('#btnAddPeriod').addEventListener('click', () => { S.periods.push({ label: '活动时段', start: '09:00', end: '11:00' }); store('c05.periods', S.periods); refresh(); });
$('#startTime').addEventListener('change', (e) => { S.startTime = e.target.value || null; refresh(); });
$('#btnStartNow').addEventListener('click', () => { S.startTime = null; refresh(); toast('每张图的时间按“现在”往前推算'); });
$('#btnHeat').addEventListener('click', () => { S.heat = !S.heat; render(); });
$('#frameSlider').addEventListener('input', (e) => { S.cur = Number(e.target.value); render(); });
$('#btnBig').addEventListener('click', () => {
  if (!S.frames.length) return toast('还没有结果画面');
  const k = S.cur; const items = S.frames.map((f, i) => { S.cur = i; render(); return { src: cv.toDataURL('image/jpeg', 0.9), cap: `第 ${i + 1} 张 · ${f.name}` }; });
  S.cur = k; render(); lb.open(items, k);
});
$('#btnUpload').addEventListener('click', () => $('#file').click());
$('#file').addEventListener('change', (e) => {
  const files = [...e.target.files].sort((a, b) => a.name.localeCompare(b.name, 'zh', { numeric: true })); e.target.value = '';
  if (files.length < 2) return toast('请一次选 2 张以上同一机位的连续图片（按文件名排序）');
  S.seqKey = null; $$('#seqBtns button').forEach((b) => b.classList.remove('on')); $('#srcLbl').textContent = '上传';
  analyzeSeq(files.map((file) => ({ file, name: file.name })));
});
function setDraw(on) {
  S.draw = on ? 'zone' : null; S.draft = []; $('#btnDone').hidden = !on; $('#btnCancel').hidden = !on;
  $('#drawTip').textContent = on ? '画区域：在结果画面上依次点区域的各个角（至少 3 个点），再点“完成这个区域”。' : '';
  if (on) flash('#pView'); render();
}
cv.addEventListener('click', (ev) => { if (!S.draw) return; S.draft.push(canvasPoint(cv, ev)); render(); });
$('#btnZone').addEventListener('click', () => { if (!S.frames.length) return toast('请先分析一组连续画面'); setDraw(!S.draw); });
$('#btnCancel').addEventListener('click', () => setDraw(false));
$('#btnDone').addEventListener('click', () => {
  if (S.draft.length < 3) return toast('至少点 3 个点');
  S.zones.push({ name: `区域${S.zones.length}`, pts: S.draft.slice(), wl: 'none' }); store('c05.zones', S.zones); S.draw = null; refresh(); setDraw(false); toast('区域已添加，可在表格里改名或设为白名单');
});

// ---------- judge demo ----------
const fired = () => S.events.filter((e) => e.fired);
const judge = judgePanel({
  title: '#05 评审演示', onOpen: () => tips.hide(),
  steps: [
    {
      label: '① 突增和围聚两类都能识别', points: 35,
      say: '这组 12 张同一机位的连续画面里，街上的人先突然聚起来，然后围成一圈不走。系统应先提示“人数突增”，再提示“长时间围聚”。',
      async run() {
        S.startTime = null; S.periods = store('c05.periods') || S.periods; await runSeq('surge'); showTab('curve'); flash('#pStatus'); flash('#chart');
        const t = new Set(fired().map((e) => e.type));
        return { pass: t.has('surge') && t.has('dwell'), short: `突增 ${t.has('surge') ? '✓' : '✗'}，围聚 ${t.has('dwell') ? '✓' : '✗'}（共 ${fired().length} 条提示）`, html: `<p>${fired().map((e) => `第 ${e.k + 1} 张：<b>${TYPE[e.type]}</b> — ${esc(e.why)}`).join('<br>')}</p>` };
      },
    },
    {
      label: '② 白名单区域和时段生效', points: 25,
      say: '排队区里人多且不动是正常的：区域设成“排队区（白名单）”就不提示。时段白名单：把同一组突增画面的拍摄时间设在“周末文化活动 14:00–16:00”里，也不提示。',
      async run() {
        await runSeq('queue'); showTab('zones'); const qEv = S.events.slice(); const qFired = qEv.filter((e) => e.fired).length, qWl = qEv.filter((e) => !e.fired).length;
        await runSeq('surge'); S.periods = [{ label: '周末文化活动', start: '14:00', end: '16:00' }]; S.startTime = '14:10'; await refresh(); showTab('wl');
        const tFired = fired().length, tWl = S.events.filter((e) => !e.fired).length;
        S.startTime = null; await refresh(); const after = fired().length;
        flash('#kpiWl');
        return { pass: qFired === 0 && qWl > 0 && tFired === 0 && tWl > 0 && after > 0, short: `排队区：拦下 ${qWl}、提示 ${qFired}；活动时段：拦下 ${tWl}、提示 ${tFired}；改回非活动时段后提示 ${after}`, html: '<p>灰色竖线＝满足条件但被白名单拦下。白名单只是不发提示，记录照常保留。</p>' };
      },
    },
    {
      label: '③ 误报每小时 ≤3 次', points: 20,
      say: '误报用正常人流的连续画面测：画面里没有异常聚集，规则却提示了就算误报。下面是正常人流示例，以及用同一套规则跑完全部正常画面（折合 1 小时以上）的自测结果。',
      async run() {
        await runSeq('normal5'); flash('#kpiFa');
        const st = S.selftest && S.selftest.falseAlarm;
        return { pass: !!st && st.perHour <= 3 && fired().length === 0, short: st ? `正常人流示例提示 ${fired().length} 次；自测 ${fmt(st.perHour, 1)} 次/小时（${st.alerts} 次 / ${fmt(st.hours, 2)} 小时）` : '自测未加载', html: st ? `<p>${esc(st.method)}</p>` : '' };
      },
    },
    {
      label: '④ 提示带截图和人数曲线', points: 10,
      say: '每条提示都带一张截图（画面＋区域框＋右下角人数曲线），提示列表里还有这条提示的人数曲线；同样推送到 #10 统一预警看板等人工复核。',
      async run() {
        if (!S.alerts.length) await runSeq('surge');
        showTab('alerts'); flash('#pTabs');
        const a = S.alerts[S.alerts.length - 1]; if (a) lb.open([{ src: a.snapshot, cap: a.title }]);
        return { pass: !!a && a.snapshot.startsWith('data:image/jpeg') && a.curve.length > 1, short: a ? `最新提示：截图 ${Math.round(a.snapshot.length * 0.75 / 1024)} KB＋${a.curve.length} 点人数曲线` : '无提示', html: '<p>已打开截图大图（Esc 关闭）。</p>' };
      },
    },
    {
      label: '⑤ 说明完整', points: 10,
      say: '说明页写了模型和许可证、规则和默认值的理由、误报自测方法和结果、部署步骤、SOP 和演示脚本。',
      async run() {
        const t = await (await fetch('/guide')).text(); window.open('/guide#g05', '_blank');
        const need = ['硬件要求', '部署步骤', '许可证', '误报', 'SOP'];
        const have = need.filter((w) => t.includes(w));
        return { pass: have.length === need.length, short: `说明页包含：${have.join('、') || '（缺）'}`, html: '<p>已在新标签页打开 <a href="/guide#g05" target="_blank">说明页</a>。</p>' };
      },
    },
  ],
});
$('#btnJudge').addEventListener('click', () => judge.open());
const TOUR = [
  { el: '#pSource', title: '第 1 步：放一组连续画面', text: '上传同一机位的多张图片，或点示例。点“替我点一下”运行“突然聚集”示例。', action: () => runSeq('surge') },
  { el: '#pStatus', title: '第 2 步：看是否异常', text: '大色块显示最新提示；鼠标放到数字上看它怎么算的。' },
  { el: '#pTabs', title: '第 3 步：曲线、提示和白名单', text: '“人数曲线”上红线是提示，灰线是被白名单拦下；“白名单”页签设活动时段，“区域”页签把区域设为排队区/表演区。' },
  { el: '#btnJudge', title: '第 4 步：评审演示', text: '按验收标准逐条演示，每一步都能自动操作并给出证明数字。' },
];
$('#btnTour').addEventListener('click', () => tour(TOUR, 'c05.tour'));

await loadSeqs(); render(); renderAlerts();
if (store('c05.tour') !== 'done' && !location.hash.includes('notour')) tour(TOUR, 'c05.tour');
if (location.hash.includes('judge')) judge.open();
window.__c05 = { S, runSeq, refresh, judge };
