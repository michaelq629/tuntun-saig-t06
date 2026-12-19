import { $, $$, esc, L, T, api, readPref, writePref, applyLang, setLang, getLang, onLang, toast, initTips, tipAttr, sheet, lightbox, sleep } from '/ui.js';
import { mascotSvg } from '/mascot.js';
import { checkLine } from '/lib/style-check.mjs';
import { renderShare } from '/share.js';
import { initTour } from '/tour.js';
import { initJudge, openJudge } from '/judge.js';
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
  errand: 'lunch', helperPersona: null, custom: null,
  run: null, answers: [], shown: 0, busy: false, fast: false, typed: false,
  samples: [], diaryKey: 's1', mine: null, factsOn: false, editing: false,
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
  if (tab === 'diary' && !$('#diaryCard').innerHTML) showDiary(S.diaryKey);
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
function styleBadge(text, id) {
  const r = checkLine(text, id); const p = P(id);
  const zh = `口吻检查（${p.zh}）：口头禅 ${r.catchHit ? `“${r.catchHit}”✓` : '无'} · ${r.len} 个字（要求 ${p.len[0]}–${p.len[1]}）${r.lenOk ? '✓' : '✗'} · 表情 ${r.emojis} 个${r.emojiOk ? '✓' : '✗'} · ${p.mustHave.zh}${r.mustOk ? '✓' : '✗'} · 禁用说法 ${r.banned} 次${r.bannedHits.length ? `（${r.bannedHits.map((b) => b.match).join('、')}）` : ''}`;
  const en = `Voice check (${p.en}): catchphrase ${r.catchHit ? `"${r.catchHit}" ✓` : 'none'} · ${r.len} chars (needs ${p.len[0]}–${p.len[1]}) ${r.lenOk ? '✓' : '✗'} · ${r.emojis} emoji ${r.emojiOk ? '✓' : '✗'} · ${p.mustHave.en} ${r.mustOk ? '✓' : '✗'} · banned phrases ${r.banned}`;
  return `<span class="badge ${r.pass ? '' : 'bad'}" ${tipAttr(zh, en)}>${r.pass ? L('✓ 是它的口吻', '✓ In character') : L('✗ 不像它', '✗ Off-voice')}</span>`;
}
function renderSpec() {
  const p = P(S.persona); const en = getLang() === 'en';
  const em = p.emoji.max === 0 ? L('不用任何表情', 'No emoji at all') : `${p.emoji.min}–${p.emoji.max} ${L('个，只用', 'per line, only')} ${p.emoji.set.join(' ')}`;
  $('#spec').innerHTML = [
    [L('口头禅', 'Catchphrases'), (en ? p.catchEn : p.catchphrases).map((c) => `<span class="tag">${esc(c)}</span>`).join('') + `<div class="help">${L('至少 60% 的句子要带一个', 'At least 60% of lines carry one')}</div>`],
    [L('句子长短', 'Length'), `${p.len[0]}–${p.len[1]} ${L('个字（不算表情和标点）', 'characters (not counting emoji or punctuation)')}${p.maxClause ? `<div class="help">${L(`每个小句不超过 ${p.maxClause} 个字`, `Each clause ≤ ${p.maxClause} characters`)}</div>` : ''}`],
    [L('表情', 'Emoji'), esc(em)],
    [L('必须', 'Must'), esc(T(p.mustHave))],
    [L('从不', 'Never'), p.banned.map((b) => `<div>· ${esc(T(b))}</div>`).join('')],
  ].map(([k, v]) => `<div class="spec-row"><div class="k">${k}</div><div>${v}</div></div>`).join('');
  const b = S.meta.eval?.blind?.perPersona?.[S.persona];
  $('#personaScore').innerHTML = b ? `<p class="truth-inline"><span class="ok" aria-hidden="true">✓</span> <span ${tipAttr(`盲测：把 AI 新写的 ${b.n} 句话打乱、去掉名字，交给另一个 AI 只凭说话方式猜是谁说的，猜对 ${b.correct} 句。`, `Blind test: ${b.n} fresh AI lines, shuffled and unnamed, shown to a separate AI that guesses the speaker from the voice alone. It got ${b.correct} right.`)}>${L(`说话风格稳定：随机抽 ${b.n} 句，${b.correct} 句都能认出是“${p.zh}”`, `Stays in character: ${b.correct} of ${b.n} random lines recognised as "${p.en}"`)}</span> · <a href="/lab">${L('看测评', 'See the test')}</a></p>` : '';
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
  if (item.k === 'buddy') chat.append(buddyBubble(T(item.text), item.persona, item.check ? styleBadge(item.check, item.persona) : ''));
  else if (item.k === 'user') chat.append(userBubble(T(item.text)));
  else if (item.k === 'sys') chat.append(sysLine(T(item.text)));
  else if (item.k === 'deal') chat.append(dealCard(item.r));
  else if (item.k === 'diary') chat.append(diaryMessage(item.v));
  else if (item.k === 'err') chat.append(errorRow(item));
}
function buddyBubble(text, persona, meta = '') {
  const d = document.createElement('div'); d.className = 'msg them';
  d.innerHTML = `<span class="av">${pig(persona, 36)}</span><div class="body"><div class="bub">${esc(text)}</div>${meta ? `<div class="bub-meta">${meta}</div>` : ''}</div>`;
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
    const n = d.querySelectorAll('.nego-list > *').length;
    d.querySelector('.nego-n').textContent = L(`${n} 条 · 点开看它们怎么谈的`, `${n} messages · tap to see how they talked`);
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
    if (mine && TO_OWNER.has(e.type)) return { el: buddyBubble(text, sp.persona, lineMeta(l)) };
    const d = document.createElement('div'); d.className = `msg mini ${mine ? 'mine' : 'them'}`;
    d.innerHTML = `<span class="av">${pig(sp.persona, 28)}</span><div class="body"><div class="name">${esc(nm(sp.tuntun))} · ${e.at}</div><div class="bub">${esc(text)}</div><div class="bub-meta">${lineMeta(l)}</div></div>`;
    return { el: d, inThread: true };
  }
  const chip = T(r.chips[e.id]);
  if (MAIN_SYS.has(e.type)) return { el: sysLine(chip, e.at) };
  return { el: sysLine(chip, e.at), inThread: true };
}
function lineMeta(l) {
  const st = l.style; const p = P(l.persona); const good = st.pass && l.facts.ok;
  const tipZh = `口吻：${st.pass ? '符合' : '不符合'}${p.zh}的说话习惯${st.catchHit ? `（用了口头禅“${st.catchHit}”）` : ''} · 事实：${l.facts.ok ? '数字、时间、地点都和经过对得上' : '有和经过对不上的地方'}`;
  const tipEn = `Voice: ${st.pass ? 'matches' : 'does not match'} how ${p.en} talks${st.catchHit ? ` (catchphrase "${st.catchHit}")` : ''} · Facts: ${l.facts.ok ? 'numbers, times and places match what happened' : 'something does not match what happened'}`;
  return `<span class="badge tick ${good ? '' : 'bad'}" ${tipAttr(tipZh, tipEn)} aria-label="${esc(L(tipZh, tipEn))}">${good ? '✓' : '✗'}</span>`;
}

