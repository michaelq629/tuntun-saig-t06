// #02 main screen: pick a sample, a sequence or upload → boxes by class → draw/save zones → prompts for vehicles in zones.
import { $, esc, toast, initTips, lightbox, loadImage, fileToJpeg, analyze, api } from '/ui.js';
import { L, initLang } from '/i18n.js';
import { CLASSES, counts, zoneHits } from '/rules.js';
import { runSequence } from '/events.js';
import { drawScene, toFrac, snapshot, boxAt } from '/scene.js';
import { initJudge } from '/judge.js';

const CAMERAS = ['C01 黎黄陂路·中山大道口', 'C02 黎黄陂路·胜利街口', 'C03 巴公房子正门', 'C04 黎黄陂路·鄱阳街口', 'C05 鄱阳街东段',
  'C06 黎黄陂路·洞庭街口', 'C07 黎黄陂路·沿江大道口', 'C08 洞庭街西段', 'C09 胜利街西段', 'C10 巴公房子后巷'];
const S = { boot: null, items: [], cur: null, img: null, res: null, zones: [], draft: null, saved: true, sent: new Set(), prompts: [], seq: null, showLabels: false, focus: null };
const cv = $('#cv');

// ---------- boot ----------
initLang(); initTips();
$('#camera').innerHTML = CAMERAS.map((c) => `<option value="${c.slice(0, 3)}">${esc(c)}</option>`).join('');
S.boot = await api('/api/boot').catch((e) => { toast(e.message); return { sets: {}, zones: {} }; });
for (const [set, s] of Object.entries(S.boot.sets)) {
  if (s.sequence) S.items.push({ set, seq: s, name: set, camera: s.camera, zh: s.title.zh, en: s.title.en, thumb: `/samples/${set}/thumbs/${s.items[0].file}`, zones: s.zones });
  else for (const it of s.items) S.items.push({ ...it, set, name: `${set}/${it.file}`, thumb: `/samples/${set}/thumbs/${it.file}` });
}
S.items.sort((a, b) => !!a.seq - !!b.seq); // single pictures first, then sequences
renderSamples(); renderKpis(); renderZoneState();

function renderSamples() {
  $('#samples').innerHTML = S.items.map((it, i) => `<button data-i="${i}" class="${S.cur?.name === it.name ? 'on' : ''}${it.seq ? ' seq' : ''}" title="${esc(L(it.zh, it.en))}">
    <img src="${it.thumb}" alt="" loading="lazy" width="96" height="54">${it.seq ? `<em>▶ ${it.seq.items.length} ${L('帧', 'frames')}</em>` : ''}<span>${esc(L(it.zh, it.en))}</span></button>`).join('');
}
$('#samples').addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (b) open(S.items[Number(b.dataset.i)]); });
$('#btnSample').addEventListener('click', () => open(S.items[0]));
for (const b of ['#btnUpload', '#btnUpload2']) $(b).addEventListener('click', () => $('#file').click());
$('#file').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try { const j = await fileToJpeg(f); run({ kind: 'upload', name: `upload:${f.name}:${Date.now()}`, url: j.url, blob: j.blob, camera: $('#camera').value, title: f.name }); } catch (err) { toast(err.message); }
});
$('#btnRetry').addEventListener('click', () => S.cur && run(S.cur));

const byName = (name) => S.items.find((it) => it.name === name);
function open(it) {
  if (!it) return toast(L('没有安装示例图片', 'No sample pictures installed'));
  return run(it.seq ? { kind: 'seq', name: it.name, camera: it.camera, title: L(it.zh, it.en), item: it }
    : { kind: 'sample', name: it.name, url: `/samples/${it.name}`, camera: it.camera, title: L(it.zh, it.en), item: it });
}

