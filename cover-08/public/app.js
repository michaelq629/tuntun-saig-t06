import { $, esc, toast, initTips, lightbox, loadImage, fileToJpeg, analyze, api } from '/ui.js';
import { L, initLang } from '/i18n.js';
import { hits, gate, beijingToday, fmtClock, DEFAULTS, DAY_ZH, DAY_EN, setDefaultThresholds } from '/rules.js';
import { initJudge } from '/judge.js';
import { initTour } from '/tour.js';
import { initSettings, periodText } from '/settings.js';

const reportError = (err) => toast(err.message);
const pct = (x) => `${Math.min(99, Math.round(x * 100))}%`;
const GROUPS = [['cover', ['cover'], ['全脸遮挡', 'Face covered']], ['bundle', ['bundle'], ['超大包裹', 'Bundles']],
  ['normal', ['hanfu', 'cosplay', 'hatmask', 'ethnic', 'veil', 'normal'], ['正常游玩', 'Normal visitors']], ['edge', ['edge'], ['难例', 'Tricky cases']], ['holdout4', ['holdout4'], ['新图测试', 'Unseen test'], true], ['holdout', ['holdout'], ['新图测试 1', 'Unseen test 1'], true], ['holdout2', ['holdout2'], ['新图测试 2', 'Unseen test 2'], true], ['holdout3', ['holdout3'], ['新图测试 3', 'Unseen test 3'], true]];
const SET_SHORT = { hanfu: ['汉服', 'Hanfu'], cosplay: ['cosplay', 'Cosplay'], hatmask: ['帽子口罩', 'Hats & masks'], ethnic: ['民族服饰', 'Ethnic dress'], veil: ['面纱', 'Face veils'], normal: ['日常', 'Everyday'] };
const groupOf = (set) => GROUPS.find((g) => g[1].includes(set));
const TYPE = { cover: ['全脸遮挡', 'Full-face covering'], bundle: ['超大包裹', 'Oversized bundle'] };

const state = { boot: null, set: 'cover', settings: null, when: 'now', simTime: '23:00', camera: 'C01', cur: null, res: null, img: null,
  tl: {}, prompts: [], busy: false };
const cv = $('#cv'), ctx = cv.getContext('2d');

const gapSec = () => Math.max(1, Math.min(600, Number($('#gapSec').value) || 15));
function nextAt(camera) {
  if (state.when === 'now') return Date.now();
  const base = beijingToday(state.simTime), last = state.tl[camera]?.at(-1);
  return last && last.sim && last.base === base ? last.t + gapSec() * 1000 : base;
}

