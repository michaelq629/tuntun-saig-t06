import { lineRoi, $, $$, LV, ZONE_COLORS, heatCanvas, inPoly, CAMERAS, esc, fmt, store, toast, loadImage, fileToJpeg, analyze, zoneCount, FULL, drawScene, snapshot, canvasPoint, holt, lineChart, lineCounts, postAlert, tour, initTips, initLightbox, imgTag, judgePanel, flash } from '/common.js';
import { initLang, tr } from '/i18n.js';

const DEF_THR = { unit: 'density', density: { blue: 1, yellow: 2, orange: 3, red: 4 }, count: { blue: 50, yellow: 100, orange: 200, red: 300 } };
const LEVELS = ['blue', 'yellow', 'orange', 'red'];
const LCOL = { blue: '#3b82f6', yellow: '#facc15', orange: '#fb923c', red: '#ef4444' };
const DEF_ZONES = (area = 600) => [{ name: '全画面', pts: FULL, area, fixed: true }];
const S = {
  frames: [], cur: -1, samples: [], seqs: {},
  zones: store('c01.zones') || DEF_ZONES(),
  line: store('c01.line') || null,
  thr: store('c01.thr') || structuredClone(DEF_THR),
  heat: true, showBoxes: true, draw: null, draft: [], lastRank: {}, alerts: [], busy: false,
};
initLang();
document.addEventListener('langchange', () => render());
const cv = $('#cv');
const tips = initTips(); const lb = initLightbox();
const opt = () => ({ mode: $('#mode').value, size: Number($('#size').value), interval: Math.max(1, Number($('#interval').value) || 60), camera: $('#camera').value, push: $('#push').checked, foreAlert: $('#foreAlert').checked });
const tipA = (html) => `data-tip="${esc(html)}"`;

