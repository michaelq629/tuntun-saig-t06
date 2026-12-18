// Offline schematic block map (inline SVG, no map tiles). Coordinates: x,y in 0–1 of a 1000×700 box.
const MAP_W = 1000, MAP_H = 1250;
const LV_COLOR = { red: '#ef4444', orange: '#f97316', yellow: '#eab308', blue: '#3b82f6', info: '#94a3b8' };
function mapStreetsSvg() {
  const zh = LANG === 'zh'; const Y = (f) => f * MAP_H;
  const H = [[0.08, zh ? '中山大道' : 'Zhongshan Ave', 30], [0.27, zh ? '胜利街' : 'Shengli St', 20], [0.52, zh ? '鄱阳街' : 'Poyang St', 20], [0.72, zh ? '洞庭街' : 'Dongting St', 20], [0.9, zh ? '沿江大道' : 'Riverside Ave', 30]];
  let s = `<rect x="0" y="0" width="${MAP_W}" height="${MAP_H}" fill="#0c1526"/>`;
  s += `<path d="M0 ${Y(0.945)} Q 250 ${Y(0.935)} 500 ${Y(0.945)} T 1000 ${Y(0.94)} L1000 ${MAP_H} L0 ${MAP_H} Z" fill="#0b2a44"/><text x="970" y="${MAP_H - 18}" text-anchor="end" class="map-label">${zh ? '长江' : 'Yangtze River'}</text>`;
  const ys = H.map((h) => Y(h[0])); const xs = [30, 200, 500, 820, 970];
  for (let i = 0; i < ys.length - 1; i++) for (let j = 0; j < xs.length - 1; j++) {
    const x0 = xs[j] + 20, x1 = xs[j + 1] - 20, y0 = ys[i] + 22, y1 = ys[i + 1] - 22;
    if (x1 > x0 && y1 > y0) s += `<rect class="map-block" x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="12"/>`;
  }
  for (const [f, name, w] of H) s += `<line class="map-street ${w > 20 ? 'map-street-main' : ''}" x1="10" y1="${Y(f)}" x2="990" y2="${Y(f)}" stroke-width="${w}"/><text x="40" y="${Y(f) - w / 2 - 8}" class="map-label">${name}</text>`;
  for (const x of [200, 820]) s += `<line class="map-street" x1="${x}" y1="${Y(0.08)}" x2="${x}" y2="${Y(0.9)}" stroke-width="12"/>`;
  s += `<line class="map-street map-street-main" x1="500" y1="${Y(0.04)}" x2="500" y2="${Y(0.93)}" stroke-width="34"/>`;
  s += `<text x="470" y="${Y(0.293)}" class="map-label-main" transform="rotate(90 470 ${Y(0.293)})" text-anchor="start">${zh ? '黎黄陂路（步行街）' : 'Li Huangpi Rd (pedestrian)'}</text>`;
  s += `<polygon class="map-landmark" points="535,${Y(0.495)} 735,${Y(0.495)} 735,${Y(0.36)} 640,${Y(0.305)} 535,${Y(0.305)}"/><text x="560" y="${Y(0.405)}" class="map-landmark-label">${zh ? '巴公房子' : 'Bagong House'}</text>`;
  s += `<text x="985" y="30" text-anchor="end" class="map-label map-note">${zh ? '示意图 · 非比例 · 上北' : 'Schematic · not to scale · north up'}</text>`;
  return s;
}

