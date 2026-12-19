// #07 跨摄像头轨迹溯源 — front end (no external libraries, no CDN).
const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v != null) n.setAttribute(k, v); } for (const c of kids.flat()) if (c != null) n.append(c.nodeType ? c : document.createTextNode(c)); return n; };
let lang = (() => { try { return localStorage.getItem('t07lang') || 'zh'; } catch { return 'zh'; } })();
const L = (zh, en) => (lang === 'en' ? en : zh);

const I18N = {
  title: ['跨摄像头轨迹溯源', 'Cross-camera trajectory'],
  subtitle: ['给一个人或一件物品，在 4 个摄像头的抓拍图里找出它，按时间画出去向', 'Pick a person or an object, find it in 4 cameras\' snapshots, and draw where it went in time order'],
  goHint: ['先选一个目标', 'Pick a target first'],
  tour: ['演示教程', 'Show me how'], judge: ['评审演示', 'Judge demo'],
  redline: ['只看外观（衣着颜色、背包、行李箱、电动车），不用人脸、不做身份比对、不输出身份信息 · 结果只是“提示”，须人工复核 · 全部本地离线运行', 'Appearance only (clothing colours, bags, suitcases, e-bikes) — no faces, no identity matching, no identity output · Results are hints for human review only · Runs fully offline'],
  step1: ['选目标', 'Pick a target'], tabDemo: ['示例目标', 'Examples'], tabBrowse: ['从抓拍图里点选', 'Click in a snapshot'], tabUpload: ['上传图片', 'Upload'],
  demoHint: ['每个示例是该目标第一次被拍到的画面。点一个，再点“查轨迹”。', 'Each example is the first sighting of a target. Pick one, then press “Track”.'],
  uploadHint: ['拖入或点击上传一张含目标的图片（JPG / PNG）。图片只在本机内存里处理，不保存、不上传任何云端。', 'Drop or click to upload a JPG / PNG with the target. Processed in memory on this machine only; never stored or sent to any cloud.'],
  noTarget: ['还没有选目标', 'No target yet'], strict: ['严格度', 'Strictness'], go: ['查轨迹', 'Track'],
  step3: ['轨迹', 'Trajectory'], mapHint: ['街区平面图（示意）：圆点是摄像头，数字是被拍到的先后顺序，箭头是推断的去向。', 'Street plan (schematic): dots are cameras, numbers are the order of sightings, arrows the inferred route.'],
  timeline: ['时间线', 'Timeline'], timelineHint: ['按拍摄时间排序 · 点图片放大 · 每一条都需人工复核', 'Sorted by capture time · click to enlarge · every item needs human review'],
  noResult: ['选好目标后点“查轨迹”', 'Pick a target, then press “Track”'], accTitle: ['准确率自测', 'Accuracy self-test'],
  guide: ['工作原理', 'How it works'], skip: ['跳过', 'Skip'], next: ['下一步', 'Next'], readme: ['说明文档', 'README'],
  thTip: ['严格度 z：一张抓拍图要比“图库里平均一张图”的相似度高出几个标准差，才算命中（每个摄像头只取最像的一张）。越高越严格：误报少，但可能漏掉。默认值来自自测。接近但没过线的收在“可能相关”里。', 'Strictness z: how many standard deviations above the average snapshot a match must score to count (best match per camera only). Higher = fewer false hits, may miss some. Default comes from the self-test. Near misses go to “Possibly related”.'],
};
function applyLang() {
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  document.querySelectorAll('[data-i18n]').forEach((n) => { const v = I18N[n.dataset.i18n]; if (v) n.textContent = v[lang === 'en' ? 1 : 0]; });
  $('#langBtn').textContent = lang === 'en' ? '中文' : 'EN';
  document.title = `${I18N.title[lang === 'en' ? 1 : 0]} · #07`;
}

// ---- state ----
let meta = null, target = null, last = null, cam = null;
const KIND = { person: ['行人', 'person'], suitcase: ['行李箱', 'suitcase'], backpack: ['背包', 'backpack'], handbag: ['手提包', 'handbag'], bicycle: ['自行车/电动车', 'bicycle / e-bike'], motorcycle: ['电动车/摩托', 'e-bike / motorbike'] };
const kindName = (k) => (KIND[k] || [k, k])[lang === 'en' ? 1 : 0];
const hhmm = (iso) => iso.slice(11, 16);
const camName = (id) => { const c = meta.cameras.find((x) => x.id === id); return c ? `${id} ${lang === 'en' ? ({ C01: 'Metro exit', C02: 'Pedestrian street', C03: 'Crossroads', C04: 'Bus stop' }[id] || c.name) : c.name}` : id; };
const api = async (p, opts) => { const r = await fetch(p, opts); const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status); return j; };

