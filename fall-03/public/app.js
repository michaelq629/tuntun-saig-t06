// #03 主屏：选示例序列或上传多张图 → 每帧姿态（骨架）→ 时序规则（倒地持续 ≥ 设定秒数）→ 提示（截图、时间、位置）。
import { $, esc, toast, initTips, lightbox, loadImage, fileToJpeg, analyze, api } from '/ui.js';
import { L, initLang } from '/i18n.js';
import { DEFAULTS, runSequence, POSE_ZH, POSE_EN } from '/fall.js';
import { drawScene, hitTest, snapshot } from '/scene.js';
import { initJudge } from '/judge.js';
import { initTour } from '/tour.js';

export const CAMERAS = { C01: ['黎黄陂路·中山大道口', 'Lihuangpi Rd × Zhongshan Ave'], C02: ['黎黄陂路·胜利街口', 'Lihuangpi Rd × Shengli St'], C03: ['巴公房子正门', 'Ba Gong House, main gate'],
  C04: ['黎黄陂路·鄱阳街口', 'Lihuangpi Rd × Poyang St'], C05: ['江滩公园·三阳路广场', 'Riverside Park, Sanyang Rd plaza'], C06: ['黎黄陂路·洞庭街口', 'Lihuangpi Rd × Dongting St'],
  C07: ['沿江大道公交站', 'Yanjiang Ave bus stop'], C08: ['洞庭街西段', 'Dongting St west'], C09: ['胜利街西段', 'Shengli St west'], C10: ['中山公园东门', 'Zhongshan Park east gate'] };
const S = { boot: null, items: [], cur: null, seq: null, run: null, people: [], hover: null, prompts: [], sent: new Set(), speed: 1 };
const cv = $('#cv');
const cfg = () => ({ ...DEFAULTS, holdSec: Number($('#hold').value), confirm: Number($('#confirm').value) });

// ---------- 启动 ----------
initLang(); initTips();
$('#camera').innerHTML = Object.entries(CAMERAS).map(([k, v]) => `<option value="${k}">${k} ${esc(v[0])}</option>`).join('');
S.boot = await api('/api/boot').catch((e) => { toast(e.message); return { sets: {} }; });
// 示例顺序：倒地在前，正常动作在后，同类内按名字
for (const [set, s] of Object.entries(S.boot.sets).sort(([a], [b]) => a.localeCompare(b))) {
  S.items.push({ set, s, name: set, camera: s.camera, zh: s.title.zh, en: s.title.en, thumb: `/samples/${set}/${s.thumb || s.frames[Math.min(6, s.frames.length - 1)]}` });
}
renderSamples(); renderKpis();

function renderSamples() {
  $('#samples').innerHTML = S.items.map((it, i) => `<button data-i="${i}" class="${S.cur?.name === it.name ? 'on' : ''}" title="${esc(L(it.zh, it.en))}">
    <img src="${it.thumb}" alt="" loading="lazy" width="112" height="63"><em class="${it.s.label}">${it.s.label === 'fall' ? L('倒地', 'Fall') : L('正常', 'Normal')}</em><span>${esc(L(it.zh, it.en))}</span></button>`).join('');
}
$('#samples').addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (b) open(S.items[Number(b.dataset.i)]).then(() => play()); });
$('#btnSample').addEventListener('click', () => open(S.items[0]).then(() => play()));
for (const b of ['#btnUpload', '#btnUpload2']) $(b).addEventListener('click', () => $('#file').click());
$('#file').addEventListener('change', async (e) => {
  const files = [...e.target.files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).slice(0, 60); e.target.value = '';
  if (files.length) runUpload(files);
});
$('#btnRetry').addEventListener('click', () => S.cur && (S.cur.kind === 'seq' ? open(byName(S.cur.name)) : runUpload(S.cur.files)));
const byName = (name) => S.items.find((it) => it.name === name);