function drawMap(el, { cameras, alerts, selectedId, camFilter, onAlert, onCam }) {
  const openByCam = {};
  for (const a of alerts) if (a.status === 'open') openByCam[a.camera] = (openByCam[a.camera] || 0) + 1;
  let s = `<svg viewBox="0 0 ${MAP_W} ${MAP_H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="map">${mapStreetsSvg()}`;
  const sel = alerts.find((a) => a.id === selectedId);
  const camOf = (id) => cameras.find((c) => c.id === id);
  if (sel) { const c = camOf(sel.camera); if (c) s += `<line x1="${c.x * MAP_W}" y1="${c.y * MAP_H}" x2="${sel.location.x * MAP_W}" y2="${sel.location.y * MAP_H}" stroke="#fff" stroke-dasharray="8 8" stroke-width="3"/>`; }
  const ordered = [...alerts].sort((a, b) => (a.id === selectedId) - (b.id === selectedId) || (a.status === 'open') - (b.status === 'open'));
  for (const a of ordered) {
    const x = a.location.x * MAP_W, y = a.location.y * MAP_H; const col = LV_COLOR[a.level] || '#94a3b8';
    const isSel = a.id === selectedId; const isOpen = a.status === 'open';
    const dim = camFilter && a.camera !== camFilter;
    const r = isSel ? 22 : isOpen ? 17 : 11;
    s += `<g class="mk ${dim ? 'dim' : ''}" data-id="${a.id}" tabindex="0"><title>${esc(a.title)}</title>`;
    if (isSel || (isOpen && (a.level === 'red' || a.level === 'orange'))) s += `<circle class="mk-pulse" cx="${x}" cy="${y}" r="${r}" stroke="${col}"/>`;
    s += `<circle cx="${x}" cy="${y}" r="${r}" fill="${col}" fill-opacity="${isOpen || isSel ? 1 : 0.45}" stroke="${isOpen ? '#fde68a' : '#0a1120'}" stroke-width="${isOpen ? 4 : 2}"/>`;
    if (isSel) s += `<circle class="mk-ring" cx="${x}" cy="${y}" r="${r + 9}"/>`;
    s += `</g>`;
  }
  const extra = [...new Set(alerts.map((a) => a.camera))].filter((id) => !camOf(id));
  const cams = [...cameras, ...extra.map((id) => { const a = alerts.find((x) => x.camera === id); return { id, zh: id, en: id, x: a.location.x, y: a.location.y, adhoc: true }; })];
  for (const c of cams) {
    const x = c.x * MAP_W, y = c.y * MAP_H; const n = openByCam[c.id] || 0; const isSel = camFilter === c.id || (sel && sel.camera === c.id);
    const label = c.id.length > 6 ? c.id.slice(0, 6) : c.id; const w = Math.max(64, label.length * 16 + 16);
    s += `<g class="cam ${isSel ? 'sel' : ''}" data-cam="${esc(c.id)}" tabindex="0"><title>${esc(LANG === 'zh' ? c.zh : c.en)}</title><rect x="${x - w / 2}" y="${y - 18}" width="${w}" height="36" rx="8"/><text x="${x}" y="${y + 8}" text-anchor="middle">${esc(label)}</text>`;
    if (n) s += `<circle class="cnt" cx="${x + w / 2}" cy="${y - 18}" r="16"/><text x="${x + w / 2}" y="${y - 11}" text-anchor="middle" fill="#000" style="font-size:20px;font-weight:700">${n}</text>`;
    s += `</g>`;
  }
  s += `</svg>`;
  el.innerHTML = s + `<div class="maplegend">${['red', 'orange', 'yellow', 'blue', 'info'].map((l) => `<span><i class="dot lv-${l}"></i>${LANG === 'zh' ? { red: '红', orange: '橙', yellow: '黄', blue: '蓝', info: '信息' }[l] : l}</span>`).join('')}<span>${LANG === 'zh' ? '大圆点 + 黄边 = 待复核' : 'big dot + yellow rim = awaiting review'}</span><span>${LANG === 'zh' ? '方块 = 摄像头（数字=待复核数）' : 'square = camera (number = awaiting)'}</span></div>`;
  el.querySelectorAll('.mk').forEach((g) => { g.addEventListener('click', () => onAlert(g.dataset.id)); g.addEventListener('keydown', (e) => { if (e.key === 'Enter') onAlert(g.dataset.id); }); });
  el.querySelectorAll('.cam').forEach((g) => { g.addEventListener('click', () => onCam(g.dataset.cam)); g.addEventListener('keydown', (e) => { if (e.key === 'Enter') onCam(g.dataset.cam); }); });
}
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