/** A div showing the crop `box` of image (w x h) at url, scaled to fit W x H (letterboxed around the box). */
function crop(url, box, w, h, W, H) {
  const [x, y, bw, bh] = box; const pad = 0.06;
  const cx = x + bw / 2, cy = y + bh / 2; const side = Math.max(bw / W, bh / H) * (1 + pad * 2);
  const s = 1 / side; const d = el('div', { class: 'crop' });
  d.style.backgroundImage = `url("${url}")`; d.style.backgroundSize = `${w * s}px ${h * s}px`;
  d.style.backgroundPosition = `${W / 2 - cx * s}px ${H / 2 - cy * s}px`; d.style.width = `${W}px`; d.style.height = `${H}px`;
  return d;
}

// ---- tooltips ----
const tipbox = $('#tipbox');
document.addEventListener('mouseover', (ev) => {
  const t = ev.target.closest('[data-tip], [data-tip-key]'); if (!t) return;
  tipbox.textContent = t.dataset.tip || (I18N[t.dataset.tipKey] || [''])[lang === 'en' ? 1 : 0]; tipbox.classList.remove('hidden');
  const r = t.getBoundingClientRect(); tipbox.style.left = `${Math.min(innerWidth - 316, Math.max(8, r.left))}px`; tipbox.style.top = `${r.bottom + 8}px`;
  if (r.bottom + 8 + tipbox.offsetHeight > innerHeight) tipbox.style.top = `${r.top - tipbox.offsetHeight - 8}px`;
});
document.addEventListener('mouseout', (ev) => { if (ev.target.closest('[data-tip], [data-tip-key]')) tipbox.classList.add('hidden'); });

// ---- lightbox ----
function lightbox(url, box, caption) {
  const img = new Image(); img.onload = () => {
    const c = $('#lbCanvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    if (box) { g.lineWidth = Math.max(3, img.naturalWidth / 300); g.strokeStyle = '#6366f1'; g.strokeRect(...box); g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth /= 2; g.strokeRect(box[0] - 4, box[1] - 4, box[2] + 8, box[3] + 8); }
    $('#lbCap').textContent = caption || ''; $('#lightbox').classList.remove('hidden');
  }; img.src = url;
}
$('#lightbox').onclick = () => $('#lightbox').classList.add('hidden');
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('#lightbox').classList.add('hidden'); closeSheet(); } });

// ---- step 1: pick ----
document.querySelectorAll('.tab').forEach((b) => b.onclick = () => showTab(b.dataset.tab));
function showTab(name) {
  document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x.dataset.tab === name));
  document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('hidden', p.id !== `pane-${name}`));
  if (name === 'browse' && !$('#browseGrid').children.length) loadBrowse();
}
function renderDemos() {
  const box = $('#demos'); box.innerHTML = '';
  for (const d of meta.demos) {
    const b = el('button', { class: 'demo', 'data-target': d.target, onclick: () => { document.querySelectorAll('.demo').forEach((x) => x.classList.remove('on')); b.classList.add('on'); selectImage({ id: d.image, url: d.url, w: d.w, h: d.h, regions: null }, d.region); } },
      crop(d.url, d.box, d.w, d.h, 96, 128), el('span', {}, `${d.target} · ${lang === 'en' ? kindName(d.kind === 'ebike' ? 'bicycle' : d.kind) : d.zh}`));
    if (target && target.image === d.image) b.classList.add('on');
    box.append(b);
    // size the crop to the card's real width so the target stays centred at every screen size
    const W = Math.max(60, b.clientWidth - 12), H = Math.round(W * 4 / 3);
    b.replaceChild(crop(d.url, d.box, d.w, d.h, W, H), b.querySelector('.crop'));
  }
}
async function loadBrowse() {
  const f = $('#camFilter'); f.innerHTML = '';
  const chips = [[null, L('全部', 'All')], ...meta.cameras.map((c) => [c.id, camName(c.id)])];
  for (const [id, name] of chips) f.append(el('button', { class: `chip${cam === id ? ' on' : ''}`, onclick: () => { cam = id; loadBrowse(); } }, name));
  const { images } = await api(`/api/images${cam ? `?camera=${cam}` : ''}`);
  const g = $('#browseGrid'); g.innerHTML = '';
  for (const im of images) g.append(el('button', { class: 'thumb', title: `${camName(im.camera)} ${hhmm(im.time)}`, onclick: () => selectImage(im, null) }, el('img', { src: im.url, loading: 'lazy', alt: '' }), el('small', {}, `${im.camera} ${hhmm(im.time)}`)));
}

