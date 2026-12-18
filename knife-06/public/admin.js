// 提示记录（管理视图）：顶部汇总数字、筛选（摄像头、日期、置信度）、逐条明细、点截图看大图、导出 CSV。
import { $, esc, initTips, lightbox, api } from '/ui.js';
import { L, initLang } from '/i18n.js';

let all = [];
const pct = (x) => `${Math.min(99, Math.round(x * 100))}%`;
function filtered() {
  const cam = $('#fCam').value, days = Number($('#fDays').value), c = Number($('#fConf').value);
  const since = days ? Date.now() - days * 864e5 : 0;
  return all.filter((a) => (!cam || a.camera === cam) && Date.parse(a.time) >= since && a.confidence >= c);
}
function render() {
  const f = filtered();
  const cams = new Set(f.map((a) => a.camera)).size, hi = f.filter((a) => a.confidence >= 0.9).length, ok = f.filter((a) => a.board === 'ok').length;
  $('#kpis').innerHTML = [[f.length, L('条提示（筛选后）', 'prompts (filtered)')], [hi, L('条置信度 ≥90%', 'with confidence ≥90%')], [cams, L('个摄像头有提示', 'cameras with prompts')], [ok, L('条看板已收到', 'received by the board')]]
    .map(([n, t]) => `<div class="kpi"><b>${n}</b><span>${esc(t)}</span></div>`).join('');
  $('#rows').innerHTML = f.length ? f.map((a, i) => `<tr><td>${a.snap ? `<img src="${a.snap}" data-i="${i}" style="height:48px;border-radius:8px;cursor:zoom-in" alt="">` : '—'}</td><td>${esc(new Date(a.time).toLocaleString())}</td><td>${esc(a.camera)}</td><td class="n">${pct(a.confidence)}</td><td>${esc(L('待人工复核', 'Awaiting review'))}</td><td>${esc(a.board === 'ok' ? '✓' : a.board)}</td></tr>`).join('')
    : `<tr><td colspan="6" class="hint">${esc(L('没有符合条件的提示。去“识别”页打开一张道具刀示例就会生成一条。', 'No prompts match. Open a prop-blade sample on the Detect page to create one.'))}</td></tr>`;
  $('#rows').querySelectorAll('img').forEach((im) => { im.onclick = () => lightbox(im.src, f[im.dataset.i].title); });
}
async function boot() {
  initLang(); initTips();
  $('#fCam').innerHTML = `<option value="">${esc(L('全部摄像头', 'All cameras'))}</option>` + Array.from({ length: 10 }, (_, i) => `<option>C${String(i + 1).padStart(2, '0')}</option>`).join('');
  all = await api('/api/alerts');
  for (const id of ['#fCam', '#fDays', '#fConf']) $(id).onchange = render;
  $('#btnCsv').onclick = () => {
    const rows = [['time', 'camera', 'type', 'confidence', 'status', 'board', 'x', 'y'], ...filtered().map((a) => [a.time, a.camera, a.type, a.confidence, a.status, a.board, a.location.x, a.location.y])];
    const blob = new Blob(['﻿' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'knife06-prompts.csv'; a.click();
  };
  document.addEventListener('langchange', () => { const v = $('#fCam').value; $('#fCam').options[0].textContent = L('全部摄像头', 'All cameras'); $('#fCam').value = v; render(); });
  render();
}
boot();
