import { $, $$, esc, L, T, api, sheet, toast, getLang } from '/ui.js';
import { mascotSvg } from '/mascot.js';
import { entriesHtml, headlineHtml, moneyLine, dateLabel } from '/diary-view.js';

const DECISION_WORDS = {
  spend: [['同意付钱', 'said yes to paying'], ['不同意付钱', 'said no to paying']],
  meet: [['同意见面', 'said yes to meeting'], ['不见面，放门口', 'chose a drop-off']],
  receive: [['确认收到饭', 'confirmed the food arrived'], ['说没收到', 'said it did not arrive']],
  mode: [['放在约定地点', 'left at the agreed spot'], ['放在约定地点', 'left at the agreed spot']],
};

function factWords(k, v, meta) {
  if (k.k === 'time') return String(k.v);
  if (k.k === 'place') return T(meta.places[k.v]) || String(k.v);
  if (k.k === 'food') return T(meta.foods[k.v]) || String(k.v);
  if (k.k === 'fee' || k.k === 'amount') return `¥${k.v}`;
  if (k.k === 'person') { const c = Object.values(v.cast).find((x) => x.person === k.v); return c ? T(c.owner) : String(k.v); }
  if (k.k === 'decision') { const [kind, answer] = String(k.v).split(':'); const w = DECISION_WORDS[kind]; if (w) { const [zh, en] = w[answer === 'yes' ? 0 : 1]; return L(zh, en); } }
  return getLang() === 'en' ? k.en : k.zh;
}

function cardHtml(v, meta, state) {
  const me = v.cast.me; const p = meta.personas[me.persona]; const d = v.diary;
  return `<div class="dc-head" style="background:linear-gradient(180deg, ${p.tint}, #fff)"><span class="pig" style="background:#fff">${mascotSvg(me.persona, { size: 64, label: T(p) })}</span><div><div class="dc-who">${esc(T(me.tuntun))}${L('的日记', '\'s diary')} · ${esc(T(p))} · ${esc(dateLabel(v))}</div><div class="dc-title">${esc(T(d.title))}</div></div></div>
    <div class="dc-hl">${headlineHtml(v)}<p class="dc-voice">${esc(T(d.ending))}</p></div>
    <div class="dc-body">${entriesHtml(v, { meta, marked: state.factsOn })}</div>
    <p class="dc-money">${esc(moneyLine(v))}</p>`;
}

function checkHtml(v, meta) {
  const ck = v.check[getLang()];
  const problems = [...ck.wrong, ...ck.invented];
  const groups = [];
  for (const k of v.keys) { const last = groups[groups.length - 1]; if (last && last.ev === k.ev) last.keys.push(k); else groups.push({ ev: k.ev, keys: [k] }); }
  const evAt = Object.fromEntries(v.log.events.map((e) => [e.id, e.at]));
  const para = (w) => (typeof w.where === 'number' ? L(`第 ${w.where + 1} 段`, `Paragraph ${w.where + 1}`) : ({ title: L('标题', 'Title'), end: L('结尾', 'Ending'), headline: L('结果那一行', 'Headline') }[w.where] || esc(String(w.where))));
  return `<div class="fx-sum ${ck.ok ? 'ok' : 'bad'}"><b>${ck.ok ? L(`✓ ${ck.keyTotal} 条关键事实全都写对了，没有记错，也没有编造`, `✓ All ${ck.keyTotal} key facts are right; nothing wrong, nothing invented`) : L(`✗ 抓到 ${problems.length + ck.missing.length} 处不对：记错 ${ck.wrong.length}，编造 ${ck.invented.length}，漏写 ${ck.missing.length}`, `✗ Caught ${problems.length + ck.missing.length}: ${ck.wrong.length} wrong, ${ck.invented.length} invented, ${ck.missing.length} missing`)}</b>
      <p>${L('程序把结果那一行和日记里的每个数字、时间、地点、名字、主人的每次决定，逐条对回原始对话记录。', 'Code checks the headline and every number, time, place, name and owner decision against the original conversation record.')}</p></div>
    ${problems.length ? `<ul class="fx-bad">${problems.map((w) => `<li><span class="bad">✗</span> ${para(w)}：“${esc(w.what)}” ${esc(w.why)}</li>`).join('')}</ul>` : ''}
    ${v.check.style.length ? `<ul class="fx-bad">${v.check.style.map((s) => `<li><span class="warn">!</span> ${L('口吻', 'Voice')}：${esc(s.why)}</li>`).join('')}</ul>` : ''}
    ${v.plant ? `<p class="fx-plant"><span class="ok">✓</span> ${L(`上线前在这篇里故意埋了 ${v.plant.total} 处错（改价格、改时间、换地点、把“同意”写成“拒绝”……），核对程序抓出 ${v.plant.caught} 处。`, `Before launch ${v.plant.total} errors were planted in this diary (prices, times, places, a yes flipped to a no…); the checker caught ${v.plant.caught}.`)}</p>` : ''}
    <details class="fx-more"><summary>${L('逐条核对', 'Every fact, step by step')}</summary><ol class="fx-list">${groups.map((g) => `<li><span class="fx-t">${evAt[g.ev] || ''}</span><div><div class="fx-q">${esc(T(v.chips[g.ev]))}</div><div class="fx-tags">${g.keys.map((k) => `<span class="fx-tag ${k.covered ? '' : 'miss'}">${k.covered ? '✓' : '✗'} ${esc(factWords(k, v, meta))}</span>`).join('')}</div></div></li>`).join('')}</ol></details>`;
}