// ---------- analyse ----------
async function run(cur, { nocache = false } = {}) {
  stopPlay(); S.cur = cur; S.res = null; S.seq = null; S.focus = null; setDrawing(null);
  $('#camera').value = cur.camera; loadZones(cur.camera);
  if (cur.kind === 'seq') { S.zones = structuredClone(cur.item.zones); S.saved = false; renderZoneState(); } // the sequence's labelled test zone
  renderSamples(); $('#player').hidden = cur.kind !== 'seq';
  const v = $('#viewer'); v.classList.add('loading'); $('#viewErr').hidden = true; $('#empty').hidden = true;
  const stage = (t) => { $('#busyText').textContent = t; };
  try {
    if (cur.kind === 'seq') {
      const r = await analyze({ set: cur.name }, stage);
      stage(L('载入画面…', 'Loading frames…'));
      const imgs = await Promise.all(r.frames.map((f) => loadImage(`/samples/${cur.name}/${f.file}`)));
      if (S.cur !== cur) return;
      S.seq = { frames: r.frames, imgs, i: 0, interval: cur.item.seq.interval };
      showFrame(0);
    } else {
      const [img, res] = await Promise.all([loadImage(cur.url), analyze(cur.kind === 'sample' ? { sample: cur.name, nocache } : { blob: cur.blob }, stage)]);
      if (S.cur !== cur) return; // a newer picture was picked meanwhile
      S.img = img; S.res = res;
    }
    cv.hidden = false; $('#toolbar').hidden = $('#camchip').hidden = false;
    redraw(); renderKpis(); checkZones();
    return S.res;
  } catch (err) {
    if (S.cur !== cur) return;
    $('#viewErr').hidden = false; $('span', $('#viewErr')).textContent = `${L('没有成功：', 'Failed: ')}${err.message}`;
  } finally { if (S.cur === cur) v.classList.remove('loading'); }
}

function redraw() {
  if (!S.img) return;
  drawScene(cv, S.img, { res: S.res, zones: S.zones, draft: S.draft, hits: S.res ? zoneHits(S.res, S.zones) : [], showLabels: S.showLabels, focus: S.focus });
  const c = S.res && counts(S.res);
  $('#countChip').hidden = !c || !!S.draft;
  if (c) $('#countChip').innerHTML = ['motor', 'nonmotor', 'person'].map((k) => `<span><i style="background:${CLASSES[k].color}"></i>${L(CLASSES[k].zh, CLASSES[k].en)} <b>${c[k]}</b></span>`).join('');
}

// ---------- sequences: step through frames; a vehicle prompts once, after 2 frames inside a zone ----------
function showFrame(i) {
  const q = S.seq; q.i = i; S.img = q.imgs[i]; S.res = q.frames[i];
  $('#frameNo').textContent = L(`第 ${i + 1}/${q.frames.length} 帧 · ${(i * q.interval).toFixed(1)} 秒`, `Frame ${i + 1}/${q.frames.length} · ${(i * q.interval).toFixed(1)} s`);
  $('#scrub').max = q.frames.length - 1; $('#scrub').value = i;
}
let timer = null;
function stopPlay() { clearInterval(timer); timer = null; $('#btnPlay').textContent = '▶'; }
function play() {
  const q = S.seq; if (!q) return Promise.resolve();
  if (q.i >= q.frames.length - 1) { q.i = -1; }
  $('#btnPlay').textContent = '❚❚';
  return new Promise((done) => {
    timer = setInterval(() => {
      if (!S.seq || S.seq !== q) { stopPlay(); return done(); }
      if (q.i >= q.frames.length - 1) { stopPlay(); return done(); }
      showFrame(q.i + 1); redraw(); renderKpis(); checkZones();
    }, q.interval * 1000);
  });
}
$('#btnPlay').addEventListener('click', () => (timer ? stopPlay() : play()));
$('#scrub').addEventListener('input', (e) => { stopPlay(); showFrame(Number(e.target.value)); redraw(); renderKpis(); checkZones(); });

