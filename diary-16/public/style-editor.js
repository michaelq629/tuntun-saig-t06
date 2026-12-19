import { $, $$, esc, L, T, api, sheet, toast, readPref, writePref, getLang } from '/ui.js';
import { PERSONAS } from '/lib/personas.mjs';
import { defaultStyle, normalizeStyle, sameStyle, styleProblems, specFromStyle, enforceLine, styleKey } from '/lib/style-spec.mjs';

const STYLE_PREF = (persona) => `style16:${persona}`;
const PREVIEW_PREF = (persona) => `stylePreview16:${persona}`;

export function savedStyle(persona) {
  try { const s = normalizeStyle(JSON.parse(readPref(STYLE_PREF(persona)) || 'null')); return s && !styleProblems(s).length ? s : null; } catch { return null; }
}
const storeStyle = (persona, style) => writePref(STYLE_PREF(persona), style ? JSON.stringify(style) : '');
export const activeStyle = (persona) => savedStyle(persona) || defaultStyle(persona);
export const customStyle = (persona) => { const s = savedStyle(persona); return s && !sameStyle(s, defaultStyle(persona)) ? s : null; };
export const activeSpec = (persona) => specFromStyle(persona, activeStyle(persona));

export function styledGreeting(persona, line) {
  if (!customStyle(persona)) return line;
  const spec = activeSpec(persona);
  return { zh: enforceLine(line.zh, spec), en: enforceLine(line.en, spec, { lang: 'en' }) };
}

function quickPreview(persona, style) {
  const spec = specFromStyle(persona, style);
  return { zh: enforceLine(PERSONAS[persona].examples[2], spec), en: enforceLine(PERSONAS[persona].examplesEn[2], spec, { lang: 'en' }) };
}

function cachedPreview(persona, style) {
  try { const c = JSON.parse(readPref(PREVIEW_PREF(persona)) || 'null'); return c && c.key === styleKey(style) ? c : null; } catch { return null; }
}

async function loadPreview(persona, style, box) {
  const hit = cachedPreview(persona, style);
  const show = (line, thinking) => { box.innerHTML = `<span class="sp-k">${L('它现在会这样说', 'Here\'s how it talks now')}</span><q class="sp-q${thinking ? ' thinking' : ''}">${esc(getLang() === 'en' ? line.en || line.zh : line.zh)}</q>`; };
  if (hit) return show(hit);
  show(quickPreview(persona, style), true);
  try {
    const custom = customStyle(persona);
    const r = await api('/api/style/preview', { persona, style: custom || undefined });
    if (!r.ok) return;
    writePref(PREVIEW_PREF(persona), JSON.stringify({ key: styleKey(style), zh: r.zh, en: r.en }));
    if (box.isConnected) show(r);
  } catch { show(quickPreview(persona, style)); }
}

function rows(style, meta) {
  const em = style.emoji.max === 0 || !style.emoji.set.length
    ? L('不用表情', 'No emoji')
    : L(`每句话最多 ${style.emoji.max} 个表情，只从这几个里挑：`, `At most ${style.emoji.max} emoji per message, picked only from:`) + ` <span class="sp-emoji">${style.emoji.set.join(' ')}</span>`;
  const chips = (xs) => xs.map((x) => `<span class="tag">${esc(x)}</span>`).join('');
  return [
    [L('口头禅', 'Catchphrases'), `${chips(style.catchphrases)}<div class="help">${style.alwaysCatchphrase ? L('每句话都会带上其中一个', 'Every message carries one of these') : L('它会挑着用，不是每句都有', 'It uses them now and then, not in every message')}</div>`],
    [L('句子长短', 'Length'), L(`每句话 ${style.len[0]}–${style.len[1]} 个字`, `${style.len[0]}–${style.len[1]} Chinese characters per message`)],
    [L('表情', 'Emoji'), em],
    [L('结尾', 'Endings'), `${L('每句话至少带一个：', 'Every message includes one of:')} ${chips(style.endings)}`],
    [L('从不说', 'Never says'), `${chips(style.never)}${meta.styleOptions.locked.map((x) => `<span class="tag locked">🔒 ${esc(T(x))}</span>`).join('')}`],
  ].map(([k, v]) => `<div class="spec-row"><div class="k">${k}</div><div>${v}</div></div>`).join('');
}