// ---------- setup ----------
$('#camera').innerHTML = CAMERAS.map(([id, zh]) => `<option value="${id}">${id} ${zh}</option>`).join('');
$('#camera').value = 'C03';
const saved = store('c01.opts'); if (saved) for (const [k, v] of Object.entries(saved)) { const el = $(`#${k}`); if (el) el.type === 'checkbox' ? (el.checked = v) : (el.value = v); }
const saveOpts = () => store('c01.opts', { mode: $('#mode').value, size: $('#size').value, interval: $('#interval').value, camera: $('#camera').value, push: $('#push').checked, foreAlert: $('#foreAlert').checked });
$$('[data-pane=more] select, [data-pane=more] input').forEach((el) => el.addEventListener('change', () => { saveOpts(); if (el.id === 'mode' || el.id === 'size') reanalyze(); if (el.id === 'interval') retime(); }));
function showTab(name) { $$('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name)); $$('.tabpane').forEach((p) => { p.hidden = p.dataset.pane !== name; }); }
$$('.tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

async function loadSamples() {
  const boot = await (await fetch('/api/boot')).json(); // one round trip: sample lists + self-test numbers
  S.samples = boot.sets.ds || []; S.selftest = boot.selftest;
  $('#samples').innerHTML = S.samples.map((s, i) => `<button data-i="${i}" ${tipA(`<b>${esc(s.dataset)}</b> ${esc(s.orig)}<br>人工标注 ${s.gt} 人（数据集自带的逐人头标注）。点一下就在本机分析并对比误差。`)}><img src="/${s.file.replace('ds/', 'ds/thumbs/')}" alt="示例 ${i + 1}"><span>标注 ${s.gt} 人</span></button>`).join('');
  $$('#samples button').forEach((b) => b.addEventListener('click', () => runSample(Number(b.dataset.i))));
  for (const k of ['seq01', 'gate']) if (boot.sets[k]) S.seqs[k] = boot.sets[k];
  $('#btnGate').hidden = !S.seqs.gate;
  if (S.seqs.gate) $('#btnGate').textContent = `示例：院门出入口（${S.seqs.gate.frames.length} 张）`;
  if (S.seqs.seq01) $('#btnSeq').textContent = `用示例连续画面（${S.seqs.seq01.frames.length} 张）`; else $('#btnSeq').hidden = true;
}

// ---------- analysis ----------
// Built-in samples are analysed on the server by name (nothing uploaded); uploads are ≤768 px JPEG q0.8.
// Picture files are fetched only when a frame is actually shown.
const busyText = (t) => { $('#viewer .busy span').textContent = t; };
async function ensureImg(f) { if (!f.img) f.img = await loadImage(f.imgUrl); return f.img; }
async function addFrames(items, { zones, line = S.line } = {}) {
  if (S.busy) { toast('正在分析上一批图片，请稍候'); return false; }
  S.busy = true; S.frames = []; S.cur = -1; S.lastRank = {}; S.line = line; store('c01.line', S.line);
  if (zones) { S.zones = zones; store('c01.zones', S.zones); }
  S.retry = () => addFrames(items, { zones, line });
  $('#viewErr').hidden = true; $('#viewer').classList.add('loading'); $('#empty').hidden = true;
  const o = opt(); const now = Date.now() / 1000; const base = now - (items.length - 1) * o.interval;
  try {
    const roi = S.line ? lineRoi(S.line) : null; // entrance line: extra detector pass around it
    const batch = items.set ? (await analyze({ set: items.set }, { mode: o.mode, size: o.size, roi }, busyText)).frames : null;
    for (let i = 0; i < items.length; i++) {
      const it = items[i]; const pre = items.length > 1 ? `第 ${i + 1} / ${items.length} 张：` : '';
      let input, imgUrl;
      if (it.file) { busyText(`${pre}压缩图片…`); const jp = await fileToJpeg(it.file, o.size); input = { blob: jp.blob }; imgUrl = jp.url; }
      else { input = { sample: it.sample }; imgUrl = `/samples/${it.sample}`; }
      const res = batch ? batch[i] : await analyze(input, { mode: o.mode, size: o.size, nocache: S.nocache, roi }, (t) => busyText(pre + t));
      S.frames.push({ name: it.name, gt: it.gt, src: it.src, sample: it.sample, set: items.set, file: it.file, input, imgUrl, img: null, res, t: base + i * o.interval });
      S.cur = S.frames.length - 1; compute();
      if (items.length === 1 || i === items.length - 1) { busyText('加载画面…'); await ensureImg(S.frames[S.cur]); }
      if (items.length === 1) render(); else { renderChart(); renderStatusOnly(); }
    }
    for (let k = 0; k < S.frames.length; k++) await checkAlerts(k);
    S.cur = S.frames.length - 1;
    return true;
  } catch (e) {
    $('#viewErr span').textContent = `没有完成：${e.message}。`; $('#viewErr').hidden = false; return false;
  } finally { S.busy = false; $('#viewer').classList.remove('loading'); render(); }
}
// while a long sequence is analysed, keep the numbers moving without downloading every picture
function renderStatusOnly() { const f = S.frames[S.cur]; $('#kCount').textContent = fmt(f.res.count); $('#frameLbl').textContent = `已分析 ${S.frames.length} 张`; }
function reanalyze() {
  if (!S.frames.length) return;
  const items = S.frames.map((f) => ({ sample: f.sample, file: f.file, name: f.name, gt: f.gt, src: f.src })); items.set = S.frames[0].set;
  return addFrames(items);
}
function retime() { const o = opt(); const n = S.frames.length; const now = Date.now() / 1000; S.frames.forEach((f, i) => { f.t = now - (n - 1 - i) * o.interval; }); if (n) { compute(); render(); } }
function runSample(i) {
  const s = S.samples[i];
  if (S.thrPreset) { S.thr = structuredClone(DEF_THR); S.thrPreset = false; store('c01.thr', S.thr); } // a sequence's own thresholds apply only to that sequence
  $$('#samples button').forEach((b, k) => b.classList.toggle('on', k === i));
  return addFrames([{ sample: s.file.replace('samples/', ''), name: s.orig, gt: s.gt, src: s.dataset }], { zones: structuredClone(s.zones || DEF_ZONES(s.area || 600)), line: null });
}
function runSeq(key = 'seq01') {
  const q = S.seqs[key]; if (!q) { toast('示例连续画面不存在'); return Promise.resolve(false); }
  $$('#samples button').forEach((b) => b.classList.remove('on'));
  $('#interval').value = q.interval || 60; saveOpts();
  if (q.thr) { S.thr.unit = q.thr.unit; Object.assign(S.thr[q.thr.unit], q.thr[q.thr.unit]); S.thrPreset = true; store('c01.thr', S.thr); toast(q.thr.note, 6000); }
  const items = q.frames.map((f) => ({ sample: f.replace('samples/', ''), name: f.split('/').pop(), src: q.source })); items.set = key;
  return addFrames(items, { zones: structuredClone(q.zones), line: q.line || null });
}

// ---------- derived numbers ----------
// 中文：按密度时用“区域人数 ÷ 现场面积”，所以不同大小的区域能用同一套阈值；面积是现场量的，示例面积是估算值。
function levelOf(z, count) {
  const u = S.thr.unit; const v = u === 'density' ? count / Math.max(1, z.area) : count; let lv = 'none';
  for (const l of LEVELS) if (v >= S.thr[u][l]) lv = l;
  return lv;
}
function compute() {
  const io = S.line ? lineCounts(S.frames.map((f) => f.res), S.line) : null;
  S.frames.forEach((f, k) => {
    f.zc = S.zones.map((z) => zoneCount(f.res, z.pts));
    f.zl = S.zones.map((z, i) => levelOf(z, f.zc[i]));
    f.level = f.zl.reduce((a, l) => (LV[l].rank > LV[a].rank ? l : a), 'none');
    f.inout = io ? io[k] : { in: 0, out: 0, dIn: 0, dOut: 0 };
  });
}
// frames closer than 10 s apart (e.g. an entrance clip) are too short a history to project 10 minutes ahead
// 中文：画面间隔太短（如出入口 1 秒一张）时，往后推 10 分钟会放大噪声，宁可不给预测。
const tooDense = () => S.frames.length > 1 && opt().interval < 10;
function forecastFor(k, zi = null) {
  if (tooDense()) return null;
  const pts = S.frames.slice(0, k + 1).map((f) => ({ t: f.t, v: zi == null ? f.res.count : f.zc[zi] }));
  return holt(pts, 600);
}
const unitTxt = () => (S.thr.unit === 'density' ? '人/㎡' : '人');
function levelWhy(z, c, lv) {
  const u = S.thr.unit; const v = u === 'density' ? c / Math.max(1, z.area) : c; const t = S.thr[u];
  const val = u === 'density' ? `${fmt(c, 1)} 人 ÷ ${z.area} ㎡ = <b>${fmt(v, 2)} 人/㎡</b>` : `<b>${fmt(c, 1)} 人</b>`;
  const rule = `阈值：蓝 ≥${t.blue}、黄 ≥${t.yellow}、橙 ≥${t.orange}、红 ≥${t.red} ${unitTxt()}（在“预警阈值”里可改）`;
  return `<b>${esc(z.name)}</b>：${val} → <b>${lv === 'none' ? '正常（低于蓝色阈值）' : `${LV[lv].zh}预警`}</b><br>${rule}`;
}

// ---------- render ----------
function render() {
  const f = S.frames[S.cur];
  const has = !!f; cv.hidden = !has; $('#empty').hidden = has || S.busy;
  $('#frames').hidden = S.frames.length < 2;
  $('#frameSlider').max = Math.max(0, S.frames.length - 1); $('#frameSlider').value = Math.max(0, S.cur);
  $('#btnHeat').textContent = S.heat ? '隐藏热力图' : '显示热力图';
  renderThr(); renderChart(); renderZonesTable();
  if (!has) return;
  if (!f.img) { ensureImg(f).then(render, () => toast('画面图片加载失败，请重试')); return; }
  $('#frameLbl').textContent = `第 ${S.cur + 1} / ${S.frames.length} 张 · ${new Date(f.t * 1000).toTimeString().slice(0, 5)}`;
  const zones = S.zones.map((z, i) => ({ ...z, color: ZONE_COLORS[i % ZONE_COLORS.length], label: `${z.name} ${fmt(f.zc[i])}人`, levelColor: LCOL[f.zl[i]] }));
  drawScene(cv, f.img, f.res, { heat: S.heat, heatCanvas: $('#rawHeat').checked ? null : levelHeat(f), opacity: 1, boxes: S.showBoxes && f.res.boxes, zones, line: S.line, draft: S.draw ? S.draft : null });
  renderBadge(f);
  const r = f.res;
  $('#kCount').textContent = fmt(r.count);
  const how = r.method === 'detector'
    ? `人少（密度图之和 ${fmt(r.densitySum, 1)} &lt; 12），改用 YOLO11n 行人检测：检测到 <b>${r.detCount}</b> 个人框（置信度 ≥0.3）。`
    : `DM-Count ${r.model === 'SHA' ? '超密集人群模型（ShanghaiTech A 权重）' : '街道模型（ShanghaiTech B 权重）'} 输出的密度图逐格相加 = <b>${fmt(r.densitySum, 1)}</b>。${r.model === 'SHA' ? '（街道模型先算出超过 220 人，自动换成超密集模型）' : ''}`;
  let countTip = `<b>全画面人数 ${fmt(r.count)}</b><br>${how}<br>输入 ${r.w}×${r.h} 像素。<span class="src">来源：本机 ONNX Runtime 推理，图片不出本机。</span>`;
  if (f.gt != null) {
    const e = ((r.count - f.gt) / f.gt) * 100;
    $('#kCountX').innerHTML = `人工标注 ${f.gt}，误差 <b class="${Math.abs(e) <= 10 ? 'okc' : 'badc'}">${e >= 0 ? '+' : ''}${fmt(e, 1)}%</b>`;
    countTip += `<br>误差 = (${fmt(r.count)} − ${f.gt}) ÷ ${f.gt} = ${e >= 0 ? '+' : ''}${fmt(e, 1)}%（要求 ≤10%）。<span class="src">${f.gt} 为 ${esc(f.src || '')} ${esc(f.name)} 的人工标注。</span>`;
  } else $('#kCountX').textContent = r.method === 'detector' ? '人少：逐人检测计数' : '密度图求和';
  $('#kpiCount').setAttribute('data-tip', countTip);
  const busy = r.load > r.cores * 0.8;
  $('#kTime').textContent = `${fmt(r.ms.total / 1000, 2)} 秒`;
  $('#kTimeX').innerHTML = `${r.ms.total <= 1000 ? '<b class="okc">≤1 秒 ✓</b>' : '<b class="badc">超过 1 秒</b>'} · 模型 ${fmt((r.ms.density + r.ms.detect) / 1000, 2)} 秒${busy ? ' · 服务器繁忙' : ''}`;
  $('#kpiTime').setAttribute('data-tip', `<b>单张处理 ${r.ms.total} 毫秒</b>（服务器开始处理到算完，计入验收）<br>= 解码 ${r.ms.decode} + 人数模型 ${r.ms.density}${r.detRan ? ` + 行人检测 ${r.ms.detect}` : ''} 毫秒。<br>排队 ${r.ms.queue} 毫秒（等前一张算完）和网页往返 ${r.ms.roundtrip} 毫秒（含上传）不计入。“显示人框”的检测框是另外算的，也不计入。<br>当时服务器负载 ${r.load}（${r.cores} 个逻辑核）${busy ? '：<b>这台演示服务器正被其他任务占用，时间会偏长</b>' : ''}。<span class="src">演示服务器：Intel i9-12900HK，只用 CPU（GPU 故障），与其他项目共用。</span>`);
  const fc = forecastFor(S.cur);
  $('#kFore').textContent = fc ? fmt(fc.end.v) : '—';
  if (fc) $('#kForeX').textContent = `±${fmt(fc.end.band)} 人 · 每分钟 ${fc.slopePerMin >= 0 ? '+' : ''}${fmt(fc.slopePerMin, 1)}`;
  else if (tooDense()) $('#kForeX').textContent = '画面间隔不到 10 秒，不做 10 分钟预测';
  else $('#kForeX').innerHTML = '需连续 3 张以上 <button class="mini-btn" data-act="seq">用示例连续画面生成预测</button>';
  $('#kpiFore').setAttribute('data-tip', fc
    ? `<b>10 分钟后预计 ${fmt(fc.end.v)} 人</b>（全画面）<br>用前 ${S.cur + 1} 张（每张间隔 ${opt().interval} 秒）做 Holt 双指数平滑（α=0.5、β=0.3）：趋势 ${fc.slopePerMin >= 0 ? '+' : ''}${fmt(fc.slopePerMin, 2)} 人/分钟，外推 10 分钟。<br>95% 区间 ±${fmt(fc.end.band, 1)} 人 = 1.96 × 拟合误差 ${fmt(fc.sigma, 1)} × √${fc.path.length}（步数）。<span class="src">只是趋势提示，需人工判断。</span>`
    : '需要同一摄像头至少 3 张连续画面（多选上传或点“用示例连续画面”）。');
  $('#kInOut').textContent = S.line ? `${f.inout.in} / ${f.inout.out}` : '—';
  $('#kInOutX').textContent = S.line ? (S.frames.length > 1 ? `前 ${S.cur + 1} 张累计` : '需要连续两张以上') : '在“区域与出入口”里画线';
  $('#kpiInOut').setAttribute('data-tip', S.line ? `<b>进 ${f.inout.in} / 出 ${f.inout.out}</b>（前 ${S.cur + 1} 张累计，本张 +${f.inout.dIn} / +${f.inout.dOut}）<br>相邻图里的人框按位置就近连成短轨迹（距离小于 0.9 个人框高，允许漏检一张），脚点从线的一侧明确走到另一侧（离线超过 0.15 个人框高）算一次；黄色箭头一侧为“进”。线附近的区域会再单独检测一遍，小人不容易漏。<span class="src">只比较框的位置，不识别是谁。</span>` : '先在“区域与出入口”里点“画出入口线”，再放连续画面（至少 2 张）。');
  const lv = f.level; const big = $('#bigLevel'); big.className = `level lv ${lv}`; big.textContent = lv === 'none' ? '正常' : `${LV[lv].zh}预警`;
  const worst = lv === 'none' ? 0 : f.zl.indexOf(lv);
  big.setAttribute('data-tip', levelWhy(S.zones[worst], f.zc[worst], f.zl[worst]) + '<span class="src">取所有区域中最高的等级。只是提示，需人工复核。</span>');
  big.setAttribute('tabindex', '0');
  $('#bigText').innerHTML = lv === 'none' ? `各区域都低于蓝色阈值（共 ${S.zones.length} 个区域）。` : `<b>${esc(S.zones[worst].name)}</b>：${fmt(f.zc[worst])} 人${S.thr.unit === 'density' ? `，${fmt(f.zc[worst] / S.zones[worst].area, 2)} 人/㎡` : ''}，达到${LV[lv].zh}阈值。<br>已生成提示，请人工复核。`;
  $('#timing').textContent = f.gt != null ? `${f.src} · ${f.name}` : f.src || f.name;
  tips.refresh();
}
// The picture overlay IS the alert map: each spot is coloured by the level it would have if its whole zone were as
// crowded as that spot (people per cell × the zone's cells, ÷ zone area in 密度 mode), using the current thresholds.
const LRGB = { blue: [59, 130, 246], yellow: [250, 204, 21], orange: [251, 146, 60], red: [239, 68, 68] };
// 中文：画面颜色就是预警等级——每一处的局部密度换算成“整个区域都这么挤时的人数或人/㎡”，再与同一套阈值比较，
// 所以改阈值颜色立刻跟着变；低于蓝色阈值不上色，避免把“相对拥挤”误读成预警。
function levelHeat(f) {
  const { gw, gh } = f.res.density; const n = gw * gh; const zoneOf = new Int16Array(n); const cells = S.zones.map(() => 0);
  for (let i = 0; i < n; i++) {
    const x = ((i % gw) + 0.5) / gw, y = (Math.floor(i / gw) + 0.5) / gh;
    let zi = 0; S.zones.forEach((z, k) => { if (inPoly(x, y, z.pts)) zi = k; }); zoneOf[i] = zi; cells[zi]++;
    S.zones.forEach((z, k) => { if (k !== zi && inPoly(x, y, z.pts)) cells[k]++; });
  }
  const u = S.thr.unit; const t = S.thr[u];
  return heatCanvas(f.res, (v, i) => {
    const z = S.zones[zoneOf[i]]; const eq = v * cells[zoneOf[i]]; const val = u === 'density' ? eq / Math.max(1, z.area) : eq;
    let lv = null; for (const l of LEVELS) if (val >= t[l]) lv = l;
    return lv ? [...LRGB[lv], 0.5] : null;
  });
}
// Big overlay on the picture: the real alert level and which threshold it crossed (the heatmap colours are not levels).
function renderBadge(f) {
  const el = $('#imgBadge'); el.hidden = !f; if (!f) return;
  const lv = f.level; const zi = lv === 'none' ? 0 : f.zl.indexOf(lv); const z = S.zones[zi]; const t = S.thr[S.thr.unit];
  const v = S.thr.unit === 'density' ? `${fmt(f.zc[zi] / z.area, 2)} 人/㎡` : `${fmt(f.zc[zi])} 人`;
  const next = lv === 'none' ? `&lt; 蓝 ${t.blue}` : `≥ ${LV[lv].zh.slice(0, 1)} ${t[lv]}`;
  el.innerHTML = `<span class="level ${lv}">${lv === 'none' ? '正常' : `${LV[lv].zh}预警`}</span><span>${esc(z.name)} ${v} ${next}</span>`;
  const boxN = f.res.boxes.length;
  $('#legend').setAttribute('data-tip', `<b>画面颜色＝预警等级（按当前阈值）</b><br>每一处按“如果整个区域都这么挤会是几级”上色：局部人数密度 × 区域格数${S.thr.unit === 'density' ? ' ÷ 区域面积（人/㎡）' : '（折合区域人数）'}，与蓝/黄/橙/红阈值比较；低于蓝色不上色。改阈值，颜色立即跟着变。<br>右上角色牌是整个区域的等级（区域总人数${S.thr.unit === 'density' ? ' ÷ 面积' : ''}）。整张密度图加起来＝人数 ${fmt(f.res.densitySum, 1)}。${S.showBoxes ? `<br>绿色框＝行人检测能单独看清的人（${boxN} 个），人很密时会漏框，人数以密度图为准。` : ''}`);
}
function renderZonesTable() {
  const f = S.frames[S.cur];
  $('#zoneRows').innerHTML = S.zones.map((z, i) => {
    const c = f ? f.zc[i] : null, l = f ? f.zl[i] : 'none';
    return `<tr><td><span class="swatch" style="background:${ZONE_COLORS[i % ZONE_COLORS.length]}"></span><input type="text" data-zn="${i}" value="${esc(z.name)}" aria-label="区域名称"></td><td class="num">${f ? fmt(c) : '—'}</td><td class="num"><input type="number" data-za="${i}" min="1" value="${z.area}" aria-label="面积（平方米）"></td><td class="num" ${f ? `${tipA(`${fmt(c, 1)} 人 ÷ ${z.area} ㎡ = ${fmt(c / z.area, 2)} 人/㎡`)} tabindex="0"` : ''}>${f ? fmt(c / z.area, 2) : '—'}</td><td>${f ? `<span class="level ${l}" ${tipA(levelWhy(z, c, l))} tabindex="0">${l === 'none' ? '正常' : LV[l].zh}</span>` : '—'}</td><td>${z.fixed ? '' : `<button data-zd="${i}">删除</button>`}</td></tr>`;
  }).join('');
  $('#btnLine').textContent = S.line ? '清除出入口线' : '画出入口线';
}
function renderThr() {
  const u = S.thr.unit; const t = S.thr[u];

  $('#unitDensity').classList.toggle('on', u === 'density'); $('#unitCount').classList.toggle('on', u === 'count');
  const max = u === 'density' ? 8 : 1000, step = u === 'density' ? 0.1 : 5;
  if ($('#thrBox').contains(document.activeElement)) return;
  $('#thrBox').innerHTML = LEVELS.map((l) => `<span class="level ${l}">${LV[l].zh}</span><input type="range" min="0" max="${max}" step="${step}" value="${t[l]}" data-th="${l}" aria-label="${LV[l].zh}阈值滑块"><span><input type="number" min="0" step="${step}" value="${t[l]}" data-thn="${l}" aria-label="${LV[l].zh}阈值"> ${unitTxt()}</span>`).join('');
  $('#thrNote').textContent = u === 'density'
    ? '某区域达到“≥ 阈值”就触发该级。默认 1/2/3/4 人/㎡ 是假设值：参考人群安全常用的密度分级（Fruin 服务水平）——约 2 人/㎡ 行走开始受限，4 人/㎡ 以上难以自由移动，5 人/㎡ 以上有挤压风险。请按现场核定标准改。'
    : '某区域人数 ≥ 阈值就触发该级。默认 50/100/200/300 人是假设值，请按该区域核定承载量改。';
}
function renderChart() {
  const k = S.cur; const pts = S.frames.slice(0, k + 1).map((f) => ({ t: f.t, v: f.res.count }));
  const fc = k >= 0 ? forecastFor(k) : null;
  const thr = S.thr.unit === 'count' ? LEVELS.map((l) => ({ v: S.thr.count[l], color: LCOL[l], label: LV[l].zh })) : [];
  lineChart($('#chart'), [{ pts, color: '#e6edf7' }], { forecast: fc, thresholds: thr, yLabel: '全画面人数（实线＝实测，虚线＝预测）' });
  $('#foreNote').textContent = fc
    ? `预测方法：Holt 双指数平滑（α=0.5、β=0.3），用 ${pts.length} 个点外推 10 分钟；浅蓝带为 95% 区间。10 分钟后约 ${fmt(fc.end.v)} 人。`
    : '预测需要同一摄像头的连续 3 张以上图片（多选上传，或点“用示例连续画面”）。';
}
function renderAlerts() {
  $('#alertN').textContent = S.alerts.length;
  $('#alerts').innerHTML = S.alerts.length ? S.alerts.slice().reverse().map((a) => `<li>${imgTag(a.snapshot, `${a.title}（${new Date(a.time).toTimeString().slice(0, 8)}）`, 'alerts01')}<div><div class="t"><span class="level ${a.level}">${a.level === 'info' ? '预测' : LV[a.level].zh}</span> ${esc(a.title)}</div><div class="m">${new Date(a.time).toTimeString().slice(0, 8)} · ${esc(a.camera)} · 待人工复核 · #10 看板：${esc(a.board || '发送中')}</div></div></li>`).join('') : '<li class="hint" style="display:block">暂无提示。区域达到蓝色及以上阈值、或预计 10 分钟后升级时，这里会出现一条带截图的提示。</li>';
}

// ---------- alerts (提示 only; humans review on the #10 board) ----------
async function checkAlerts(k) {
  const f = S.frames[k]; if (!f) return; const o = opt(); const cam = CAMERAS.find((c) => c[0] === o.camera) || CAMERAS[2];
  const jobs = [];
  S.zones.forEach((z, i) => {
    const r = LV[f.zl[i]].rank; const prev = S.lastRank[z.name] || 0;
// 中文：只在等级升高时发提示（降级不发），避免同一等级每张图都提示一次。
    if (r > prev) jobs.push({ z, i, level: f.zl[i], kind: 'now' });
    S.lastRank[z.name] = r;
    if (o.foreAlert && k >= 2) {
      const fc = forecastFor(k, i); if (fc) {
        const pl = levelOf(z, fc.end.v); const key = `${z.name}#f`;
        if (LV[pl].rank > r && LV[pl].rank > (S.lastRank[key] || 0)) jobs.push({ z, i, level: pl, kind: 'fore', v: fc.end.v });
        S.lastRank[key] = LV[pl].rank;
      }
    }
  });
  if (!jobs.length) return;
  const keep = S.cur; S.cur = k; await ensureImg(f); render(); const snap = snapshot(cv); S.cur = keep;
  for (const j of jobs) {
    const dens = f.zc[j.i] / j.z.area; const tu = S.thr[S.thr.unit];
    const a = {
      source: '01', type: j.kind === 'now' ? '大客流' : '大客流预测', level: j.kind === 'now' ? j.level : 'info', camera: cam[0], time: new Date().toISOString(),
      location: { x: cam[2], y: cam[3] }, snapshot: snap, confidence: f.res.method === 'detector' ? 0.9 : 0.8, count: Math.round(f.zc[j.i]), zone: j.z.name,
      title: j.kind === 'now'
        ? `${cam[1]}·${j.z.name} ${Math.round(f.zc[j.i])}人${S.thr.unit === 'density' ? `（${dens.toFixed(1)}人/㎡）` : ''}达${LV[j.level].zh}预警，请复核`
        : `${cam[1]}·${j.z.name} 预计10分钟后约${Math.round(j.v)}人，将达${LV[j.level].zh}预警，请关注`,
      detail: `画面 ${f.name}；阈值（${unitTxt()}）蓝${tu.blue}/黄${tu.yellow}/橙${tu.orange}/红${tu.red}`,
      forward: o.push,
    };
    const shown = { ...a }; S.alerts.push(shown); renderAlerts();
    const r = await postAlert(a); shown.board = o.push ? (r.board || '失败') : '未推送（已关闭）'; renderAlerts();
  }
}

// ---------- drawing zones / line ----------
function setDraw(mode) {
  S.draw = mode; S.draft = [];
  $('#btnDone').hidden = mode !== 'zone'; $('#btnCancel').hidden = !mode;
  $('#btnZone').classList.toggle('on', mode === 'zone'); $('#btnLine').classList.toggle('on', mode === 'line');
  $('#drawTip').textContent = mode === 'zone' ? '画区域：在结果画面上依次点区域的各个角（至少 3 个点），再点“完成这个区域”。' : mode === 'line' ? '画出入口线：在结果画面上点两下（起点、终点）。黄色箭头一侧为“进”。' : '';
  if (mode) flash('#pView');
  if (S.frames.length) render();
}
cv.addEventListener('click', (ev) => {
  if (!S.draw) return;
  S.draft.push(canvasPoint(cv, ev));
  if (S.draw === 'line' && S.draft.length === 2) { S.line = S.draft.slice(); store('c01.line', S.line); setDraw(null); toast('出入口线已设置，正在重新分析以获得人框…'); reanalyze(); return; }
  render();
});
$('#btnZone').addEventListener('click', () => { if (!S.frames.length) return toast('请先上传或选一张图片'); setDraw(S.draw === 'zone' ? null : 'zone'); });
$('#btnLine').addEventListener('click', () => {
  if (S.line) { S.line = null; store('c01.line', null); compute(); render(); toast('已清除出入口线'); return; }
  if (!S.frames.length) return toast('请先上传或选一张图片'); setDraw(S.draw === 'line' ? null : 'line');
});
$('#btnCancel').addEventListener('click', () => setDraw(null));
$('#btnDone').addEventListener('click', () => {
  if (S.draft.length < 3) return toast('至少点 3 个点');
  const poly = S.draft.slice(); let a = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]);
  const full = S.zones.find((z) => z.fixed)?.area || 600;
  S.zones.push({ name: `区域${S.zones.length}`, pts: poly, area: Math.max(10, Math.round((Math.abs(a) / 2) * full)) });
  store('c01.zones', S.zones); compute(); setDraw(null); checkAlerts(S.cur); toast('区域已添加：面积按占画面比例估算，请在表格里改成实测面积');
});
$('#zoneRows').addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.zn) S.zones[t.dataset.zn].name = t.value.slice(0, 20) || S.zones[t.dataset.zn].name;
  if (t.dataset.za) S.zones[t.dataset.za].area = Math.max(1, Number(t.value) || 1);
  store('c01.zones', S.zones); compute(); render(); checkAlerts(S.cur);
});
$('#zoneRows').addEventListener('click', (e) => { const d = e.target.dataset.zd; if (d) { S.zones.splice(Number(d), 1); store('c01.zones', S.zones); compute(); render(); } });

