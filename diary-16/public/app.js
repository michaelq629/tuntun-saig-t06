import { $, $$, esc, L, T, api, readPref, writePref, applyLang, setLang, getLang, onLang, toast, initTips, tipAttr, sheet, lightbox, sleep } from '/ui.js';
import { mascotSvg } from '/mascot.js';
import { renderShare } from '/share.js';
import { initTour } from '/tour.js';
import { initJudge, openJudge } from '/judge.js';
import { renderStyleCard, customStyle, styledGreeting } from '/style-editor.js';
import { headlineHtml, entriesHtml, moneyLine, oneLiner, dateLabel } from '/diary-view.js';
import { openOnboarding, hasSeenIntro, buddyName, displayName, greetingFor, nameProblem, saveName, DEFAULT_NAME } from '/onboard.js';

const TYPING_MS = 380;
const EVENT_GAP_MS = 160;
const TABS = ['chat', 'diary', 'me'];
const TO_OWNER = new Set(['task', 'ask_owner', 'deal', 'end_try', 'end']);
const MAIN_SYS = new Set(['freeze', 'release', 'end']);
const ERRAND_WORDS = [
  ['breakfast', /早饭|早餐|早八|豆皮|breakfast|morning/i],
  ['latenight', /夜宵|宵夜|奶茶|late|night|milk tea/i],
  ['lunch', /午饭|中饭|午餐|热干面|lunch|noon/i],
];
const GENERIC_ERRAND = /带饭|带份|带个|带杯|帮我带|跑腿|饿|吃的|外卖|找人带|bring me|get me|food|hungry|errand/i;

const S = {
  meta: null, tab: 'chat', persona: 'yuanqi',
  errand: 'lunch', custom: null,
  run: null, answers: [], shown: 0, busy: false, fast: false, typed: false,
  journal: [], example: null,
  feed: [], greetIndex: 0,
};
S.persona = readPref('persona16') || 'yuanqi';
const P = (id) => S.meta.personas[id];
const pig = (id, size = 56) => mascotSvg(id, { size, label: P(id) ? T(P(id)) : 'Tuntun' });
const nm = (o) => T(o);

function go(tab, push = true) {
  if (!TABS.includes(tab)) tab = 'chat';
  S.tab = tab;
  for (const t of TABS) $(`#tab-${t}`).hidden = t !== tab;
  document.body.classList.toggle('on-chat', tab === 'chat');
  $$('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  if (push) { history.replaceState(null, '', `/#${tab}`); scrollTo({ top: 0 }); }
  if (tab === 'diary') renderJournal();
  if (tab === 'chat') scrollChat();
}
$$('[data-tab]').forEach((b) => (b.onclick = () => go(b.dataset.tab)));

function takenNames() {
  return Object.values(S.meta.people).flatMap((p) => [p.zh, p.en, p.tuntun?.zh, p.tuntun?.en]).filter((n) => n && n !== '团团' && n !== 'Tuantuan');
}
function setPersona(id) {
  S.persona = id; writePref('persona16', id);
  renderPersona(); renderChatTop();
}

function renderPersona() {
  const id = S.persona; const p = P(id);
  $('#heroPig').innerHTML = pig(id, 104); $('#heroPig').style.background = p.tint;
  $('#brandPig').innerHTML = pig(id, 32);
  $('#meTitle').textContent = L(`嗨，我是${displayName()}`, `Hi, I'm ${displayName()}`);
  $('#personaPick').innerHTML = Object.values(S.meta.personas).map((x) => `<button class="pick" role="radio" aria-checked="${x.id === id}" data-p="${x.id}"><span class="pig" style="background:${x.tint}">${pig(x.id, 48)}</span><span><b>${esc(T(x))}</b><span class="t">${esc(T(x.tagline))}</span></span></button>`).join('');
  $$('#personaPick .pick').forEach((b) => (b.onclick = () => setPersona(b.dataset.p)));
  $('#personaPick').onkeydown = (e) => {
    const ids = Object.keys(S.meta.personas); const i = ids.indexOf(S.persona);
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? 2 : 0;
    if (!step) return;
    setPersona(ids[(i + step) % 3]); $(`.pick[data-p="${S.persona}"]`).focus(); e.preventDefault();
  };
  renderSpec();
}
function renderSpec() {
  renderStyleCard({ meta: S.meta, persona: S.persona, root: $('#specCard'), onChange: () => { renderSpec(); } });
}
$('#btnGoTalk').onclick = () => go('chat');
$('#btnRename').onclick = () => {
  const sh = sheet({ title: L('给它改个名字', 'Rename your Tuntun'), body: `<label class="lbl" for="renameInput">${L('新名字', 'New name')}</label><input id="renameInput" type="text" maxlength="6" autocomplete="off" value="${esc(buddyName())}" placeholder="${esc(L('比如：小糯', 'e.g. Mochi'))}"><p class="help" id="renameErr" aria-live="polite">${L('1–6 个汉字或字母。留空就用默认的名字。', '1–6 letters or Chinese characters. Leave blank for the default.')}</p><div class="row gap" style="margin-top:16px"><button class="btn pri" id="btnRenameSave">${L('保存名字', 'Save name')}</button></div>` });
  const save = () => {
    const v = $('#renameInput', sh.el).value; const problem = nameProblem(v, takenNames());
    if (problem) { $('#renameErr', sh.el).textContent = problem; $('#renameErr', sh.el).classList.add('bad'); return; }
    saveName(v); sh.close(); renderPersona(); renderChatTop(); toast(L(`好，以后叫它${displayName()}`, `Done, it's ${displayName()} now`));
  };
  $('#btnRenameSave', sh.el).onclick = save;
  $('#renameInput', sh.el).onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) save(); };
  setTimeout(() => $('#renameInput', sh.el).focus(), 40);
};