/** Show an image in the stage with every detected region clickable; preselect `region`. */
async function selectImage(im, region) {
  if (!im.regions) { const { images } = await api(`/api/images`); im = images.find((x) => x.id === im.id); }
  const st = $('#stage'); st.innerHTML = '';
  const img = el('img', { src: im.url, alt: '' }); st.append(img);
  const place = () => {
    st.querySelectorAll('.box').forEach((b) => b.remove());
    const W = st.clientWidth, H = st.clientHeight, s = Math.min(W / im.w, H / im.h), ox = (W - im.w * s) / 2, oy = (H - im.h * s) / 2;
    im.regions.forEach((r, i) => {
      const b = el('button', { class: `box${r.kind !== 'person' ? ' obj' : ''}${target && target.image === im.id && target.region === i ? ' on' : ''}`, title: kindName(r.kind), onclick: () => { setTarget({ image: im.id, region: i, kind: r.kind, im }); place(); } });
      Object.assign(b.style, { left: `${ox + r.box[0] * s}px`, top: `${oy + r.box[1] * s}px`, width: `${r.box[2] * s}px`, height: `${r.box[3] * s}px` });
      st.append(b);
    });
  };
  img.onload = place; window.onresize = place;
  if (region != null) setTarget({ image: im.id, region, kind: im.regions[region].kind, im }); else { target = null; $('#goBtn').disabled = true; $('#chosenLabel').innerHTML = `<b>${L('点画面里的方框选目标', 'Click a box to pick the target')}</b>${L('实线框是行人，虚线框是物品（行李箱、背包、电动车）', 'Solid boxes are people, dashed boxes objects (suitcase, bag, e-bike)')}`; }
  if (img.complete) place();
}
function setTarget(t) {
  target = t; $('#goBtn').disabled = false;
  const im = t.im;
  $('#chosenLabel').innerHTML = '';
  $('#chosenLabel').append(el('b', {}, `${L('目标', 'Target')}：${kindName(t.kind)}`), t.upload ? L('来自上传图片', 'from the uploaded image') : `${camName(im.camera)} · ${hhmm(im.time)}`);
}

// upload
const fileIn = $('#file'), drop = $('#drop');
fileIn.onchange = () => fileIn.files[0] && upload(fileIn.files[0]);
drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) upload(e.dataTransfer.files[0]); };
async function upload(f) {
  drop.querySelector('span').textContent = L('正在检测图中的人和物…', 'Detecting people and objects…');
  try {
    const r = await api('/api/upload', { method: 'POST', body: f });
    const url = URL.createObjectURL(f);
    const im = { id: null, url, w: r.w, h: r.h, regions: r.regions, upload: r.upload };
    await selectImage(im, null);
    // upload targets carry the upload id
    const orig = setTarget; target = null;
    $('#stage').querySelectorAll('.box').forEach((b, i) => b.onclick = () => { orig({ upload: r.upload, region: i, kind: r.regions[i].kind, im }); $('#stage').querySelectorAll('.box').forEach((x, j) => x.classList.toggle('on', j === i)); });
    if (r.regions.length === 1) $('#stage').querySelector('.box').click();
    const fix = r.light ? L({ dark: '（画面偏暗，已自动提亮）', cast: '（路灯偏色，已自动白平衡）', 'low-contrast': '（画面发灰，已自动去雾增强）' }[r.light], { dark: ' (dark frame: brightened)', cast: ' (colour cast: white-balanced)', 'low-contrast': ' (hazy: contrast restored)' }[r.light]) : '';
    drop.querySelector('span').textContent = L(`检测到 ${r.regions.length} 个目标（${r.ms} ms）${fix}。在下方点选要追踪的那一个。`, `Found ${r.regions.length} candidates (${r.ms} ms)${fix}. Click the one to track below.`);
  } catch (e) { drop.querySelector('span').textContent = e.message; }
}