// ---------- thresholds ----------
function setThr(l, v) {
  S.thrPreset = false; const u = S.thr.unit; S.thr[u][l] = Math.max(0, v);
  const i = LEVELS.indexOf(l); // keep blue ≤ yellow ≤ orange ≤ red
  for (let k = i + 1; k < 4; k++) S.thr[u][LEVELS[k]] = Math.max(S.thr[u][LEVELS[k]], S.thr[u][l]);
  for (let k = i - 1; k >= 0; k--) S.thr[u][LEVELS[k]] = Math.min(S.thr[u][LEVELS[k]], S.thr[u][l]);
  store('c01.thr', S.thr); compute(); render(); return checkAlerts(S.cur);
}
function setUnit(u) { S.thr.unit = u; store('c01.thr', S.thr); compute(); render(); return checkAlerts(S.cur); }
$('#thrBox').addEventListener('change', (e) => { const l = e.target.dataset.th || e.target.dataset.thn; if (l) setThr(l, Number(e.target.value)); });
$('#thrBox').addEventListener('input', (e) => { if (e.target.dataset.th) $(`[data-thn="${e.target.dataset.th}"]`).value = e.target.value; });
$('#unitDensity').addEventListener('click', () => setUnit('density'));
$('#rawHeat').addEventListener('change', () => render());
$('#unitCount').addEventListener('click', () => setUnit('count'));