function renderChatTop() {
  const p = P(S.persona);
  $('#ctPig').innerHTML = pig(S.persona, 40); $('#ctPig').style.background = p.tint;
  $('#ctName').textContent = displayName();
  $('#ctMeta').textContent = L(`${p.zh} · 你的豚豚`, `${p.en} · your Tuntun`);
}
function scrollChat() {
  const c = $('#chat'); if (!c) return;
  requestAnimationFrame(() => { c.scrollTop = c.scrollHeight; });
}
function typing(on) {
  $('#chat .typing-row')?.remove();
  if (!on) return;
  const d = document.createElement('div'); d.className = 'msg them typing-row';
  d.innerHTML = `<span class="av">${pig(S.run?.cast?.me?.persona || S.persona, 36)}</span><div class="body"><div class="typing" aria-label="${esc(L('正在输入', 'typing'))}"><i></i><i></i><i></i></div></div>`;
  $('#chat').append(d); scrollChat();
}

const feedCtx = { thread: null };
function addItem(item) { S.feed.push(item); paintItem(item); scrollChat(); }
function repaintFeed() {
  $('#chat').innerHTML = ''; feedCtx.thread = null;
  S.feed.forEach(paintItem);
  if (!S.busy) collapseThreads();
  if (S.run?.log.pending && S.shown >= S.run.log.events.length && !S.busy) askCard(S.run.log.pending);
  scrollChat();
}
function paintItem(item) {
  const chat = $('#chat');
  if (item.k === 'ev') {
    const node = eventNode(item.r, item.e, item.typed);
    if (!node) return;
    if (node.inThread) { threadFor(item.r).append(node.el); return; }
    closeThread(); chat.append(node.el); return;
  }
  closeThread();
  if (item.k === 'buddy') chat.append(buddyBubble(T(item.text), item.persona));
  else if (item.k === 'user') chat.append(userBubble(T(item.text)));
  else if (item.k === 'sys') chat.append(sysLine(T(item.text)));
  else if (item.k === 'deal') chat.append(dealCard(item.r));
  else if (item.k === 'diary') chat.append(diaryMessage(item.v));
  else if (item.k === 'err') chat.append(errorRow(item));
}
function buddyBubble(text, persona) {
  const d = document.createElement('div'); d.className = 'msg them';
  d.innerHTML = `<span class="av">${pig(persona, 36)}</span><div class="body"><div class="bub">${esc(text)}</div></div>`;
  return d;
}
function userBubble(text) {
  const d = document.createElement('div'); d.className = 'msg me owner';
  d.innerHTML = `<div class="body"><div class="bub">${esc(text)}</div></div>`;
  return d;
}
function sysLine(text, at = '') {
  const d = document.createElement('div'); d.className = 'sys';
  d.innerHTML = `${at ? `<span class="t">${at}</span>` : ''}${esc(text)}`;
  return d;
}
function errorRow(item) {
  const d = document.createElement('div'); d.className = 'sys err';
  d.innerHTML = `<span>${esc(T(item.text))}</span>`;
  if (item.retry) { const b = document.createElement('button'); b.className = 'btn small'; b.textContent = L('再试一次', 'Try again'); b.onclick = () => { b.disabled = true; item.retry(); }; d.append(b); }
  return d;
}
function closeThread() {
  feedCtx.thread = null;
}
function threadFor(r) {
  if (feedCtx.thread) return feedCtx.thread.querySelector('.nego-list');
  const c = r.cast; const involved = new Set(r.log.events.flatMap((e) => [e.actor, e.data?.to, e.data?.helper])); const others = Object.values(c).filter((x) => x.id !== 'me' && involved.has(x.id));
  const det = document.createElement('details'); det.className = 'nego'; det.open = true;
  det.innerHTML = `<summary><span class="nego-pigs">${pig(c.me.persona, 28)}${others.slice(0, 2).map((h) => pig(h.persona, 28)).join('')}</span><span class="nego-t"><b>${esc(L(`${nm(c.me.tuntun)}在和${others.map((h) => nm(h.tuntun)).join('、')}商量`, `${nm(c.me.tuntun)} is talking with ${others.map((h) => nm(h.tuntun)).join(', ')}`))}</b><span class="muted small nego-n"></span></span></summary><div class="nego-list"></div>`;
  det.addEventListener('toggle', () => { if (det.open) scrollChat(); });
  $('#chat').append(det); feedCtx.thread = det;
  return det.querySelector('.nego-list');
}
function collapseThreads() {
  $$('#chat details.nego').forEach((d) => {
    d.querySelector('.nego-n').textContent = L('点开看它们怎么谈的', 'Tap to see how they talked');
    d.open = false;
  });
}
function eventNode(r, e, typed) {
  const c = r.cast; const l = r.lines[e.id];
  if (e.type === 'say') {
    return { el: typed ? sysLine(L(`任务：${T(e.data.text)}`, `Errand: ${T(e.data.text)}`), e.at) : userBubble(T(e.data.text)) };
  }
  if (e.type === 'owner_reply' && e.data.who === 'me') return { el: userBubble(e.data.decision === 'yes' ? L('同意 ✓', 'Yes ✓') : L('不同意', 'No')) };
  if (l) {
    const sp = c[l.speaker]; const mine = l.speaker === 'me';
    const text = getLang() === 'en' ? l.en || l.zh : l.zh;
    if (mine && TO_OWNER.has(e.type)) return { el: buddyBubble(text, sp.persona) };
    const d = document.createElement('div'); d.className = `msg mini ${mine ? 'mine' : 'them'}`;
    d.innerHTML = `<span class="av">${pig(sp.persona, 28)}</span><div class="body"><div class="name">${esc(nm(sp.tuntun))} · ${e.at}</div><div class="bub">${esc(text)}</div></div>`;
    return { el: d, inThread: true };
  }
  const chip = T(r.chips[e.id]);
  if (MAIN_SYS.has(e.type)) return { el: sysLine(chip, e.at) };
  return { el: sysLine(chip, e.at), inThread: true };
}
function greet() {
  const text = styledGreeting(S.persona, greetingFor(S.persona, S.greetIndex++));
  addItem({ k: 'buddy', text, persona: S.persona });
  renderQuick();
}
function renderQuick() {
  const box = $('#quick'); const active = S.busy || (S.run && (S.run.log.pending || S.shown < S.run.log.events.length));
  if (active) { box.innerHTML = ''; return; }
  const chips = Object.values(S.meta.scenarios).map((s) => `<button class="chip" type="button" data-q="${s.id}">${esc(T(s.title))}</button>`);
  if (S.journal.length) chips.unshift(`<button class="chip" type="button" data-q="diary">${L('看日记', 'See the diary')}</button>`);
  box.innerHTML = chips.join('');
  $$('#quick .chip').forEach((b) => (b.onclick = () => (b.dataset.q === 'diary' ? openMine(S.journal[0]?.id) : startErrand(b.dataset.q, false))));
}
function errandFromText(text) {
  for (const [id, re] of ERRAND_WORDS) if (re.test(text)) return id;
  return GENERIC_ERRAND.test(text) ? S.errand : null;
}
async function sendMessage(text) {
  if (!text) { $('#chatInput').focus(); toast(L('先输入一句话', 'Type something first')); return; }
  if (S.busy) { toast(L(`${displayName()}还在忙，等它一下`, `${displayName()} is busy, give it a moment`)); return; }
  $('#chatInput').value = '';
  addItem({ k: 'user', text });
  const errand = errandFromText(text);
  if (errand) return startErrand(errand, true);
  S.busy = true; renderQuick(); typing(true);
  try {
    const r = await api('/api/say', { persona: S.persona, text, style: customStyle(S.persona) || undefined });
    typing(false);
    addItem({ k: 'buddy', text: { zh: r.zh, en: r.en || r.zh }, persona: S.persona });
  } catch (e) {
    typing(false);
    addItem({ k: 'err', text: e.message, retry: () => { S.feed.pop(); repaintFeed(); sendMessage(text); } });
  } finally { S.busy = false; renderQuick(); }
}
$('#sendForm').onsubmit = (e) => { e.preventDefault(); sendMessage($('#chatInput').value.trim()); };