// ---- step 2: track ----
const th = $('#th');
th.oninput = () => { $('#thVal').textContent = `z ≥ ${Number(th.value).toFixed(2)}`; };
$('#goBtn').onclick = () => run();
async function run() {
  if (!target) return;
  const btn = $('#goBtn'); btn.disabled = true;
  const t0 = performance.now();
  try {
    const body = target.upload ? { upload: target.upload, region: target.region } : { image: target.image, region: target.region };
    body.threshold = Number(th.value);
    last = await api('/api/track', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    last.wall = Math.round(performance.now() - t0);
    renderResult();
    $('#mapCard').classList.remove('flash'); void $('#mapCard').offsetWidth; $('#mapCard').classList.add('flash');
  } catch (e) { alert(e.message); }
  btn.disabled = false;
}

function renderResult() {
  const r = last; if (!r) return;
  const st = $('#stats'); st.innerHTML = '';
  st.append(
    el('span', { class: 'stat good', 'data-tip': L(`检索用时：服务器比对 ${r.compared} 个区域用了 ${r.ms} ms；浏览器从点击到拿到结果共 ${r.wall} ms（含网络）。验收要求 ≤ 60 秒。`, `Retrieval time: the server compared ${r.compared} regions in ${r.ms} ms; click-to-result in the browser was ${r.wall} ms (incl. network). Requirement: ≤ 60 s.`) }, L(`检索用时 ${(r.wall / 1000).toFixed(2)} 秒`, `Search ${(r.wall / 1000).toFixed(2)} s`)),
    el('span', { class: 'stat', 'data-tip': L(`在 4 个摄像头共 ${r.images} 张抓拍图里，找到 ${r.route.filter((x) => !x.query).length} 张明显高出其他图片（z ≥ ${r.threshold.toFixed(2)}，每个摄像头取最像的一张）${r.query.upload ? '' : '，另加起点这一张'}。`, `Out of ${r.images} snapshots from 4 cameras, ${r.route.filter((x) => !x.query).length} stand out (z ≥ ${r.threshold.toFixed(2)}, best per camera)${r.query.upload ? '' : ', plus the starting image'}.`) }, L(`${r.route.length} 处出现`, `${r.route.length} sightings`)),
  );
  drawMap(r.route);
  const tl = $('#timeline'); tl.innerHTML = '';
  if (!r.route.length) tl.append(el('li', { class: 'empty' }, L('没有找到足够相似的图片。可以降低“严格度”，或看下方“可能相关”。', 'No confident match. Lower the strictness or check “Possibly related”.')));
  r.route.forEach((h, i) => {
    const tip = h.query ? L('这是你选的起点图片。', 'This is the image you picked the target from.') : L(`相似度 ${h.score.toFixed(3)}，比图库平均高 ${h.z.toFixed(1)} 个标准差。组成：整体外观 ${h.clip.toFixed(3)}（Chinese-CLIP 全身裁剪图向量余弦）、衣着颜色布局 ${h.layout.toFixed(3)}（从头到脚每一格的颜色，已做白平衡）、上/下身颜色直方图 ${h.colour.toFixed(3)}。不含人脸特征。`, `Similarity ${h.score.toFixed(3)}, ${h.z.toFixed(1)} standard deviations above the average snapshot. Parts: appearance ${h.clip.toFixed(3)} (Chinese-CLIP cosine of the whole-body crop), clothing colour layout ${h.layout.toFixed(3)} (colour of each cell head to toe, white-balanced), upper/lower colour histogram ${h.colour.toFixed(3)}. No face features.`);
    tl.append(el('li', { class: `tl${h.query ? ' q' : ''}`, onclick: () => lightbox(h.url, h.box, `${i + 1}. ${camName(h.camera)} ${h.time.slice(11, 19)} · ${L('提示，需人工复核', 'hint — needs human review')}`) },
      crop(h.url, h.box, h.w, h.h, 72, 96),
      el('div', {}, el('div', {}, el('span', { class: 'n' }, String(i + 1)), el('b', {}, h.time.slice(11, 19))), el('div', { class: 'meta' }, camName(h.camera), el('br'), h.query ? el('span', { class: 'score', 'data-tip': tip }, L('起点', 'Start')) : el('span', { class: 'score', 'data-tip': tip }, `${L('相似度', 'Similarity')} ${h.score.toFixed(2)}`)))));
  });
  const p = $('#possible'), pg = $('#possibleGrid'); pg.innerHTML = '';
  p.hidden = !r.possible.length;
  p.querySelector('summary').textContent = L(`可能相关（${r.possible.length}）— 相似度略低于门槛，未画进轨迹，请人工判断`, `Possibly related (${r.possible.length}) — just below the cut-off, not on the route; judge by eye`);
  for (const h of r.possible) pg.append(el('div', { class: 'pcell', onclick: () => lightbox(h.url, h.box, `${camName(h.camera)} ${h.time.slice(11, 19)} · ${L('可能相关', 'possibly related')} ${h.score.toFixed(2)}`) }, crop(h.url, h.box, h.w, h.h, 54, 72), el('div', {}, camName(h.camera), el('br'), h.time.slice(11, 16), el('br'), `${L('相似度', 'sim.')} ${h.score.toFixed(2)}`)));
}

// ---- street plan ----
const MAPW = 600, MAPH = 420;
function camXY(id) { const c = meta.cameras.find((x) => x.id === id); return [40 + c.location.x * (MAPW - 80) / 0.9 - 10, 30 + c.location.y * (MAPH - 60) / 0.85 - 10]; }
function drawMap(route) {
  const svg = $('#map'); const ns = 'http://www.w3.org/2000/svg';
  const S = (tag, a = {}, text) => { const n = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(a)) n.setAttribute(k, v); if (text != null) n.textContent = text; return n; };
  svg.innerHTML = '';
  const defs = S('defs'); const mk = S('marker', { id: 'arr', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }); mk.append(S('path', { d: 'M0 0 L10 5 L0 10 z', fill: '#4f46e5' })); defs.append(mk); svg.append(defs);
  // blocks and streets (schematic)
  const blocks = [[20, 20, 150, 110], [200, 20, 170, 110], [400, 20, 180, 120], [20, 165, 150, 120], [200, 165, 170, 120], [400, 175, 180, 110], [20, 320, 150, 85], [200, 320, 170, 85], [400, 315, 180, 90]];
  for (const [x, y, w, h] of blocks) svg.append(S('rect', { x, y, width: w, height: h, rx: 10, fill: '#eef0f6' }));
  const streets = [[['M0 147 H600'], L('解放大道', 'Jiefang Ave')], [['M0 302 H600'], L('中山大道', 'Zhongshan Ave')], [['M185 0 V420'], L('江汉路', 'Jianghan Rd')], [['M385 0 V420'], L('南京路', 'Nanjing Rd')]];
  for (const [[d], name] of streets) svg.append(S('path', { d, stroke: '#ffffff', 'stroke-width': 22, fill: 'none' }), S('path', { d, stroke: '#dfe2ec', 'stroke-width': 1, 'stroke-dasharray': '6 8', fill: 'none' }));
  svg.append(S('text', { x: 12, y: 143, 'font-size': 11, fill: '#9aa0b4' }, streets[0][1]), S('text', { x: 12, y: 298, 'font-size': 11, fill: '#9aa0b4' }, streets[1][1]), S('text', { x: 190, y: 412, 'font-size': 11, fill: '#9aa0b4' }, streets[2][1]), S('text', { x: 390, y: 412, 'font-size': 11, fill: '#9aa0b4' }, streets[3][1]));
  // route arrows
  const pts = route.map((h) => camXY(h.camera));
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1]; if (x1 === x2 && y1 === y2) continue;
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), off = 26 * (i % 2 ? -1 : 1);
    const cx = mx - dy / len * off, cy = my + dx / len * off, sh = 22 / len;
    const path = S('path', { d: `M${x1 + dx * sh} ${y1 + dy * sh} Q${cx} ${cy} ${x2 - dx * sh} ${y2 - dy * sh}`, stroke: '#4f46e5', 'stroke-width': 3, fill: 'none', 'marker-end': 'url(#arr)', 'stroke-linecap': 'round', opacity: 0.9 });
    const tl = S('title', {}, `${i + 1} → ${i + 2}: ${camName(route[i].camera)} ${hhmm(route[i].time)} → ${camName(route[i + 1].camera)} ${hhmm(route[i + 1].time)}`); path.append(tl);
    svg.append(path);
    const length = path.getTotalLength ? path.getTotalLength() : 200; path.style.strokeDasharray = length; path.style.strokeDashoffset = length; path.style.transition = `stroke-dashoffset .6s ease ${0.25 + i * 0.35}s`; requestAnimationFrame(() => requestAnimationFrame(() => { path.style.strokeDashoffset = 0; }));
  }
  // cameras
  for (const c of meta.cameras) {
    const [x, y] = camXY(c.id); const visits = route.map((h, i) => [h, i]).filter(([h]) => h.camera === c.id);
    const g = S('g'); g.append(S('circle', { cx: x, cy: y, r: 17, fill: visits.length ? '#4f46e5' : '#fff', stroke: visits.length ? '#4f46e5' : '#c3c7d6', 'stroke-width': 2 }));
    g.append(S('path', { d: `M${x - 7} ${y - 4} h10 l4 -3 v14 l-4 -3 h-10 z`, fill: visits.length ? '#fff' : '#9aa0b4' }));
    g.append(S('text', { x, y: y + 34, 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 600, fill: '#14161f' }, camName(c.id)));
    visits.forEach(([h, i], k) => {
      const bx = x + 16 + k * 22, by = y - 20;
      g.append(S('circle', { cx: bx, cy: by, r: 10, fill: '#fff', stroke: '#4f46e5', 'stroke-width': 2 }), S('text', { x: bx, y: by + 4, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#4f46e5' }, String(i + 1)));
      g.append(S('text', { x, y: y + 49 + k * 14, 'text-anchor': 'middle', 'font-size': 11, fill: '#5a6072' }, `${i + 1}. ${hhmm(h.time)}`));
    });
    svg.append(g);
  }
  if (!route.length) svg.append(S('text', { x: MAPW / 2, y: 64, 'text-anchor': 'middle', 'font-size': 13, fill: '#8b90a0' }, L('选目标后，这里画出它的去向', 'The route appears here after tracking')));
}

// ---- accuracy ----
function renderAcc() {
  const s = meta.selftest, pct = (v) => `${(v * 100).toFixed(0)}%`;
  const a = $('#acc'); a.innerHTML = '';
  a.append(el('div', { class: 'accGrid' },
    el('div', { class: 'kpi', 'data-tip': L(`找回率 = 找回的目标图片 / 应找回的目标图片 = ${s.found} / ${s.want}。${s.targets} 个目标 × 4 个起点 = ${s.queries} 次检索，每次应找回另外 3 个摄像头的图片。验收要求 ≥ 80%。`, `Recall = target images found / expected = ${s.found} / ${s.want}. ${s.targets} targets × 4 starting images = ${s.queries} searches, each should find the other 3 cameras\' images. Requirement ≥ 80%.`) }, el('b', {}, pct(s.recall)), el('span', {}, L('找回率（≥80% 达标）', 'Recall (≥80% required)'))),
    el('div', { class: 'kpi', 'data-tip': L(`准确率 = 命中里真正是目标的 / 全部命中 = ${s.found} / ${s.hits}。另有 8 张“撞衫”干扰图（同款衣着只换一个颜色）和 #09 的 320 张路人图一起参与比对。`, `Precision = true target images / all confident hits = ${s.found} / ${s.hits}. 8 look-alike decoys (same outfit, one colour changed) and 320 other snapshots are in the pool.`) }, el('b', {}, pct(s.precision)), el('span', {}, L('准确率（命中里有多少是对的）', 'Precision (hits that are right)'))),
    el('div', { class: 'kpi', 'data-tip': L(`轨迹顺序正确的检索次数 / 全部检索 = ${s.orderOk} / ${s.queries}：把找回的图片按拍摄时间排，摄像头先后与真实路线一致。`, `Searches whose found images, sorted by time, follow the true camera order: ${s.orderOk} / ${s.queries}.`) }, el('b', {}, `${s.orderOk}/${s.queries}`), el('span', {}, L('轨迹顺序正确', 'Route order correct'))),
    el('div', { class: 'kpi', 'data-tip': L(`服务器端单次检索（比对全部 ${meta.regions} 个区域）的最长用时。要求 ≤ 60 秒。`, `Slowest single search on the server (all ${meta.regions} regions). Requirement ≤ 60 s.`) }, el('b', {}, `${s.maxMs.toFixed(0)} ms`), el('span', {}, L('最慢一次检索', 'Slowest search')))));
  const tb = el('tbody');
  for (const r of s.rows) tb.append(el('tr', {}, el('td', {}, r.target), el('td', {}, lang === 'en' ? r.query : `${r.zh}`), el('td', {}, r.query), el('td', { class: r.found / r.want >= 0.8 ? 'ok' : 'bad' }, `${r.found}/${r.want}`), el('td', {}, String(r.wrong.length)), el('td', { class: r.order ? 'ok' : 'bad' }, r.order ? '✓' : '✗')));
  a.append(el('div', { class: 'tableWrap' }, el('table', {}, el('thead', {}, el('tr', {}, ...[L('目标', 'Target'), L('描述', 'Description'), L('起点图', 'Query image'), L('找回', 'Found'), L('误报', 'False hits'), L('顺序', 'Order')].map((x) => el('th', {}, x)))), tb)));
  if (meta.crossval) a.append(el('p', { class: 'method', 'data-tip': L('门槛和权重是在这 32 次检索上选的。为避免“自己考自己”，再做留一交叉验证：每次拿 7 个目标选参数、在第 8 个目标上打分，8 轮汇总。', 'The cut-off and weights were chosen on these 32 searches. To avoid grading our own exam: leave-one-target-out — choose parameters on 7 targets, score the 8th, sum over 8 rounds.') }, L(`留一交叉验证（更保守的估计）：找回率 ${pct(meta.crossval.recall)}，准确率 ${pct(meta.crossval.precision)}。`, `Leave-one-target-out (more conservative): recall ${pct(meta.crossval.recall)}, precision ${pct(meta.crossval.precision)}.`)));
  a.append(el('p', { class: 'method' }, L(`方法：图库 = #09 的 320 张 AI 生成抓拍图（4 个摄像头）+ 本题新生成的 40 张：8 个目标（6 人 + 拉杆箱 + 电动车相关）各按一条路线经过 4 个摄像头，外加 8 张“撞衫”干扰图。全部为 AI 生成（xAI grok-imagine-image，构建时），不含真实监控。判定：比图库平均高 z ≥ ${meta.th.z} 个标准差、且是该摄像头里最像的一张才算命中；z ≥ ${meta.th.zPossible} 的放进“可能相关”。`, `Method: pool = #09\'s 320 AI-generated snapshots (4 cameras) + 40 new ones: 8 targets each walking past all 4 cameras on its own route, plus 8 look-alike decoys. All AI-generated at build time (xAI grok-imagine-image); no real surveillance. Rule: a hit must score z ≥ ${meta.th.z} standard deviations above the average snapshot and be the best in its camera; z ≥ ${meta.th.zPossible} goes to “possibly related”.`)));
}

// ---- judge sheet ----
function openSheet() { renderSheet(); $('#sheet').classList.add('open'); $('#sheet').setAttribute('aria-hidden', 'false'); }
function closeSheet() { $('#sheet').classList.remove('open'); $('#sheet').setAttribute('aria-hidden', 'true'); }
$('#judgeBtn').onclick = openSheet; $('#sheetClose').onclick = closeSheet;
async function demoTarget(id) { showTab('demo'); const b = document.querySelector(`.demo[data-target="${id}"]`); b.click(); await new Promise((r) => setTimeout(r, 300)); th.value = meta.th.z; th.oninput(); await run(); }
function renderSheet() {
  const s = meta.selftest, b = $('#sheetBody'); b.innerHTML = '';
  const rub = (title, pts, text, proof, btn, fn) => b.append(el('div', { class: 'rub' }, el('h3', {}, title, el('em', {}, pts)), el('p', {}, text), proof && el('div', { class: 'proof' }, proof), el('button', { class: 'primary', onclick: fn }, btn)));
  rub(L('1 · 4 个摄像头里找回目标图片 ≥80%', '1 · Find the target in 4 cameras ≥80%'), L('35 分', '35 pts'), L('点“演示”：追踪走失儿童（红衣黄书包），在其余 3 个摄像头里找回图片。自测 32 次检索的结果在页面下方。', 'Press demo: track the lost child (red hoodie, yellow backpack) across the other 3 cameras. The 32-search self-test is at the bottom of the page.'),
    L(`自测：找回率 ${(s.recall * 100).toFixed(1)}%（${s.found}/${s.want}），准确率 ${(s.precision * 100).toFixed(1)}%（${s.found}/${s.hits}）`, `Self-test: recall ${(s.recall * 100).toFixed(1)}% (${s.found}/${s.want}), precision ${(s.precision * 100).toFixed(1)}% (${s.found}/${s.hits})`),
    L('演示这一步', 'Demo this step'), async () => { closeSheet(); await demoTarget('T1'); $('#timelineCard').scrollIntoView({ behavior: 'smooth' }); });
  rub(L('2 · 轨迹时间顺序正确，画在平面图上', '2 · Route in time order on a street plan'), L('25 分', '25 pts'), L('追踪拉杆箱（粉色）：结果按拍摄时间编号 1→4，平面图上按顺序画箭头。', 'Track the pink suitcase: results numbered 1→4 by time, arrows drawn in order on the plan.'),
    L(`自测：${s.orderOk}/${s.queries} 次检索顺序与真实路线一致`, `Self-test: ${s.orderOk}/${s.queries} searches follow the true route order`), L('演示这一步', 'Demo this step'), async () => { closeSheet(); await demoTarget('T2'); $('#mapCard').scrollIntoView({ behavior: 'smooth', block: 'center' }); });
  rub(L('3 · 检索一次 ≤1 分钟', '3 · One search ≤ 1 minute'), L('15 分', '15 pts'), L('点“演示”：上方绿色标签显示本次检索用时（含网络）。模型和图库在启动时载入，检索只做向量比对。', 'Press demo: the green badge shows this search\'s time (incl. network). Models and index load at start-up; a search is only vector comparisons.'),
    L(`自测最慢一次：${s.maxMs.toFixed(0)} ms（服务器端，${meta.regions} 个区域）`, `Slowest self-test search: ${s.maxMs.toFixed(0)} ms (server, ${meta.regions} regions)`), L('演示这一步', 'Demo this step'), async () => { closeSheet(); await demoTarget('T6'); $('#stats').scrollIntoView({ behavior: 'smooth', block: 'center' }); });
  rub(L('4 · 只用外观特征，未用人脸', '4 · Appearance only, no face'), L('15 分', '15 pts'), L('特征 = 整个人（或物品）的裁剪图向量 + 从头到脚的衣着颜色布局。不检测人脸、不提取人脸特征、不做身份比对；抓拍图里人脸只有十几个像素。点“演示”：追踪的是背影与衣着，悬停相似度可看到拆分。', 'Features = whole-body (or object) crop embedding + head-to-toe clothing colour layout. No face detection, no face features, no identity matching. Hover a similarity to see the breakdown.'),
    L('模型：YOLOX-s（只用于框出行人/行李箱/背包/电动车）+ Chinese-CLIP ViT-B/16 图像编码器，均 Apache-2.0，ONNX Runtime 本地 CPU 运行', 'Models: YOLOX-s (boxes for person / suitcase / bag / e-bike only) + Chinese-CLIP ViT-B/16 image encoder, both Apache-2.0, ONNX Runtime on local CPU'), L('演示这一步', 'Demo this step'), async () => { closeSheet(); await demoTarget('T4'); const sc = document.querySelector('.tl:not(.q) .score'); if (sc) { sc.scrollIntoView({ behavior: 'smooth', block: 'center' }); sc.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); } });
  rub(L('5 · 说明完整', '5 · Documentation'), L('10 分', '10 pts'), L('“工作原理”页：流程图、实测结果、边界测试、代码地图、技术栈与许可证；GitHub README 写明运行方法和硬件要求。', 'The “How it works” page: pipeline, measured results, edge cases, code map, stack and licences; the GitHub README covers running and hardware.'),
    null, L('打开工作原理', 'Open How it works'), () => window.open('/guide', '_blank'));
  // bonus: hard targets, one per click (night route, dark outfit with a red-jacket twin, dark jacket + silver suitcase)
  const HARD = [['T7', L('夜间路线：白色长大衣女子', 'Night route: woman in a long white coat')], ['T3', L('深色衣着 + 同一人换红夹克的“撞衫”干扰', 'Dark outfit with a red-jacket twin decoy')], ['T8', L('黑皮夹克 + 银色拉杆箱，背景人多', 'Dark jacket + silver suitcase in a crowd')]];
  const nextHard = HARD[hardI % HARD.length];
  rub(L('加分 · 难例', 'Bonus · Hard cases'), L('边界', 'edge'), L('每点一次换一个难例，看系统在哪里会漏、会误报（误报会以“提示”形式出现，交人工判断）。边界测试表见“工作原理”页。', 'Each click runs the next hard case, to show where it misses or over-reports (false hits stay hints for a human). The edge-case table is on the How it works page.'),
    L(`下一个：${nextHard[0]} · ${nextHard[1]}`, `Next: ${nextHard[0]} · ${nextHard[1]}`), L('演示难例', 'Run hard case'), async () => { hardI++; closeSheet(); await demoTarget(nextHard[0]); $('#mapCard').scrollIntoView({ behavior: 'smooth', block: 'center' }); });
}
let hardI = 0;

// ---- tour ----
const TOUR = [
  ['#pickCard', ['第 1 步：选目标。可以用示例、在抓拍图里点一个人或行李箱，或上传一张图片。', 'Step 1: pick a target — an example, a person or suitcase in any snapshot, or an upload.']],
  ['#demos', ['先试这个：点第一个示例（走失儿童）。', 'Try this first: the first example (a lost child).'], () => document.querySelector('.demo')?.click()],
  ['#goBtn', ['第 2 步：点“查轨迹”。', 'Step 2: press “Track”.'], () => run()],
  ['#mapCard', ['第 3 步：平面图按时间顺序画出去向，绿色标签是检索用时。', 'Step 3: the plan shows the route in time order; the green badge is the search time.']],
  ['#timelineCard', ['时间线：每张图点开放大核对。结果只是提示，须人工复核。', 'Timeline: click any image to check it. Results are hints for human review.']],
];
let tourI = -1;
function tourStep() {
  document.querySelectorAll('.spot').forEach((n) => n.classList.remove('spot'));
  if (tourI >= TOUR.length) { $('#tour').classList.add('hidden'); try { localStorage.setItem('t07tour', '1'); } catch {} return; }
  const [sel, text] = TOUR[tourI]; const n = $(sel); const r0 = n.getBoundingClientRect(); if (!(r0.top >= 0 && r0.top < innerHeight * 0.5)) n.scrollIntoView({ block: 'center', behavior: 'smooth' }); n.classList.add('spot');
  $('#tourText').textContent = `${tourI + 1}/${TOUR.length} · ${text[lang === 'en' ? 1 : 0]}`; $('#tour').classList.remove('hidden');
  setTimeout(() => { const r = n.getBoundingClientRect(), c = $('.tourCard'); const below = r.bottom + 12 + 150 <= innerHeight, beside = !below && r.right + 356 <= innerWidth; c.style.left = `${beside ? r.right + 16 : Math.max(12, Math.min(innerWidth - 340, r.left))}px`; c.style.top = `${below ? r.bottom + 12 : beside ? Math.max(12, r.top) : r.top - c.offsetHeight - 12 >= 12 ? r.top - c.offsetHeight - 12 : Math.max(12, innerHeight - c.offsetHeight - 16)}px`; }, 350);
}
$('#tourNext').onclick = async () => { const f = TOUR[tourI]?.[2]; if (f) await f(); tourI++; tourStep(); };
$('#tourSkip').onclick = () => { tourI = TOUR.length; tourStep(); scrollTo({ top: 0, behavior: 'smooth' }); };
$('#tourBtn').onclick = () => { tourI = 0; tourStep(); };

$('#langBtn').onclick = () => { lang = lang === 'en' ? 'zh' : 'en'; try { localStorage.setItem('t07lang', lang); } catch {} applyLang(); renderDemos(); renderAcc(); if (last) renderResult(); else drawMap([]); if ($('#browseGrid').children.length) loadBrowse(); if (target) setTarget(target); if ($('#sheet').classList.contains('open')) renderSheet(); };

let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => meta && renderDemos(), 150); });
(async () => {
  applyLang();
  meta = await api('/api/meta');
  th.value = meta.th.z; th.oninput();
  $('#ver').textContent = `#07 · ${meta.version} · ${meta.images} ${L('张抓拍图', 'snapshots')} · ${meta.regions} ${L('个区域', 'regions')}`;
  $('#gh').href = 'https://github.com/michaelq629/tuntun-saig-t06/tree/t01-track/track-07';
  renderDemos(); renderAcc(); drawMap([]);
  let seen = false; try { seen = localStorage.getItem('t07tour') === '1'; } catch {}
  if (!seen) { tourI = 0; tourStep(); }
})();
