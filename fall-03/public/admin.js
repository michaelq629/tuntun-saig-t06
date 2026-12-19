import { $, $$, esc, initTips, lightbox, api, fmtTime } from '/ui.js';
import { CAMERAS } from '/cameras.js';
import { L, initLang } from '/i18n.js';

const LV = { red: ['红色', 'Red'], orange: ['橙色', 'Orange'] };
let all = [], filter = '';
initLang(); initTips();
function render() {
  const rows = all.filter((a) => !filter || a.level === filter);
  const cams = new Set(all.map((a) => a.camera)).size, today = all.filter((a) => new Date(a.time).toDateString() === new Date().toDateString()).length;
  $('#sum').innerHTML = [[all.length, L('提示总数', 'Prompts'), L('本机保存的全部提示条数（data/alerts.jsonl）', 'All prompts stored on this machine (data/alerts.jsonl)')], [today, L('今天', 'Today'), L('今天本机时间生成的提示', 'Prompts created today, local time')], [cams, L('涉及摄像头', 'Cameras'), L('有提示的摄像头个数', 'Cameras with at least one prompt')]]
    .map(([v, t, tip]) => `<div class="num" data-tip="${esc(tip)}"><b>${v}</b><span>${t}</span></div>`).join('');
  $('#rows').innerHTML = rows.length ? rows.map((a) => `<tr>
    <td>${fmtTime(a.time)}</td>
    <td>${a.snap ? `<img src="${a.snap}" alt="" class="zoom">` : ''}</td>
    <td><b>${esc(a.camera)}</b> ${esc(L(a.location_name || CAMERAS[a.camera]?.[0] || '', CAMERAS[a.camera]?.[1] || a.location_name || ''))}<div class="hint">${esc(L(a.title, `Person down for over ${a.downSec != null ? Math.round(a.downSec) : 10} s — please review`))}</div></td>
    <td>${a.downSec != null ? `${a.downSec} ${L('秒', 's')}` : '—'}</td>
    <td><span class="lv ${a.level}">${L(...(LV[a.level] || [a.level, a.level]))}</span></td>
    <td>${Math.round(a.confidence * 100)}%</td>
    <td>${L('待人工复核', 'Awaiting review')}</td><td class="hint">${esc(a.board === 'ok' ? L('已推送', 'sent') : a.board)}</td></tr>`).join('')
    : `<tr><td colspan="8" class="empty-row">${L('还没有提示。在“识别”页播放一段“倒地”示例即可生成。', 'No prompts yet. On “Detect”, play a “Fall” sample.')}</td></tr>`;
}
$('#filters').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-f]'); if (!b) return;
  filter = b.dataset.f; $$('#filters button').forEach((x) => x.classList.toggle('on', x === b)); render();
});
$('#btnCsv').addEventListener('click', () => {
  const head = ['time', 'camera', 'location', 'type', 'level', 'downSec', 'confidence', 'x', 'y', 'status', 'board'];
  const q = (v) => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return `"${t.replace(/"/g, '""')}"`; };
  const csv = [head.join(','), ...all.filter((a) => !filter || a.level === filter).map((a) => [a.time, a.camera, a.location_name, a.type, a.level, a.downSec, a.confidence, a.location?.x, a.location?.y, a.status, a.board].map(q).join(','))].join('\n');
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: `fall-prompts-${new Date().toISOString().slice(0, 10)}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
});
$('#rows').addEventListener('click', (e) => { if (e.target.matches('img.zoom')) lightbox(e.target.src); });
document.addEventListener('langchange', render);
all = await api('/api/alerts').catch(() => []);
render();