function renderSetup() {
  const sc = S.meta.scenarios; const me = S.persona;
  const people = S.meta.people;
  $('#errands').innerHTML = Object.values(sc).map((s) => `<button class="errand" type="button" role="radio" aria-checked="${S.errand === s.id}" data-e="${s.id}"><b>${esc(T(s.title))}</b><q>${esc(T(s.say))}</q><span class="who">${pig(me, 28)}${esc(displayName())} → ${s.helpers.map((h) => esc(nm(people[h.person].tuntun))).join(' / ')}</span></button>`).join('')
    + (S.custom ? `<button class="errand" type="button" role="radio" aria-checked="${S.errand === 'custom'}" data-e="custom"><b>${L('我出的题', 'My errand')}</b><q>${esc(customSay())}</q></button>` : '');
  $$('#errands .errand').forEach((b) => (b.onclick = () => { S.errand = b.dataset.e; renderSetup(); }));
}
function customSay() { const c = S.custom; if (!c) return ''; const f = S.meta.foods[c.food]; const pl = S.meta.places[c.place]; return L(`帮我带一份${f.zh}，${c.deadline} 前送到${pl.zh}，跑腿费最多 ¥${c.maxFee}`, `Bring me ${f.en} at ${pl.en} by ${c.deadline}, fee up to ¥${c.maxFee}`); }
function fillCustomForm() {
  $('#cFood').innerHTML = Object.entries(S.meta.foods).map(([k, f]) => `<option value="${k}">${esc(T(f))}（¥${f.price}）</option>`).join('');
  $('#cPlace').innerHTML = Object.entries(S.meta.places).map(([k, p]) => `<option value="${k}">${esc(T(p))}</option>`).join('');
}
$('#btnCustom').onclick = () => {
  const fee = Number($('#cFee').value); const time = $('#cTime').value;
  if (!(fee >= 1 && fee <= 20)) { toast(L('跑腿费请填 ¥1–20', 'Fee must be ¥1–20')); $('#cFee').focus(); return; }
  if (!/^\d{2}:\d{2}$/.test(time) || time < '06:00' || time > '23:30') { toast(L('时间请选 06:00–23:30 之间', 'Pick a time between 06:00 and 23:30')); $('#cTime').focus(); return; }
  S.custom = { food: $('#cFood').value, place: $('#cPlace').value, deadline: time, maxFee: Math.round(fee) };
  S.errand = 'custom'; renderSetup(); toast(L('已选上你出的题，点“让它去办”', 'Your errand is selected. Tap "Send it off"'));
};
let setupSheet = null;
$('#btnErrandOpts').onclick = () => {
  renderSetup();
  setupSheet = sheet({ title: L('任务设置', 'Errand settings'), body: $('#setup'), onClose: () => { $('#setupHold').append($('#setup')); setupSheet = null; } });
};
$('#btnStart').onclick = () => { setupSheet?.close(); go('chat'); startErrand(S.errand, false); };
const params = () => ({ style: customStyle(S.persona) || undefined, scenario: S.errand, custom: S.errand === 'custom' ? S.custom : undefined, mePersona: S.persona, helperPersona: S.errand === 'custom' ? 'wenrou' : undefined, answers: S.answers });