function draw() {
  const { img, res } = state; if (!img) return;
  cv.width = img.naturalWidth; cv.height = img.naturalHeight; cv.hidden = false; $('#empty').hidden = true;
  ctx.drawImage(img, 0, 0);
  if (!res) return;
  const H = hits(res, state.settings), side = Math.max(cv.width, cv.height), lw = Math.max(2, side / 420), fs = Math.max(13, side / 52);
  const items = [...H.cover.map((h) => ({ ...h, t: 'cover' })), ...H.bundle.map((h) => ({ ...h, t: 'bundle' }))];
  for (const h of items) {
    const [x, y, w, hh] = h.t === 'cover' ? h.box : h.pbox;
    ctx.lineWidth = lw; ctx.strokeStyle = '#b45309';
    ctx.beginPath(); ctx.roundRect(x, y, w, hh, lw * 3); ctx.stroke();
    ctx.font = `600 ${fs}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;
    const t = `${L(...TYPE[h.t])} ${pct(h.score)}`, tw = ctx.measureText(t).width + fs * 0.9, th = fs * 1.4;
    let ty = h.t === 'cover' ? y - th - 3 : y + hh + 3;
    if (ty < 0) ty = y + 3; if (ty + th > cv.height) ty = y + hh - th - 3;
    const tx = Math.max(0, Math.min(cv.width - tw, x));
    ctx.fillStyle = '#b45309'; ctx.beginPath(); ctx.roundRect(tx, ty, tw, th, fs * 0.4); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(t, tx + fs * 0.45, ty + fs * 1.03);
  }
}

function cropTo(canvas, box, W = 480, H = 360) {
  const { img } = state; const [x, y, w, h] = box;
  const k = Math.max(w / W, h / H) * 1.25, sw = W * k, sh = H * k, sx = x + w / 2 - sw / 2, sy = y + h / 2 - sh / 2;
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d'); c.fillStyle = '#eef1f1'; c.fillRect(0, 0, W, H);
  c.imageSmoothingQuality = 'high'; c.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
  c.strokeStyle = '#b45309'; c.lineWidth = 3; c.beginPath(); c.roundRect((x - sx) / k, (y - sy) / k, w / k, h / k, 8); c.stroke();
  return canvas;
}

function renderResult() {
  const { res, settings } = state;
  const s = settings || DEFAULTS;
  const setMeter = (id, v, thr, tipZh, tipEn) => {
    const row = $(id); row.classList.toggle('hit', v != null && v >= thr);
    $('i', row).style.width = `${(v || 0) * 100}%`; $('b', row).style.left = `calc(${thr * 100}% - 1px)`;
    $('.mval', row).textContent = v == null ? '—' : pct(v);
    row.dataset.tip = L(tipZh, tipEn);
  };
  $('#meters').hidden = !res;
  if (!res) return;
  const judged = res.persons.filter((p) => p.head);
  const mc = judged.length ? Math.max(...judged.map((p) => p.head.cover)) : null, mb = judged.length ? Math.max(...judged.map((p) => p.body.bundle)) : null;
  setMeter('#mCover', mc, s.coverThr, `画面里最像“整张脸被遮住”的那个人的概率（判断头在调参集上训练，只看脸露没露出来，不看穿什么衣服）。竖线＝阈值 ${pct(s.coverThr)}，超过才算识别到；还要持续 ${s.durationSec} 秒才提示。`,
    `Probability for the person whose face looks most fully covered (a small classifier trained on the tuning set; it looks only at whether the face shows, never at clothing style). Tick = threshold ${pct(s.coverThr)}; it must also last ${s.durationSec} s before a prompt.`);
  setMeter('#mBundle', mb, s.bundleThr, `画面里最像“携带超大件不明包裹”的那个人的概率（和行李箱、背包、购物袋、外卖箱、纸箱等区分）。竖线＝阈值 ${pct(s.bundleThr)}，超过就提示（在开启时段内）。`,
    `Probability for the person most likely carrying an oversized unidentified bundle (told apart from suitcases, backpacks, shopping bags, delivery boxes, parcels). Tick = threshold ${pct(s.bundleThr)}; above it a prompt fires (inside an active period).`);
  const d = res.decision;
  const el = $('#decision'); el.className = `decision ${d.kind}`;
  const sub = { off: L('打开上方“提示开关”后才会提示。识别结果仅在本页显示，不记录。', 'Switch prompts on above to get prompts. The result is shown here only, not recorded.'),
    outside: L(`图片时间 ${fmtClock(res.at)} 不在设定时段内。识别结果仅在本页显示，记录里只写这一行原因。`, `Picture time ${fmtClock(res.at)} is outside the set periods. Shown here only; the log records just this line.`),
    noperiod: L('在“时段与设置”里至少设一个时段。', 'Add at least one period in “Periods & settings”.'),
    prompt: (res.prompts || []).some((p) => p.board === 'ok') ? L('已写入提示记录，并推送到统一预警看板。系统不自动定性、不自动处置。', 'Saved to the prompt log and sent to the alert board. The system never decides or acts on its own.')
      : L('已写入提示记录（统一预警看板未连接，不影响提示）。系统不自动定性、不自动处置。', 'Saved to the prompt log (alert board not connected; the prompt is unaffected). The system never decides or acts on its own.'),
    waiting: L('继续观察同一摄像头的下一张画面。', 'Keep watching the next frames from the same camera.'), none: '' }[d.kind] || '';
  el.innerHTML = `${esc(L(d.zh, d.en))}${sub ? `<small>${esc(sub)}</small>` : ''}`;
  const H = hits(res, s), crop = $('#crop'); crop.innerHTML = '';
  const top = H.cover[0] ? { box: H.cover[0].box, t: 'cover' } : H.bundle[0] ? { box: H.bundle[0].pbox, t: 'bundle' } : null;
  if (top) {
    const c = cropTo(document.createElement('canvas'), top.box); c.title = L('点击放大', 'Click to enlarge');
    c.onclick = () => lightbox(c.toDataURL('image/jpeg', 0.92), L('局部放大 · 供人工复核', 'Zoomed crop · for human review')); crop.append(c);
  }
  const small = res.persons.filter((p) => p.small).length;
  const nP = res.persons.length;
  $('#note').textContent = !nP ? L('画面里没有找到人。', 'No person found in this picture.')
    : L(`找到 ${nP} 人${small ? `（其中 ${small} 人太小，看不清脸，不判断）` : ''}。`, `${nP} person(s) found${small ? ` (${small} too small to judge the face)` : ''}.`)
      + (top ? L(' 框只表示“这里需要人工看一眼”，不代表任何定性。', ' A box only means “a person should look here”; it is not a verdict.') : '');
}

function renderTimeline() {
  const cam = state.cur?.camera || state.camera, list = state.tl[cam] || [], s = state.settings || DEFAULTS;
  $('#tlCam').textContent = L(`摄像头 ${cam}`, `Camera ${cam}`);
  const fr = $('#frames');
  if (!list.length) fr.innerHTML = `<span class="none">${esc(L('同一摄像头的画面会按时间排在这里。', 'Frames from the same camera line up here with their times.'))}</span>`;
  else {
    fr.innerHTML = list.slice(-10).map((f, i, a) => `<button class="fr ${f.cover ? 'cover' : ''} ${f.active ? '' : 'off'} ${i === a.length - 1 ? 'cur' : ''}" data-i="${list.length - a.length + i}"
      data-tip="${esc(L(`${fmtClock(f.t)}${f.sim ? '（模拟）' : ''} · ${f.active ? (f.cover ? '有全脸遮挡' : '没有全脸遮挡') : '未开启，不计时'} · ${f.dzh}`, `${fmtClock(f.t)}${f.sim ? ' (simulated)' : ''} · ${f.active ? (f.cover ? 'full-face covering' : 'no full-face covering') : 'not active, not timed'} · ${f.den}`))}">
      <img src="${f.thumb}" alt="">${fmtClock(f.t)}</button>`).join('');
    fr.scrollLeft = fr.scrollWidth;
  }
  const per = state.res?.decision?.per, span = per?.spanSec || 0, need = s.durationSec || 1;
  $('#persistBar').style.width = `${Math.min(1, span / need) * 100}%`;
  $('#persistBar').parentElement.classList.toggle('full', !!per?.reached);
  $('#persistTick').style.left = 'calc(100% - 2px)';
  const frTxt = per?.frames ? L(` · ${per.frames} 帧，遮面 ${Math.round(per.frac * 100)}%`, ` · ${per.frames} frames, ${Math.round(per.frac * 100)}% covered`) : '';
  $('#persistText').textContent = L(`全脸遮挡已持续 ${span} / ${s.durationSec} 秒`, `Covered for ${span} / ${s.durationSec} s`) + frTxt;
}

function renderPrompts() {
  const el = $('#prompts');
  if (!state.prompts.length) { el.innerHTML = `<p class="none">${esc(L('暂无。只有开关打开、且在设定时段内，才会生成提示。', 'None yet. Prompts appear only when the switch is on and the time is inside a period.'))}</p>`; return; }
  el.innerHTML = state.prompts.slice(0, 20).map((p, i) => `<div class="pr"><img src="${p.snap || ''}" data-i="${i}" alt=""><div><div class="t">${esc(L(...TYPE[p.type]))}${p.type === 'cover' ? esc(L(` · 持续 ${p.spanSec} 秒`, ` · ${p.spanSec} s`)) : ''}</div>
    <div class="s">${esc(p.camera)} · ${esc(p.clock)} · ${esc(L(p.status, p.status === '待人工复核' ? 'awaiting review' : 'reviewed'))} · ${esc(L('看板', 'board'))} ${esc(p.board === 'ok' ? '✓' : p.board === 'off' ? L('未启用', 'off') : L('未连接', 'offline'))}</div></div>
    <span class="c" data-tip="${esc(L('判断头给出的概率（不是“确定”）。', 'Classifier probability (not certainty).'))}">${pct(p.score)}</span></div>`).join('');
  el.querySelectorAll('img').forEach((im) => { im.onclick = () => lightbox(im.src, L('提示截图（只含命中区域）', 'Prompt snapshot (hit area only)')); });
}

async function open(input, opts = {}) {
  const v = $('#viewer'); v.classList.add('loading'); $('#viewErr').hidden = true; state.busy = true;
  const camera = opts.camera || state.camera;
  const at = opts.at ?? nextAt(camera);
  try {
    const name = typeof input === 'string' ? input : null;
    const src = name ? `/samples/${name}` : input.url;
    const [img, res] = await Promise.all([loadImage(src), analyze(name ? { sample: name, camera, at, nocache: opts.nocache } : { ...input, camera, at }, (t) => { $('#busyText').textContent = t; })]);
    state.cur = name ? { kind: 'sample', name, camera } : { kind: 'upload', name: input.name, camera };
    state.img = img; state.res = res;
    const list = (state.tl[camera] ||= []);
    if (!res.gate.active || (list.length && res.at <= list.at(-1).t)) list.length = 0;
    list.push({ t: res.at, sim: state.when === 'sim' && opts.at == null, base: state.when === 'sim' ? beijingToday(state.simTime) : null, cover: res.gate.active && hits(res, state.settings).cover.length > 0,
      active: res.gate.active, thumb: src, dzh: res.decision.zh, den: res.decision.en });
    if (res.prompts?.length) { state.prompts.unshift(...res.prompts.slice().reverse()); renderPrompts(); }
    const item = name ? state.boot.sets[name.split('/')[0]]?.items.find((i) => i.file === name.split('/')[1]) : null;
    const lab = item ? (item.label ? L(`标注：${TYPE[item.label][0]}`, `label: ${TYPE[item.label][1]}`) : L('标注：不应提示', 'label: no prompt expected')) : '';
    $('#picName').innerHTML = item ? `${esc(L(item.zh, item.en))} <span class="chip ${item.label ? 'pos' : 'neg'}" data-tip="${esc(L('样例的人工标注，仅供对照，识别时不使用。', 'The sample\'s hand label, for comparison only; never used by the detector.'))}">${esc(lab)}</span>` : esc(opts.title || input.name || name || '');
    const ms = res.ms;
    $('#timing').innerHTML = `<span class="chip" data-tip="${esc(L(`服务器端实测（不含网络）：找人 ${ms.detect} ms + 判断 ${ms.verify} ms（${ms.crops} 张局部图）。${res.cached ? '这次来自样例缓存（显示第一次计算的耗时）。' : ''}演示服务器与其他项目共用 CPU，忙时会变慢。`, `Measured on the server (network excluded): find people ${ms.detect} ms + judge ${ms.verify} ms (${ms.crops} crops). ${res.cached ? 'From the sample cache (time of the first run). ' : ''}The demo server shares its CPU with other projects.`))}">${esc(L('处理', 'Processed in'))} ${(ms.total / 1000).toFixed(2)} ${esc(L('秒', 's'))}${res.cached ? ` · ${esc(L('缓存', 'cached'))}` : ''}</span>
      <span class="chip" data-tip="${esc(L('这张图按这个时间（北京时间）判断是否在开启时段内，并用于计算“持续停留”。', 'The time (Beijing) used for the period check and the lingering count.'))}">${esc(L('图片时间', 'Picture time'))} ${fmtClock(res.at)}${state.when === 'sim' || opts.sim ? esc(L('（模拟）', ' (simulated)')) : ''} · ${esc(camera)}</span>`;
    renderThumbs(); draw(); renderResult(); renderTimeline(); renderDuty();
    return res;
  } catch (e) {
    $('#viewErr').hidden = false; $('#viewErr span').textContent = e.message; state.retry = () => open(input, opts); throw e;
  } finally { v.classList.remove('loading'); state.busy = false; }
}

async function playScene(id, { pause = 650 } = {}) {
  const sc = state.boot.scenes.find((s) => s.id === id); if (!sc) return null;
  document.querySelectorAll('.sc').forEach((el) => el.classList.toggle('playing', el.dataset.id === id));
  await api('/api/reset', { method: 'POST', body: JSON.stringify({ camera: sc.camera }) }).catch(reportError);
  state.tl[sc.camera] = [];
  const base = state.when === 'sim' ? beijingToday(state.simTime) : Date.now();
  const out = [];
  try {
    for (const [i, f] of sc.frames.entries()) {
      const res = await open(f.sample, { camera: sc.camera, at: base + f.dt * 1000, sim: state.when === 'sim', title: `${L(sc.zh, sc.en)} · ${L(`第 ${i + 1}/${sc.frames.length} 帧（+${f.dt} 秒）`, `frame ${i + 1}/${sc.frames.length} (+${f.dt} s)`)}` });
      out.push(res);
      if (i < sc.frames.length - 1) await new Promise((r) => setTimeout(r, pause));
    }
  } finally { document.querySelectorAll('.sc').forEach((el) => el.classList.remove('playing')); }
  if (out.length && !out.at(-1).gate.active) toast(L('现在没有开启，只显示识别结果、不计时也不提示。想看完整流程：打开“提示开关”，图片时间选“模拟 23:00”，再播放一次；或点右上“评审演示”。',
    'Not active now: results are shown, but nothing is timed or prompted. To see the whole flow, switch prompts on, set the picture time to “Simulate 23:00” and play again — or use “Judge demo”.'), 9000);
  return { scene: sc, results: out, prompted: out.flatMap((r) => r.prompts || []) };
}

async function uploadMany(files) {
  const list = [...files].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (!list.length) return;
  const cam = state.camera, base = nextAt(cam);
  if (list.length > 1) { await api('/api/reset', { method: 'POST', body: JSON.stringify({ camera: cam }) }).catch(reportError); state.tl[cam] = []; }
  for (const [i, f] of list.entries()) {
    const j = await fileToJpeg(f);
    await open(j, { camera: cam, at: base + i * gapSec() * 1000, sim: state.when === 'sim', title: list.length > 1 ? `${f.name} · ${L(`第 ${i + 1}/${list.length} 张（+${i * gapSec()} 秒）`, `${i + 1}/${list.length} (+${i * gapSec()} s)`)}` : f.name });
  }
}

function renderTabs() {
  const g = groupOf(state.set);
  $('#setTabs').innerHTML = GROUPS.filter(([id, , , hidden]) => !hidden || g[0] === id).map(([id, , name]) => `<button data-g="${id}" class="${g[0] === id ? 'on' : ''}">${esc(L(...name))}</button>`).join('');
  const chips = $('#subChips'); chips.hidden = g[1].length < 2;
  chips.innerHTML = g[1].length < 2 ? '' : g[1].filter((x) => state.boot.sets[x]).map((x) => `<button data-s="${x}" class="${x === state.set ? 'on' : ''}" data-tip="${esc(L(state.boot.sets[x].title.zh, state.boot.sets[x].title.en))}">${esc(L(...SET_SHORT[x]))}</button>`).join('');
}
function renderThumbs() {
  renderTabs();
  const set = state.boot.sets[state.set];
  $('#samples').innerHTML = set.items.map((i) => {
    const n = `${state.set}/${i.file}`;
    return `<button class="thumb ${state.cur?.name === n ? 'cur' : ''}" data-n="${n}" data-tip="${esc(L(i.zh, i.en))}" aria-label="${esc(L(i.zh, i.en))}"><img loading="lazy" src="/samples/${n}" alt=""></button>`;
  }).join('');
  $('#btnUpload2').hidden = !$('#empty').hidden;
}
function renderScenes() {
  $('#sceneList').innerHTML = state.boot.scenes.map((s) => `<div class="sc" data-id="${s.id}"><img src="/samples/${s.frames[0].sample}" alt="" data-src="/samples/${s.frames[0].sample}">
    <div data-tip="${esc(L(`期望：${s.expect ? `提示${TYPE[s.expect][0]}` : '不提示'}`, `Expected: ${s.expect ? `${TYPE[s.expect][1]} prompt` : 'no prompt'}`))}"><div class="t">${esc(L(s.zh, s.en))}</div><div class="s">${esc(L(`${s.camera} · ${s.frames.length} 帧，每 ${s.frames[1]?.dt ?? 0} 秒`, `${s.camera} · ${s.frames.length} frames, ${s.frames[1]?.dt ?? 0} s apart`))}</div></div>
    <button class="pill" data-play="${s.id}">${esc(L('播放', 'Play'))}</button></div>`).join('');
}

function renderDuty() {
  const s = state.settings; if (!s) return;
  const sw = $('#swMain'); sw.setAttribute('aria-checked', String(s.enabled));
  $('#switchBox').classList.toggle('on', s.enabled);
  $('#swState').textContent = s.enabled ? L('开', 'ON') : L('关', 'OFF');
  const at = state.when === 'sim' ? beijingToday(state.simTime) : Date.now();
  const g = gate(s, new Date(at));
  $('#periodBox').classList.toggle('on', g.active);
  $('#periodState').textContent = g.active ? L('开启', 'Active') : L('关闭', 'Inactive');
  const why = { on: L('会生成提示', 'prompts will fire'), off: L('开关未打开，不提示', 'switch is off — no prompts'), outside: L('不在设定时段内，不提示', 'outside the set periods — no prompts'), noperiod: L('没有设置时段，不提示', 'no period set — no prompts') }[g.why];
  $('#periodSub').textContent = `· ${fmtClock(at)}${state.when === 'sim' ? L('（模拟）', ' (simulated)') : ''} · ${why}`;
  $('#periodBox').dataset.tip = L(`时段：${periodText(s, 'zh')}。全脸遮挡需持续 ${s.durationSec} 秒，相邻画面间隔超过 ${s.maxGapSec} 秒从头计时。按北京时间判断。`, `Periods: ${periodText(s, 'en')}. A full-face covering must last ${s.durationSec} s; a gap over ${s.maxGapSec} s restarts the count. Beijing time.`);
  $('#whenSub').textContent = state.when === 'sim' ? L(`演示用：图片按今天 ${state.simTime} 处理`, `Demo: pictures are treated as taken today at ${state.simTime}`) : L(`按真实时间 ${fmtClock(Date.now())} 处理`, `Pictures use the real time ${fmtClock(Date.now())}`);
  $('#simTime').disabled = state.when !== 'sim';
  document.querySelectorAll('#whenSeg button').forEach((b) => b.classList.toggle('on', b.dataset.w === state.when));
}
async function saveSettings(next) {
  state.settings = await api('/api/settings', { method: 'POST', body: JSON.stringify(next) });
  renderDuty(); if (state.res) { draw(); renderResult(); renderTimeline(); }
  return state.settings;
}
function setWhen(mode, time) {
  state.when = mode; if (time) { state.simTime = time; $('#simTime').value = time; }
  renderDuty();
}

async function boot() {
  initLang(); initTips();
  state.boot = await api('/api/boot');
  state.settings = state.boot.settings;
  setDefaultThresholds({ cover: state.boot.defaults?.coverThr, bundle: state.boot.defaults?.bundleThr });
  $('#camera').innerHTML = Array.from({ length: 10 }, (_, i) => `<option>C${String(i + 1).padStart(2, '0')}</option>`).join('');
  $('#camera').onchange = () => { state.camera = $('#camera').value; renderTimeline(); };
  renderThumbs(); renderScenes(); renderDuty(); renderResult(); renderTimeline();
  if (innerWidth < 600) $('#sceneDetails').open = false;
  $('#setTabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { state.set = GROUPS.find((g) => g[0] === b.dataset.g)[1][0]; renderThumbs(); } });
  $('#subChips').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { state.set = b.dataset.s; renderThumbs(); } });
  $('#samples').addEventListener('click', (e) => { const b = e.target.closest('.thumb'); if (b) open(b.dataset.n).catch(reportError); });
  $('#sceneList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-play]'); if (b) { if (!state.busy) playScene(b.dataset.play).catch((err) => toast(err.message)); return; }
    const im = e.target.closest('img'); if (im) lightbox(im.dataset.src, im.closest('.sc').querySelector('.t').textContent);
  });
  $('#frames').addEventListener('click', (e) => { const b = e.target.closest('.fr'); if (b) { const f = state.tl[state.cur?.camera || state.camera][b.dataset.i]; lightbox(f.thumb, `${fmtClock(f.t)} · ${L(f.dzh, f.den)}`); } });
  $('#btnScene').onclick = () => playScene('s1').catch((err) => toast(err.message));
  for (const id of ['#btnUpload', '#btnUpload2']) $(id).onclick = () => $('#file').click();
  $('#file').onchange = async (e) => { try { await uploadMany(e.target.files); } catch (err) { reportError(err); } e.target.value = ''; };
  $('#btnRetry').onclick = () => state.retry?.();
  cv.onclick = () => lightbox(cv.toDataURL('image/jpeg', 0.9), $('#picName').textContent);
  $('#swMain').onclick = async () => {
    try { const s = await saveSettings({ enabled: !state.settings.enabled }); toast(s.enabled ? L('提示开关已打开（已保存）', 'Prompts switched ON (saved)') : L('提示开关已关闭（已保存）', 'Prompts switched OFF (saved)')); } catch (err) { toast(err.message); }
  };
  $('#whenSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setWhen(b.dataset.w); });
  $('#simTime').onchange = () => setWhen('sim', $('#simTime').value || '23:00');
  setInterval(renderDuty, 30000);
  document.addEventListener('langchange', () => { renderThumbs(); renderScenes(); renderDuty(); renderResult(); renderTimeline(); renderPrompts(); draw(); });
  initSettings(app); initJudge(app); initTour();
  try { state.prompts = (await api('/api/prompts')).slice(0, 20); renderPrompts(); } catch (err) { reportError(err); }
}

export const app = { state, open, simBase: () => beijingToday(state.simTime), playScene, saveSettings, setWhen, hits: () => hits(state.res, state.settings), showSet(s) { state.set = s; renderThumbs(); }, renderDuty, DAY_ZH, DAY_EN };
boot().catch((e) => toast(e.message, 6000));