// ---------- counts ----------
function renderKpis() {
  const r = S.res, c = r ? counts(r) : null, ms = r?.ms;
  const hits = r ? zoneHits(r, S.zones).filter((h) => h.zone.type === 'noentry').length : null;
  const big = (cls, n, tip) => `<div class="num" data-tip="${esc(tip)}"><b>${n ?? '–'}</b><span><i style="background:${CLASSES[cls].color}"></i>${L(CLASSES[cls].zh, CLASSES[cls].en)}</span></div>`;
  $('#kpis').innerHTML = [
    big('motor', c?.motor, L('机动车＝检测到的小汽车、公交车、货车（YOLOX-m 模型，置信度 ≥30%）。这是本画面里的车辆数，即此刻的机动车流量。', 'Motor vehicles = cars, buses and trucks detected (YOLOX-m, confidence ≥30%): the vehicles in this picture right now.')),
    big('nonmotor', c?.nonmotor, L('非机动车＝自行车、电动车、摩托车/电动滑板车（COCO 的 bicycle 与 motorcycle 类）。骑车的人算在车上，不算行人。', 'Non-motor = bicycles, e-bikes, motorbikes and e-scooters (COCO bicycle and motorcycle). Riders belong to their vehicle, not to the pedestrians.')),
    big('person', c?.person, L(`行人＝检测到的人，减去骑在车上的人${c ? `（本画面 ${c.riders} 人在骑车，画成虚线框）` : ''}。只数人数，不识别是谁。`, `Pedestrians = people detected minus riders${c ? ` (${c.riders} riding here, dashed boxes)` : ''}. Counted only, never identified.`)),
    `<div class="minor">
      <div data-tip="${esc(L('本画面中，脚点（框底部中点）落在禁行区里的车辆数。每辆车生成一条提示，等人工复核。', 'Vehicles in this picture whose ground point (bottom-centre of the box) is inside a no-entry zone. Each vehicle creates one prompt for human review.'))}"><b class="${hits ? 'alert' : ''}">${hits ?? '–'}</b><span>${L('禁行区内车辆', 'In no-entry zone')}</span></div>
      <div data-tip="${esc(ms ? L(`服务器从收到图片到算出结果：解码 ${ms.decode} ms + 模型 ${ms.model} ms + 后处理 ${ms.post} ms = ${ms.total} ms。验收要求单张 ≤1 秒。网页往返（含网络）不计入。${r.cached ? '这张示例的结果来自缓存，时间为当时实测值。' : ''}`, `Server time from picture to result: decode ${ms.decode} ms + model ${ms.model} ms + post-processing ${ms.post} ms = ${ms.total} ms. Required ≤1 s per picture. The web round trip (incl. network) is not counted.${r.cached ? ' This sample result is cached; the time is the one measured then.' : ''}`) : L('单张图片处理时间，验收要求 ≤1 秒', 'Time per picture; required ≤1 s'))}"><b>${ms ? (ms.total / 1000).toFixed(2) : '–'}<small>${L(' 秒', ' s')}</small></b><span>${L('处理耗时', 'Processing')}${ms ? (ms.total <= 1000 ? L(' · ≤1 秒 ✓', ' · ≤1 s ✓') : L(' · 超过 1 秒', ' · over 1 s')) : ''}</span></div>
    </div>`,
  ].join('');
}