// ---------- misc controls ----------
$('#btnHeat').addEventListener('click', () => { S.heat = !S.heat; render(); });
$('#btnRetry').addEventListener('click', () => S.retry && S.retry());
$('#btnBoxes').addEventListener('click', async () => {
  S.showBoxes = !S.showBoxes; $('#btnBoxes').textContent = S.showBoxes ? '隐藏人框' : '显示人框'; $('#btnBoxes').classList.toggle('on', S.showBoxes);
  render();
});
$('#btnThrReset').addEventListener('click', () => { S.thr = { ...structuredClone(DEF_THR), unit: S.thr.unit }; store('c01.thr', S.thr); compute(); render(); toast('已恢复默认阈值：密度 1/2/3/4 人/㎡，人数 50/100/200/300 人'); });
$('#btnBig').addEventListener('click', async () => {
  if (!S.frames.length) return toast('还没有结果画面');
  const k = S.cur; const items = [];
  for (let i = 0; i < S.frames.length; i++) { const f = S.frames[i]; S.cur = i; await ensureImg(f); render(); items.push({ src: cv.toDataURL('image/jpeg', 0.85), cap: `第 ${i + 1} 张 · ${f.name} · ${fmt(f.res.count)} 人` }); }
  S.cur = k; render(); lb.open(items, k);
});
$('#frameSlider').addEventListener('input', (e) => { S.cur = Number(e.target.value); render(); });
$('#btnUpload').addEventListener('click', () => $('#file').click());
$('#file').addEventListener('change', (e) => {
  const files = [...e.target.files].sort((a, b) => a.name.localeCompare(b.name, 'zh', { numeric: true })); e.target.value = '';
  if (!files.length) return; $$('#samples button').forEach((b) => b.classList.remove('on'));
  addFrames(files.map((file) => ({ file, name: file.name, src: '上传' })), { zones: S.zones.length ? S.zones : DEF_ZONES() });
});
$('#btnSeq').addEventListener('click', () => runSeq('seq01'));
$('#kpiFore').addEventListener('click', (e) => { if (e.target.dataset.act === 'seq') runSeq('seq01'); });
$('#btnGate').addEventListener('click', () => runSeq('gate'));
$('#btnClear').addEventListener('click', () => { S.frames = []; S.cur = -1; S.alerts = []; S.lastRank = {}; renderAlerts(); render(); toast('已清空本次画面和提示（“提示记录”页里的历史不受影响）'); });
$('#btnReset').addEventListener('click', () => {
  S.thr = structuredClone(DEF_THR); store('c01.thr', S.thr); store('c01.opts', null);
  $('#mode').value = 'auto'; $('#size').value = '768'; $('#interval').value = 60; $('#camera').value = 'C03'; $('#push').checked = true; $('#foreAlert').checked = true;
  compute(); render(); toast('已恢复默认阈值和选项');
});

