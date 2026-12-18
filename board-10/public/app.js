// #10 统一预警看板 — map / list / snapshots linked; human review with append-only audit trail; live push.
const $ = (s, r = document) => r.querySelector(s);
const S = { meta: null, alerts: new Map(), sel: null, f: { status: 'all', type: '', level: '', cam: '', range: 'day' }, officer: '', tab: 'mapPanel' };
try { S.officer = localStorage.getItem('b10-officer') || ''; } catch {}
const isPhone = () => matchMedia('(max-width: 900px)').matches;
const fmtT = (iso, withDate) => new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false, ...(withDate ? { month: '2-digit', day: '2-digit' } : {}), hour: '2-digit', minute: '2-digit', second: withDate ? undefined : '2-digit' }).format(new Date(iso));
const fmtFull = (iso) => new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(iso));
const typeName = (src) => { const ty = S.meta.types[src]; return ty ? (LANG === 'zh' ? ty.zh : ty.en) : src; };
const lvName = (l) => (LANG === 'zh' ? S.meta.levels[l]?.zh : S.meta.levels[l]?.en) || l;
const stName = (s) => (LANG === 'zh' ? S.meta.status[s]?.zh : S.meta.status[s]?.en) || s;
const camName = (id) => { const c = S.meta.cameras.find((x) => x.id === id); return c ? `${id} ${LANG === 'zh' ? c.zh : c.en}` : id; };
const titleOf = (a) => (LANG === 'en' && a.titleEn) || a.title;
function dutyStart() { const [y, m, d] = S.meta.today.split('-').map(Number); return Date.UTC(y, m - 1, d) - 8 * 3600e3 + 8.5 * 3600e3; }
function curDutyDay() { const t = new Date(Date.now() + 8 * 3600e3 - 8.5 * 3600e3); return t.toISOString().slice(0, 10); }

async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', 'x-officer': encodeURIComponent(S.officer), ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.errors || [r.statusText]).join('；'));
  return j;
}

// ---------- data ----------
async function load() {
  S.meta = await api('/api/meta');
  const { alerts } = await api('/api/alerts');
  S.alerts = new Map(alerts.map((a) => [a.id, a]));
}
function inRange(a) {
  if (S.f.range === '48h') return true;
  return Date.parse(a.time) >= dutyStart() || ['open', 'confirmed'].includes(a.status);
}
function filtered() {
  return [...S.alerts.values()].filter((a) => inRange(a)
    && (S.f.status === 'all' || a.status === S.f.status)
    && (!S.f.type || a.source === S.f.type) && (!S.f.level || a.level === S.f.level) && (!S.f.cam || a.camera === S.f.cam))
    .sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
}