// ---------- zones ----------
function loadZones(camera) {
  S.zones = structuredClone(S.boot.zones?.[camera]?.zones || []);
  S.saved = true; renderZoneState();
}
$('#camera').addEventListener('change', (e) => { if (S.cur) S.cur.camera = e.target.value; loadZones(e.target.value); zonesChanged(false); });
function renderZoneState() {
  const saved = S.boot?.zones?.[$('#camera').value]?.savedAt;
  const n = S.zones.length;
  $('#zoneState').textContent = S.saved
    ? (saved ? L(`${$('#camera').value} · ${n} 个区域，已保存 ${new Date(saved).toLocaleTimeString()}`, `${$('#camera').value} · ${n} zone(s), saved ${new Date(saved).toLocaleTimeString()}`) : L('此摄像头还没有区域', 'No zones for this camera yet'))
    : L(`${n} 个区域，未保存`, `${n} zone(s), not saved`);
  $('#zoneState').classList.toggle('warn', !S.saved);
}
function zonesChanged(dirty = true) { if (dirty) S.saved = false; renderZoneState(); redraw(); renderKpis(); checkZones(); }
function setDrawing(type) {
  S.draft = type ? { type, points: [] } : null;
  $('#btnFinish').hidden = $('#btnUndo').hidden = $('#drawTip').hidden = !type;
  $('#btnSuggest').hidden = $('#btnClear').hidden = $('#btnSave').hidden = $('#btnLabels').hidden = !!type;
  S.focus = null;
  $('#btnWalk').classList.toggle('on', type === 'walk'); $('#btnNoentry').classList.toggle('on', type === 'noentry');
  cv.classList.toggle('drawing', !!type); $('#viewer').classList.toggle('drawing', !!type);
}
for (const [id, type] of [['#btnWalk', 'walk'], ['#btnNoentry', 'noentry']]) {
  $(id).addEventListener('click', () => {
    if (!S.img) return toast(L('先选一张示例画面或上传图片', 'Pick a sample or upload a picture first'));
    stopPlay(); setDrawing(S.draft?.type === type ? null : type); redraw();
  });
}
function finishDraft() {
  if (!S.draft) return;
  if (S.draft.points.length < 3) return toast(L('区域至少要 3 个点', 'A zone needs at least 3 corners'));
  S.zones.push({ type: S.draft.type, points: S.draft.points });
  setDrawing(null); zonesChanged();
}
$('#btnFinish').addEventListener('click', finishDraft);
$('#btnUndo').addEventListener('click', () => { S.draft?.points.pop(); redraw(); });
$('#btnClear').addEventListener('click', () => { S.zones = []; setDrawing(null); zonesChanged(); });
$('#btnSuggest').addEventListener('click', () => suggest());
function suggest() {
  const z = S.cur?.item?.zones;
  if (!z) return toast(L('上传的图片没有示例区域，请自己画', 'Uploaded pictures have no sample zones; draw your own'));
  S.zones = structuredClone(z); setDrawing(null); zonesChanged();
}
async function saveZones() {
  const camera = $('#camera').value;
  const r = await api('/api/zones', { method: 'PUT', body: JSON.stringify({ camera, zones: S.zones }) });
  S.boot.zones[camera] = r; S.saved = true; renderZoneState();
  return r;
}
$('#btnSave').addEventListener('click', async () => {
  try { const r = await saveZones(); toast(L(`已保存到本机：${$('#camera').value} 的 ${r.zones.length} 个区域，重启后仍在`, `Saved on this machine: ${r.zones.length} zone(s) for ${$('#camera').value}; kept after restart`)); } catch (e) { toast(`${L('保存失败：', 'Save failed: ')}${e.message}`); }
});
$('#btnLabels').addEventListener('click', (e) => {
  S.showLabels = !S.showLabels; e.currentTarget.classList.toggle('on', S.showLabels); e.currentTarget.setAttribute('aria-pressed', String(S.showLabels)); redraw();
});
// Pointer over a box shows that box's tag (one at a time); a tap on a box does the same on phones.
cv.addEventListener('mousemove', (e) => {
  if (S.draft || !S.res) return;
  const d = boxAt(S.res, toFrac(cv, e));
  if (d !== S.focus) { S.focus = d; redraw(); }
});
cv.addEventListener('mouseleave', () => { if (S.focus) { S.focus = null; redraw(); } });
cv.addEventListener('click', (e) => {
  if (!S.draft) {
    const d = S.res && boxAt(S.res, toFrac(cv, e));
    if (d && matchMedia('(hover: none)').matches) { S.focus = S.focus === d ? null : d; return redraw(); }
    return lightbox(cv.toDataURL('image/jpeg', 0.9), S.cur?.title || '');
  }
  const p = toFrac(cv, e), first = S.draft.points[0];
  const r = cv.getBoundingClientRect();
  if (first && S.draft.points.length >= 3 && Math.hypot((p[0] - first[0]) * r.width, (p[1] - first[1]) * r.height) < 14) return finishDraft();
  S.draft.points.push(p); redraw();
});
cv.addEventListener('dblclick', (e) => { e.preventDefault(); finishDraft(); });

