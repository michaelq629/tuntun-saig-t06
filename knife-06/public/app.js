// 识别页：选图/上传 → 服务器两阶段识别 → 画面上细框标出疑似刀具 → 右侧放大图 + 置信度 → 超过阈值生成提示（交人工复核）。
import { $, esc, toast, initTips, lightbox, loadImage, fileToJpeg, analyze, api } from '/ui.js';
import { L, initLang } from '/i18n.js';
import { hits, DEFAULT_THRESHOLD } from '/rules.js';
import { initJudge } from '/judge.js';
import { initTour } from '/tour.js';

const KIND = { umbrella: ['雨伞', 'umbrella'], selfie: ['自拍杆', 'selfie stick'], baguette: ['长面包', 'baguette'], fan: ['扇子', 'fan'], phone: ['手机', 'phone'], stick: ['棍/拐杖', 'stick/cane'], rod: ['钓鱼竿', 'fishing rod'], poster: ['纸筒/海报', 'tube/poster'] };
const kindName = (k) => (KIND[k] ? L(KIND[k][0], KIND[k][1]) : k);
// 显示上限 99%：模型概率不是“确定”，复核员不应看到 100%
const pct = (x) => `${Math.min(99, Math.round(x * 100))}%`;
const SET_ORDER = ['blade', 'confuser', 'edge', 'holdout'];
const SET_SHORT = { blade: ['道具刀', 'Blades'], confuser: ['长条物', 'Look-alikes'], edge: ['边界', 'Edge'], holdout: ['留出集', 'Held-out'] };

const state = { boot: null, set: 'blade', cur: null, res: null, img: null, sel: 0, prompts: [], sent: new Set(),
  thr: Number(sessionStorage.getItem('thr')) || DEFAULT_THRESHOLD };
const cv = $('#cv'), ctx = cv.getContext('2d');

// ---- picture + thin boxes ----
function draw() {
  const { img, res } = state; if (!img) return;
  cv.width = img.naturalWidth; cv.height = img.naturalHeight; cv.hidden = false; $('#empty').hidden = true;
  ctx.drawImage(img, 0, 0);
  if (!res) return;
  const H = hits(res, state.thr), lw = Math.max(2, cv.width / 480);
  H.forEach((h, i) => {
    const [x, y, w, hh] = h.box;
    ctx.lineWidth = i === state.sel ? lw * 1.4 : lw; ctx.strokeStyle = i === state.sel ? '#5b3fd6' : 'rgba(91,63,214,.7)';
    ctx.beginPath(); ctx.roundRect(x, y, w, hh, lw * 3); ctx.stroke();
    // 只有一个小标签（≤3 处），放在框上沿外侧；空间不够就放到框内
    const fs = Math.max(13, cv.width / 70), t = pct(h.score), tw = ctx.measureText(t).width;
    ctx.font = `600 ${fs}px -apple-system, "PingFang SC", sans-serif`;
    const ty = y - fs * 1.5 > 0 ? y - fs * 1.5 : y + 4;
    ctx.fillStyle = '#5b3fd6'; ctx.beginPath(); ctx.roundRect(x, ty, ctx.measureText(t).width + fs * 0.9, fs * 1.35, fs * 0.4); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(t, x + fs * 0.45, ty + fs * 1.02); void tw;
  });
}

// 放大图：框外扩 35%，取正方形，画到卡片里（复核员看清刀身、手和周围）
function cropTo(canvas, box, size = 520) {
  const { img } = state; const [x, y, w, h] = box;
  const side = Math.max(w, h) * 1.35, sx = x + w / 2 - side / 2, sy = y + h / 2 - side / 2;
  canvas.width = size; canvas.height = size;
  const c = canvas.getContext('2d'); c.fillStyle = '#f0f0f4'; c.fillRect(0, 0, size, size);
  c.imageSmoothingQuality = 'high'; c.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  const k = size / side; c.strokeStyle = '#5b3fd6'; c.lineWidth = 3; c.beginPath(); c.roundRect((x - sx) * k, (y - sy) * k, w * k, h * k, 8); c.stroke();
  return canvas;
}