// ---------- render ----------
function renderAll() { renderKpis(); renderFilters(); renderList(); renderMap(); renderFilm(); renderDetail(); renderBadges(); }
function renderKpis() {
  const today = [...S.alerts.values()].filter((a) => Date.parse(a.time) >= dutyStart());
  const c = (s) => today.filter((a) => a.status === s).length;
  const resp = today.map((a) => { const e = a.history.find((h) => h.action !== 'received' && h.officer !== '系统'); return e ? (Date.parse(e.at) - Date.parse(a.receivedAt)) / 60000 : null; }).filter((x) => x !== null);
  const avg = resp.length ? (resp.reduce((s, x) => s + x, 0) / resp.length).toFixed(1) : '—';
  const zh = LANG === 'zh'; const N = today.length; const nSim = today.filter((a) => a.sim).length;
  const SRC_A = zh ? '各子系统推送到看板的提示记录（alerts.jsonl）' : 'alerts pushed to the board by the sub-systems (alerts.jsonl)';
  const SRC_S = zh ? '处置记录（audit.jsonl）：回放每条提示的全部按钮记录，最后一次的状态即当前状态' : 'handling record (audit.jsonl): the last status after replaying every button press on that alert';
  const stTip = (st, v) => ({ w: `${stName(st)} = ${v}`, h: zh ? `本值班日 ${N} 条提示中，当前状态为“${stName(st)}”的有 ${v} 条。点此只看这些提示。` : `${v} of the ${N} alerts this duty day are currently "${stName(st)}". Click to list only these.`, s: SRC_S });
  const rmin = resp.length ? Math.min(...resp).toFixed(1) : '—', rmax = resp.length ? Math.max(...resp).toFixed(1) : '—';
  const TIPS = {
    k_total: { w: `${t('k_total')} = ${N}`, h: zh ? `发生时间在本值班日（今天 08:30 起）之内的提示条数：${N} 条${nSim ? `，其中模拟数据 ${nSim} 条` : ''}。值班日 08:30 交接是假设，部署时可改。` : `Alerts that happened since this duty day began (08:30 today): ${N}${nSim ? `, of which ${nSim} simulated` : ''}. The 08:30 handover is an assumption, configurable at deployment.`, s: SRC_A },
    k_open: stTip('open', c('open')), k_conf: stTip('confirmed', c('confirmed')), k_done: stTip('handled', c('handled')), k_fa: stTip('false_alarm', c('false_alarm')),
    k_resp: { w: `${t('k_resp')} = ${avg}`, h: resp.length ? (zh ? `今天已有人工操作的 ${resp.length} 条提示，从看板收到到值班员第一次按按钮的分钟数取平均（最快 ${rmin}，最慢 ${rmax} 分钟）。还没人操作的 ${N - resp.length} 条不计入。点此打开值班日报。` : `Minutes from the board receiving an alert to an officer's first button press, averaged over the ${resp.length} alerts acted on today (fastest ${rmin}, slowest ${rmax}). The ${N - resp.length} not yet acted on are not counted. Click to open the duty report.`) : (zh ? '今天还没有人工操作，暂无数据。' : 'No officer action yet today.'), s: zh ? '两个文件的时间戳：提示的收到时间 + 第一次按钮记录的时间' : 'timestamps in both files: when the alert was received + the first button record' },
  };
  const k = [['all', 'k_total', N, ''], ['open', 'k_open', c('open'), 'open'], ['confirmed', 'k_conf', c('confirmed'), 'conf'], ['handled', 'k_done', c('handled'), 'done'], ['false_alarm', 'k_fa', c('false_alarm'), 'fa'], [null, 'k_resp', avg, '']];
  $('#kpis').innerHTML = k.map(([st, key, v, cls]) => `<button class="kpi ${cls} ${st && S.f.status === st && st !== 'all' ? 'active' : ''}" ${st ? `data-st="${st}"` : 'data-report="1"'} id="kpi-${key}"><div class="v"><span class="num-tip"${tipAttr(TIPS[key].w, TIPS[key].h, TIPS[key].s, false)}>${v}</span></div><div class="k">${t(key)}</div><div class="e">${t(key + '_e')}</div></button>`).join('');
  $('#kpis').querySelectorAll('.kpi').forEach((b) => b.onclick = () => { if (b.dataset.report) { location.href = '/report.html'; return; } S.f.status = b.dataset.st; S.f.range = 'day'; renderAll(); if (isPhone()) setTab('listPanel'); });
}
function renderFilters() {
  const st = ['all', 'open', 'confirmed', 'handled', 'false_alarm'];
  const opt = (v, label, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;
  $('#filters').innerHTML = `<div class="chips">${st.map((s) => `<button class="chip ${S.f.status === s ? 'on' : ''}" data-st="${s}">${s === 'all' ? t('f_all') : stName(s)}</button>`).join('')}</div>
    <select id="fType" aria-label="type">${opt('', t('f_type'), S.f.type)}${Object.keys(S.meta.types).map((k) => opt(k, `#${k} ${typeName(k)}`, S.f.type)).join('')}</select>
    <select id="fLevel" aria-label="level">${opt('', t('f_level'), S.f.level)}${Object.keys(S.meta.levels).map((k) => opt(k, lvName(k), S.f.level)).join('')}</select>
    <select id="fCam" aria-label="camera">${opt('', t('f_cam'), S.f.cam)}${[...new Set([...S.meta.cameras.map((c) => c.id), ...[...S.alerts.values()].map((a) => a.camera)])].map((id) => opt(id, camName(id), S.f.cam)).join('')}</select>
    <select id="fRange" aria-label="range">${opt('day', t('f_day'), S.f.range)}${opt('48h', t('f_48'), S.f.range)}</select>
    ${S.f.cam ? `<button class="chip on" id="clearCam">${t('clearCam')}</button>` : ''}`;
  $('#filters').querySelectorAll('.chip[data-st]').forEach((b) => b.onclick = () => { S.f.status = b.dataset.st; renderAll(); });
  $('#fType').onchange = (e) => { S.f.type = e.target.value; renderAll(); };
  $('#fLevel').onchange = (e) => { S.f.level = e.target.value; renderAll(); };
  $('#fCam').onchange = (e) => { S.f.cam = e.target.value; renderAll(); };
  $('#fRange').onchange = (e) => { S.f.range = e.target.value; renderAll(); };
  const cc = $('#clearCam'); if (cc) cc.onclick = () => { S.f.cam = ''; renderAll(); };
}
// Snapshot or a clear "no snapshot" placeholder (never a black box). Images that fail to load are swapped for the placeholder too.
const noSnapHtml = (cls = '', bad = false) => `<span class="nosnap ${cls}"><b>${t(bad ? 'badSnap' : 'noSnap')}</b><small>${t(bad ? 'badSnapSub' : 'noSnapSub')}</small></span>`;
const snapImg = (a, cls = '', attrs = '') => (a.snapshot ? `<img class="${cls}" data-snap="1" ${attrs} src="${esc(a.snapshot)}" alt="">` : noSnapHtml(cls));
document.addEventListener('error', (e) => {
  const im = e.target; if (!im || im.tagName !== 'IMG' || !im.dataset.snap) return;
  const d = document.createElement('span'); d.innerHTML = noSnapHtml(im.className, true); im.replaceWith(d.firstElementChild);
}, true);
function renderList() {
  const list = filtered();
  $('#listCount').innerHTML = `(<span class="num-tip"${tipAttr(LANG === 'zh' ? `列表中 ${list.length} 条提示` : `${list.length} alerts in the list`, LANG === 'zh' ? `按当前筛选（状态、类型、级别、点位、时间范围）留下的提示条数，最新在上。共 ${S.alerts.size} 条近 48 小时内或未结的提示。` : `Alerts left after the current filters (status, type, level, camera, time range), newest first, out of ${S.alerts.size} recent or still-open alerts.`, LANG === 'zh' ? '看板已收到的提示' : 'alerts received by the board')}>${list.length}</span>)`;
  $('#list').innerHTML = list.length ? list.map((a) => `<button class="item ${a.id === S.sel ? 'sel' : ''}" data-id="${esc(a.id)}" id="item-${esc(a.id)}">
      <span class="bar lv-${esc(a.level)}"></span>${snapImg(a, '', 'loading="lazy"')}
      <span><span class="t">${esc(titleOf(a))}</span><span class="m"><span class="st st-${a.status}">${stName(a.status)}</span><span class="tag">#${esc(a.source)} ${esc(typeName(a.source))}</span><span>${esc(a.camera)}</span><span>${fmtT(a.time, Date.parse(a.time) < dutyStart())}</span>${a.sim ? `<span class="tag">${t('sim')}</span>` : ''}</span></span></button>`).join('')
    : `<div class="empty">${t('noAlerts')}</div>`;
  $('#list').querySelectorAll('.item').forEach((b) => b.onclick = () => select(b.dataset.id, 'list'));
}
function renderMap() {
  drawMap($('#mapwrap'), { cameras: S.meta.cameras, alerts: filtered(), selectedId: S.sel, camFilter: S.f.cam,
    onAlert: (id) => select(id, 'map'), onCam: (id) => { S.f.cam = S.f.cam === id ? '' : id; renderAll(); } });
}
function renderFilm() {
  const list = filtered().filter((a) => a.snapshot).slice(0, 80);
  $('#film').innerHTML = list.map((a) => `<button class="th ${a.id === S.sel ? 'sel' : ''} ${a.status === 'open' ? 'open' : ''}" data-id="${esc(a.id)}" title="${esc(titleOf(a))} · ${esc(t('zoomTip'))}">${snapImg(a, '', 'loading="lazy"')}<span class="lv lv-${esc(a.level)}"></span><span class="zoomhint">🔍</span><span class="cap">${fmtT(a.time).slice(0, 5)} ${esc(a.camera)}</span></button>`).join('');
  // A thumbnail selects the alert (list + map + detail follow) and opens it full size.
  $('#film').querySelectorAll('.th').forEach((b) => b.onclick = () => { select(b.dataset.id, 'film'); if (!Tour.active()) openLightbox(snapList(S.alerts.get(b.dataset.id)), b.dataset.id); });
}
function renderBadges() { const n = [...S.alerts.values()].filter((a) => a.status === 'open').length; $('#tabBadge').textContent = n || ''; }

const ACT = ['confirm', 'false_alarm', 'handled'];
function renderDetail() {
  const a = S.alerts.get(S.sel);
  if (!a) { $('#detail').innerHTML = `<div class="empty">${t('pick')}</div>`; $('#detailHint').textContent = ''; return; }
  $('#detailHint').textContent = a.id;
  const related = [...S.alerts.values()].filter((x) => x.camera === a.camera && x.id !== a.id && x.snapshot).sort((x, y) => Date.parse(y.time) - Date.parse(x.time)).slice(0, 8);
  const hist = [...a.history].reverse();
  $('#detail').innerHTML = `
    ${a.snapshot ? `<button class="snap zoomable" id="bigSnap" type="button" title="${esc(t('zoomTip'))}"><img data-snap="1" src="${esc(a.snapshot)}" alt="snapshot"><span class="lvbadge lvt lv-${esc(a.level)}">${esc(lvName(a.level))}</span><span class="aigc">${a.sim || a.demo ? t('aigc') : t('uploaded')}</span><span class="zoomhint">${t('zoom')}</span></button>`
      : `<div class="snap" id="bigSnap">${noSnapHtml()}<span class="lvbadge lvt lv-${esc(a.level)}">${esc(lvName(a.level))}</span></div>`}
    <p class="dtitle">${esc(titleOf(a))}</p>
    <dl class="kv">
      <dt>${t('d_status')}</dt><dd><span class="st st-${a.status}" id="detailStatus">${stName(a.status)}</span></dd>
      <dt>${t('d_src')}</dt><dd>#${esc(a.source)} ${esc(typeName(a.source))} · ${esc(a.type)}</dd>
      <dt>${t('d_cam')}</dt><dd>${esc(camName(a.camera))}</dd>
      <dt>${t('d_level')}</dt><dd>${esc(lvName(a.level))}</dd>
      <dt>${t('d_time')}</dt><dd>${fmtFull(a.time)}</dd>
      <dt>${t('d_recv')}</dt><dd>${fmtFull(a.receivedAt)}</dd>
      <dt>${t('d_conf')}</dt><dd><span class="num-tip" id="detailConf"${tipAttr(`${t('d_conf')} = ${a.confidence == null ? '—' : Math.round(a.confidence * 100) + '%'}`, a.confidence == null ? (LANG === 'zh' ? `子系统 #${a.source} 没有送置信度。` : `Sub-system #${a.source} sent no confidence.`) : (LANG === 'zh' ? `子系统 #${a.source} 自己算出的把握程度 ${a.confidence}（0–1），看板只按百分比显示，不改动、不据此自动处置。` : `Sub-system #${a.source}'s own certainty, ${a.confidence} on a 0–1 scale, shown as a percentage. The board does not change it or act on it automatically.`), LANG === 'zh' ? `子系统 #${a.source} 推送的 confidence 字段` : `the confidence field pushed by sub-system #${a.source}`)}>${a.confidence == null ? '—' : Math.round(a.confidence * 100) + '%'}</span></dd>
      <dt>${t('d_count')}</dt><dd><span class="num-tip"${tipAttr(`${t('d_count')} = ${a.count == null ? '—' : a.count}`, a.count == null ? (LANG === 'zh' ? '这类提示不计人数（只有大客流、异常聚集等会送人数）。' : 'This kind of alert carries no headcount (only crowd / gathering alerts do).') : (LANG === 'zh' ? `子系统 #${a.source} 在画面中数出的人数 ${a.count}，看板原样显示。` : `Headcount ${a.count} counted in the frame by sub-system #${a.source}, shown as sent.`), LANG === 'zh' ? `子系统 #${a.source} 推送的 count 字段` : `the count field pushed by sub-system #${a.source}`)}>${a.count == null ? '—' : esc(a.count)}</span></dd>
    </dl>
    <div class="note-ai">${t('aiNote')}</div>
    <div class="review" id="reviewBtns">${ACT.map((x) => `<button class="rb ${x}" data-act="${x}" id="btn-${x}" ${S.meta.status && a.status === ({ confirm: 'confirmed', false_alarm: 'false_alarm', handled: 'handled' })[x] ? 'disabled' : ''}>${t('a_' + x)}</button>`).join('')}<button class="rb note" data-act="note" id="btn-note">${t('a_note')}</button></div>
    <h3 class="sec">${t('history')}</h3>
    <ol class="timeline" id="timeline">${hist.map((e) => `<li class="a-${esc(e.action)}"><div class="h"><span>${fmtFull(e.at)}</span><span class="who">${esc(e.officer)}</span><span>${esc(t('a_' + e.action) || e.action)}</span>${e.to && e.action !== 'received' ? `<span class="st st-${esc(e.to)}">${esc(stName(e.from))} → ${esc(stName(e.to))}</span>` : ''}${e.sim ? `<span class="tag">${t('sim')}</span>` : ''}</div>${e.note ? `<div>${esc(e.note)}</div>` : ''}<div class="hash">#${e.seq} · ${esc(e.hash.slice(0, 16))}</div></li>`).join('')}</ol>
    ${related.length ? `<h3 class="sec">${t('related')}</h3><div class="related">${related.map((x) => `<button data-id="${esc(x.id)}" type="button" title="${esc(titleOf(x))} · ${esc(t('zoomTip'))}"><img data-snap="1" loading="lazy" src="${esc(x.snapshot)}" alt=""><span class="zoomhint">🔍</span><span class="cap">${fmtT(x.time, true)}</span></button>`).join('')}</div>` : ''}`;
  $('#reviewBtns').querySelectorAll('.rb').forEach((b) => b.onclick = () => openReview(b.dataset.act));
  const sameCam = [...(a.snapshot ? [a] : []), ...related];
  $('#detail').querySelectorAll('.related button').forEach((b) => b.onclick = () => openLightbox(sameCam, b.dataset.id, 'related'));
  const big = $('#bigSnap.zoomable'); if (big) big.onclick = () => openLightbox(snapList(a), a.id);
}

function select(id, from) {
  if (!S.alerts.has(id)) return;
  S.sel = id;
  const a = S.alerts.get(id);
  if (!filtered().some((x) => x.id === id)) { S.f = { ...S.f, status: 'all', type: '', level: '', cam: '', range: inRange(a) ? S.f.range : '48h' }; }
  renderList(); renderMap(); renderFilm(); renderDetail(); renderFilters();
  // Bring the linked item into view in each panel.
  const li = document.getElementById(`item-${id}`); if (li && from !== 'list') li.scrollIntoView({ block: 'nearest' });
  const th = $(`#film .th[data-id="${CSS.escape(id)}"]`); if (th && from !== 'film') th.scrollIntoView({ inline: 'center', block: 'nearest' });
  $('#detail').scrollTop = 0;
  if (isPhone() && from !== 'tour') setTab('detailPanel');
  if (from === 'list' || from === 'map' || from === 'film') Tour.advanceIf(0);
  try { history.replaceState(null, '', `#${id}`); } catch {}
}

// ---------- lightbox: full-size snapshot viewer ----------
const LB = { list: [], i: 0, ctx: '', ret: null };
const lbOpen = () => !$('#lightbox').classList.contains('hidden');
function snapList(a) { const l = filtered().filter((x) => x.snapshot); if (a && !l.some((x) => x.id === a.id)) l.unshift(a); return l; }
function openLightbox(list, id, ctx = '') {
  if (!list.length) return;
  LB.list = list; LB.i = Math.max(0, list.findIndex((x) => x.id === id)); LB.ctx = ctx; LB.ret = document.activeElement;
  $('#lightbox').classList.remove('hidden'); document.body.classList.add('lb-open');
  renderLightbox(); $('#lbClose').focus();
}
function closeLightbox() {
  if (!lbOpen()) return;
  $('#lightbox').classList.add('hidden'); document.body.classList.remove('lb-open');
  if (LB.ret && LB.ret.isConnected) LB.ret.focus({ preventScroll: true });
}
// Scale the photo up or down to fill the free screen area while keeping its shape (snapshots are often small).
function fitLb() {
  const im = $('#lbImg'); if (!im || !im.naturalWidth || !lbOpen()) return;
  const phone = isPhone(); const availW = innerWidth - (phone ? 16 : 160), availH = innerHeight - (phone ? 250 : 200);
  const k = Math.min(availW / im.naturalWidth, availH / im.naturalHeight);
  im.style.width = `${Math.round(im.naturalWidth * k)}px`; im.style.height = `${Math.round(im.naturalHeight * k)}px`;
}
function lbGo(d) { const n = LB.i + d; if (n < 0 || n >= LB.list.length) return; LB.i = n; renderLightbox(); }
function renderLightbox() {
  const a = S.alerts.get(LB.list[LB.i].id) || LB.list[LB.i];
  $('#lbMedia').innerHTML = a.snapshot ? `<img class="lb-img" id="lbImg" data-snap="1" src="${esc(a.snapshot)}" alt="${esc(titleOf(a))}">` : noSnapHtml('lb-img');
  $('#lbCap').innerHTML = `<span class="lb-title" id="lbTitle">${esc(titleOf(a))}</span><span class="lvt lv-${esc(a.level)}">${esc(lvName(a.level))}</span><span class="st st-${esc(a.status)}">${stName(a.status)}</span>
    <span>${esc(camName(a.camera))}</span><span class="muted">${fmtFull(a.time)}</span><span class="muted">${esc(a.id)}</span><span class="muted">${a.sim || a.demo ? t('aigc') : t('uploaded')}</span>
    ${a.id !== S.sel ? `<button class="btn primary" id="lbOpen" type="button">${t('lbOpen')}</button>` : ''}<span class="lb-n" id="lbN">${LB.ctx === 'related' ? t('lbSameCam') + ' · ' : ''}${LB.i + 1} / ${LB.list.length}</span>`;
  const im = $('#lbImg'); if (im) { if (im.complete) fitLb(); im.addEventListener('load', fitLb); }
  $('#lbPrev').disabled = LB.i === 0; $('#lbNext').disabled = LB.i === LB.list.length - 1;
  $('#lbPrev').title = t('lbPrev'); $('#lbNext').title = t('lbNext');
  const ob = $('#lbOpen'); if (ob) ob.onclick = () => { closeLightbox(); select(a.id, 'lightbox'); };
}
function initLightbox() {
  const box = $('#lightbox');
  $('#lbClose').onclick = closeLightbox; $('#lbPrev').onclick = () => lbGo(-1); $('#lbNext').onclick = () => lbGo(1);
  // Click on the dark backdrop (anywhere that is not the photo, caption or a button) closes.
  box.addEventListener('click', (e) => { if (e.target === box || e.target.id === 'lbFig' || e.target.id === 'lbMedia') closeLightbox(); });
  document.addEventListener('keydown', (e) => {
    if (!lbOpen()) return;
    if (e.key === 'Escape') { e.preventDefault(); closeLightbox(); } else if (e.key === 'ArrowLeft') lbGo(-1); else if (e.key === 'ArrowRight') lbGo(1);
  });
  // Swipe left / right on a phone.
  let sx = null, sy = 0;
  box.addEventListener('touchstart', (e) => { if (e.touches.length === 1) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
  box.addEventListener('touchend', (e) => { if (sx === null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) lbGo(dx < 0 ? 1 : -1); }, { passive: true });
}

// ---------- review ----------
let pending = null;
function openReview(action) {
  if (!S.officer) { toast(t('needOfficer')); openLogin(); return; }
  const a = S.alerts.get(S.sel); if (!a) return;
  pending = action;
  $('#reviewTitle').textContent = t('r_' + action);
  $('#reviewWhat').textContent = `${a.id} · ${titleOf(a)}` + (a.status !== 'open' && action !== 'note' ? ` — ${t('r_change', { s: stName(a.status) })}` : '');
  $('#reviewNoteLbl').textContent = action === 'confirm' && a.status === 'open' ? t('r_noteOpt') : t('r_noteLbl');
  $('#reviewNote').value = '';
  $('#reviewQuick').innerHTML = t('q_' + action).map((q) => `<button class="chip" type="button">${esc(q)}</button>`).join('');
  $('#reviewQuick').querySelectorAll('.chip').forEach((b) => b.onclick = () => { $('#reviewNote').value = b.textContent; });
  $('#reviewMeta').textContent = t('r_meta', { o: S.officer });
  $('#reviewErr').textContent = '';
  $('#reviewDlg').showModal();
  if (Tour.active()) Tour.end();
}
async function submitReview() {
  const a = S.alerts.get(S.sel);
  try {
    const r = await api(`/api/alerts/${encodeURIComponent(a.id)}/review`, { method: 'POST', body: JSON.stringify({ action: pending, note: $('#reviewNote').value }) });
    S.alerts.set(r.alert.id, r.alert);
    $('#reviewDlg').close();
    renderAll();
  } catch (e) { $('#reviewErr').textContent = e.message; }
}

// ---------- officer ----------
function openLogin() {
  $('#officerChoices').innerHTML = S.meta.officers.map((o) => `<button class="chip ${o === S.officer ? 'on' : ''}" type="button">${esc(o)}</button>`).join('');
  $('#officerChoices').querySelectorAll('.chip').forEach((b) => b.onclick = () => { $('#officerChoices').querySelectorAll('.chip').forEach((x) => x.classList.remove('on')); b.classList.add('on'); $('#officerInput').value = b.textContent; });
  $('#officerInput').value = S.officer; $('#loginErr').textContent = '';
  $('#logoutBtn').classList.toggle('hidden', !S.officer);
  $('#loginDlg').showModal();
}
async function login() {
  const name = $('#officerInput').value.trim();
  if (!name) { $('#loginErr').textContent = t('loginErr'); return; }
  await api('/api/session', { method: 'POST', body: JSON.stringify({ officer: name, action: 'login' }) });
  S.officer = name; try { localStorage.setItem('b10-officer', name); } catch {}
  $('#officerName').textContent = name; $('#loginDlg').close();
  maybeTour();
}
async function logout() {
  if (S.officer) await api('/api/session', { method: 'POST', body: JSON.stringify({ officer: S.officer, action: 'logout' }) });
  S.officer = ''; try { localStorage.removeItem('b10-officer'); } catch {}
  $('#officerName').textContent = '—'; $('#loginDlg').close(); toast(t('logoutDone'));
}

// ---------- audit ledger ----------
let auditEvents = [];
async function openAudit() {
  const r = await api('/api/audit?limit=1000'); auditEvents = r.events;
  const officers = [...new Set(auditEvents.map((e) => e.officer))];
  $('#auditOfficer').innerHTML = `<option value="">${t('allOfficers')}</option>` + officers.map((o) => `<option>${esc(o)}</option>`).join('');
  $('#auditAction').innerHTML = `<option value="">${t('allActions')}</option>` + ['received', 'confirm', 'false_alarm', 'handled', 'note', 'login', 'logout'].map((a) => `<option value="${a}">${esc(t('a_' + a) === 'a_' + a ? a : t('a_' + a))}</option>`).join('');
  $('#verifyOut').textContent = '';
  renderAudit(); $('#auditDlg').showModal();
}
function renderAudit() {
  const o = $('#auditOfficer').value, ac = $('#auditAction').value;
  const rows = auditEvents.filter((e) => (!o || e.officer === o) && (!ac || e.action === ac)).slice(0, 400);
  $('#auditTable').innerHTML = `<thead><tr><th>${t('th_seq')}</th><th>${t('th_time')}</th><th>${t('th_officer')}</th><th>${t('th_alert')}</th><th>${t('th_action')}</th><th>${t('th_change')}</th><th>${t('th_note')}</th><th>${t('th_hash')}</th></tr></thead><tbody>` +
    rows.map((e) => `<tr><td>${e.seq}</td><td>${fmtFull(e.at)}</td><td>${esc(e.officer)}</td><td>${e.alertId ? `<a href="#${esc(e.alertId)}" data-id="${esc(e.alertId)}">${esc(e.alertId)}</a>` : '—'}</td><td>${esc(t('a_' + e.action) === 'a_' + e.action ? e.action : t('a_' + e.action))}</td><td>${e.to && e.action !== 'received' ? `${esc(stName(e.from))} → ${esc(stName(e.to))}` : '—'}</td><td>${esc(e.note)}</td><td class="mono">${esc(e.hash.slice(0, 12))}</td></tr>`).join('') + '</tbody>';
  $('#auditTable').querySelectorAll('a[data-id]').forEach((l) => l.onclick = (ev) => { ev.preventDefault(); $('#auditDlg').close(); select(l.dataset.id, 'audit'); });
}
async function verify() {
  const r = await api('/api/audit/verify');
  $('#verifyOut').innerHTML = r.ok ? `<span class="verify-ok">${esc(t('verifyOk', { n: r.count, h: r.lastHash.slice(0, 16) }))}</span>` : `<span class="verify-bad">${esc(t('verifyBad', { n: r.brokenAt }))}</span>`;
}

// ---------- live ----------
function connectLive() {
  let es;
  const open = () => {
    es = new EventSource('/api/stream');
    es.addEventListener('hello', () => $('#live').classList.add('on'));
    es.addEventListener('alert', (ev) => { const a = JSON.parse(ev.data); const isNew = !S.alerts.has(a.id); S.alerts.set(a.id, a); renderAll(); if (isNew) onNewAlert(a); });
    es.addEventListener('review', (ev) => { const { alert, event } = JSON.parse(ev.data); S.alerts.set(alert.id, alert); renderAll(); if (event.officer !== S.officer) toast(t('toastReview', { o: event.officer, id: alert.id, s: stName(alert.status) })); });
    es.onerror = () => { $('#live').classList.remove('on'); };
  };
  open();
  // Safety net for networks that buffer SSE: refresh every 20 s.
  setInterval(async () => { try { const { alerts } = await api('/api/alerts'); let added = []; for (const a of alerts) { if (!S.alerts.has(a.id)) added.push(a); S.alerts.set(a.id, a); } renderAll(); added.forEach(onNewAlert); } catch {} }, 20000);
}
function onNewAlert(a) {
  const el = document.getElementById(`item-${a.id}`); if (el) el.classList.add('flash');
  toast(`${t('newAlert')} · ${lvName(a.level)} · ${titleOf(a)}`, () => select(a.id, 'toast'), a.level);
  if (a.level === 'red' || a.level === 'orange') beep();
}
function beep() { try { const c = new AudioContext(); const o = c.createOscillator(); const g = c.createGain(); o.frequency.value = 880; g.gain.value = 0.05; o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.18); } catch {} }
function toast(msg, onclick, level) {
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg;
  if (level) d.style.borderLeftColor = LV_COLOR[level];
  d.onclick = () => { onclick && onclick(); d.remove(); };
  $('#toasts').prepend(d); setTimeout(() => d.remove(), 7000);
}

// ---------- demo alert (goes through the same POST /api/alerts as the real sub-systems) ----------
const DEMO = {
  '01': ['yellow', 'C04', '黎黄陂路·鄱阳街口人数 260 人，密度达黄级', 260], '02': ['orange', 'C02', '电动车驶入步行区', null], '03': ['red', 'C03', '疑似有人倒地超过 10 秒', null],
  '04': ['orange', 'C06', '疑似激烈肢体冲突（附前后各 5 张）', null], '05': ['yellow', 'C05', '人数 3 分钟内突增至 38 人', 38], '06': ['red', 'C09', '疑似长刀类物品露出（置信度 0.81）', null],
  '07': ['info', 'C07', '轨迹溯源：黄衣儿童在本点位出现', null], '08': ['blue', 'C03', '携带超大件不明包裹', null], '09': ['info', 'C04', '一句话查图命中：穿红外套、背黑色双肩包', null],
};
async function demoAlert() {
  const src = Object.keys(DEMO)[Math.floor(Math.random() * 9)];
  const [level, camera, title, count] = DEMO[src];
  const cam = S.meta.cameras.find((c) => c.id === camera);
  const blob = await (await fetch(`/snaps/${src}-${Math.random() < 0.5 ? 'a' : 'b'}.jpg`)).blob();
  const snapshot = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
  const body = { source: src, type: title.split(/[（(：:]/)[0].slice(0, 16), level, camera, time: new Date().toISOString(), location: { x: +(cam.x + (Math.random() - 0.5) * 0.05).toFixed(3), y: +(cam.y + (Math.random() - 0.5) * 0.05).toFixed(3) }, title, snapshot, confidence: +(0.7 + Math.random() * 0.25).toFixed(2), count, demo: true };
  const r = await api('/api/alerts', { method: 'POST', body: JSON.stringify(body) });
  toast(t('demoSent', { src }));
  S.f.status = 'all'; S.f.range = 'day';
  setTimeout(() => { if (S.alerts.has(r.id)) select(r.id, 'demo'); }, 400);
  return r.id;
}

// ---------- tabs (phone) ----------
function setTab(id) {
  if (id === 'report') { location.href = '/report.html'; return; }
  S.tab = id;
  document.querySelectorAll('main.grid > .panel').forEach((p) => p.classList.toggle('show', p.id === id));
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === id));
  if (id === 'mapPanel') renderMap();
}

// ---------- tour ----------
function tourSteps() {
  const firstOpen = () => filtered().find((a) => a.status === 'open') || filtered()[0];
  return [
    { el: () => { const a = firstOpen(); return a ? document.getElementById(`item-${a.id}`) : $('#list'); }, before: () => { S.f = { status: 'all', type: '', level: '', cam: '', range: 'day' }; renderAll(); if (isPhone()) setTab('listPanel'); } },
    { el: () => $('#mapwrap'), before: () => { if (!S.sel) { const a = firstOpen(); if (a) select(a.id, 'tour'); } if (isPhone()) setTab('mapPanel'); } },
    { el: () => (isPhone() ? $('#bigSnap') : $('#film')), before: () => { if (isPhone()) setTab('detailPanel'); } },
    { el: () => $('#reviewBtns'), before: () => { if (isPhone()) setTab('detailPanel'); } },
    { el: () => $('#timeline'), before: () => { if (isPhone()) setTab('detailPanel'); } },
    { el: () => (isPhone() ? $('#menuBtn') : $('#demoBtn')), before: () => { if (isPhone()) { setTab('mapPanel'); } } },
  ];
}
function maybeTour() { let done = false; try { done = localStorage.getItem('b10-tour-done') === '1'; } catch {} if (!done && !location.search) Tour.start(tourSteps()); }

// ---------- boot ----------
async function boot() {
  applyI18n(); $('#langBtn').textContent = LANG === 'zh' ? 'EN' : '中文';
  await load();
  $('#officerName').textContent = S.officer || '—';
  const hashId = decodeURIComponent(location.hash.slice(1));
  const q = new URLSearchParams(location.search); // drill-down from the duty report
  if (q.get('type')) S.f.type = q.get('type'); if (q.get('cam')) S.f.cam = q.get('cam'); if (q.get('level')) S.f.level = q.get('level'); if (q.get('status')) S.f.status = q.get('status');
  renderAll();
  if (hashId && S.alerts.has(hashId)) select(hashId, 'hash'); else if (!isPhone()) { const a = filtered().find((x) => x.status === 'open'); if (a) { S.sel = a.id; renderAll(); } }
  connectLive();
  initLightbox();
  let rz; window.addEventListener('resize', () => { fitLb(); clearTimeout(rz); rz = setTimeout(renderMap, 150); });
  $('#demoBtn').onclick = () => demoAlert().catch((e) => toast(e.message));
  $('#auditBtn').onclick = () => openAudit();
  $('#auditClose').onclick = () => $('#auditDlg').close();
  $('#verifyBtn').onclick = () => verify();
  $('#auditOfficer').onchange = renderAudit; $('#auditAction').onchange = renderAudit;
  $('#tourBtn').onclick = () => { $('#actions').classList.remove('open'); S.sel = null; renderAll(); Tour.start(tourSteps()); };
  $('#langBtn').onclick = () => { setLang(LANG === 'zh' ? 'en' : 'zh'); applyI18n(); $('#langBtn').textContent = LANG === 'zh' ? 'EN' : '中文'; renderAll(); if (lbOpen()) renderLightbox(); if (Tour.active()) Tour.show(); };
  $('#officerBtn').onclick = openLogin; $('#officerBtn').onkeydown = (e) => { if (e.key === 'Enter') openLogin(); };
  $('#loginOk').onclick = () => login().catch((e) => { $('#loginErr').textContent = e.message; });
  $('#logoutBtn').onclick = () => logout().catch((e) => toast(e.message));
  $('#reviewOk').onclick = submitReview; $('#reviewCancel').onclick = () => $('#reviewDlg').close();
  $('#menuBtn').onclick = () => $('#actions').classList.toggle('open');
  $('#tabs').querySelectorAll('button').forEach((b) => b.onclick = () => setTab(b.dataset.tab));
  if (isPhone()) setTab('listPanel');
  if (!S.officer) openLogin(); else maybeTour();
}
boot();