// Draw a zone corner by corner on screen (judge demo), exactly as a person would.
async function drawZoneLive(type, points, ms = 350) {
  setDrawing(type); redraw();
  for (const p of points) { await new Promise((r) => setTimeout(r, ms)); S.draft.points.push(p); redraw(); }
  await new Promise((r) => setTimeout(r, ms)); finishDraft();
}

// ---------- prompts ----------
const EVENT = { noentry: '驶入禁行区', walk: '机动车驶入步行区' };
const EVENT_EN = { '驶入禁行区': 'Entered no-entry zone', '机动车驶入步行区': 'Motor vehicle in walking zone' };
const LEVEL = { red: ['红色', 'Red'], orange: ['橙色', 'Orange'], yellow: ['黄色', 'Yellow'] };
// Stills: every vehicle inside a zone. Sequences: a tracked vehicle once, after 2 frames inside (public/events.js).
function checkZones() {
  if (!S.res) return [];
  let hits;
  if (S.seq) {
    const q = S.seq;
    hits = runSequence(q.frames.slice(0, q.i + 1), S.zones).filter((p) => p.frame === q.i)
      .map((p) => ({ ...p.hit, key: `${S.cur.name}|${JSON.stringify(S.zones)}|track${p.track}` }));
  } else {
    hits = zoneHits(S.res, S.zones).map((h) => ({ ...h, key: `${S.cur.name}|${JSON.stringify(h.zone.points)}|${S.res.dets.indexOf(h.det)}` }));
  }
  return hits.filter((h) => !S.sent.has(h.key)).map((h) => { S.sent.add(h.key); return sendPrompt(h); });
}
async function sendPrompt(h) {
  const kind = CLASSES[h.det.cls], type = EVENT[h.zone.type], camera = $('#camera').value;
  const title = `${camera} ${kind.zh}（${h.det.kind}）${type}，请人工复核`;
  const p = { type, level: h.level, camera, time: new Date().toISOString(), location: { x: h.at[0], y: h.at[1] }, title, confidence: h.det.score, snapshot: snapshot(cv) };
  const card = { ...p, kind, sub: h.det.kind, board: '…', frame: S.seq ? S.seq.i + 1 : null };
  S.prompts.unshift(card); renderPrompts();
  try { Object.assign(card, await api('/api/alerts', { method: 'POST', body: JSON.stringify(p) })); } catch (e) { card.board = e.message; }
  renderPrompts();
  return card;
}
function renderPrompts() {
  if (!S.prompts.length) return;
  $('#prompts').innerHTML = S.prompts.slice(0, 20).map((p) => `<div class="prompt">
    ${p.snapshot ? `<img src="${p.snapshot}" alt="" class="zoom">` : '<span></span>'}
    <div><b>${esc(L(p.type, EVENT_EN[p.type]))}</b><span class="lv ${p.level}">${L(...LEVEL[p.level])}</span>
    <div class="meta">${esc(L(p.kind.zh, p.kind.en))} (${esc(p.sub)}) · ${p.camera}${p.frame ? L(` · 第 ${p.frame} 帧`, ` · frame ${p.frame}`) : ''} · ${L('置信度', 'confidence')} ${Math.round(p.confidence * 100)}%</div>
    <div class="state">${L('待人工复核', 'Awaiting review')} · ${new Date(p.time).toLocaleTimeString()} · ${L('看板', 'Board')} ${esc(p.board === 'ok' ? L('已推送', 'sent') : p.board)}</div></div></div>`).join('');
}
$('#prompts').addEventListener('click', (e) => { if (e.target.matches('img.zoom')) lightbox(e.target.src); });
document.addEventListener('langchange', () => { renderSamples(); renderKpis(); renderZoneState(); renderPrompts(); redraw(); if (S.seq) showFrame(S.seq.i); });

// The judge panel drives the same screen a person uses.
initJudge({
  open: (name) => open(byName(name)), suggest, rerun: () => run(S.cur, { nocache: true }), play, drawZoneLive, saveZones,
  get state() { return S; }, camera: () => $('#camera').value,
});