// ---------- judge demo: one step per 验收标准 line ----------
const pct = (a, b) => ((a - b) / b) * 100;
const JUDGE_SAMPLES = [0, 1, 2];
await loadSamples();
const judge = judgePanel({
  title: '#01 评审演示',
  onOpen: () => tips.hide(),
  steps: [
    {
      label: '① 人数统计误差 ≤10%', points: 30,
      say: '导师现场可换任意公开数据集图片。先用 3 张 ShanghaiTech 测试集图片，和数据集自带的人工标注对比。',
      async run() {
        const rows = [];
        for (const i of JUDGE_SAMPLES) { await runSample(i); const f = S.frames[0]; rows.push({ name: S.samples[i].orig, ds: S.samples[i].dataset, gt: f.gt, pred: f.res.count, e: pct(f.res.count, f.gt) }); }
        flash('#kpiCount');
        const ok = rows.filter((r) => Math.abs(r.e) <= 10).length;
        const st = S.selftest;
        return {
          pass: ok === rows.length, short: `3 张中 ${ok} 张误差 ≤10%`,
          html: `<table><tr><th>图片</th><th class="num">标注</th><th class="num">系统</th><th class="num">误差</th></tr>${rows.map((r) => `<tr><td>${esc(r.name)}<br><span class="hint">${esc(r.ds)}</span></td><td class="num">${r.gt}</td><td class="num">${fmt(r.pred)}</td><td class="num ${Math.abs(r.e) <= 10 ? 'ok' : 'bad'}">${r.e >= 0 ? '+' : ''}${fmt(r.e, 1)}%</td></tr>`).join('')}</table>${st ? `<p class="hint">全量自测（方法见说明页）：${st.lines.map((l) => esc(l)).join('；')}</p>` : ''}`,
        };
      },
    },
    {
      label: '② 四级预警触发正确、阈值可配置', points: 25,
      say: '右边“预警设置”就是阈值，改了立即重新判定，画面颜色同步变。演示：按人数分级 50/100/200/300，看这张 ShanghaiTech A 图（标注 277 人）落在哪一级；再把红色阈值改到这张图的人数以下，看它变红并生成新提示。',
      async run() {
        await runSample(3); flash('#pThr');
        S.thr.count = { blue: 50, yellow: 100, orange: 200, red: 300 }; await setUnit('count');
        const f = S.frames[0]; const c = f.zc[0];
        const expect = c >= 300 ? 'red' : c >= 200 ? 'orange' : c >= 100 ? 'yellow' : c >= 50 ? 'blue' : 'none';
        const first = f.level; const n0 = S.alerts.length;
        const newRed = Math.max(5, Math.floor((c - 1) / 5) * 5); await setThr('red', newRed);
        const second = S.frames[0].level; const n1 = S.alerts.length;
        flash('#pThr'); flash('#imgBadge');
        const ok = first === expect && second === 'red' && n1 > n0;
        return {
          pass: ok, short: `${fmt(c)} 人 → ${LV[first].zh}（按阈值应为${LV[expect].zh}）；红色阈值改为 ${newRed} → ${LV[second].zh}，新提示 ${n1 - n0} 条`,
          html: `<p>按人数：蓝 ≥50、黄 ≥100、橙 ≥200、红 ≥300。系统数出 ${fmt(c)} 人 → <b>${LV[first].zh}</b>。把红色阈值改成 ${newRed} 后 → <b>${LV[second].zh}</b>，并新增 ${n1 - n0} 条待复核提示（见“提示”页签）。按密度（人/㎡）同理。</p>`,
        };
      },
    },
    {
      label: '③ 单张图片处理 ≤1 秒', points: 20,
      say: '连续分析 5 张公开数据集图片，读出每张在服务器上的处理时间（解码＋模型＋检测）。',
      async run() {
        const ms = [];
        for (let i = 0; i < S.samples.length; i++) { S.nocache = true; await runSample(i); S.nocache = false; ms.push(S.frames[0].res.ms); }
        flash('#kpiTime');
        const tot = ms.map((m) => m.total); const max = Math.max(...tot);
        return { pass: max <= 1000, short: `5 张最慢 ${max} 毫秒，平均 ${Math.round(tot.reduce((a, b) => a + b, 0) / tot.length)} 毫秒`, html: `<p>${tot.map((t, i) => `第 ${i + 1} 张 ${t} ms`).join('，')}。网页往返另含上传时间。演示服务器只用 CPU（无 GPU），与他人共用。</p>` };
      },
    },
    {
      label: '④ 热力图和看板一眼看懂', points: 15,
      say: '一个画面加一个状态牌：热力图越红越挤，右上角大色块就是当前预警等级。用 12 张连续画面演示人数上升、10 分钟预测和预警升级。',
      async run() {
        await runSeq('seq01'); showTab('trend');
        flash('#pView'); flash('#pStatus');
        const f = S.frames[S.frames.length - 1]; const fc = forecastFor(S.frames.length - 1);
        return { pass: !!f, short: `热力图＋${f && f.level !== 'none' ? `${LV[f.level].zh}预警` : '正常'}色牌＋人数曲线，10 分钟后预计 ${fc ? fmt(fc.end.v) : '—'} 人`, html: '<p>鼠标放在任何数字上，会说明它是什么、怎么算、来自哪里。点“查看大图”可全屏逐张看。</p>' };
      },
    },
    S.seqs.gate && {
      label: '附：出入口进出人数（任务要求）', points: 0,
      say: '任务要求还包括统计出入口进出人数：院门画了一条黄线，相邻两张图里的人框按位置配对，脚点跨线一次算一次进或出（不识别是谁）。示例为 AI 生成视频，没有人工真值，演示的是统计方法。',
      async run() {
        await runSeq('gate'); showTab('zones'); S.cur = S.frames.length - 1; render();
        flash('#kpiInOut');
        const f = S.frames[S.frames.length - 1];
        return { pass: !!f && f.inout.in + f.inout.out > 0, short: f ? `20 张连续画面：进 ${f.inout.in} 人、出 ${f.inout.out} 人` : '未完成', html: '<p>黄线为出入口，箭头一侧为“进”。拖动画面下方的滑块可逐张查看。</p>' };
      },
    },
    {
      label: '⑤ 部署说明完整', points: 10,
      say: '说明页写了硬件要求、Mac 上一条命令离线运行、模型和许可证、准确率自测方法和结果、实施 SOP 和演示脚本。',
      async run() {
        const t = await (await fetch('/guide')).text(); window.open('/guide#deploy', '_blank');
        const need = ['硬件要求', '部署步骤', '许可证', '准确率自测', 'SOP'];
        const have = need.filter((w) => t.includes(w));
        return { pass: have.length === need.length, short: `说明页包含：${have.join('、') || '（缺）'}`, html: '<p>已在新标签页打开 <a href="/guide#deploy" target="_blank">说明页</a>。</p>' };
      },
    },
  ],
});
$('#btnJudge').addEventListener('click', () => judge.open());

// ---------- tutorial for first-time users ----------
const TOUR = [
  { el: '#pSource', title: '第 1 步：选图片', text: '上传你的图片，或点一张公开数据集示例（数字是人工标注人数）。点“替我点一下”分析第 2 张示例。', action: () => runSample(1) },
  { el: '#pView', title: '第 2 步：看热力图', text: '越红越挤。画面上的框是区域，标着区域人数。' },
  { el: '#pStatus', title: '第 3 步：看等级和数字', text: '大色块是预警等级。鼠标放到任何数字上，会解释它怎么算出来的。' },
  { el: '#pTabs', title: '第 4 步：按需要调整', text: '“预警阈值”改分级标准，“区域与出入口”画区域和进出线，“提示”看待复核提示。评审请点右上角橙色“评审演示”。' },
];
$('#btnTour').addEventListener('click', () => tour(TOUR, 'c01.tour'));

render(); renderAlerts();
if (store('c01.tour') !== 'done' && !location.hash.includes('notour')) tour(TOUR, 'c01.tour');
if (location.hash.includes('judge')) judge.open();
window.__c01 = { S, runSample, runSeq, setThr, setUnit, judge };
