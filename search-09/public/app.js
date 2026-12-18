// #09 一句话查抓拍图片 — page logic: search, filters, results, lightbox, export, upload, self-test.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = async (url, opts = {}) => {
  const r = await fetch(url, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `请求失败 ${r.status}`);
  return j;
};
const toast = (msg, ms = 3200) => { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, ms); };
const hhmmss = (iso) => iso.slice(11, 19);
const dateOf = (iso) => iso.slice(0, 10);
const SCORE_TIP = '相似度：Chinese-CLIP 模型给出的“描述文字”与“图中最像的那个人”的余弦相似度（结合整句和拆开的每一部分）。一般在 0.25–0.50 之间，越高越像；它只用来排序，不是概率，也不代表“确认是此人”。';

// fresh: a new sentence was submitted, so the time / camera it names fill the filters once; after that the
// filter fields are the source of truth (清除筛选 really clears).
const ZH = { red: '红', orange: '橙', yellow: '黄', green: '绿', blue: '蓝', purple: '紫', pink: '粉', brown: '棕', black: '黑', white: '白', gray: '灰' };
const PART = { upper: '上衣', lower: '裤子' };
const S = { possible: [], fresh: false, meta: null, cams: new Set(), last: null, results: [], sel: new Set(), lb: -1, lbList: [] };
window.APP = S;

// ---------- tabs ----------
function tab(name) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === name));
  document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('on', p.id === `pane${name[0].toUpperCase()}${name.slice(1)}`));
  if (name === 'library') loadUploads();
}
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => tab(t.dataset.tab)));