async function startErrand(id, typed) {
  if (S.busy) return;
  S.errand = id; S.answers = []; S.shown = 0; S.run = null; S.fast = false; S.typed = typed;
  closeThread(); renderQuick();
  await step();
}
async function step() {
  if (S.busy) return; S.busy = true; renderQuick(); typing(true);
  try {
    const r = withBuddyName(await api('/api/run', params()));
    S.run = r; typing(false);
    await renderEvents();
  } catch (e) {
    typing(false);
    addItem({ k: 'err', text: e.message, retry: () => { S.feed.pop(); repaintFeed(); step(); } });
  } finally { S.busy = false; renderQuick(); }
}
async function renderEvents() {
  const r = S.run; const evs = r.log.events;
  for (let i = S.shown; i < evs.length; i++) {
    const e = evs[i];
    if (!S.fast && r.lines[e.id]) { typing(true); await sleep(TYPING_MS); typing(false); } else if (!S.fast) await sleep(EVENT_GAP_MS);
    addItem({ k: 'ev', r, e, typed: S.typed });
    S.shown = i + 1;
  }
  if (r.log.pending) { collapseThreads(); askCard(r.log.pending); return; }
  collapseThreads();
  addItem({ k: 'deal', r });
  await writeDiary();
}
function askCard(pd) {
  const r = S.run; const d = pd.data;
  const place = T(S.meta.places[d.place] || { zh: d.place, en: d.place });
  const q = pd.kind === 'spend' ? L(`这单一共 ¥${d.total}（饭钱 ¥${d.foodPrice} + 跑腿费 ¥${d.fee}），从你的豚豚钱包付，可以吗？`, `This one is ¥${d.total} in all (food ¥${d.foodPrice} + fee ¥${d.fee}), paid from your Tuntun wallet. OK?`)
    : pd.kind === 'meet' ? L(`${d.time} 在${place}当面交接，可以见面吗？`, `Meet in person at ${place} at ${d.time}?`)
      : L(`收到饭了吗？你确认后 ¥${d.total} 才付给对方`, `Got the food? The ¥${d.total} is paid only after you confirm`);
  const yes = pd.kind === 'receive' ? L('收到了，付钱', 'Got it, pay') : pd.kind === 'meet' ? L('可以见面', 'Yes, meet') : L('同意', 'Yes');
  const no = pd.kind === 'receive' ? L('没收到', 'Not received') : pd.kind === 'meet' ? L('不见面，放门口', 'No, leave it') : L('不同意', 'No');
  const why = pd.kind === 'spend' ? L('花钱必须你点头，它不能自己答应。', 'Spending needs your yes; it can\'t agree alone.') : pd.kind === 'meet' ? L('见面必须你点头。不想见面，它会请对方放在约定地点。', 'Meeting needs your yes. If not, it asks for a drop-off.') : L('钱先在钱包里冻结着，你确认收到才付给对方。', 'The money is held in your wallet until you confirm.');
  $('#askCard')?.remove();
  const div = document.createElement('div'); div.className = 'ask-card'; div.id = 'askCard';
  div.innerHTML = `<div class="ask-who">${pig(r.cast.me.persona, 28)}<span>${esc(L(`${nm(r.cast.me.tuntun)}问你`, `${nm(r.cast.me.tuntun)} asks`))}</span></div><div class="q">${esc(q)}</div><p class="help">${esc(why)}</p>${pd.kind === 'meet' ? '' : `<p class="wallet-note">${L('演示余额 · 不扣真钱', 'Demo balance, no real money')}</p>`}<div class="ask-btns"><button class="btn pri" id="btnYes">${esc(yes)}</button><button class="btn" id="btnNo">${esc(no)}</button></div>`;
  $('#chat').append(div); scrollChat();
  const answer = async (a) => { div.querySelectorAll('button').forEach((b) => (b.disabled = true)); S.answers.push(a); div.remove(); S.fast = false; await step(); };
  $('#btnYes').onclick = () => answer('yes'); $('#btnNo').onclick = () => answer('no');
}
function dealCard(r) {
  const rc = r.receipt; const d = rc.deal;
  const div = document.createElement('div'); div.className = 'deal-card';
  div.innerHTML = rc.outcome === 'done' && d
    ? `<b>${L('办好了，饭已送到', 'Done, food delivered')} ✓</b><div class="deal-row"><span ${tipAttr(`合计 = 饭钱 ¥${d.foodPrice} + 跑腿费 ¥${d.fee}`, `Total = food ¥${d.foodPrice} + fee ¥${d.fee}`)}>${L('一共花了', 'Spent')} <b>¥${d.total}</b></span><span>${d.time} · ${esc(T(S.meta.places[d.place]))}</span></div>`
    : `<b>${rc.outcome === 'disputed' ? L('有争议：钱继续冻结，转人工处理', 'Disputed: the money stays frozen for a human to sort out') : L('今天没谈成，一分钱没花', 'No deal today, no money spent')}</b>`;
  return div;
}
async function writeDiary() {
  S.busy = true; renderQuick(); typing(true);
  try {
    const v = withBuddyName(await api('/api/diary', params()));
    typing(false);
    const entry = addToJournal(v);
    addItem({ k: 'diary', v: entry });
    if (S.tab === 'diary') renderJournal();
  } catch (e) {
    typing(false);
    addItem({ k: 'err', text: L(`日记没写成：${e.message}`, `The diary didn't come out: ${e.message}`), retry: () => { S.feed.pop(); repaintFeed(); writeDiary(); } });
  } finally { S.busy = false; renderQuick(); }
}
function diaryMessage(v) {
  const me = v.cast.me;
  const div = document.createElement('div'); div.className = 'msg them';
  div.innerHTML = `<span class="av">${pig(me.persona, 36)}</span><div class="body"><div class="bub">${esc(oneLiner(v.diary))}</div>
    <div class="diary-msg"><div class="dm-who">${esc(nm(me.tuntun))}${L('的日记', '\'s diary')} · ${esc(dateLabel(v))}</div>${headlineHtml(v)}
    <div class="dm-btns"><button class="btn pri dm-share">${L('分享成图片', 'Share as image')}</button><button class="btn dm-open">${L('看日记', 'Open diary')}</button></div></div></div>`;
  div.querySelector('.dm-open').onclick = () => openMine(v.id);
  div.querySelector('.dm-share').onclick = (e) => shareDiary(v, e.currentTarget);
  return div;
}
function openMine(id) {
  go('diary');
  const card = $(`.jr[data-id="${id}"]`) || $('.jr');
  card?.scrollIntoView({ block: 'start' });
  card?.classList.add('flash');
}