// ---------- 载入 ----------
function setLoading(on, text) { $('#viewer').classList.toggle('loading', on); if (text) $('#busyText').textContent = text; }
async function open(it) {
  if (!it) { toast(L('没有安装示例画面', 'No samples installed')); return; }
  const cur = { kind: 'seq', name: it.name, camera: it.camera, title: L(it.zh, it.en), item: it };
  return load(cur, async () => {
    const r = await analyze({ set: it.name }, (t) => setLoading(true, t));
    setLoading(true, L('载入画面…', 'Loading frames…'));
    const imgs = await Promise.all(r.frames.map((f) => loadImage(`/samples/${it.name}/${f.file}`)));
    return { frames: r.frames, imgs, interval: it.s.interval || 1 };
  });
}
async function runUpload(files) {
  const cur = { kind: 'upload', name: `upload:${Date.now()}`, camera: $('#camera').value, title: files.length > 1 ? L(`上传的 ${files.length} 张图片`, `${files.length} uploaded pictures`) : files[0].name, files };
  return load(cur, async () => {
    const frames = [], imgs = [];
    for (const [i, f] of files.entries()) {
      const j = await fileToJpeg(f);
      const r = await analyze({ blob: j.blob }, (t) => setLoading(true, `${i + 1}/${files.length} · ${t}`));
      frames.push({ ...r, file: f.name }); imgs.push(await loadImage(j.url));
    }
    return { frames, imgs, interval: Number($('#interval').value) };
  });
}
async function load(cur, get) {
  stopPlay(); S.cur = cur; S.seq = null; S.run = null;
  $('#camera').value = cur.camera; renderSamples();
  $('#viewErr').hidden = true; $('#empty').hidden = true; setLoading(true, L('识别中…', 'Detecting…'));
  try {
    const q = await get();
    if (S.cur !== cur) return;
    S.seq = { ...q, i: 0 };
    recompute(); showFrame(0);
    cv.hidden = false; $('#camchip').hidden = false; $('#status').hidden = false; $('#player').hidden = false;
    $('#source').textContent = cur.kind === 'seq' ? L(cur.item.s.source.zh, cur.item.s.source.en) : L(`上传图片按文件名排序，每张间隔 ${q.interval} 秒`, `Uploaded pictures in file-name order, ${q.interval} s apart`);
    return S.seq;
  } catch (err) {
    if (S.cur !== cur) return;
    $('#viewErr').hidden = false; $('span', $('#viewErr')).textContent = `${L('没有成功：', 'Failed: ')}${err.message}`;
  } finally { if (S.cur === cur) setLoading(false); }
}

// 时序规则在浏览器里跑（和自测脚本同一份 fall.js）：改阈值立即生效
function recompute() {
  const q = S.seq; if (!q) return;
  S.run = runSequence(q.frames.map((f, i) => ({ t: i * q.interval, people: f.people })), cfg());
  // 时间轴上标出"开始倒地"和"提示"的位置
  const n = q.frames.length - 1 || 1, at = (t) => `${(t / q.interval / n) * 100}%`;
  $('#marks').innerHTML = S.run.events.map((e) => `<i class="since" style="left:${at(e.since)}" title="${L('开始倒地', 'Down from')}"></i><i class="alert" style="left:${at(e.t)}" title="${L('提示', 'Prompt')}"></i>`).join('');
}

// ---------- 播放 ----------
function showFrame(i) {
  const q = S.seq; q.i = i;
  const pf = S.run.perFrame[i];
  S.people = pf.people;
  $('#frameNo').textContent = L(`${i + 1}/${q.frames.length} 帧 · 第 ${pf.t.toFixed(q.interval < 1 ? 1 : 0)} 秒`, `${i + 1}/${q.frames.length} · ${pf.t.toFixed(q.interval < 1 ? 1 : 0)} s`);
  $('#scrub').max = q.frames.length - 1; $('#scrub').value = i;
  redraw(); renderStatus(); renderKpis();
  for (const e of S.run.events.filter((x) => x.t === pf.t)) firePrompt(e);
}
function redraw() { if (S.seq) drawScene(cv, S.seq.imgs[S.seq.i], { people: S.people, hover: S.hover, holdSec: cfg().holdSec }); }
let timer = null;
function stopPlay() { clearTimeout(timer); timer = null; $('#btnPlay').textContent = '▶'; S.playing?.(); S.playing = null; }
export function play(speed) {
  const q = S.seq; if (!q) return Promise.resolve();
  stopPlay();
  if (speed) setSpeed(speed);
  if (q.i >= q.frames.length - 1) showFrame(0);
  $('#btnPlay').textContent = '❚❚';
  return new Promise((done) => {
    S.playing = done;
    const tick = () => {
      if (S.seq !== q || q.i >= q.frames.length - 1) return stopPlay();
      showFrame(q.i + 1); timer = setTimeout(tick, (q.interval * 1000) / S.speed);
    };
    timer = setTimeout(tick, (q.interval * 1000) / S.speed);
  });
}
function setSpeed(x) { S.speed = x; $('#btnSpeed').textContent = `${x}×`; }
$('#btnSpeed').addEventListener('click', () => setSpeed(S.speed === 1 ? 4 : S.speed === 4 ? 8 : 1));
$('#btnPlay').addEventListener('click', () => (timer ? stopPlay() : play()));
$('#scrub').addEventListener('input', (e) => { stopPlay(); showFrame(Number(e.target.value)); });
cv.addEventListener('mousemove', (e) => { const h = hitTest(cv, e, S.people); if (h !== S.hover) { S.hover = h; redraw(); } });
cv.addEventListener('mouseleave', () => { if (S.hover) { S.hover = null; redraw(); } });
cv.addEventListener('click', () => lightbox(cv.toDataURL('image/jpeg', 0.9), S.cur?.title || ''));
for (const id of ['#hold', '#confirm']) $(id).addEventListener('input', () => { $('#holdVal').textContent = $('#hold').value; if (S.seq) { recompute(); showFrame(S.seq.i); } });

