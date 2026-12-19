import { $, esc, toast } from '/ui.js';
import { L } from '/i18n.js';
import { DEFAULTS, DAY_ZH, DAY_EN, cleanSettings } from '/rules.js';

export function periodText(s, lang = 'zh') {
  if (!s.periods.length) return lang === 'zh' ? '未设置' : 'none';
  return s.periods.map((p) => {
    const d = p.days.length === 7 ? (lang === 'zh' ? '每天' : 'every day') : p.days.map((i) => (lang === 'zh' ? `周${DAY_ZH[i]}` : DAY_EN[i])).join(lang === 'zh' ? '、' : ', ');
    return `${p.start}–${p.end}${p.end < p.start ? (lang === 'zh' ? '（次日）' : ' (next day)') : ''} ${d}`;
  }).join(lang === 'zh' ? '；' : '; ');
}

export function initSettings(app) {
  const sheet = $('#settings');
  let draft = null;
  const renderList = () => {
    $('#periodList').innerHTML = draft.periods.map((p, i) => `<div class="prow" data-i="${i}">
      <div class="times"><span class="hint">${esc(L('从', 'From'))}</span><input type="time" data-k="start" value="${p.start}" aria-label="start"><span class="hint">${esc(L('到', 'to'))}</span><input type="time" data-k="end" value="${p.end}" aria-label="end">
      <span class="hint">${p.end < p.start ? esc(L('（次日）', '(next day)')) : ''}</span><button class="del" data-del="${i}">${esc(L('删除', 'Delete'))}</button></div>
      <div class="days">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button data-d="${d}" class="${p.days.includes(d) ? 'on' : ''}" aria-pressed="${p.days.includes(d)}">${esc(L(DAY_ZH[d], DAY_EN[d].slice(0, 2)))}</button>`).join('')}</div></div>`).join('')
      || `<p class="none">${esc(L('还没有时段：开关打开也不会提示。', 'No period yet: no prompts even when switched on.'))}</p>`;
    $('#addPeriod').disabled = draft.periods.length >= 6;
  };
  const fill = () => {
    $('#sDur').value = draft.durationSec; $('#sGap').value = draft.maxGapSec; $('#sCov').value = draft.coverThr; $('#sBun').value = draft.bundleThr;
    $('#covHint').textContent = L(`默认 ${DEFAULTS.coverThr}：调参集交叉验证选定。调低漏得少、误报多。`, `Default ${DEFAULTS.coverThr}, chosen by cross-validation on the tuning set. Lower: fewer misses, more false alarms.`);
    $('#bunHint').textContent = L(`默认 ${DEFAULTS.bundleThr}：同上。`, `Default ${DEFAULTS.bundleThr}, chosen the same way.`);
    renderList();
  };
  const open = () => { draft = structuredClone(app.state.settings); fill(); sheet.hidden = false; requestAnimationFrame(() => sheet.classList.add('open')); };
  const close = () => { sheet.classList.remove('open'); setTimeout(() => { sheet.hidden = true; }, 220); };
  $('#btnSettings').onclick = open;
  $('#setClose').onclick = close;
  sheet.addEventListener('click', (e) => { if (e.target === sheet) close(); });
  $('#periodList').addEventListener('click', (e) => {
    const row = e.target.closest('.prow'); if (!row) return;
    const p = draft.periods[Number(row.dataset.i)];
    const d = e.target.closest('[data-d]');
    if (d) { const v = Number(d.dataset.d); p.days = p.days.includes(v) ? p.days.filter((x) => x !== v) : [...p.days, v].sort(); renderList(); }
    const del = e.target.closest('[data-del]');
    if (del) { draft.periods.splice(Number(del.dataset.del), 1); renderList(); }
  });
  $('#periodList').addEventListener('change', (e) => {
    const row = e.target.closest('.prow'); if (!row || !e.target.dataset.k) return;
    draft.periods[Number(row.dataset.i)][e.target.dataset.k] = e.target.value; renderList();
  });
  $('#addPeriod').onclick = () => { draft.periods.push({ start: '09:00', end: '18:00', days: [0, 6] }); renderList(); };
  $('#setReset').onclick = () => { draft = { ...structuredClone(DEFAULTS), enabled: app.state.settings.enabled }; fill(); };
  $('#setSave').onclick = async () => {
    const next = { ...draft, durationSec: Number($('#sDur').value), maxGapSec: Number($('#sGap').value), coverThr: Number($('#sCov').value), bundleThr: Number($('#sBun').value) };
    const bad = next.periods.filter((p) => !p.days.length || p.start === p.end).length;
    if (bad) { toast(L('有时段没选星期几，或开始和结束相同', 'A period has no days or starts and ends at the same time')); return; }
    try { await app.saveSettings(cleanSettings(next)); toast(L('已保存', 'Saved')); close(); } catch (err) { toast(err.message); }
  };
  document.addEventListener('langchange', () => { if (!sheet.hidden) fill(); });
  return { open, close };
}