// ---------- meta, examples, camera chips ----------
async function loadMeta() {
  S.meta = await api('/api/meta');
  $('#examples').innerHTML = S.meta.examples.map((q) => `<button type="button" class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('');
  const lc = $('#libCount'); if (lc) lc.textContent = S.meta.counts.builtin + S.meta.counts.uploads; // gone once a search replaced the welcome text
  renderCams();
  const dates = S.meta.dates;
  $('#fDate').hidden = dates.length < 2;
  $('#fSourceWrap').hidden = !S.meta.counts.uploads;
  $('#fDate').innerHTML = `<option value="">全部日期</option>${dates.map((d) => `<option>${d}</option>`).join('')}`;
  $('#upCam').innerHTML = S.meta.cameras.map((c) => `<option value="${c.id}">${c.id} ${esc(c.name)}</option>`).join('');
  $('#builtinInfo').textContent = `${S.meta.counts.builtin} 张模拟抓拍（AI 生成，非真实监控），${S.meta.cameras.filter((c) => c.builtin).length} 个摄像头，${S.meta.dates[0]} 全天；内置图库已预先建好索引。`;
  $('#camTable').innerHTML = `<tr><th>编号</th><th>位置</th><th>图片数</th></tr>${S.meta.cameras.map((c) => `<tr><td>${c.id}</td><td>${esc(c.name)}</td><td>${c.count ?? ''}</td></tr>`).join('')}`;
}
function renderCams() {
  $('#fCams').innerHTML = `<button type="button" class="cam ${S.cams.size ? '' : 'on'}" data-cam="">全部</button>` +
    S.meta.cameras.map((c) => `<button type="button" class="cam ${S.cams.has(c.id) ? 'on' : ''}" data-cam="${c.id}">${c.id} ${esc(c.name)}</button>`).join('');
}
$('#examples').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (b) { $('#q').value = b.dataset.q; clearFilters(false); S.fresh = true; run(); } });
$('#fCams').addEventListener('click', (e) => {
  const b = e.target.closest('.cam'); if (!b) return;
  if (!b.dataset.cam) S.cams.clear(); else if (S.cams.has(b.dataset.cam)) S.cams.delete(b.dataset.cam); else S.cams.add(b.dataset.cam);
  renderCams(); if (S.last) run();
});
['#fFrom', '#fTo', '#fDate', '#fSource'].forEach((s) => $(s).addEventListener('change', () => { if (S.last) run(); }));
function clearFilters(rerun = true) { $('#fFrom').value = ''; $('#fTo').value = ''; $('#fDate').value = ''; $('#fSource').value = ''; S.cams.clear(); renderCams(); if (rerun && S.last) run(); }
$('#btnClear').addEventListener('click', () => clearFilters());

// ---------- search ----------
$('#searchForm').addEventListener('submit', (e) => { e.preventDefault(); clearFilters(false); S.fresh = true; run(); });
async function run(extra = {}) {
  const q = $('#q').value.trim();
  if (!q) { $('#q').focus(); toast('请先输入一句描述'); return null; }
  $('#results').classList.add('loading');
  const body = { q, from: $('#fFrom').value || null, to: $('#fTo').value || null, date: $('#fDate').value || null, source: $('#fSource').value || null, cameras: [...S.cams], useParsed: S.fresh, ...extra };
  S.fresh = false;
  const t0 = performance.now();
  try {
    const r = await api('/api/search', { method: 'POST', body: JSON.stringify(body) });
    r.roundTripMs = Math.round(performance.now() - t0);
    S.last = r; S.results = r.results; S.possible = r.possible; S.sel.clear();
    // Show the time / camera understood from the sentence in the filter controls, so the officer can change them.
    if (!body.from && r.filters.from) $('#fFrom').value = r.filters.from;
    if (!body.to && r.filters.to) $('#fTo').value = r.filters.to;
    if (!body.cameras.length && r.filters.cameras.length) { r.filters.cameras.forEach((c) => S.cams.add(c)); renderCams(); }
    render(r);
    return r;
  } catch (err) { toast(err.message); return null; } finally { $('#results').classList.remove('loading'); }
}
function render(r) {
  $('#emptyState').hidden = r.results.length > 0;
  if (!r.results.length) $('#emptyState').innerHTML = r.possible.length ? '<p>没有完全符合描述的人。</p><p class="muted">下方“可能相关”里有相近的图片，请逐张人工核对；也可以放宽时间段或摄像头。</p>' : '<p>当前筛选条件下没有图片。</p><p class="muted">试试放宽时间段或摄像头。</p>';
  const u = r.parsed.understood;
  $('#understood').hidden = false;
  $('#understood').innerHTML = `按外观检索：<b>“${esc(r.parsed.text)}”</b>${u.length ? ` · 从句子中识别出：${u.map(esc).join('，')}（已填入上方筛选，可修改）` : ''}`;
  $('#statusbar').hidden = false;
  $('#legend').hidden = !r.results.some((x) => x.box);
  const secs = (r.roundTripMs / 1000).toFixed(2);
  const colorNote = r.results[0]?.colors?.length ? `，已核对${r.results[0].colors.map((c) => `${PART[c.part]}颜色（${ZH[c.color]}）`).join('、')}` : '';
  $('#stat').innerHTML = `${r.results.length < 24 ? '只' : ''}找到 <span class="num" data-tip="与描述最接近、且${colorNote ? '衣服颜色核对通过' : '相似度接近最佳结果'}的图片才算“符合”，不凑数；其余放在下方“可能相关”。" tabindex="0">${r.results.length}</span> 张符合的图片${colorNote}，共 <span class="num" data-tip="符合时间段 / 摄像头筛选的图片都参与了排序，这是参与排序的图片总数。" tabindex="0">${r.candidates}</span> 张候选 · 查询用时 <span class="num" id="qTime" data-tip="从点“查询”到结果返回的总时间（浏览器实测 ${secs} 秒，其中服务器计算 ${(r.ms / 1000).toFixed(2)} 秒）。验收要求一次查询 ≤30 秒。图片已在入库时建好索引，查询时只需把这句话编码一次再与所有人员向量比对。" tabindex="0">${secs} 秒</span>`;
  $('#results').innerHTML = r.results.map((x, i) => card(x, i, 'results')).join('');
  $('#possible').hidden = !r.possible.length;
  $('#possibleCount').textContent = ` (${r.possible.length})`;
  $('#possibleGrid').innerHTML = r.possible.map((x, i) => card(x, i, 'possible')).join('');
  updateSel();
}
function boxStyle(x) {
  if (!x.box) return '';
  const [bx, by, bw, bh] = x.box;
  return `left:${(bx / x.w) * 100}%;top:${(by / x.h) * 100}%;width:${(bw / x.w) * 100}%;height:${(bh / x.h) * 100}%`;
}
// Colour check of the matched person, worded so an unsure measurement never reads as a confident colour.
function colorTag(x, main) {
  if (!x.colors?.length) return '';
  const c = x.colors.map((t) => `${PART[t.part]}${ZH[t.color]}`).join('、');
  if (main) return `<span class="ctag ok" data-tip="颜色核对：模型判断这个人的${c}，并在白平衡校正后测量了躯干 / 腿部区域的颜色，没有发现明显不符。仍需人工复核。" tabindex="0">颜色核对：${c} ✓</span>`;
  const seen = x.colors.filter((t) => t.seen && t.seen !== t.color).map((t) => `${PART[t.part]}更像${ZH[t.seen]}色`);
  return seen.length ? `<span class="ctag no">颜色不符：${seen.join('、')}</span>` : '<span class="ctag unk">颜色无法确认</span>';
}
function card(x, i, list) {
  const pct = Math.max(4, Math.min(100, ((x.score - 0.2) / 0.3) * 100));
  const main = list === 'results', label = main ? `#${x.rank}` : `可能 ${x.rank}`;
  return `<article class="res ${main && x.rank <= 5 ? 'top5' : ''}" data-i="${i}">
    <button type="button" class="thumb" data-open="${i}" data-list="${list}" aria-label="查看大图 ${label}"><img src="${x.url}" alt="${esc(x.cameraName)} ${hhmmss(x.time)}" loading="lazy"><span class="rank">${label}</span>${x.box ? `<span class="box ${x.box[1] < x.h * 0.12 ? 'low' : ''}" style="${boxStyle(x)}"><em>匹配区域 ${label}</em></span>` : ''}</button>
    <div class="meta">
      <div class="l1"><span class="when">${hhmmss(x.time)}</span><span class="cam-n">${x.camera} ${esc(x.cameraName)}${x.source === 'upload' ? ' · 上传' : ''}</span></div>
      ${colorTag(x, main)}
      <div class="score"><span>相似度</span><span class="bar"><i style="width:${pct}%"></i></span><span data-tip="${esc(SCORE_TIP)}" tabindex="0">${x.score.toFixed(3)}</span></div>
      <label class="pick"><input type="checkbox" data-pick="${x.id}" ${S.sel.has(x.id) ? 'checked' : ''}> 选中导出</label>
    </div></article>`;
}
for (const grid of ['#results', '#possibleGrid']) {
  $(grid).addEventListener('click', (e) => { const o = e.target.closest('[data-open]'); if (o) openLb(o.dataset.list === 'possible' ? S.possible : S.results, +o.dataset.open); });
  $(grid).addEventListener('change', (e) => { const c = e.target.closest('[data-pick]'); if (!c) return; c.checked ? S.sel.add(c.dataset.pick) : S.sel.delete(c.dataset.pick); updateSel(); });
}
function updateSel() { $('#selCount').textContent = S.sel.size; $('#btnExportSel').disabled = !S.sel.size; }

// ---------- export ----------
function exportUrl(list) {
  const hits = Object.fromEntries(list.map((x) => [x.id, { b: x.box, s: x.score }]));
  return `/api/export?ids=${list.map((x) => x.id).join(',')}&q=${encodeURIComponent($('#q').value.trim())}&hits=${encodeURIComponent(JSON.stringify(hits))}`;
}
function download(url) { const a = document.createElement('a'); a.href = url; a.download = ''; document.body.appendChild(a); a.click(); a.remove(); }
function exportAll() {
  if (!S.results.length) { toast('先查询，再导出'); return null; }
  download(exportUrl(S.results));
  toast(`已开始下载 zip：${S.results.length} 张原图 + 标注图 + 结果清单.csv`);
  return S.results.length;
}
$('#btnExport').addEventListener('click', exportAll);
$('#btnExportSel').addEventListener('click', () => { const list = [...S.results, ...S.possible].filter((x) => S.sel.has(x.id)); download(exportUrl(list)); toast(`已开始下载 zip：已勾选的 ${list.length} 张`); });

// ---------- lightbox ----------
function openLb(list, i) { S.lbList = list; S.lb = i; $('#lightbox').hidden = false; showLb(); $('#lbClose').focus(); }
function closeLb() { $('#lightbox').hidden = true; S.lb = -1; }
function showLb() {
  const x = S.lbList[S.lb]; if (!x) return;
  const img = $('#lbImg');
  img.src = x.url; img.alt = `${x.cameraName} ${x.time}`;
  const b = $('#lbBox'); b.hidden = !x.box;
  if (x.box) { b.style.cssText = boxStyle(x); b.className = `lb-box ${x.box[1] < x.h * 0.08 ? 'box low' : ''}`; b.innerHTML = `<em>匹配区域${x.rank ? ` #${x.rank}` : ''}${x.score != null ? ` · 相似度 ${x.score.toFixed(3)}` : ''}</em>`; }
  const isPossible = S.lbList === S.possible;
  $('#lbRank').textContent = x.rank ? `${isPossible ? '可能相关 · ' : ''}第 ${x.rank} 名 / 共 ${S.lbList.length} 张` : `${S.lb + 1} / ${S.lbList.length}`;
  $('#lbMeta').innerHTML = `<dt>摄像头</dt><dd>${x.camera} ${esc(x.cameraName)}</dd><dt>拍摄时间</dt><dd>${dateOf(x.time)} ${hhmmss(x.time)}</dd>` +
    (x.score != null ? `<dt>相似度</dt><dd><span data-tip="${esc(SCORE_TIP)}" tabindex="0">${x.score.toFixed(3)}</span></dd>` : '') +
    `<dt>画面人数</dt><dd><span data-tip="本机 YOLOX 检测器在这张图里找到并单独建索引的人数（只看衣着外观，不做人脸）。" tabindex="0">${x.people} 人</span></dd>` + (x.colors?.length ? `<dt>颜色</dt><dd>${colorTag(x, !isPossible)}</dd>` : '') + (x.box ? '<dt>白色方框</dt><dd>匹配区域：最符合描述的人（框的颜色不代表衣服颜色）</dd>' : '');
  $('#lbDownload').href = x.url;
  $('#lbPrev').disabled = S.lb <= 0; $('#lbNext').disabled = S.lb >= S.lbList.length - 1;
  $('#alertMsg').textContent = '';
  $('#btnAlert').hidden = x.score == null;
}
$('#lbPrev').addEventListener('click', () => { if (S.lb > 0) { S.lb--; showLb(); } });
$('#lbNext').addEventListener('click', () => { if (S.lb < S.lbList.length - 1) { S.lb++; showLb(); } });
$('#lbClose').addEventListener('click', closeLb);
$('#lightbox').addEventListener('click', (e) => { if (e.target.id === 'lightbox') closeLb(); });
document.addEventListener('keydown', (e) => {
  if ($('#lightbox').hidden) return;
  if (e.key === 'Escape') closeLb(); else if (e.key === 'ArrowLeft') $('#lbPrev').click(); else if (e.key === 'ArrowRight') $('#lbNext').click();
});
$('#btnAlert').addEventListener('click', async () => {
  const x = S.lbList[S.lb];
  $('#alertMsg').textContent = '推送中…';
  try {
    const r = await api('/api/alert', { method: 'POST', body: JSON.stringify({ id: x.id, box: x.box, q: S.last?.parsed.text || $('#q').value, score: x.score }) });
    $('#alertMsg').textContent = r.ok ? '已推送到 #10 统一预警看板，等待人工复核。' : `未推送：${r.error || `看板返回 ${r.status}`}。可稍后再试。`;
  } catch (err) { $('#alertMsg').textContent = err.message; }
});

// ---------- upload ----------
const localIso = (d) => { const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
$('#upTime').value = localIso(new Date());
async function exifTime(file) {
  // EXIF stores DateTimeOriginal as "YYYY:MM:DD HH:MM:SS" near the start of the JPEG.
  const head = new TextDecoder('latin1').decode(await file.slice(0, 65536).arrayBuffer());
  const m = /(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(head);
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}` : null;
}
$('#btnNewCam').addEventListener('click', async () => {
  const name = prompt('新摄像头的位置名称（例如：江汉路口）');
  if (!name) return;
  try { const r = await api('/api/cameras', { method: 'POST', body: JSON.stringify({ name }) }); await loadMeta(); $('#upCam').value = r.camera.id; toast(`已新建 ${r.camera.id} ${r.camera.name}`); } catch (err) { toast(err.message); }
});
$('#btnUpload').addEventListener('click', async () => {
  const files = [...$('#upFiles').files];
  if (!files.length) { toast('请先选择图片'); return; }
  if (!$('#upTime').value) { toast('请填写拍摄时间'); return; }
  const base = new Date($('#upTime').value);
  $('#btnUpload').disabled = true;
  const log = $('#upLog');
  for (const [i, f] of files.entries()) {
    const li = document.createElement('li'); li.textContent = `${f.name}：识别中…`; log.prepend(li);
    try {
      const t = ($('#upUseFileTime').checked && (await exifTime(f))) || localIso(new Date(base.getTime() + i * 60000));
      const r = await fetch(`/api/upload?camera=${$('#upCam').value}&time=${encodeURIComponent(`${t}+08:00`)}&name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      li.className = 'ok'; li.textContent = `✓ ${f.name}：找到 ${j.people} 人，${t.replace('T', ' ')}，用时 ${(j.ms / 1000).toFixed(1)} 秒`;
    } catch (err) { li.className = 'bad'; li.textContent = `✗ ${f.name}：${err.message}`; }
  }
  $('#btnUpload').disabled = false; $('#upFiles').value = '';
  await loadMeta(); loadUploads();
  toast('上传完成，可以回到“查图”直接查询');
});
async function loadUploads() {
  const { uploads } = await api('/api/uploads');
  $('#upCount').textContent = uploads.length ? `${uploads.length} 张` : '';
  $('#upList').innerHTML = uploads.length ? uploads.map((u, i) => `<div class="tcell"><button type="button" class="thumb" data-up="${i}" aria-label="查看大图"><img src="${u.url}" alt="${esc(u.name)}" loading="lazy"></button><button type="button" class="btn small del" data-del="${u.id}">删除</button><div>${u.camera} · ${u.time.slice(5, 16).replace('T', ' ')} · ${u.people} 人</div></div>`).join('') : '<p class="muted">还没有上传的图片。</p>';
  S.uploads = uploads;
}
$('#upList').addEventListener('click', async (e) => {
  const d = e.target.closest('[data-del]');
  if (d) { if (!confirm('删除这张上传的图片？')) return; await fetch(`/api/uploads/${d.dataset.del}`, { method: 'DELETE' }); await loadMeta(); loadUploads(); return; }
  const o = e.target.closest('[data-up]'); if (o) openLb(S.uploads, +o.dataset.up);
});