// ---------- 状态与数字 ----------
function renderStatus() {
  const c = cfg(), ps = S.people, st = $('#status');
  const alarm = ps.filter((p) => p.pose === 'lie' && p.down >= c.holdSec), timing = ps.filter((p) => p.pose === 'lie' && p.down > 0), lying = ps.filter((p) => p.pose === 'lie');
  let cls = 'ok', big, sub;
  if (alarm.length) { cls = 'alarm'; big = L(`疑似倒地 ${Math.floor(Math.max(...alarm.map((p) => p.down)))} 秒`, `Possible fall · ${Math.floor(Math.max(...alarm.map((p) => p.down)))} s`); sub = L('已提示，等待人工复核', 'Prompted — awaiting human review'); }
  else if (timing.length) { cls = 'timing'; const d = Math.max(...timing.map((p) => p.down)); big = L(`倒地计时 ${Math.floor(d)} / ${c.holdSec} 秒`, `Down ${Math.floor(d)} / ${c.holdSec} s`); sub = L(`再持续 ${Math.ceil(c.holdSec - d)} 秒就提示`, `Prompt in ${Math.ceil(c.holdSec - d)} s if still down`); }
  else if (lying.length) { cls = 'timing'; big = L('躺地姿态，确认中', 'On the ground — confirming'); sub = L(`连续 ${c.confirm} 帧才开始计时`, `Timer starts after ${c.confirm} frames in a row`); }
  else {
    big = L('正常', 'Normal');
    const n = {}; for (const p of ps) n[p.pose] = (n[p.pose] || 0) + 1;
    sub = ps.length ? `${ps.length} ${L('人', ps.length > 1 ? 'people' : 'person')} · ${Object.entries(n).map(([k, v]) => `${L(POSE_ZH[k], POSE_EN[k])} ${v}`).join(' · ')}` : L('画面中没有人', 'No one in view');
  }
  st.className = `status ${cls}`; $('#statusBig').textContent = big; $('#statusSub').textContent = sub;
}
function renderKpis() {
  const q = S.seq, ev = S.run?.events[0], f = q?.frames[q.i], c = cfg();
  const lyingNow = S.people.filter((p) => p.pose === 'lie').length;
  const num = (v, label, tip, cls = '') => `<div class="num" data-tip="${esc(tip)}"><b class="${cls}">${v}</b><span>${label}</span></div>`;
  $('#kpis').innerHTML = [
    num(q ? S.people.length : '–', L('画面人数', 'People in view'), L('本帧检测到的人数（RTMO-s 姿态模型，人框置信度 ≥30%）。只数人、画关节点，不识别是谁。', 'People detected in this frame (RTMO-s pose model, box confidence ≥30%). Counted and posed only, never identified.')),
    num(q ? lyingNow : '–', L('躺地姿态', 'Lying on ground'), L('躯干和双腿都接近水平（与竖直方向夹角 ≥55° / ≥45°）的人；腿看不到时看人框宽高比。坐、蹲、弯腰系鞋带时腿是竖着撑地的，不算。', 'People whose torso and legs are both near horizontal (≥55° / ≥45° from vertical); if the legs are hidden, the box shape decides. Sitting, squatting or bending to tie a shoelace keeps the legs upright, so it never counts.'), lyingNow ? 'accent' : ''),
    `<div class="minor">
      <div data-tip="${esc(L(`从“第一帧躺地”到“发出提示”的画面时间。规则：连续 ${c.confirm} 帧躺地确认，持续 ≥${c.holdSec} 秒提示，所以时延 ≈ 设定时间 + 不到 1 帧。验收要求 ≤15 秒。`, `Picture time from the first frame on the ground to the prompt. Rule: ${c.confirm} frames in a row confirm, ≥${c.holdSec} s prompts, so latency ≈ the set time + under one frame. Required ≤15 s.`))}"><b class="${ev ? (ev.latency <= 15 ? 'good' : 'accent') : ''}">${ev ? ev.latency.toFixed(1) : '–'}<small>${L(' 秒', ' s')}</small></b><span>${L('倒地→提示', 'Down → prompt')}${ev ? (ev.latency <= 15 ? ' · ≤15 ✓' : ' · >15') : ''}</span></div>
      <div data-tip="${esc(f?.ms ? L(`服务器处理这一帧：解码 ${f.ms.decode} ms + 模型 ${f.ms.model} ms + 后处理 ${f.ms.post} ms。示例结果来自缓存，时间为当时实测值。`, `Server time for this frame: decode ${f.ms.decode} ms + model ${f.ms.model} ms + post ${f.ms.post} ms. Sample results are cached; the time is the one measured then.`) : L('每帧处理时间', 'Time per frame'))}"><b>${f?.ms ? (f.ms.total / 1000).toFixed(2) : '–'}<small>${L(' 秒', ' s')}</small></b><span>${L('每帧处理', 'Per frame')}</span></div>
    </div>`,
  ].join('');
}

