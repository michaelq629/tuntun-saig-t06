import { $, esc, L, T, lang, storeGet, storeSet, initLang, applyLang, initTips, toast, sheet, getJSON, postJSON, errMsg, busy, hmIso } from '/ui.js';
import { mascotSvg } from '/mascot.js';

const HOST = 'c01';
const GUEST = 'c02';
const HOSTED_CODE_KEY = 'duo11:host';
const tokenKey = (code) => `duo11:${code}`;
const RESYNC_MS = 15000;
const DEMO_SENTENCE = '谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5块';
const REQ_STEPS = ['posted', 'matching', 'deal', 'picked_up', 'delivered', 'paid', 'rated'];
const RUN_STEPS = ['deal', 'heading_out', 'picked_up', 'on_the_way', 'arrived', 'delivered', 'paid', 'rated'];
const NEXT_RUN = { deal: 'heading_out', heading_out: 'picked_up', picked_up: 'on_the_way', on_the_way: 'arrived', arrived: 'delivered' };
const RUN_LABEL = { heading_out: { zh: '我出发了', en: 'I\'m heading out' }, picked_up: { zh: '取到了', en: 'Picked it up' }, on_the_way: { zh: '在路上了', en: 'On the way' }, arrived: { zh: '到楼下了', en: 'Arrived downstairs' }, delivered: { zh: '送到了', en: 'Delivered' } };
const STAGE_NAME = { draft: { zh: '任务卡待确认', en: 'Card to confirm' }, posted: { zh: '已发出', en: 'Posted' }, matching: { zh: '在商量', en: 'Negotiating' }, accepting: { zh: '等对方核对', en: 'Confirming' }, deal: { zh: '已成交', en: 'Deal' }, heading_out: { zh: '出发了', en: 'Heading out' }, picked_up: { zh: '已取到', en: 'Picked up' }, on_the_way: { zh: '在路上', en: 'On the way' }, arrived: { zh: '到楼下了', en: 'Arrived' }, delivered: { zh: '已送到', en: 'Delivered' }, paid: { zh: '已付款', en: 'Paid' }, rated: { zh: '完成 · 双方已确认', en: 'Done · both confirmed' }, cancelled: { zh: '已取消', en: 'Cancelled' } };
const KIND = { post: { zh: '发单 · 先冻结跑腿费', en: 'Post · holds the fee' }, take: { zh: '接单 · 要去见面', en: 'Take it · you meet them' }, deal: { zh: '选人成交 · 付钱 + 见面', en: 'Deal · pay + meet' }, release: { zh: '确认收到 · 付款', en: 'Confirm · pay' }, rate: { zh: '互评', en: 'Rate' } };
const YUAN_WORDING = [
  [/(\d+)\s*积分(?=[\u4e00-\u9fff])/g, '¥$1 '], [/(\d+)\s*积分/g, '¥$1'], [/一个积分都没动/g, '一分钱都没动'], [/没动积分/g, '没动钱'], [/退回积分/g, '退钱'], [/可用积分只有 (\d+)/g, '演示余额只有 ¥$1'], [/可用积分/g, '演示余额'],
  [/积分不够/g, '余额不够'], [/虚拟积分/g, '演示余额'], [/积分/g, '钱'],
  [/(\d+)-pt cap/g, '¥$1 cap'], [/(\d+) frozen pts/g, '¥$1 on hold'], [/(\d+)\s*pts?\b/g, '¥$1'], [/No points were/g, 'No money was'], [/\bpoints\b/g, 'money'], [/\bpts\b/g, 'money'],
  [/上限 (\d+)/g, '上限 ¥$1'], [/演示余额只有 (\d+)/g, '演示余额只有 ¥$1'], [/Points stay frozen/g, 'The money stays on hold'], [/(¥\d+) are held/g, '$1 is held'], [/(¥\d+) on hold are/g, '$1 on hold is'],
];
const sendIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

const S = { meta: null, wid: null, code: null, seat: null, token: null, joinUrl: '', watching: false, view: HOST, cm: {}, log: [], orders: new Map(), duo: null, es: null, ended: false, bottomKey: '', inviteSheet: null };