export function renderStyleCard({ meta, persona, root, onChange }) {
  const style = activeStyle(persona); const isCustom = !!customStyle(persona);
  root.innerHTML = `<div class="card-h"><h2 class="h3">${L('它的说话习惯', 'How it talks')}</h2>${isCustom ? `<span class="sp-mine">${L('按你改的', 'Your edits')}</span>` : ''}</div>
    <div class="sp-preview" aria-live="polite"></div>
    <div class="spec">${rows(style, meta)}</div>
    <p class="help">${L('跟你聊天、替你谈价、写日记，它都照这些来。', 'Chatting, bargaining and writing your diary, it always talks this way.')}</p>
    <div class="row gap sp-acts"><button class="btn" id="btnEditStyle">${L('改说话习惯', 'Edit how it talks')}</button>${isCustom ? `<button class="btn ghost" id="btnResetStyle">${L('恢复默认', 'Restore default')}</button>` : ''}</div>`;
  loadPreview(persona, style, $('.sp-preview', root));
  $('#btnEditStyle', root).onclick = () => openStyleEditor({ meta, persona, onSaved: onChange });
  $('#btnResetStyle', root)?.addEventListener('click', () => { storeStyle(persona, null); toast(L('已恢复默认的说话习惯', 'Back to the default way of talking')); onChange(); });
}