// ---------- 提示 ----------
async function firePrompt(e) {
  const c = cfg(), key = `${S.cur.name}|${c.holdSec}|${c.confirm}|${e.id}|${e.t}`;
  if (S.sent.has(key)) return;
  S.sent.add(key);
  const q = S.seq, f = q.frames[q.i], camera = $('#camera').value, loc = CAMERAS[camera];
  const now = Date.now(), [x, y, w, h] = e.box;
  const p = {
    type: '疑似倒地', level: e.latency >= 2 * c.holdSec ? 'red' : 'orange', camera,
    time: new Date(now).toISOString(), downSince: new Date(now - e.latency * 1000).toISOString(), downSec: e.latency, locationName: loc[0],
    location: { x: Math.round(((x + w / 2) / f.w) * 1000) / 1000, y: Math.round(((y + h / 2) / f.h) * 1000) / 1000 },
    title: `${camera} ${loc[0]}：有人倒地超过 ${c.holdSec} 秒未起身，请人工复核`,
    confidence: Math.round(Math.min(1, e.score * (0.5 + e.lie / 2)) * 100) / 100, snapshot: snapshot(cv),
  };
  const card = { ...p, frameT: e.t, board: '…' };
  S.prompts.unshift(card); renderPrompts();
  try { Object.assign(card, await api('/api/alerts', { method: 'POST', body: JSON.stringify(p) })); } catch (err) { card.board = err.message; }
  renderPrompts();
}
function renderPrompts() {
  if (!S.prompts.length) return;
  $('#prompts').innerHTML = S.prompts.slice(0, 20).map((p) => `<div class="prompt">
    ${p.snapshot ? `<img src="${p.snapshot}" alt="" class="zoom">` : '<span></span>'}
    <div><b>${L('疑似倒地', 'Possible fall')}</b><span class="lv ${p.level}">${p.level === 'red' ? L('红色', 'Red') : L('橙色', 'Orange')}</span>
    <div class="meta">🕒 ${new Date(p.time).toLocaleString()}</div>
    <div class="meta">📍 ${p.camera} ${esc(L(CAMERAS[p.camera][0], CAMERAS[p.camera][1]))} · ${L('画面位置', 'at')} (${p.location.x.toFixed(2)}, ${p.location.y.toFixed(2)})</div>
    <div class="meta">${L(`倒地 ${p.downSec.toFixed(1)} 秒后提示 · 置信度 ${Math.round(p.confidence * 100)}%`, `Prompted ${p.downSec.toFixed(1)} s after the fall · confidence ${Math.round(p.confidence * 100)}%`)}</div>
    <div class="state">${L('待人工复核', 'Awaiting review')} · ${L('看板', 'Board')} ${esc(p.board === 'ok' ? L('已推送', 'sent') : p.board)}</div></div></div>`).join('');
}
$('#prompts').addEventListener('click', (e) => { if (e.target.matches('img.zoom')) lightbox(e.target.src); });
$('#camera').addEventListener('change', (e) => { if (S.cur) S.cur.camera = e.target.value; });
document.addEventListener('langchange', () => { renderSamples(); renderKpis(); renderPrompts(); if (S.seq) showFrame(S.seq.i); if (S.cur?.kind === 'seq') $('#source').textContent = L(S.cur.item.s.source.zh, S.cur.item.s.source.en); });

// 评审面板和教程驱动的是同一个界面，和人手点击完全一样
const app = {
  open: (name) => open(byName(name)), play, stopPlay, setHold: (v) => { $('#hold').value = v; $('#hold').dispatchEvent(new Event('input')); },
  get state() { return S; }, cfg,
};
initJudge(app);
initTour(app);