export const yuan = (text) => YUAN_WORDING.reduce((s, [re, to]) => s.replace(re, to), String(text ?? ''));
const Ty = (o) => yuan(T(o));
const other = (uid) => (uid === HOST ? GUEST : HOST);
const name = (uid) => T(S.cm[uid]) || uid;
const place = (id) => T(S.meta.places[id]) || id;
const persona = (uid) => S.meta.personas[S.cm[uid]?.persona || 'yuanqi'] || {};
const money = (cents) => `¥${Math.round((cents || 0) / 100)}`;

async function boot() {
  initLang(); initTips();
  $('#logo').innerHTML = mascotSvg('yuanqi', { size: 32, label: 'Tuntun' });
  S.meta = await getJSON('/api/meta');
  const joinCode = /^\/j\/([a-z0-9]+)$/.exec(location.pathname)?.[1];
  const opened = joinCode ? await joinAsGuest(joinCode) : await openAsHost();
  if (!opened) return;
  await loadState();
  connect();
  setInterval(() => { if (!document.hidden && !S.ended) loadState().catch(() => {}); }, RESYNC_MS);
  wire();
  if (S.seat === HOST && !S.duo?.joined.includes(GUEST)) openInvite();
}

function remember(r) {
  Object.assign(S, { wid: r.wid, code: r.code, seat: r.seat, token: r.token, joinUrl: r.joinUrl, view: r.seat });
  storeSet(tokenKey(r.code), r.token);
}
async function joinWith(code, token) {
  try { return await postJSON(`/api/duo/${code}/join`, { token }); } catch (e) { return { error: e }; }
}
async function openAsHost() {
  const fresh = new URLSearchParams(location.search).has('new');
  const code = !fresh && storeGet(HOSTED_CODE_KEY);
  const token = code && storeGet(tokenKey(code));
  const again = token ? await joinWith(code, token) : null;
  if (again && !again.error && again.seat === HOST) { remember(again); return true; }
  try {
    const r = await postJSON('/api/duo');
    storeSet(HOSTED_CODE_KEY, r.code);
    remember(r);
    if (fresh) history.replaceState(null, '', '/duo');
    return true;
  } catch (e) { showEnded(errMsg(e)); return false; }
}
async function joinAsGuest(code) {
  const r = await joinWith(code, storeGet(tokenKey(code)) || '');
  if (!r.error) { remember(r); return true; }
  if (r.error.status === 409) { Object.assign(S, { wid: r.error.body.wid, code, watching: true, view: HOST }); return true; }
  showEnded(errMsg(r.error));
  return false;
}

async function loadState() {
  try {
    const st = await getJSON(`/api/world/${S.wid}/state`);
    S.cm = Object.fromEntries(st.classmates.map((c) => [c.id, c]));
    S.log = st.log; S.orders = new Map(st.orders.map((o) => [o.id, o])); S.duo = st.duo;
    $('#live').classList.remove('off');
    renderAll();
  } catch (e) {
    if (e.status === 404) showEnded(L('这一局已经结束了（超过 30 分钟没人用会自动关掉）。', 'This session has ended (idle sessions close after 30 minutes).'));
    else throw e;
  }
}
function connect() {
  S.es?.close();
  const es = new EventSource(`/api/world/${S.wid}/stream`);
  S.es = es;
  let opened = false;
  es.onopen = () => { $('#live').classList.remove('off'); if (opened) loadState().catch(() => {}); opened = true; };
  es.onerror = () => { $('#live').classList.add('off'); };
  es.onmessage = (e) => {
    const ev = JSON.parse(e.data);
    if (ev.kind === 'msg') { S.log.push(ev.msg); scheduleRender(); }
    else if (ev.kind === 'order') { S.orders.set(ev.order.id, ev.order); scheduleRender(); }
    else if (ev.kind === 'ledger') scheduleWallet();
    else if (ev.kind === 'duo') onJoined(ev.duo);
  };
}
let renderTimer = null;
function scheduleRender() { clearTimeout(renderTimer); renderTimer = setTimeout(renderAll, 40); }
let walletTimer = null;
function scheduleWallet() { clearTimeout(walletTimer); walletTimer = setTimeout(() => loadState().catch(() => {}), 400); }

function onJoined(duo) {
  const wasJoined = S.duo?.joined.includes(GUEST);
  S.duo = duo;
  renderAll();
  if (wasJoined || !duo.joined.includes(GUEST)) return;
  if (S.seat === HOST) {
    toast(L(`${S.cm[GUEST]?.zh || '同学'}加入了，跟豚豚说一句试试`, `${S.cm[GUEST]?.en || 'Your classmate'} joined. Tell your Tuntun what you need`));
    if (S.inviteSheet) { $('.duo-wait', S.inviteSheet.el)?.classList.add('ok'); setTimeout(() => S.inviteSheet?.close(), 900); }
  }
}

