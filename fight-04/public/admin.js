import { $, esc, initTips, lightbox, api, toast } from '/ui.js';
import { L, initLang } from '/i18n.js';

let all = [], open = null;
const pct = (x) => `${Math.round(x * 100)}%`;
const fmt = (t) => { const d = new Date(t), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; };
let SEQS = {};
const srcName = (a) => (a.seq === 'upload' ? L('上传图片', 'Uploaded pictures') : SEQS[a.seq] ? L(SEQS[a.seq].title.zh, SEQS[a.seq].title.en) : a.seq);
function filtered() {
  const days = Number($('#fDays').value), cam = $('#fCam').value, lv = $('#fLevel').value, since = days ? Date.now() - days * 864e5 : 0;
  return all.filter((a) => Date.parse(a.time) >= since && (!cam || a.camera === cam) && (!lv || a.level === lv));
}
function render() {
  const rows = filtered();
  const today = all.filter((a) => new Date(a.time).toDateString() === new Date().toDateString()).length;
  const cams = new Set(rows.map((a) => a.camera)).size, full = rows.filter((a) => a.frames.filter((f) => f.role !== 'trigger').length === 10).length;
  const avg = rows.length ? rows.reduce((s, a) => s + a.confidence, 0) / rows.length : 0;
  $('#kpis').innerHTML = [
    [L('提示条数', 'Prompts'), rows.length, L(`今天 ${today} 条`, `${today} today`), L('当前筛选条件下的提示条数；“今天”按本机日期。', 'Prompts matching the filters; “today” uses this computer\'s date.')],
    [L('涉及摄像头', 'Cameras'), cams, L('路', 'cameras'), L('筛选内提示来自几路不同的摄像头。', 'How many different cameras the filtered prompts came from.')],
    [L('平均置信度', 'Avg confidence'), rows.length ? pct(avg) : '—', L('事件最高分的平均', 'mean of event peaks'), L('每条提示取事件内最高的单张冲突分，再求平均。它是模型的把握程度，不是结论。', 'Each prompt\'s highest single-picture score, averaged. It is model confidence, not a verdict.')],
    [L('前后各 5 张齐全', 'Full before-after set'), rows.length ? `${full}/${rows.length}` : '—', '', L('触发帧前后各有 5 张抓拍的提示条数；冲突发生在序列开头或结尾时有几张给几张。', 'Prompts with 5 snapshots on each side of the trigger; at the very start or end of a sequence, what exists is shown.')],
  ].map(([k, v, s, tip]) => `<div class="kpi" data-tip="${esc(tip)}"><small>${esc(k)}</small><b>${esc(v)}</b><div class="sub">${esc(s)}</div></div>`).join('');
  $('#rows').innerHTML = rows.length ? rows.map((a) => `<tr class="click" data-id="${esc(a.id)}"><td><img src="${esc(a.sheet || a.frames.find((f) => f.role === 'trigger').src)}" alt="" data-big="${esc(a.sheet || '')}"></td><td>${esc(fmt(a.time))}</td><td>${esc(a.camera)}</td><td title="${esc(a.seq)}">${esc(srcName(a))}</td><td class="num">${pct(a.confidence)}</td><td class="num">${a.frames.length}</td><td>${L('待人工复核', 'Awaiting review')}</td><td>${a.board === 'ok' ? '✓' : esc(L('未连接', 'off'))}</td></tr>${open === a.id ? `<tr class="drill"><td colspan="8"><div class="ctxrow">${a.frames.map((f) => `<div class="c" data-src="${esc(f.src)}" data-tip="${esc(L(`${f.role === 'trigger' ? '触发帧' : f.role === 'before' ? '触发前' : '触发后'} · 冲突分 ${pct(f.score)}`, `${f.role} · score ${pct(f.score)}`))}" style="${f.role === 'trigger' ? 'outline:2px solid var(--acc)' : ''}"><img src="${esc(f.src)}" alt=""><span>${f.role === 'trigger' ? '★' : f.i - a.frames.find((x) => x.role === 'trigger').i > 0 ? `+${f.i - a.frames.find((x) => x.role === 'trigger').i}` : f.i - a.frames.find((x) => x.role === 'trigger').i}</span></div>`).join('')}</div></td></tr>` : ''}`).join('')
    : `<tr><td colspan="8" class="hint">${L('没有符合条件的提示。到“识别”页播放一段冲突示例就会生成一条。', 'No prompts match. Play a conflict sample on the Detect page to create one.')}</td></tr>`;
}
function csv() {
  const head = ['id', 'time', 'camera', 'source', 'confidence', 'level', 'snapshots', 'status', 'board'];
  const lines = [head.join(',')].concat(filtered().map((a) => [a.id, a.time, a.camera, a.seq, a.confidence, a.level, a.frames.length, a.status, a.board].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')));
  const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: `fight04-prompts-${new Date().toISOString().slice(0, 10)}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
(async () => {
  initLang(); initTips();
  try { [all, SEQS] = await Promise.all([api('/api/alerts'), api('/api/boot').then((b) => b.seqs).catch(() => ({}))]); } catch (e) { toast(e.message); }
  const cams = [...new Set(all.map((a) => a.camera))].sort();
  const camOpts = () => { $('#fCam').innerHTML = `<option value="">${L('全部摄像头', 'All cameras')}</option>${cams.map((c) => `<option>${esc(c)}</option>`).join('')}`; };
  camOpts(); render();
  for (const id of ['#fDays', '#fCam', '#fLevel']) $(id).addEventListener('change', render);
  $('#btnCsv').addEventListener('click', csv);
  $('#rows').addEventListener('click', (e) => {
    const im = e.target.closest('img'), c = e.target.closest('.c');
    if (c) return lightbox(c.dataset.src);
    if (im && !e.target.closest('.drill')) { e.stopPropagation(); return lightbox(im.dataset.big || im.src, L('提示拼图：触发帧 + 前后各 5 张', 'Prompt sheet: trigger + 5 before / 5 after')); }
    const tr = e.target.closest('tr.click'); if (tr) { open = open === tr.dataset.id ? null : tr.dataset.id; render(); }
  });
  document.addEventListener('langchange', () => { const v = $('#fCam').value; camOpts(); $('#fCam').value = v; render(); });
})();
