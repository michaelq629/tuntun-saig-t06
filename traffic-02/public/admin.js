// Prompt log: every prompt created here, filterable by event type. Read-only: review happens on the #10 board.
import { $, $$, esc, initTips, lightbox, api } from '/ui.js';
import { L, initLang } from '/i18n.js';

const EN = { '驶入禁行区': 'Entered no-entry zone', '机动车驶入步行区': 'Motor vehicle in walking zone', '非机动车高速穿行': 'Non-motor fast through crowd' };
const LV = { red: ['红色', 'Red'], orange: ['橙色', 'Orange'], yellow: ['黄色', 'Yellow'], blue: ['蓝色', 'Blue'] };
let all = [], filter = '';
initLang(); initTips();
function render() {
  const rows = all.filter((a) => !filter || a.type === filter);
  $('#rows').innerHTML = rows.length ? rows.map((a) => `<tr>
    <td>${new Date(a.time).toLocaleString('sv')}</td>
    <td>${a.snap ? `<img src="${a.snap}" alt="" class="zoom">` : ''}</td>
    <td><b>${esc(L(a.type, EN[a.type] || a.type))}</b><div class="hint">${esc(a.title)}</div></td>
    <td><span class="lv ${a.level}">${L(...(LV[a.level] || [a.level, a.level]))}</span></td>
    <td>${esc(a.camera)}</td><td>${Math.round(a.confidence * 100)}%</td>
    <td>${L('待人工复核', 'Awaiting review')}</td><td class="hint">${esc(a.board === 'ok' ? L('已推送', 'sent') : a.board)}</td></tr>`).join('')
    : `<tr><td colspan="8" class="empty-row">${L('还没有提示。在“识别”页选一张有车的示例画面并点“示例区域”即可生成。', 'No prompts yet. On “Detect”, pick a sample with a vehicle and tap “Sample zones”.')}</td></tr>`;
}
$('#filters').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-f]'); if (!b) return;
  filter = b.dataset.f; $$('#filters button').forEach((x) => x.classList.toggle('on', x === b)); render();
});
$('#rows').addEventListener('click', (e) => { if (e.target.matches('img.zoom')) lightbox(e.target.src); });
document.addEventListener('langchange', render);
all = await api('/api/alerts').catch(() => []);
render();