const JOURNAL_KEY = 'journal16';
const JOURNAL_MAX = 20;
function loadJournal() {
  try { const xs = JSON.parse(readPref(JOURNAL_KEY) || '[]'); return Array.isArray(xs) ? xs.filter((x) => x?.diary?.headline && x.cast?.me && x.receipt) : []; } catch { return []; }
}
function saveJournal() {
  for (let keep = JOURNAL_MAX; keep > 0; keep = Math.floor(keep / 2)) if (writePref(JOURNAL_KEY, JSON.stringify(S.journal.slice(0, keep)))) return;
}
function addToJournal(v) {
  const entry = { id: `d${Date.now()}`, diary: v.diary, receipt: v.receipt, cast: v.cast, sc: v.sc };
  S.journal = [entry, ...S.journal].slice(0, JOURNAL_MAX); saveJournal();
  return entry;
}
function journalEntry(v, { example = false } = {}) {
  const me = v.cast.me;
  return `<article class="jr" data-id="${esc(v.id || 'example')}">
    <div class="jr-top"><span class="jr-date">${esc(dateLabel(v))}</span>${example ? `<span class="jr-tag">${L('示例', 'Example')}</span>` : ''}</div>
    ${headlineHtml(v)}
    <div class="jr-voice"><span class="av">${pig(me.persona, 36)}</span><p class="bub">${esc(oneLiner(v.diary))}</p></div>
    <details class="jr-more"><summary>${L('看经过', 'See how it went')}</summary><div class="dc-body">${entriesHtml(v)}</div><p class="dc-money">${esc(moneyLine(v))}</p></details>
    <div class="jr-acts"><button class="btn small jr-share" type="button">${L('分享成图片', 'Share as image')}</button></div>
  </article>`;
}
function renderJournal() {
  const box = $('#journal'); const name = displayName();
  $('#diarySub').textContent = L(`${name}帮你办的每件事，都按它的口吻记在这里。`, `Everything ${name} does for you, written up in its own voice.`);
  const wire = (list) => $$('.jr', box).forEach((el, i) => { el.querySelector('.jr-share').onclick = (e) => shareDiary(list[i], e.currentTarget); });
  if (S.journal.length) { box.innerHTML = S.journal.map((v) => journalEntry(v)).join(''); wire(S.journal); return; }
  box.innerHTML = `<div class="jr-empty"><span class="jr-empty-pig" style="background:${P(S.persona).tint}">${pig(S.persona, 88)}</span><h2>${L('还没有日记', 'No diary yet')}</h2><p>${esc(L(`让${name}帮你带一次饭，办完它会把经过写成日记放在这里。`, `Ask ${name} to get you food once; afterwards it writes the story here.`))}</p><button class="btn pri big" id="btnFirstErrand" type="button">${L('让它去带饭', 'Send it for food')}</button></div><div id="exampleSlot"></div>`;
  $('#btnFirstErrand').onclick = () => { go('chat'); startErrand(S.errand, false); };
  showExample();
}
async function showExample() {
  const key = `${S.persona}|${JSON.stringify(customStyle(S.persona))}|${buddyName()}`;
  try {
    if (!S.example || S.example.key !== key) S.example = { key, v: withBuddyName(await api('/api/diary', { scenario: 'lunch', mePersona: S.persona, auto: true, llm: false, style: customStyle(S.persona) || undefined })) };
    const slot = $('#exampleSlot'); if (!slot || S.journal.length) return;
    slot.innerHTML = `<p class="jr-example-note">${L('先看看日记长什么样：', 'Here is what a diary looks like:')}</p>${journalEntry(S.example.v, { example: true })}`;
    slot.querySelector('.jr-share').onclick = (e) => shareDiary(S.example.v, e.currentTarget);
  } catch { $('#exampleSlot')?.replaceChildren(); }
}