function ownerMsgs(uid) { return S.log.filter((m) => m.to === `owner:${uid}` || m.from === `owner:${uid}`); }
function promptBook(msgs) {
  const answers = {}; const latest = {}; const closed = new Set();
  for (const m of msgs) {
    if (m.type === 'owner_confirm') answers[m.body.prompt_id] = m;
    if (m.type === 'confirm_request') latest[`${m.thread}|${m.body.kind}`] = m.id;
    if (m.type === 'chat' && m.body.stage === 'cancelled') closed.add(m.thread);
  }
  const isStale = (m) => latest[`${m.thread}|${m.body.kind}`] !== m.id || closed.has(m.thread);
  return { answers, isStale };
}
function runningErrand(uid) {
  const last = S.log.filter((m) => m.to === `owner:${uid}` && m.type === 'chat' && m.body.stage).at(-1);
  if (!last || S.orders.get(last.thread)?.requester === uid) return null;
  return { thread: last.thread, stage: last.body.stage };
}
const myLatestOrder = (uid) => [...S.orders.values()].filter((o) => o.requester === uid).sort((a, b) => b.t0 - a.t0)[0] || null;
function openTakeCard(uid) {
  const msgs = ownerMsgs(uid);
  const { answers, isStale } = promptBook(msgs);
  return msgs.some((m) => m.type === 'confirm_request' && m.body.kind === 'take' && !answers[m.body.prompt_id] && !isStale(m));
}
function progressOf(uid) {
  if (openTakeCard(uid)) return { steps: RUN_STEPS, i: -1, label: L('在问你接不接', 'Asking if you\'ll take it'), role: L('有人找你带饭', 'Someone needs a hand') };
  const run = runningErrand(uid);
  const order = myLatestOrder(uid);
  const runLast = run && S.log.findLast((m) => m.thread === run.thread)?.ts;
  const reqLast = order && S.log.findLast((m) => m.thread === order.id)?.ts;
  if (run && (!order || (runLast || '') >= (reqLast || ''))) {
    return { steps: RUN_STEPS, i: RUN_STEPS.indexOf(run.stage), label: T(STAGE_NAME[run.stage] || STAGE_NAME.deal), role: L('我在帮人带', 'I\'m running it') };
  }
  if (!order) return { steps: REQ_STEPS, i: -1, label: uid === HOST ? L('还没发单', 'Nothing posted yet') : L('空闲', 'Free'), role: '' };
  let stage = order.stage;
  if (stage === 'heading_out') stage = 'deal';
  if (['on_the_way', 'arrived'].includes(stage)) stage = 'picked_up';
  if (stage === 'accepting') stage = 'matching';
  return { steps: REQ_STEPS, i: REQ_STEPS.indexOf(stage), label: T(STAGE_NAME[order.stage] || { zh: order.stage, en: order.stage }), role: L('我发的单', 'My errand') };
}