function bestCandidate(res) { return [...(res.cands || [])].sort((a, b) => b.blade - a.blade)[0]; }

function renderCard() {
  const { res } = state; const H = res ? hits(res, state.thr) : [];
  const crop = $('#crop'), v = $('#verdict');
  $('#meterTick').style.left = `calc(${state.thr * 100}% - 1px)`;
  if (!res) return;
  const top = H[state.sel] || null, best = bestCandidate(res);
  const show = top || (best ? { box: best.tight || best.box, score: best.blade, alt: best.alt, altP: best.altP } : null);
  crop.innerHTML = '';
  if (show) {
    const c = cropTo(document.createElement('canvas'), show.box); c.title = L('点击放大', 'Click to enlarge');
    c.onclick = () => lightbox(c.toDataURL('image/jpeg', 0.92), L('局部放大', 'Zoomed crop')); crop.append(c);
  } else crop.innerHTML = `<span>${esc(L('画面中没有找到人或长条物候选。', 'No person or long-object candidate in this picture.'))}</span>`;
  v.className = `verdict ${top ? 'hit' : 'clear'}`;
  $('#conf').textContent = show ? pct(show.score) : '0%';
  $('#what').textContent = top ? L('疑似刀具 · 待人工复核', 'Suspected blade · for review') : L('未达提示阈值', 'Below threshold');
  $('#meterBar').style.width = `${(show ? show.score : 0) * 100}%`;
  $('#zoomWhere').textContent = top ? L(`第 ${state.sel + 1}/${H.length} 处`, `${state.sel + 1} of ${H.length}`) : show ? L('最可疑的一处', 'Most suspicious spot') : '';
  const alt = show && show.alt && show.altP > 0.02 ? L(`；更像${kindName(show.alt)}的概率 ${pct(show.altP)}`, `; ${pct(show.altP)} that it is a ${kindName(show.alt)}`) : '';
  $('#note').textContent = top
    ? L(`置信度＝验证模型认为这一处是刀的概率（阈值 ${pct(state.thr)}）${alt}。请人工确认是否为真刀、是否需要处置。`, `Confidence = the verifier's probability that this spot is a blade (threshold ${pct(state.thr)})${alt}. A person decides whether it is real and what to do.`)
    : show ? L(`最可疑处像刀的概率 ${pct(show.score)}，低于阈值 ${pct(state.thr)}，不提示${alt}。`, `Most suspicious spot: ${pct(show.score)} blade-like, below the ${pct(state.thr)} threshold, no prompt${alt}.`) : '';
  const o = $('#others'); o.hidden = H.length < 2;
  o.innerHTML = '';
  H.forEach((h, i) => { const b = document.createElement('button'); b.className = i === state.sel ? 'on' : ''; b.append(cropTo(document.createElement('canvas'), h.box, 68)); b.append(pct(h.score)); b.onclick = () => { state.sel = i; draw(); renderCard(); }; o.append(b); });
}