const aliasNames = () => { const n = buddyName(); return n ? { zh: n, en: n } : DEFAULT_NAME; };
function withBuddyName(view) {
  const me = view?.cast?.me?.tuntun; const names = aliasNames();
  if (!me || (me.zh === names.zh && me.en === names.en)) return view;
  const raw = JSON.stringify(view);
  if ((names.zh !== me.zh && raw.includes(names.zh)) || (names.en !== me.en && raw.includes(names.en))) return view;
  const json = (x) => JSON.stringify(x).slice(1, -1);
  const out = JSON.parse(raw.split(me.zh).join(json(names.zh)).split(me.en).join(json(names.en)));
  out.realTuntun = me; out.shownTuntun = names;
  return out;
}
async function shareDiary(v, btn) {
  if (!v) return toast(L('还没有日记', 'No diary yet'));
  if (btn) btn.disabled = true;
  try {
    const { blob, url } = await renderShare(v, { lang: getLang(), meta: S.meta });
    const file = new File([blob], `tuntun-diary-${v.sc.id}.png`, { type: 'image/png' });
    const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
    const sh = sheet({ title: L('分享成图片', 'Share as image'), body: `<p class="help">${L('图片就在你的设备上画出来，不会上传到任何地方。', 'The image is drawn on your device and never uploaded.')}</p><div class="row gap"><a class="btn pri" id="btnSave" href="${url}" download="tuntun-diary-${v.sc.id}.png">${L('保存图片', 'Save image')}</a>${canShare ? `<button class="btn" id="btnSys">${L('发给朋友', 'Send to a friend')}</button>` : ''}</div><p class="help">${L('手机上也可以长按图片保存。点图片可以放大。', 'On a phone you can also long-press the image to save it. Tap it to enlarge.')}</p><img class="share-img" src="${url}" alt="${esc(T(v.diary.headline))}">` });
    sh.body.querySelector('.share-img').onclick = () => lightbox(url, T(v.diary.headline));
    sh.body.querySelector('#btnSys')?.addEventListener('click', () => navigator.share({ files: [file], title: T(v.diary.headline) }).catch(() => {}));
  } catch (e) { toast(L(`生成图片失败：${e.message}`, `Could not make the image: ${e.message}`)); } finally { if (btn) btn.disabled = false; }
}