function termsBlock(t) {
  if (!t) return '';
  const row = (k, v) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`;
  return `<dl class="terms">${row(L('要什么', 'What'), t.what)}${row(L('从', 'From'), place(t.pickup))}${row(L('送到', 'To'), `${place(t.dropoff)}${lang() === 'en' ? '' : t.spot || ''}`)}${row(L('几点前', 'By'), hmIso(t.deliver_by))}${t.meet_time ? row(L('见面', 'Meet'), hmIso(t.meet_time)) : ''}${row(L('跑腿费', 'Fee'), `¥${t.fee}`)}</dl>`;
}
function askCard(uid, m, answer, stale, canAct) {
  const b = m.body;
  const done = !!answer || stale;
  const chosen = answer && b.options.find((o) => o.id === answer.body.choice);
  const isRate = b.kind === 'rate';
  const options = done ? '' : canAct
    ? `<div class="opts${isRate ? ' stars' : ''}">${b.options.map((o, i) => `<button class="btn${i === 0 ? ' pri' : ''}" data-prompt="${esc(b.prompt_id)}" data-opt="${esc(o.id)}">${esc(isRate ? `${o.id.replace(/\D/g, '')}★` : Ty(o.label))}</button>`).join('')}</div>`
    : `<div class="ans">${esc(L(`等${name(uid)}在自己手机上点…`, `Waiting for ${name(uid)} to tap on their phone…`))}</div>`;
  const result = answer ? `<div class="ans">${answer.body.decision === 'yes' ? '✓' : '✗'} ${esc(canAct ? L('你选了：', 'You chose: ') : L(`${name(uid)}选了：`, `${name(uid)} chose: `))}${esc(isRate ? `${answer.body.stars}★` : Ty(chosen?.label) || answer.body.choice)}</div>` : stale ? `<div class="ans">${esc(L('这个问题已经过时了', 'This question is no longer current'))}</div>` : '';
  return `<div class="ask${done ? ' done' : ''}" data-kind="${esc(b.kind)}"><span class="kind">${esc(T(KIND[b.kind]))}</span><div class="q">${esc(yuan(T(b.say)))}</div>${!done && b.kind !== 'rate' ? termsBlock(b.terms) : ''}${options}${result}</div>`;
}

function renderAll() {
  if (S.ended || !S.wid || !S.cm[HOST]) return;
  const uid = S.view;
  const phone = $('#phone');
  if (!phone.querySelector('.chat')) { phone.innerHTML = '<div class="ph-top" id="phTop"></div><div class="duo-peer" id="peer"></div><div class="prog" id="prog" aria-hidden="true"></div><div class="prog-l" id="progL"></div><div class="chat" id="chat"></div><div class="ph-bot" id="bottom"></div>'; S.bottomKey = ''; }
  const pc = persona(uid);
  phone.style.setProperty('--pc', uid === HOST ? 'var(--acc)' : pc.color);
  phone.style.setProperty('--pt', uid === HOST ? 'var(--acc-soft)' : pc.tint);
  renderTop(uid); renderPeer(uid); renderProgress(uid); renderChat(uid); renderBottom(uid);
  applyLang();
}
function renderTop(uid) {
  const c = S.cm[uid]; const w = c.wallet || {};
  const held = w.frozen ? L(` · 冻结 ${money(w.frozen)}`, ` · ${money(w.frozen)} on hold`) : '';
  $('#phTop').innerHTML = `<span class="av">${mascotSvg(c.persona, { size: 36, label: T(c) })}</span>
    <div class="nm"><b>${esc(S.watching ? L(`${c.zh}的手机`, `${c.en}'s phone`) : L(`我 · ${c.zh}`, `Me · ${c.en}`))}</b><span>${esc(place(c.building))} · ${esc(T(S.meta.personas[c.persona]))}</span></div>
    <span class="duo-wallet" data-tip="${esc(L('演示用的余额，不会扣你的真钱。发单时跑腿费先冻结，确认收到后才付给对方；没人接就原路退回。', 'Demo balance; no real money moves. The fee is held when you post and paid only after you confirm delivery; refunded if nobody takes it.'))}"><b>${esc(L(`演示余额 ${money(w.available)}`, `Demo balance ${money(w.available)}`))}</b><small>${esc(L('不扣真钱', 'not real money'))}${esc(held)}</small></span>`;
}
function renderPeer(uid) {
  const peer = other(uid); const c = S.cm[peer];
  const joined = S.duo?.joined.includes(peer);
  const box = $('#peer');
  if (S.watching) {
    box.innerHTML = `<span class="duo-note">${esc(L('只看模式：这一局已经有两位同学了', 'Watching: this session already has two students'))}</span><div class="seg" role="tablist">${[HOST, GUEST].map((u) => `<button role="tab" data-view="${u}" class="${u === uid ? 'cur' : ''}">${esc(name(u))}</button>`).join('')}</div>`;
    return;
  }
  const status = joined ? L(`${c.zh} · 已加入，用自己的手机`, `${c.en} · joined on their own phone`) : L(`等${c.zh}扫码加入`, `Waiting for ${c.en} to scan in`);
  box.innerHTML = `<span class="mini">${mascotSvg(c.persona, { size: 28 })}</span><span class="duo-peer-st${joined ? ' ok' : ''}"><i></i>${esc(status)}</span>${uid === HOST ? `<button class="btn sm${joined ? ' ghost' : ' out'}" id="btnInvite">${esc(joined ? L('二维码', 'QR code') : L('邀请同学加入', 'Invite a classmate'))}</button>` : ''}`;
}
function renderProgress(uid) {
  const p = progressOf(uid);
  $('#prog').innerHTML = p.steps.map((s, i) => `<i class="${i <= p.i ? 'on' : ''}"></i>`).join('');
  $('#progL').innerHTML = `<span>${esc(p.role || L('进度', 'Progress'))}</span><b>${esc(p.label)}</b>`;
}
function renderChat(uid) {
  const chat = $('#chat');
  const nearBottom = chat.scrollTop + chat.clientHeight >= chat.scrollHeight - 48;
  const msgs = ownerMsgs(uid);
  const { answers, isStale } = promptBook(msgs);
  const canAct = !S.watching && uid === S.seat;
  const bubbles = msgs.slice(-120).map((m) => {
    if (m.type === 'owner_message') return `<div class="bub out">${esc(yuan(m.body.text))}</div>`;
    if (m.type === 'chat') return `<div class="bub in">${esc(yuan(T(m.body.say)))}</div>`;
    if (m.type === 'confirm_request') return askCard(uid, m, answers[m.body.prompt_id], isStale(m), canAct);
    return '';
  }).join('');
  const c = S.cm[uid];
  const empty = uid === HOST
    ? L('跟我说一句你要帮什么忙，我来拆成任务卡，去问同学的豚豚。花钱、见面前都会先问你。', 'Tell me what you need. I\'ll make a task card and ask your classmate\'s Tuntun. I check with you before any money moves or any meet-up.')
    : L(`${S.cm[HOST].zh}发单后，我先按你的规则筛一遍，合适再来问你接不接。`, `When ${S.cm[HOST].en} posts, I screen it by your rules first, then ask whether you'll take it.`);
  const html = bubbles || `<div class="empty-chat">${mascotSvg(c.persona, { size: 72 })}${esc(empty)}</div>`;
  if (chat.dataset.html === html) return;
  const grew = (chat.dataset.count | 0) < msgs.length;
  chat.dataset.html = html; chat.dataset.count = msgs.length;
  chat.innerHTML = html;
  if (nearBottom || grew) chat.scrollTop = chat.scrollHeight;
}
function renderBottom(uid) {
  const box = $('#bottom');
  if (S.watching) { if (S.bottomKey !== 'watch') { S.bottomKey = 'watch'; box.innerHTML = `<p class="hint">${esc(L('你在旁观，两位同学各自在自己的手机上点。', 'You are watching; each student taps on their own phone.'))}</p>`; } return; }
  const run = runningErrand(uid);
  const next = run && NEXT_RUN[run.stage];
  const draft = $('#sayBox')?.value || '';
  const key = `${next || ''}|${run?.thread || ''}|${document.documentElement.lang}`;
  if (key === S.bottomKey) return;
  S.bottomKey = key;
  const runButtons = next ? `<div class="duo-run"><button class="btn pri" data-run="${esc(run.thread)}" data-stage="${next}">${esc(T(RUN_LABEL[next]))}</button>${next !== 'delivered' ? `<button class="btn" data-run="${esc(run.thread)}" data-stage="delivered">${esc(L('已经送到了', 'Already delivered'))}</button>` : ''}</div>` : '';
  const sample = uid === HOST ? `<div class="samples"><button data-sample="1">${esc(L('试试：带份热干面', 'Try: hot-dry noodles'))}</button><button data-say="到哪了？">${esc(L('问一句：到哪了？', 'Ask: where is it?'))}</button></div>` : '';
  box.innerHTML = `${runButtons}<div class="say"><textarea id="sayBox" rows="1" data-al-en="Tell your Tuntun" aria-label="跟你的豚豚说一句话" data-ph-en="${esc(uid === HOST ? 'Say what you need…' : 'Tell your Tuntun…')}" placeholder="${esc(uid === HOST ? '说一句：谁能帮我带份饭…' : '跟豚豚说一句…')}">${esc(draft)}</textarea><button class="send" id="btnSend" data-al-en="Send to Tuntun" aria-label="发给豚豚">${sendIcon}</button></div>${sample}`;
}