export function openSampleDiary(sample, { meta, back }) {
  const state = { view: sample, factsOn: false, editing: false };
  const body = document.createElement('div'); body.className = 'sample-sheet';
  const sh = sheet({ title: L(`样例日记 ${sample.sample} · ${T(meta.personas[sample.cast.me.persona])}`, `Sample diary ${sample.sample} · ${T(meta.personas[sample.cast.me.persona])}`), body, wide: true });
  function paint() {
    const v = state.view;
    body.innerHTML = `<button class="btn ghost small" id="spBack">← ${L('回到验收清单', 'Back to the checklist')}</button>
      <div class="diary-card${state.factsOn ? ' facts-on' : ''}" id="spCard">${cardHtml(v, meta, state)}</div>
      <div class="sp-tools">${state.editing
    ? `<p class="help">${L('直接在上面的日记里改一个数字、时间或地点，然后点“重新核对”。', 'Change a number, time or place in the diary above, then tap "Re-check".')}</p><div class="row gap"><button class="btn pri" id="spRecheck">${L('重新核对', 'Re-check')}</button><button class="btn" id="spCancel">${L('取消', 'Cancel')}</button></div>`
    : `<div class="row gap"><button class="btn" id="spEdit">${L('改错一个字试试', 'Plant an error')}</button><button class="btn ghost" id="spMark">${state.factsOn ? L('取消标记', 'Clear highlights') : L('在日记里标出事实', 'Highlight the facts')}</button>${v.edited ? `<button class="btn ghost" id="spRestore">${L('恢复原文', 'Restore original')}</button>` : ''}</div>`}</div>
      <div class="sp-check" id="spCheck">${checkHtml(v, meta)}</div>
      <p class="help sp-files">${L('文件：', 'Files: ')}<a href="/samples/diary-${sample.sample}.md" target="_blank" rel="noopener">${L('文字版', 'Text')}</a> · <a href="/samples/diary-${sample.sample}.png" target="_blank" rel="noopener">${L('分享图（中文）', 'Share image (zh)')}</a> · <a href="/samples/diary-${sample.sample}-en.png" target="_blank" rel="noopener">${L('分享图（英文）', 'Share image (en)')}</a> · <a href="/samples/diary-${sample.sample}.json" target="_blank" rel="noopener">JSON</a></p>`;
    $('#spBack', body).onclick = () => { sh.close(); back(); };
    $('#spEdit', body)?.addEventListener('click', startEdit);
    $('#spMark', body)?.addEventListener('click', () => { state.factsOn = !state.factsOn; paint(); });
    $('#spRestore', body)?.addEventListener('click', () => { state.view = sample; paint(); });
    $('#spCancel', body)?.addEventListener('click', () => { state.editing = false; paint(); });
    $('#spRecheck', body)?.addEventListener('click', recheck);
  }
  function startEdit() {
    state.editing = true; state.factsOn = false; paint();
    $$('#spCard .dc-text', body).forEach((el) => { el.contentEditable = 'true'; });
    $('#spCard .dc-text', body)?.focus();
  }
  async function recheck() {
    const lang = getLang(); const d = structuredClone(state.view.diary);
    $$('#spCard .dc-text', body).forEach((el) => { d.entries[Number(el.dataset.i)][lang] = el.textContent; });
    try {
      const r = await api('/api/check-diary', { ...sample.params, diary: d });
      state.view = { ...r, sample: sample.sample, plant: null, edited: true }; state.editing = false; state.factsOn = true; paint();
      const c = r.check[lang];
      toast(c.ok ? L('核对通过：没有发现错误', 'Check passed: no errors found') : L(`抓到了：记错 ${c.wrong.length}，编造 ${c.invented.length}，漏写 ${c.missing.length}`, `Caught: ${c.wrong.length} wrong, ${c.invented.length} invented, ${c.missing.length} missing`), 4000);
      $('#spCheck', body).scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { toast(e.message); }
  }
  paint();
}