function startIntro() {
  openOnboarding({
    personas: S.meta.personas, persona: S.persona, takenNames: takenNames(),
    onDone: ({ persona }) => {
      setPersona(persona);
      S.feed = []; S.run = null; S.greetIndex = 0; repaintFeed();
      go('chat'); greet();
    },
  });
}
$('#btnReplayIntro').onclick = startIntro;
$('#menuIntro').onclick = (e) => { e.preventDefault(); $('details.menu').open = false; startIntro(); };

function wantsJudge() { return location.pathname === '/judge' || location.hash === '#judge'; }
async function boot() {
  initTips(); applyLang();
  $('#btnLang').onclick = () => setLang(getLang() === 'en' ? 'zh' : 'en');
  try { S.meta = await api('/api/meta'); } catch (e) { $('#main').innerHTML = `<div class="wrap"><p class="bad">${esc(e.message)}</p><button class="btn" onclick="location.reload()">${L('重新加载', 'Reload')}</button></div>`; return; }
  if (!S.meta.personas[S.persona]) S.persona = 'yuanqi';
  S.journal = loadJournal();
  fillCustomForm(); renderPersona(); renderSetup(); renderChatTop();
  const h = location.hash.slice(1);
  go(h === 'talk' ? 'chat' : TABS.includes(h) ? h : 'chat', false);
  greet();
  onLang(() => { renderPersona(); renderSetup(); renderChatTop(); repaintFeed(); renderQuick(); if (S.tab === 'diary') renderJournal(); });
  initTour(app); initJudge(app);
  if (wantsJudge()) openJudge();
  else if (!hasSeenIntro() && !/[?&]notour/.test(location.search)) startIntro();
}
export const app = {
  go, S, startErrand, renderJournal, renderSetup,
  waitIdle: async (ms = 30000) => { const t = Date.now(); while ((S.busy || (S.run && S.shown < S.run.log.events.length)) && Date.now() - t < ms) await sleep(100); },
};
boot();