export function openStyleEditor({ meta, persona, onSaved }) {
  const opts = meta.styleOptions; const lim = opts.limits;
  const draft = structuredClone(activeStyle(persona));
  const body = document.createElement('div'); body.className = 'style-editor';
  const sh = sheet({ title: L('改说话习惯', 'Edit how it talks'), body });
  const tokenList = (key, xs) => xs.map((x, i) => `<span class="tok"><span>${esc(x)}</span><button type="button" class="tok-x" data-del="${key}" data-i="${i}" aria-label="${esc(L(`删掉“${x}”`, `Remove "${x}"`))}">×</button></span>`).join('');
  function paint() {
    body.innerHTML = `
      <div class="se-preview" aria-live="polite"></div>
      <section class="se-sec"><h3 class="lbl">${L('口头禅', 'Catchphrases')}</h3>
        <div class="toks">${tokenList('catchphrases', draft.catchphrases)}</div>
        <div class="se-add"><input id="seCp" type="text" maxlength="${lim.catchphraseChars}" autocomplete="off" placeholder="${esc(L('加一个，比如：好嘞', 'Add one in Chinese, e.g. 好嘞'))}" aria-label="${esc(L('新口头禅', 'New catchphrase'))}"><button type="button" class="btn" id="seCpAdd">${L('添加', 'Add')}</button></div>
        <label class="se-switch"><input type="checkbox" id="seAlways" ${draft.alwaysCatchphrase ? 'checked' : ''}><span>${L('每句话都带一个口头禅', 'Use a catchphrase in every message')}</span></label>
      </section>
      <section class="se-sec"><h3 class="lbl">${L('句子长短', 'Length')}</h3>
        <div class="se-len"><span>${L('每句话', 'Each message')}</span><input id="seLo" type="number" inputmode="numeric" min="${lim.lenFloor}" max="${lim.lenMinCeiling}" value="${draft.len[0]}" aria-label="${esc(L('最少几个字', 'Fewest characters'))}"><span>${L('到', 'to')}</span><input id="seHi" type="number" inputmode="numeric" min="${lim.lenMaxFloor}" max="${lim.lenCeiling}" value="${draft.len[1]}" aria-label="${esc(L('最多几个字', 'Most characters'))}"><span>${L('个字', 'characters')}</span></div>
        <p class="help">${L(`不算标点和表情。最长至少 ${lim.lenMaxFloor} 个字，不然说不清价格、时间和地点。`, `Punctuation and emoji don't count. At least ${lim.lenMaxFloor}, or it can't fit the price, time and place.`)}</p>
      </section>
      <section class="se-sec"><h3 class="lbl">${L('表情', 'Emoji')}</h3>
        <div class="se-seg" role="radiogroup" aria-label="${esc(L('每句话最多几个表情', 'Most emoji per message'))}">${Array.from({ length: lim.emojiMaxCap + 1 }, (_, n) => `<button type="button" role="radio" class="seg-b" aria-checked="${draft.emoji.max === n}" data-max="${n}">${n === 0 ? L('不用', 'None') : n}</button>`).join('')}</div>
        <p class="help">${draft.emoji.max === 0 ? L('它不会用任何表情。', 'It won\'t use any emoji.') : L(`每句话最多 ${draft.emoji.max} 个，只从下面选中的里挑：`, `At most ${draft.emoji.max} per message, only from the ones picked below:`)}</p>
        ${draft.emoji.max === 0 ? '' : `<div class="se-emoji">${opts.emoji.map((e) => `<button type="button" class="emo" aria-pressed="${draft.emoji.set.includes(e)}" data-emo="${e}">${e}</button>`).join('')}</div>`}
      </section>
      <section class="se-sec"><h3 class="lbl">${L('结尾', 'Endings')}</h3>
        <p class="help">${L('每句话至少带一个选中的：', 'Every message includes at least one of the picked:')}</p>
        <div class="chips">${opts.endings.map((e) => `<button type="button" class="chip" role="checkbox" aria-checked="${draft.endings.includes(e)}" data-end="${e}">${e}</button>`).join('')}</div>
      </section>
      <section class="se-sec"><h3 class="lbl">${L('从不说', 'Never says')}</h3>
        <div class="toks">${tokenList('never', draft.never)}${opts.locked.map((x) => `<span class="tok locked">🔒 ${esc(T(x))}</span>`).join('')}</div>
        <div class="se-add"><input id="seNever" type="text" maxlength="${lim.neverChars}" autocomplete="off" placeholder="${esc(L('加一个词或标点，比如：——', 'Add a word or mark, e.g. ——'))}" aria-label="${esc(L('新的禁用词', 'New never-say word'))}"><button type="button" class="btn" id="seNeverAdd">${L('添加', 'Add')}</button></div>
      </section>
      <div class="se-err" id="seErr" role="alert"></div>
      <div class="se-foot"><button type="button" class="btn pri" id="seSave">${L('保存说话习惯', 'Save these habits')}</button><button type="button" class="btn ghost" id="seReset">${L('恢复默认', 'Restore default')}</button></div>`;
    wire(); refresh();
  }
  function refresh() {
    const problems = styleProblems(draft);
    $('#seErr', body).innerHTML = problems.map((p) => `<p>${esc(T(p))}</p>`).join('');
    const line = problems.length ? null : quickPreview(persona, draft);
    $('.se-preview', body).innerHTML = line ? `<span class="sp-k">${L('它现在会这样说', 'Here\'s how it talks now')}</span><q class="sp-q">${esc(getLang() === 'en' ? line.en : line.zh)}</q>` : `<span class="sp-k">${L('先把下面标红的改好', 'Fix the items in red first')}</span>`;
  }
  const addToken = (key, input) => {
    const v = input.value.replace(/\s+/g, '');
    if (!v) { input.focus(); return; }
    if (!draft[key].includes(v)) draft[key].push(v);
    paint(); $(key === 'never' ? '#seNever' : '#seCp', body).focus();
  };
  function wire() {
    $$('[data-del]', body).forEach((b) => (b.onclick = () => { draft[b.dataset.del].splice(Number(b.dataset.i), 1); paint(); }));
    $('#seCpAdd', body).onclick = () => addToken('catchphrases', $('#seCp', body));
    $('#seNeverAdd', body).onclick = () => addToken('never', $('#seNever', body));
    $('#seCp', body).onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) addToken('catchphrases', e.target); };
    $('#seNever', body).onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) addToken('never', e.target); };
    $('#seAlways', body).onchange = (e) => { draft.alwaysCatchphrase = e.target.checked; refresh(); };
    $('#seLo', body).oninput = (e) => { draft.len[0] = Number(e.target.value); refresh(); };
    $('#seHi', body).oninput = (e) => { draft.len[1] = Number(e.target.value); refresh(); };
    $$('[data-max]', body).forEach((b) => (b.onclick = () => { draft.emoji.max = Number(b.dataset.max); if (draft.emoji.max && !draft.emoji.set.length) draft.emoji.set = [opts.emoji[0]]; paint(); }));
    $$('[data-emo]', body).forEach((b) => (b.onclick = () => { const e = b.dataset.emo; draft.emoji.set = draft.emoji.set.includes(e) ? draft.emoji.set.filter((x) => x !== e) : [...draft.emoji.set, e]; b.setAttribute('aria-pressed', String(draft.emoji.set.includes(e))); refresh(); }));
    $$('[data-end]', body).forEach((b) => (b.onclick = () => { const e = b.dataset.end; draft.endings = draft.endings.includes(e) ? draft.endings.filter((x) => x !== e) : [...draft.endings, e]; b.setAttribute('aria-checked', String(draft.endings.includes(e))); refresh(); }));
    $('#seReset', body).onclick = () => { Object.assign(draft, structuredClone(defaultStyle(persona))); paint(); toast(L('已换回默认，点“保存”生效', 'Defaults loaded; tap Save to keep them')); };
    $('#seSave', body).onclick = save;
  }
  async function save() {
    const btn = $('#seSave', body);
    const local = styleProblems(draft);
    if (local.length) { refresh(); $('#seErr', body).scrollIntoView({ block: 'center' }); return; }
    btn.disabled = true; btn.textContent = L('正在检查…', 'Checking…');
    try {
      const r = await api('/api/style/check', { persona, style: draft });
      if (!r.ok) { $('#seErr', body).innerHTML = r.problems.map((p) => `<p>${esc(T(p))}</p>`).join(''); $('#seErr', body).scrollIntoView({ block: 'center' }); return; }
      storeStyle(persona, r.isDefault ? null : normalizeStyle(draft));
      sh.close();
      toast(r.isDefault ? L('用的是默认的说话习惯', 'Using the default habits') : L('保存好了，它以后就这样说话', 'Saved. This is how it talks from now on'));
      onSaved();
    } catch (e) { $('#seErr', body).innerHTML = `<p>${esc(e.message)}</p>`; } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = L('保存说话习惯', 'Save these habits'); } }
  }
  paint();
}