// ---- prompts: one per picture, sent to the local log and the #10 board ----
async function maybePrompt() {
  const { res, cur } = state; const H = res ? hits(res, state.thr) : [];
  if (!H.length || !cur) return;
  const key = `${cur.key}@${state.thr}`; if (state.sent.has(cur.key)) return; state.sent.add(cur.key); void key;
  const h = H[0], crop = cropTo(document.createElement('canvas'), h.box, 240);
  const snapshot = makeSnapshot(h);
  const body = { type: '疑似刀具', level: 'red', camera: $('#camera').value, time: new Date().toISOString(),
    location: { x: +((h.box[0] + h.box[2] / 2) / cv.width).toFixed(4), y: +((h.box[1] + h.box[3] / 2) / cv.height).toFixed(4) },
    title: `疑似刀具（置信度 ${pct(h.score)}）· ${$('#camera').value}`, snapshot, confidence: +h.score.toFixed(3), count: null, forward: $('#autoSend').checked };
  try {
    const rec = await api('/api/alerts', { method: 'POST', body: JSON.stringify(body) });
    state.prompts.unshift({ ...rec, crop: crop.toDataURL('image/jpeg', 0.85) }); renderPrompts();
  } catch (e) { toast(L(`提示没有保存：${e.message}`, `Prompt not saved: ${e.message}`)); }
}
// 推送给看板的截图：整张画面（带框）+ 右上角嵌入放大图，压到 ≤200 KB
function makeSnapshot(h) {
  for (const [W, q] of [[960, 0.72], [800, 0.6], [640, 0.5]]) {
    const s = document.createElement('canvas'), k = Math.min(1, W / cv.width);
    s.width = Math.round(cv.width * k); s.height = Math.round(cv.height * k);
    const c = s.getContext('2d'); c.drawImage(cv, 0, 0, s.width, s.height);
    const z = Math.round(s.height * 0.42), m = 10; c.fillStyle = '#fff'; c.fillRect(s.width - z - m - 3, m - 3, z + 6, z + 6);
    c.drawImage(cropTo(document.createElement('canvas'), h.box, z), s.width - z - m, m);
    const url = s.toDataURL('image/jpeg', q);
    if (url.length * 0.75 < 200 * 1024) return url;
  }
  return null;
}
function renderPrompts() {
  const el = $('#prompts');
  if (!state.prompts.length) return;
  el.innerHTML = state.prompts.slice(0, 20).map((p, i) => `<div class="pr"><img src="${p.crop}" data-i="${i}" alt=""><div><div class="t">${esc(L('疑似刀具', 'Suspected blade'))} · ${esc(p.camera)}</div>
    <div class="s">${esc(new Date(p.time).toLocaleTimeString())} · ${esc(L('待人工复核', 'awaiting review'))} · ${esc(L('看板', 'board'))} ${esc(p.board === 'ok' ? '✓' : p.board)}</div></div><span class="c">${pct(p.confidence)}</span></div>`).join('');
  el.querySelectorAll('img').forEach((im) => { im.onclick = () => lightbox(state.prompts[im.dataset.i].snap || im.src, L('推送给看板的截图', 'Snapshot sent to the board')); });
}

// ---- open a picture ----
async function open(input) {
  const v = $('#viewer'); v.classList.add('loading'); $('#viewErr').hidden = true;
  try {
    const name = typeof input === 'string' ? input : null;
    const src = name ? `/samples/${name}` : input.url;
    const [img, res] = await Promise.all([loadImage(src), analyze(name ? { sample: name, nocache: input?.nocache } : input, (t) => { $('#busyText').textContent = t; })]);
    state.cur = name ? { kind: 'sample', name, key: name } : { kind: 'upload', key: `${input.name}-${Date.now()}`, input };
    state.img = img; state.res = res; state.sel = 0;
    const item = name ? state.boot.sets[name.split('/')[0]]?.items.find((i) => i.file === name.split('/')[1]) : null;
    $('#picName').innerHTML = item ? `${esc(L(item.zh, item.en))} <span class="chip" data-tip="${esc(L('样例的人工标注，仅供对照，识别时不使用。', 'The sample’s hand label, for comparison only; not used by the detector.'))}">${esc(L('标注', 'label'))}：${esc(item.blade ? L('有刀', 'blade') : L('无刀', 'no blade'))}</span>` : esc(input.name || '');
    $('#timing').innerHTML = `<span class="chip" data-tip="${esc(L(`检测 ${res.ms.detect} ms + 验证 ${res.ms.verify} ms（${res.cands.length} 个候选局部图）。${res.cached ? '这次来自样例缓存，点“评审演示→第 4 步”可不用缓存重算。' : ''}`, `Detect ${res.ms.detect} ms + verify ${res.ms.verify} ms (${res.cands.length} candidate crops). ${res.cached ? 'This came from the sample cache; Judge demo step 4 re-runs without it.' : ''}`))}">${esc(L('处理', 'Processed in'))} ${(res.ms.total / 1000).toFixed(2)} ${esc(L('秒', 's'))}</span>`;
    renderThumbs(); draw(); renderCard(); await maybePrompt();
    return res;
  } catch (e) {
    $('#viewErr').hidden = false; $('#viewErr span').textContent = e.message; state.retry = () => open(input); throw e;
  } finally { v.classList.remove('loading'); }
}