// ---------- self-test ----------
async function selftest(n) {
  tab('selftest');
  const ids = S.meta.queries.slice(0, n).map((q) => q.id);
  $('#stRows').innerHTML = `<p class="muted">正在逐条查询 ${ids.length} 条描述…</p>`;
  const r = await api('/api/selftest', { method: 'POST', body: JSON.stringify({ ids }) });
  const pass = r.total === 10 ? r.hits >= 7 : r.rate >= 0.7;
  $('#stKpis').innerHTML = `
    <div class="kpi" id="kpiHits"><div class="v ${pass ? 'ok' : ''}">${r.hits}/${r.total} ${pass ? '✓' : ''}</div><div class="k"><span data-tip="前 5 张结果里至少有一张含有符合描述的人（按生成图片时记录的真实衣着标注判断），就算这条命中。验收线：10 条中 ≥7 条。" tabindex="0">前 5 命中条数</span></div></div>
    <div class="kpi"><div class="v">${(r.medianMs / 1000).toFixed(2)} 秒</div><div class="k"><span data-tip="${r.total} 条查询服务器计算时间的中位数（含句子解析、文本编码和全库比对）。验收线 ≤30 秒。" tabindex="0">单次查询用时（中位数）</span></div></div>
    <div class="kpi"><div class="v">${(r.maxMs / 1000).toFixed(2)} 秒</div><div class="k"><span data-tip="${r.total} 条中最慢的一条查询的服务器计算时间。" tabindex="0">最慢一次</span></div></div>`;
  const all = [];
  $('#stRows').innerHTML = r.rows.map((row) => {
    const tops = row.top.map((t) => { all.push(t); return `<button type="button" class="${t.ok ? 'ok' : 'no'}" data-st="${all.length - 1}" aria-label="${t.ok ? '符合' : '不符合'}"><img src="${t.url}" alt="" loading="lazy"></button>`; }).join('');
    const p = row.parsed;
    return `<div class="strow"><div class="mark ${row.hit ? 'ok' : 'bad'}">${row.hit ? '✓' : '✗'}</div>
      <div><div class="q">${esc(row.q)}</div><div class="why">检索“${esc(p.text)}”${p.from || p.to ? ` · 时间 ${p.from || '00:00'}–${p.to || '23:59'}` : ''}${p.camera ? ` · ${p.camera}` : ''} · 第一张正确结果排第 ${row.firstHitRank || '—'} · 图库中符合的共 ${row.relevant} 张 · ${row.ms} 毫秒</div></div>
      <div class="st5">${tops}</div></div>`;
  }).join('');
  S.stList = all;
  return r;
}
$('#btnRun10').addEventListener('click', () => selftest(10));
$('#btnRun20').addEventListener('click', () => selftest(20));
$('#stRows').addEventListener('click', (e) => { const b = e.target.closest('[data-st]'); if (b) openLb(S.stList, +b.dataset.st); });

window.APPFN = { run, tab, exportAll, selftest, clearFilters, renderCams, openLb };
loadMeta().then(() => document.dispatchEvent(new Event('app-ready')));