async function say(text) {
  text = String(text || '').trim();
  if (!text) { toast(L('先说一句话', 'Type something first'), true); return; }
  try { await postJSON(`/api/world/${S.wid}/say`, { uid: S.seat, token: S.token, text }); const box = $('#sayBox'); if (box) box.value = ''; }
  catch (e) { toast(errMsg(e), true); if (e.status === 404) await loadState(); }
}
async function answer(promptId, option) {
  try { await postJSON(`/api/world/${S.wid}/answer`, { uid: S.seat, token: S.token, prompt_id: promptId, option }); }
  catch (e) { toast(errMsg(e), true); }
}
async function runStep(thread, stage) {
  try { await postJSON(`/api/world/${S.wid}/say`, { uid: S.seat, token: S.token, text: T(RUN_LABEL[stage]), thread }); }
  catch (e) { toast(errMsg(e), true); }
}

function openInvite() {
  const link = S.joinUrl.replace(/^https?:\/\//, '');
  const joined = S.duo?.joined.includes(GUEST);
  S.inviteSheet = sheet(`<h2>${esc(L('邀请同学加入', 'Invite a classmate'))}</h2>
    <p class="hint">${esc(L(`让同学用手机相机扫一扫，或打开下面的链接。TA 会变成${S.cm[GUEST].zh}，用自己的手机、自己的豚豚和你商量。`, `Ask a classmate to scan this with their phone camera, or open the link. They become ${S.cm[GUEST].en}, with their own phone and their own Tuntun.`))}</p>
    <img class="duo-qr" src="/api/duo/${esc(S.code)}/qr.svg" alt="${esc(L('加入链接的二维码', 'QR code for the join link'))}" width="240" height="240">
    <div class="duo-link"><code id="joinLink">${esc(link)}</code><button class="btn sm" id="btnCopy">${esc(L('复制链接', 'Copy link'))}</button></div>
    <p class="duo-wait${joined ? ' ok' : ''}"><i></i><span>${esc(joined ? L(`${S.cm[GUEST].zh}已加入`, `${S.cm[GUEST].en} has joined`) : L('等同学加入…', 'Waiting for your classmate…'))}</span></p>
    <a class="btn ghost block" href="/duo?new=1">${esc(L('换一个新二维码（重新开一局）', 'New QR code (start a fresh session)'))}</a>`, { onClose: () => { S.inviteSheet = null; } });
}
async function copyLink() {
  try { await navigator.clipboard.writeText(S.joinUrl); toast(L('链接已复制', 'Link copied')); }
  catch { toast(L('复制不了，请长按链接手动复制', 'Could not copy; long-press the link to copy it'), true); }
}

function showEnded(text) {
  S.ended = true; S.es?.close();
  $('#phone').innerHTML = `<div class="duo-ended">${mascotSvg('wenrou', { size: 72 })}<p>${esc(text)}</p><a class="btn pri" href="/duo?new=1">${esc(L('开一局新的两部手机演示', 'Start a new two-phone demo'))}</a><a class="btn ghost" href="/">${esc(L('回到单屏演示', 'Back to the single-screen demo'))}</a></div>`;
}

function wire() {
  document.addEventListener('click', (e) => {
    const t = e.target;
    const a = t.closest('[data-prompt]'); if (a) { busy(a, () => answer(a.dataset.prompt, a.dataset.opt)); return; }
    const r = t.closest('[data-run]'); if (r) { busy(r, () => runStep(r.dataset.run, r.dataset.stage)); return; }
    if (t.closest('[data-sample]')) { const box = $('#sayBox'); box.value = DEMO_SENTENCE; box.focus(); return; }
    const q = t.closest('[data-say]'); if (q) { busy(q, () => say(q.dataset.say)); return; }
    if (t.closest('#btnSend')) { const b = t.closest('#btnSend'); busy(b, () => say($('#sayBox').value)); return; }
    if (t.closest('#btnInvite')) { openInvite(); return; }
    if (t.closest('#btnCopy')) { copyLink(); return; }
    const v = t.closest('[data-view]'); if (v) { S.view = v.dataset.view; $('#chat').dataset.html = ''; renderAll(); }
  });
  document.addEventListener('keydown', (e) => { if (e.target.id === 'sayBox' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#btnSend')?.click(); } });
  document.addEventListener('langchange', () => { S.bottomKey = ''; $('#chat').dataset.html = ''; renderAll(); });
}

window.__duo = { state: S, yuan };
boot().catch(() => { toast(L('加载失败，请刷新页面', 'Failed to load; please reload'), true); });