function renderTabs() {
  $('#setTabs').innerHTML = SET_ORDER.filter((s) => state.boot.sets[s]).map((s) => `<button data-s="${s}" class="${s === state.set ? 'on' : ''}" data-tip="${esc(L(state.boot.sets[s].title.zh, state.boot.sets[s].title.en))}">${esc(L(...SET_SHORT[s]))}</button>`).join('');
}
function renderThumbs() {
  renderTabs();
  const set = state.boot.sets[state.set];
  $('#samples').innerHTML = set.items.map((i) => {
    const n = `${state.set}/${i.file}`;
    return `<button class="thumb ${state.cur?.name === n ? 'cur' : ''}" data-n="${n}" data-tip="${esc(L(i.zh, i.en))}"><img loading="lazy" src="/samples/${n}" alt="">${i.blade ? '' : ''}</button>`;
  }).join('');
}

async function boot() {
  initLang(); initTips();
  state.boot = await api('/api/boot');
  $('#camera').innerHTML = Array.from({ length: 10 }, (_, i) => `<option>C${String(i + 1).padStart(2, '0')}</option>`).join('');
  $('#thr').value = state.thr; syncThr();
  renderThumbs();
  $('#setTabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { state.set = b.dataset.s; renderThumbs(); } });
  $('#samples').addEventListener('click', (e) => { const b = e.target.closest('.thumb'); if (b) open(b.dataset.n).catch(() => {}); });
  $('#btnSample').onclick = () => open('blade/b03.jpg').catch(() => {});
  for (const id of ['#btnUpload', '#btnUpload2']) $(id).onclick = () => $('#file').click();
  $('#file').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { await open(await fileToJpeg(f)); } catch { /* shown */ } e.target.value = ''; };
  $('#btnRetry').onclick = () => state.retry?.();
  $('#thr').oninput = () => { state.thr = Number($('#thr').value); try { sessionStorage.setItem('thr', state.thr); } catch { /* */ } state.sel = 0; syncThr(); draw(); renderCard(); };
  $('#thr').onchange = () => maybePrompt();
  cv.onclick = () => lightbox(cv.toDataURL('image/jpeg', 0.9), $('#picName').textContent);
  document.addEventListener('langchange', () => { renderThumbs(); syncThr(); if (state.res) { renderCard(); } renderPrompts(); });
  initJudge(app); initTour();
  // 页面上展示本机记录的历史提示（刷新后仍在）
  try { const old = await api('/api/alerts'); state.prompts = old.slice(0, 20).map((p) => ({ ...p, crop: p.snap })); renderPrompts(); } catch { /* */ }
}
function syncThr() {
  $('#thrOut').textContent = pct(state.thr);
  $('#thrHint').textContent = L(`像刀的概率超过 ${pct(state.thr)} 才提示。调低：漏报更少、误报更多；调高反之。默认 ${pct(DEFAULT_THRESHOLD)} 由自测选定（见说明页）。`,
    `Prompt only when the blade probability is above ${pct(state.thr)}. Lower: fewer misses, more false alarms; higher: the reverse. Default ${pct(DEFAULT_THRESHOLD)} chosen by the self-test (see Guide).`);
  $('#meterTick').style.left = `calc(${state.thr * 100}% - 1px)`;
}

export const app = {
  state, open, hits: () => hits(state.res, state.thr),
  rerun: () => (state.cur?.kind === 'sample' ? open({ toString: () => state.cur.name }) : null),
  setThr(v) { $('#thr').value = v; $('#thr').oninput(); },
  showSet(s) { state.set = s; renderThumbs(); },
};
// rerun without cache: analyze() needs the name and nocache flag
app.rerun = async () => {
  const name = state.cur?.kind === 'sample' ? state.cur.name : 'blade/b03.jpg';
  const v = $('#viewer'); v.classList.add('loading');
  try { const res = await analyze({ sample: name, nocache: true }); state.res = res; draw(); renderCard(); return res; } finally { v.classList.remove('loading'); }
};
boot().catch((e) => toast(e.message, 6000));
