import { $, esc, toast, initTips, lightbox, api } from '/ui.js';
import { L, initLang } from '/i18n.js';

const TYPE = { cover: ['全脸遮挡', 'Full-face covering'], bundle: ['超大包裹', 'Oversized bundle'] };
const ST_EN = { 待人工复核: 'Awaiting review', '已复核·需关注': 'Reviewed · needs attention', '已复核·正常': 'Reviewed · normal' };
const KIND = { prompt: ['提示', 'Prompt'], outside: ['未开启时段', 'Outside period'], off: ['开关关闭', 'Switched off'], noperiod: ['没有时段', 'No period'], waiting: ['计时中', 'Timing'], none: ['无需提示', 'Nothing'], switch: ['开关操作', 'Switch'], settings: ['设置修改', 'Settings'] };
const S = { prompts: [], log: [], status: ['待人工复核', '已复核·需关注', '已复核·正常'] };
const day = (iso) => iso.slice(0, 10);
const dv = (id) => (/^\d{4}-\d{2}-\d{2}$/.test($(id).value.trim()) ? $(id).value.trim() : '');
const inRange = (iso) => (!dv('#fFrom') || day(iso) >= dv('#fFrom')) && (!dv('#fTo') || day(iso) <= dv('#fTo'));

function filtered() {
  return S.prompts.filter((p) => (!$('#fType').value || p.type === $('#fType').value) && (!$('#fStatus').value || p.status === $('#fStatus').value)
    && (!$('#fCam').value || p.camera === $('#fCam').value) && inRange(p.created));
}
function render() {
  const ps = filtered(), lg = S.log.filter((x) => (!$('#fKind').value || x.kind === $('#fKind').value) && inRange(x.at));
  const k = (n, zh, en, tz, te) => `<div class="kpi" data-tip="${esc(L(tz, te))}"><b>${n}</b><span>${esc(L(zh, en))}</span></div>`;
  $('#kpis').innerHTML = k(ps.length, '提示（当前筛选）', 'Prompts (filtered)', '符合上面筛选条件的提示条数。', 'Prompts matching the filters.')
    + k(ps.filter((p) => p.status === '待人工复核').length, '待人工复核', 'Awaiting review', '还没有人看过的提示。系统从不自己关闭提示。', 'Prompts nobody has reviewed yet. The system never closes a prompt itself.')
    + k(lg.filter((x) => x.kind === 'outside' || x.kind === 'off').length, '未开启时不提示', 'Not prompted (inactive)', '开关关闭或不在时段内处理的图片数：只记一行原因，不记识别结果。', 'Pictures handled while switched off or outside a period: only the reason is logged, not the result.')
    + k(ps.length ? `${Math.round((ps.filter((p) => p.status === '已复核·正常').length / ps.length) * 100)}%` : '—', '复核后为正常', 'Reviewed as normal', '复核员标记为“正常”的提示占比：实际使用中的误报率，供调阈值参考。', 'Share of prompts a reviewer marked “normal”: the real-world false-alarm rate, for tuning thresholds.');
  $('#tPrompts').innerHTML = `<tr><th>${esc(L('截图', 'Snapshot'))}</th><th>${esc(L('类型', 'Type'))}</th><th>${esc(L('摄像头', 'Camera'))}</th><th>${esc(L('图片时间', 'Picture time'))}</th><th class="n">${esc(L('概率', 'Prob.'))}</th><th>${esc(L('状态（人工）', 'Status (human)'))}</th><th>${esc(L('看板', 'Board'))}</th></tr>`
    + (ps.map((p) => `<tr><td>${p.snap ? `<img src="${p.snap}" data-cap="${esc(L(TYPE[p.type][0], TYPE[p.type][1]))}" alt="">` : '—'}</td>
      <td>${esc(L(...TYPE[p.type]))}${p.type === 'cover' ? `<br><span class="hint">${esc(L(`持续 ${p.spanSec} 秒`, `${p.spanSec} s`))}</span>` : ''}</td><td>${esc(p.camera)}</td>
      <td>${esc(p.at.slice(0, 10))} ${esc(p.clock)}<br><span class="hint">${esc(String(p.source || '').replace(/^sample:/, ''))}</span></td><td class="n">${Math.min(99, Math.round(p.score * 100))}%</td>
      <td><select data-id="${p.id}">${S.status.map((s) => `<option value="${esc(s)}" ${s === p.status ? 'selected' : ''}>${esc(L(s, ST_EN[s]))}</option>`).join('')}</select></td><td>${esc(p.board === 'ok' ? '✓' : p.board === 'off' ? L('未启用', 'off') : L('未连接', 'offline'))}</td></tr>`).join('')
      || `<tr><td colspan="7" class="hint">${esc(L('没有符合条件的提示。', 'No prompts match.'))}</td></tr>`);
  $('#tLog').innerHTML = `<tr><th>${esc(L('处理时间', 'Handled at'))}</th><th>${esc(L('图片时间', 'Picture time'))}</th><th>${esc(L('摄像头', 'Camera'))}</th><th>${esc(L('结果', 'Result'))}</th><th>${esc(L('说明', 'Detail'))}</th><th>${esc(L('来源', 'Source'))}</th></tr>`
    + (lg.slice(0, 300).map((x) => `<tr><td>${esc(new Date(x.at).toLocaleString())}</td><td>${esc(x.clock || '—')}</td><td>${esc(x.camera || '—')}</td>
      <td><span class="st k-${esc(x.kind)}">${esc(L(...(KIND[x.kind] || [x.kind, x.kind])))}</span></td><td>${esc(L(x.zh, x.en))}</td><td class="hint">${esc(String(x.source || '').replace(/^sample:/, ''))}</td></tr>`).join('')
      || `<tr><td colspan="6" class="hint">${esc(L('还没有记录。', 'Nothing logged yet.'))}</td></tr>`);
  labelCells($('#tPrompts')); labelCells($('#tLog'));
}
function labelCells(t) { const hs = [...t.querySelectorAll('th')].map((h) => h.textContent); t.querySelectorAll('tr').forEach((tr) => [...tr.children].forEach((td, i) => { if (td.tagName === 'TD') td.dataset.label = hs[i] || ''; })); }
function csv(rows, name) {
  const s = '﻿' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([s], { type: 'text/csv' })); a.download = name; a.click();
}
async function load() {
  [S.prompts, S.log] = await Promise.all([api('/api/prompts'), api('/api/log?limit=2000')]);
  const cams = [...new Set(S.prompts.map((p) => p.camera))].sort();
  $('#fCam').innerHTML = `<option value="">${esc(L('全部', 'All'))}</option>` + cams.map((c) => `<option>${esc(c)}</option>`).join('');
  $('#fStatus').innerHTML = `<option value="">${esc(L('全部', 'All'))}</option>` + S.status.map((s) => `<option value="${esc(s)}">${esc(L(s, ST_EN[s]))}</option>`).join('');
  $('#fKind').innerHTML = `<option value="">${esc(L('全部', 'All'))}</option>` + Object.entries(KIND).map(([k, v]) => `<option value="${k}">${esc(L(...v))}</option>`).join('');
  render();
}
initLang(); initTips();
for (const id of ['#fType', '#fStatus', '#fCam', '#fFrom', '#fTo', '#fKind']) { $(id).addEventListener('change', render); $(id).addEventListener('input', render); }
{ const t = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10); $('#fFrom').placeholder = t; $('#fTo').placeholder = t; }
$('#tPrompts').addEventListener('click', (e) => { const im = e.target.closest('img'); if (im) lightbox(im.src, im.dataset.cap); });
$('#tPrompts').addEventListener('change', async (e) => {
  const sel = e.target.closest('select[data-id]'); if (!sel) return;
  try { const p = await api(`/api/prompts/${sel.dataset.id}`, { method: 'POST', body: JSON.stringify({ status: sel.value }) }); Object.assign(S.prompts.find((x) => x.id === p.id), p); render(); toast(L('状态已保存', 'Status saved')); } catch (err) { toast(err.message); }
});
$('#btnCsv').onclick = () => csv([['id', 'type', 'camera', 'date', 'time', 'probability', 'seconds', 'status', 'board'], ...filtered().map((p) => [p.id, L(...TYPE[p.type]), p.camera, p.at.slice(0, 10), p.clock, p.score, p.spanSec ?? '', p.status, p.board])], 'prompts-08.csv');
$('#btnLogCsv').onclick = () => csv([['handled', 'picture time', 'camera', 'result', 'detail', 'source'], ...S.log.map((x) => [x.at, x.clock, x.camera, x.kind, L(x.zh, x.en), x.source])], 'log-08.csv');
document.addEventListener('langchange', load);
load().catch((e) => toast(e.message, 6000));