function greet() {
  const text = greetingFor(S.persona, S.greetIndex++);
  addItem({ k: 'buddy', text, persona: S.persona, check: text.zh });
  renderQuick();
}
function renderQuick() {
  const box = $('#quick'); const active = S.busy || (S.run && (S.run.log.pending || S.shown < S.run.log.events.length));
  if (active) { box.innerHTML = ''; return; }
  const chips = Object.values(S.meta.scenarios).map((s) => `<button class="chip" type="button" data-q="${s.id}">${esc(T(s.title))}</button>`);
  if (S.mine) chips.unshift(`<button class="chip" type="button" data-q="diary">${L('看今天的日记', 'See today\'s diary')}</button>`);
  box.innerHTML = chips.join('');
  $$('#quick .chip').forEach((b) => (b.onclick = () => (b.dataset.q === 'diary' ? openMine() : startErrand(b.dataset.q, false))));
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
    const r = await api('/api/say', { persona: S.persona, text });
    typing(false);
    addItem({ k: 'buddy', text: { zh: r.zh, en: r.en || r.zh }, persona: S.persona, check: r.zh });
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
  $$('#errands .errand').forEach((b) => (b.onclick = () => { S.errand = b.dataset.e; S.helperPersona = null; renderSetup(); }));
  const def = S.errand === 'custom' ? 'wenrou' : sc[S.errand].helpers[sc[S.errand].helpers.length - 1].persona;
  const hp = S.helperPersona || def;
  $('#helperPick').innerHTML = Object.values(S.meta.personas).map((p) => `<button class="chip" type="button" role="radio" aria-checked="${p.id === hp}" data-h="${p.id}"><span class="pig">${pig(p.id, 28)}</span>${esc(T(p))}</button>`).join('');
  $$('#helperPick .chip').forEach((b) => (b.onclick = () => { S.helperPersona = b.dataset.h; renderSetup(); }));
}
function customSay() { const c = S.custom; if (!c) return ''; const f = S.meta.foods[c.food]; const pl = S.meta.places[c.place]; return L(`帮我带一份${f.zh}，${c.deadline} 前送到${pl.zh}，跑腿费最多 ${c.maxFee} 积分`, `Bring me ${f.en} at ${pl.en} by ${c.deadline}, fee up to ${c.maxFee} pts`); }
function fillCustomForm() {
  $('#cFood').innerHTML = Object.entries(S.meta.foods).map(([k, f]) => `<option value="${k}">${esc(T(f))}（${f.price} ${L('积分', 'pts')}）</option>`).join('');
  $('#cPlace').innerHTML = Object.entries(S.meta.places).map(([k, p]) => `<option value="${k}">${esc(T(p))}</option>`).join('');
}
$('#btnCustom').onclick = () => {
  const fee = Number($('#cFee').value); const time = $('#cTime').value;
  if (!(fee >= 1 && fee <= 20)) { toast(L('跑腿费请填 1–20 积分', 'Fee must be 1–20 points')); $('#cFee').focus(); return; }
  if (!/^\d{2}:\d{2}$/.test(time) || time < '06:00' || time > '23:30') { toast(L('时间请选 06:00–23:30 之间', 'Pick a time between 06:00 and 23:30')); $('#cTime').focus(); return; }
  S.custom = { food: $('#cFood').value, place: $('#cPlace').value, deadline: time, maxFee: Math.round(fee) };
  S.errand = 'custom'; S.helperPersona = S.helperPersona || 'wenrou'; renderSetup(); toast(L('已选上你出的题，点“让它去办”', 'Your errand is selected. Tap "Send it off"'));
};
let setupSheet = null;
$('#btnErrandOpts').onclick = () => {
  renderSetup();
  setupSheet = sheet({ title: L('任务设置', 'Errand settings'), body: $('#setup'), onClose: () => { $('#setupHold').append($('#setup')); setupSheet = null; } });
};
$('#btnStart').onclick = () => { setupSheet?.close(); go('chat'); startErrand(S.errand, false); };
const params = () => ({ scenario: S.errand, custom: S.errand === 'custom' ? S.custom : undefined, mePersona: S.persona, helperPersona: S.helperPersona || (S.errand === 'custom' ? 'wenrou' : undefined), answers: S.answers });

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
  const q = pd.kind === 'spend' ? L(`要花 ${d.total} 积分（饭钱 ${d.foodPrice} + 跑腿费 ${d.fee}），可以吗？`, `This costs ${d.total} pts (food ${d.foodPrice} + fee ${d.fee}). OK?`)
    : pd.kind === 'meet' ? L(`${d.time} 在${place}当面交接，可以见面吗？`, `Meet in person at ${place} at ${d.time}?`)
      : L(`收到饭了吗？你确认后 ${d.total} 积分才给对方`, `Got the food? ${d.total} pts are paid only after you confirm`);
  const yes = pd.kind === 'receive' ? L('收到了，付积分', 'Got it, pay') : pd.kind === 'meet' ? L('可以见面', 'Yes, meet') : L('同意', 'Yes');
  const no = pd.kind === 'receive' ? L('没收到', 'Not received') : pd.kind === 'meet' ? L('不见面，放门口', 'No, leave it') : L('不同意', 'No');
  const why = pd.kind === 'spend' ? L('花积分必须你点头，它不能自己答应。', 'Spending needs your yes; it can\'t agree alone.') : pd.kind === 'meet' ? L('见面必须你点头。不想见面，它会请对方放在约定地点。', 'Meeting needs your yes. If not, it asks for a drop-off.') : L('积分先冻结着，你确认收到才付给对方。', 'Points stay frozen until you confirm.');
  $('#askCard')?.remove();
  const div = document.createElement('div'); div.className = 'ask-card'; div.id = 'askCard';
  div.innerHTML = `<div class="ask-who">${pig(r.cast.me.persona, 28)}<span>${esc(L(`${nm(r.cast.me.tuntun)}问你`, `${nm(r.cast.me.tuntun)} asks`))}</span></div><div class="q">${esc(q)}</div><p class="help">${esc(why)}</p><div class="ask-btns"><button class="btn pri" id="btnYes">${esc(yes)}</button><button class="btn" id="btnNo">${esc(no)}</button></div>`;
  $('#chat').append(div); scrollChat();
  const answer = async (a) => { div.querySelectorAll('button').forEach((b) => (b.disabled = true)); S.answers.push(a); div.remove(); S.fast = false; await step(); };
  $('#btnYes').onclick = () => answer('yes'); $('#btnNo').onclick = () => answer('no');
}
function dealCard(r) {
  const rc = r.receipt; const d = rc.deal;
  const div = document.createElement('div'); div.className = 'deal-card';
  const sm = r.summary; const allGood = sm.stylePass === sm.lines && sm.factsOk === sm.lines;
  const note = allGood ? L(`✓ ${sm.lines} 句话都是各自的口吻，数字和时间都对得上`, `✓ All ${sm.lines} lines stay in character and match the facts`) : L(`${sm.lines} 句话里，${sm.stylePass} 句口吻对，${sm.factsOk} 句事实对`, `Of ${sm.lines} lines, ${sm.stylePass} in character, ${sm.factsOk} factually right`);
  div.innerHTML = rc.outcome === 'done' && d
    ? `<b>${L('办好了，饭已送到', 'Done, food delivered')} ✓</b><div class="deal-row"><span ${tipAttr(`合计 = 饭钱 ${d.foodPrice} + 跑腿费 ${d.fee}`, `Total = food ${d.foodPrice} + fee ${d.fee}`)}>${L('一共花了', 'Spent')} <b>${d.total}</b> ${L('积分', 'pts')}</span><span>${d.time} · ${esc(T(S.meta.places[d.place]))}</span></div><p class="help">${note}</p>`
    : `<b>${rc.outcome === 'disputed' ? L('有争议：积分继续冻结，转人工处理', 'Disputed: points stay frozen for a human to sort out') : L('今天没谈成，积分一分没花', 'No deal today, no points spent')}</b><p class="help">${note}</p>`;
  return div;
}
async function writeDiary() {
  S.busy = true; renderQuick(); typing(true);
  try {
    const v = withBuddyName(await api('/api/diary', params()));
    S.mine = v; typing(false);
    addItem({ k: 'diary', v });
    renderDiaryPick();
    if (S.diaryKey === 'mine' || S.tab === 'diary') showDiary('mine');
  } catch (e) {
    typing(false);
    addItem({ k: 'err', text: L(`日记没写成：${e.message}`, `The diary didn't come out: ${e.message}`), retry: () => { S.feed.pop(); repaintFeed(); writeDiary(); } });
  } finally { S.busy = false; renderQuick(); }
}
function diaryMessage(v) {
  const d = v.diary; const ck = v.check[getLang()]; const me = v.cast.me; const p = P(me.persona);
  const first = d.entries[0]; const excerpt = first ? (getLang() === 'en' ? first.en : first.zh) : '';
  const div = document.createElement('div'); div.className = 'msg them';
  div.innerHTML = `<span class="av">${pig(me.persona, 36)}</span><div class="body"><div class="bub">${esc(L('我把今天的事写成日记啦，你看看！', 'I wrote today up as a diary. Take a look!'))}</div>
    <div class="diary-msg"><div class="dm-head" style="background:${p.tint}">${pig(me.persona, 40)}<div><div class="dm-who">${esc(nm(me.tuntun))}${L('的日记', '\'s diary')}</div><b>${esc(T(d.title))}</b></div></div><p class="dm-text">${esc(excerpt)}</p>
    <p class="dm-ok ${ck.ok ? 'ok' : 'bad'}">${ck.ok ? L(`✓ ${ck.keyTotal} 条事实都对得上原始对话`, `✓ All ${ck.keyTotal} facts match the conversation`) : L(`✗ 有 ${ck.wrong.length + ck.invented.length} 处和对话对不上`, `✗ ${ck.wrong.length + ck.invented.length} things don't match`)}</p>
    <div class="dm-btns"><button class="btn pri dm-share">${L('分享成图片', 'Share as image')}</button><button class="btn dm-open">${L('打开日记', 'Open diary')}</button></div></div></div>`;
  div.querySelector('.dm-open').onclick = () => { S.mine = v; openMine(); };
  div.querySelector('.dm-share').onclick = (e) => shareDiary(v, e.currentTarget);
  return div;
}
function openMine() { go('diary'); showDiary('mine'); }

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
function withRealName(diary, view) {
  const real = view.realTuntun; const shown = view.shownTuntun;
  if (!real || !shown) return diary;
  const swap = (text, lang) => (typeof text === 'string' ? text.split(shown[lang]).join(real[lang]) : text);
  const pair = (o) => (o && typeof o === 'object' ? { ...o, zh: swap(o.zh, 'zh'), en: swap(o.en, 'en') } : o);
  return { ...diary, title: pair(diary.title), ending: pair(diary.ending), entries: diary.entries.map(pair) };
}

function renderDiaryPick() {
  const opts = S.samples.map((s) => ({ k: `s${s.sample}`, persona: s.cast.me.persona, label: L(`${T(s.cast.me.tuntun)} · ${P(s.cast.me.persona).zh}`, `${T(s.cast.me.tuntun)} · ${P(s.cast.me.persona).en}`) }));
  if (S.mine) opts.unshift({ k: 'mine', persona: S.mine.cast.me.persona, label: L(`${T(S.mine.cast.me.tuntun)} · 我的这单`, `${T(S.mine.cast.me.tuntun)} · my errand`) });
  $('#diaryPick').innerHTML = opts.map((o) => `<button class="chip" role="tab" aria-selected="${o.k === S.diaryKey}" data-k="${o.k}"><span class="pig">${pig(o.persona, 28)}</span>${esc(o.label)}</button>`).join('');
  $$('#diaryPick .chip').forEach((b) => (b.onclick = () => showDiary(b.dataset.k)));
}
const curDiary = () => (S.diaryKey === 'mine' ? S.mine : S.samples.find((s) => `s${s.sample}` === S.diaryKey));
function showDiary(k) {
  S.diaryKey = k; S.editing = false; renderDiaryPick();
  const v = curDiary();
  if (!v) { $('#diaryCard').innerHTML = `<div class="loading">${L('还没有日记。去聊天里让豚豚帮你办件事吧。', 'No diary yet. Ask your Tuntun to run an errand in the chat.')}</div>`; $('#truthLine').innerHTML = ''; return; }
  renderDiaryCard(v); renderTruth(v);
}
function markFacts(text, refs, v) {
  const lang = getLang(); const ev = v.log.events.filter((e) => refs.includes(e.id));
  const bad = [...v.check[lang].wrong, ...v.check[lang].invented].map((w) => String(w.what).trim());
  const names = [];
  for (const p of Object.values(S.meta.places)) names.push(T(p));
  for (const f of Object.values(S.meta.foods)) names.push(T(f));
  for (const c of Object.values(v.cast)) names.push(T(c.owner), T(c.tuntun));
  const reName = names.filter(Boolean).sort((a, b) => b.length - a.length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const re = new RegExp(`(\\d{1,2}:\\d{2})|(\\d+\\s?(?:积分|pts?|points?))${reName ? `|(${reName})` : ''}`, 'g');
  let out = ''; let last = 0;
  for (const m of text.matchAll(re)) {
    out += esc(text.slice(last, m.index)); last = m.index + m[0].length;
    const tok = m[0]; const num = tok.match(/^\d+/)?.[0];
    const src = ev.find((e) => JSON.stringify(e.data).includes(tok.includes(':') ? `"${tok}"` : num ? `:${num}` : '') || T(v.chips[e.id]).includes(tok));
    const isBad = bad.some((b) => b && (tok.includes(b) || b.includes(tok)));
    const tip = src ? `${src.at} · ${T(v.chips[src.id])}` : L('出自这一段写到的经过', 'From the steps this paragraph covers');
    out += `<span class="fact${isBad ? ' badf' : ''}" tabindex="0" data-tip="${esc(tip)}">${esc(tok)}</span>`;
  }
  return out + esc(text.slice(last));
}
function renderDiaryCard(v) {
  const d = v.diary; const me = v.cast.me; const p = P(me.persona); const rc = v.receipt; const lang = getLang();
  const deal = rc.deal;
  $('#diaryCard').className = `diary-card${S.factsOn ? ' facts-on' : ''}`;
  $('#diaryCard').innerHTML = `
    <div class="dc-head" style="background:linear-gradient(180deg, ${p.tint}, #fff)"><span class="pig" style="background:#fff">${pig(me.persona, 64)}</span><div><div class="dc-who">${esc(nm(me.tuntun))}${L('的日记', '\'s diary')} · ${esc(T(p))} · ${v.sc.date}</div><div class="dc-title">${esc(T(d.title))}</div></div></div>
    <div class="dc-body">${d.entries.map((e, i) => `<div class="dc-entry"><div class="dc-time">${e.at || ''}</div><div class="dc-text" data-i="${i}">${markFacts(lang === 'en' ? e.en : e.zh, e.refs || [], v)}</div></div>`).join('')}</div>
    ${d.ending ? `<div class="dc-end">${esc(T(d.ending))}</div>` : ''}
    <div class="receipt">
      ${deal ? `<div><div class="rk">${L('饭菜', 'Food')}</div><div class="rv">${esc(T(S.meta.foods[rc.food]))}</div></div>
      <div ${tipAttr(`合计 = 饭钱 ${deal.foodPrice} + 跑腿费 ${deal.fee}`, `Total = food ${deal.foodPrice} + fee ${deal.fee}`)}><div class="rk">${L('一共花了', 'Spent')}</div><div class="rv">${L(`${deal.total} 积分（饭 ${deal.foodPrice} + 跑腿 ${deal.fee}）`, `${deal.total} pts (food ${deal.foodPrice} + fee ${deal.fee})`)}</div></div>
      <div><div class="rk">${deal.mode === 'drop' ? L('放在', 'Left at') : L('交接', 'Hand-off')}</div><div class="rv">${deal.time} · ${esc(T(S.meta.places[deal.place]))}</div></div>
      <div><div class="rk">${L('帮忙的同学', 'Helped by')}</div><div class="rv">${esc(T(deal.helperOwner))}（${esc(T(deal.helperTuntun))}）</div></div>` : `<div class="full"><div class="rk">${L('结果', 'Result')}</div><div class="rv">${L('没谈成，积分没花', 'No deal, no points spent')}</div></div>`}
      <div ${tipAttr('开价之后，两只豚豚一共来回出了几次价', 'How many offers went back and forth after the opening ask')}><div class="rk">${L('讨价还价', 'Bargaining')}</div><div class="rv">${L(`来回 ${rc.rounds} 次`, `${rc.rounds} rounds`)}</div></div>
      <div ${tipAttr('花积分、见面、确认收货，每一步都先问你', 'Spending, meeting and receipt each asked you first')}><div class="rk">${L('问过你', 'Asked you')}</div><div class="rv">${L(`${rc.ownerYes + rc.ownerNo} 次，你同意 ${rc.ownerYes} 次`, `${rc.ownerYes + rc.ownerNo} times, you said yes ${rc.ownerYes}`)}</div></div>
    </div>`;
}

const DECISION_WORDS = {
  spend: [['同意花积分', 'said yes to spending'], ['不同意花积分', 'said no to spending']],
  meet: [['同意见面', 'said yes to meeting'], ['不见面，放门口', 'chose a drop-off']],
  receive: [['确认收到饭', 'confirmed the food arrived'], ['说没收到', 'said it did not arrive']],
  mode: [['放在约定地点', 'left at the agreed spot'], ['放在约定地点', 'left at the agreed spot']],
};
function factWords(k, v) {
  if (k.k === 'time') return String(k.v);
  if (k.k === 'place') return T(S.meta.places[k.v]) || String(k.v);
  if (k.k === 'food') return T(S.meta.foods[k.v]) || String(k.v);
  if (k.k === 'fee' || k.k === 'amount') return L(`${k.v} 积分`, `${k.v} pts`);
  if (k.k === 'person') { const c = Object.values(v.cast).find((x) => x.person === k.v); return c ? T(c.owner) : String(k.v); }
  if (k.k === 'decision') { const [kind, answer] = String(k.v).split(':'); const w = DECISION_WORDS[kind]; if (w) { const [zh, en] = w[answer === 'yes' ? 0 : 1]; return L(zh, en); } }
  return getLang() === 'en' ? k.en : k.zh;
}
function renderTruth(v) {
  const ck = v.check[getLang()]; const box = $('#truthLine');
  if (S.editing) {
    box.innerHTML = `<div class="edit-bar"><p>${L('直接在日记里改一个数字、时间或地点，改完点“重新核对”。', 'Change a number, time or place right in the diary, then tap "Re-check".')}</p><div class="row gap"><button class="btn pri" id="btnRecheck">${L('重新核对', 'Re-check')}</button><button class="btn" id="btnEditCancel">${L('取消', 'Cancel')}</button></div></div>`;
    $('#btnRecheck').onclick = recheck; $('#btnEditCancel').onclick = () => showDiary(S.diaryKey);
    return;
  }
  const problems = ck.wrong.length + ck.invented.length + ck.missing.length;
  box.dataset.wrong = ck.wrong.length; box.dataset.invented = ck.invented.length; box.dataset.missing = ck.missing.length;
  box.innerHTML = `<p class="truth-inline ${problems ? 'has-bad' : ''}">${problems
    ? `<span class="bad">✗</span> ${L(`抓到 ${problems} 处和原始对话对不上`, `Caught ${problems} thing${problems > 1 ? 's' : ''} that don't match the conversation`)}`
    : `<span class="ok">✓</span> ${L(`${ck.keyTotal} 条事实都对得上原始对话`, `All ${ck.keyTotal} facts match the conversation`)}`} · <button class="linkish" id="btnFacts">${L('查看核对', 'See check')}</button>${v.edited ? ` · <button class="linkish" id="btnRestore">${L('恢复原文', 'Restore original')}</button>` : ''}${S.factsOn ? ` · <button class="linkish" id="btnUnmark">${L('取消标记', 'Clear highlights')}</button>` : ''}</p>`;
  $('#btnFacts').onclick = () => openFactSheet(v);
  $('#btnRestore')?.addEventListener('click', () => showDiary(S.diaryKey));
  $('#btnUnmark')?.addEventListener('click', () => { S.factsOn = false; $('#diaryCard').classList.remove('facts-on'); renderTruth(v); });
}
function openFactSheet(v) {
  const lang = getLang(); const ck = v.check[lang];
  const problems = [...ck.wrong, ...ck.invented];
  const groups = [];
  for (const k of v.keys) { const last = groups[groups.length - 1]; if (last && last.ev === k.ev) last.keys.push(k); else groups.push({ ev: k.ev, keys: [k] }); }
  const evAt = Object.fromEntries(v.log.events.map((e) => [e.id, e.at]));
  const para = (w) => (typeof w.where === 'number' ? L(`第 ${w.where + 1} 段`, `Paragraph ${w.where + 1}`) : esc(String(w.where)));
  const body = `
    <div class="fx-sum ${ck.ok ? 'ok' : 'bad'}"><b>${ck.ok ? L(`✓ ${ck.keyTotal} 条事实全都写对了`, `✓ All ${ck.keyTotal} facts are right`) : L(`✗ 有 ${problems.length + ck.missing.length} 处不对`, `✗ ${problems.length + ck.missing.length} things are off`)}</b>
      <p>${L('日记写完后，程序把里面的每个数字、时间、地点、名字和你的每次决定，逐条对回你们的原始对话。', 'After the diary is written, the app checks every number, time, place, name and decision in it against your original conversation.')}${ck.ok ? L('没有记错，也没有编造。', ' Nothing is wrong and nothing is made up.') : ''}</p></div>
    ${problems.length ? `<ul class="fx-bad">${problems.map((w) => `<li><span class="bad">✗</span> ${para(w)}：“${esc(w.what)}” ${esc(w.why)}</li>`).join('')}</ul>` : ''}
    ${v.check.style.length ? `<ul class="fx-bad">${v.check.style.map((s) => `<li><span class="warn">!</span> ${L('口吻', 'Voice')}：${esc(s.why)}</li>`).join('')}</ul>` : ''}
    <div class="fx-try">
      <b>${L('自己试试', 'Try it yourself')}</b>
      <p class="help">${L('在日记里随便改一个数字、时间或地点，看它能不能抓出来。', 'Change any number, time or place in the diary and see if it gets caught.')}</p>
      <div class="row gap"><button class="btn" id="btnEdit">${L('改错一个字试试', 'Plant an error')}</button><button class="btn ghost" id="btnMark">${L('在日记里标出这些事实', 'Highlight them in the diary')}</button></div>
    </div>
    ${v.plant ? `<p class="fx-plant"><span class="ok">✓</span> ${L(`上线前，我们故意在这篇日记里埋了 ${v.plant.total} 处错（改价格、改时间、换地点、把“同意”写成“拒绝”……），核对程序抓出了 ${v.plant.caught} 处。`, `Before launch we planted ${v.plant.total} errors in this diary (changed prices, times, places, flipped a yes to a no…). The checker caught ${v.plant.caught}.`)}</p>` : ''}
    <h3 class="h3">${L('逐条核对', 'Every fact, step by step')}</h3>
    <ol class="fx-list">${groups.map((g) => `<li><span class="fx-t">${evAt[g.ev] || ''}</span><div><div class="fx-q">${esc(T(v.chips[g.ev]))}</div><div class="fx-tags">${g.keys.map((k) => `<span class="fx-tag ${k.covered ? '' : 'miss'}">${k.covered ? '✓' : '✗'} ${esc(factWords(k, v))}</span>`).join('')}</div></div></li>`).join('')}</ol>
    <div class="row gap fx-export"><button class="btn small ghost" id="btnCopyLog">${L('复制这次的经过记录', 'Copy the record')}</button><button class="btn small ghost" id="btnDlLog">${L('下载经过记录', 'Download the record')}</button></div>`;
  const sh = sheet({ title: L('事实核对', 'Fact check'), body });
  $('#btnEdit', sh.el).onclick = () => { sh.close(); startEdit(); };
  $('#btnMark', sh.el).onclick = () => { sh.close(); S.factsOn = true; $('#diaryCard').classList.add('facts-on'); renderTruth(v); $('#diaryCard').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  $('#btnCopyLog', sh.el).onclick = async () => { try { await navigator.clipboard.writeText(JSON.stringify(v.log, null, 2)); toast(L('已复制这次的经过记录', 'Record copied')); } catch { toast(L('浏览器不让复制，请用“下载经过记录”', 'Copy blocked; use Download the record')); } };
  $('#btnDlLog', sh.el).onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(v.log, null, 2)], { type: 'application/json' })); a.download = `tuntun-record-${v.sc.id}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
}
function startEdit() {
  S.editing = true; renderTruth(curDiary());
  $$('#diaryCard .dc-text').forEach((el) => { el.textContent = el.textContent; el.contentEditable = 'true'; });
  const first = $('#diaryCard .dc-text'); first?.focus(); first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  toast(L('直接在日记里改一个数字、时间或地点，然后点“重新核对”', 'Edit a number, time or place in the diary, then tap "Re-check"'), 4000);
}
async function recheck() {
  const v = curDiary(); const lang = getLang();
  const d = JSON.parse(JSON.stringify(v.diary));
  $$('#diaryCard .dc-text').forEach((el) => { const i = Number(el.dataset.i); d.entries[i][lang] = el.textContent; });
  try {
    const r = withBuddyName(await api('/api/check-diary', { ...v.params, diary: withRealName(d, v) }));
    S.editing = false;
    const view = { ...r, attempts: [], plant: null, edited: true };
    renderDiaryCard(view); renderTruth(view);
    const c = r.check[lang];
    toast(c.ok ? L('核对通过：没有发现错误', 'Check passed: no errors found') : L(`抓到了：记错 ${c.wrong.length}，编造 ${c.invented.length}，漏写 ${c.missing.length}`, `Caught: ${c.wrong.length} wrong, ${c.invented.length} invented, ${c.missing.length} missing`), 4000);
    if (!c.ok) openFactSheet(view);
  } catch (e) { toast(e.message); }
}
async function shareDiary(v, btn) {
  if (!v) return toast(L('还没有日记', 'No diary yet'));
  if (btn) btn.disabled = true;
  try {
    const { blob, url } = await renderShare(v, { lang: getLang(), meta: S.meta });
    const file = new File([blob], `tuntun-diary-${v.sc.id}.png`, { type: 'image/png' });
    const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
    const sh = sheet({ title: L('分享成图片', 'Share as image'), body: `<p class="help">${L('图片就在你的设备上画出来，不会上传到任何地方。', 'The image is drawn on your device and never uploaded.')}</p><div class="row gap"><a class="btn pri" id="btnSave" href="${url}" download="tuntun-diary-${v.sc.id}.png">${L('保存图片', 'Save image')}</a>${canShare ? `<button class="btn" id="btnSys">${L('发给朋友', 'Send to a friend')}</button>` : ''}</div><p class="help">${L('手机上也可以长按图片保存。点图片可以放大。', 'On a phone you can also long-press the image to save it. Tap it to enlarge.')}</p><img class="share-img" src="${url}" alt="${esc(T(v.diary.title))}">` });
    sh.body.querySelector('.share-img').onclick = () => lightbox(url, T(v.diary.title));
    sh.body.querySelector('#btnSys')?.addEventListener('click', () => navigator.share({ files: [file], title: T(v.diary.title) }).catch(() => {}));
  } catch (e) { toast(L(`生成图片失败：${e.message}`, `Could not make the image: ${e.message}`)); } finally { if (btn) btn.disabled = false; }
}
$('#btnShare').onclick = (e) => shareDiary(curDiary(), e.currentTarget);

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
  fillCustomForm(); renderPersona(); renderSetup(); renderChatTop();
  api('/api/samples').then((s) => { S.samples = s; if (S.tab === 'diary') showDiary(S.diaryKey); else renderDiaryPick(); }).catch(() => {});
  const h = location.hash.slice(1);
  go(h === 'talk' ? 'chat' : TABS.includes(h) ? h : 'chat', false);
  greet();
  onLang(() => { renderPersona(); renderSetup(); renderChatTop(); repaintFeed(); renderQuick(); if (curDiary()) { renderDiaryPick(); if (!S.editing) { renderDiaryCard(curDiary()); renderTruth(curDiary()); } } });
  initTour(app); initJudge(app);
  if (wantsJudge()) openJudge();
  else if (!hasSeenIntro() && !/[?&]notour/.test(location.search)) startIntro();
}
export const app = {
  go, S, startErrand, showDiary, renderSetup,
  waitIdle: async (ms = 30000) => { const t = Date.now(); while ((S.busy || (S.run && S.shown < S.run.log.events.length)) && Date.now() - t < ms) await sleep(100); },
};
boot();
