import { $, esc, L, T, lang, storeGet, storeSet, initLang, applyLang, initTips, toast, sheet, confirmDialog, bindViewport, getJSON, postJSON, errMsg, busy, hmIso } from '/ui.js';
import { mascotSvg } from '/mascot.js';

const HOST = 'c01';
const GUEST = 'c02';
const SOLO = location.pathname === '/me';
const SOLO_KEY = 'solo11';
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
const sendIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

const S = { meta: null, wid: null, code: null, seat: null, token: null, joinUrl: '', watching: false, view: HOST, cm: {}, log: [], orders: new Map(), duo: null, es: null, ended: false, bottomKey: '', inviteSheet: null };
let wantFocus = false;

const other = (uid) => (uid === HOST ? GUEST : HOST);
const name = (uid) => T(S.cm[uid]) || uid;
const place = (id) => T(S.meta.places[id]) || id;
const persona = (uid) => S.meta.personas[S.cm[uid]?.persona || 'yuanqi'] || {};
const money = (cents) => `¥${Math.round((cents || 0) / 100)}`;

async function boot() {
  if (SOLO) {
    const t = document.querySelector('title');
    if (t) { t.dataset.zh = '我要带饭 · 豚豚'; t.dataset.en = 'I need lunch · Tuntun'; }
  }
  initLang(); initTips(); bindViewport();
  $('#logo').innerHTML = mascotSvg('yuanqi', { size: 32, label: 'Tuntun' });
  S.meta = await getJSON('/api/meta');
  const joinCode = /^\/j\/([a-z0-9]+)$/.exec(location.pathname)?.[1];
  const opened = SOLO ? await openSolo() : joinCode ? await joinAsGuest(joinCode) : await openAsHost();
  if (!opened) return;
  await loadState();
  connect();
  setInterval(() => { if (!document.hidden && !S.ended) loadState().catch(() => {}); }, RESYNC_MS);
  wire();
  if (!SOLO && S.seat === HOST && !S.duo?.joined.includes(GUEST)) openInvite();
}

async function openSolo() {
  const fresh = new URLSearchParams(location.search).has('new');
  const wid = !fresh && storeGet(SOLO_KEY);
  if (wid) {
    try {
      await getJSON(`/api/world/${wid}/state`);
      Object.assign(S, { wid, seat: HOST, view: HOST, token: '' });
      return true;
    } catch { storeSet(SOLO_KEY, ''); }
  }
  try {
    const r = await postJSON('/api/world', { solo: true });
    storeSet(SOLO_KEY, r.wid);
    Object.assign(S, { wid: r.wid, seat: HOST, view: HOST, token: '' });
    if (fresh) history.replaceState(null, '', '/me');
    return true;
  } catch (e) { showEnded(errMsg(e)); return false; }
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

function applySnapshot(st) {
  const ids = new Set(st.log.map((m) => m.id));
  const extra = S.log.filter((m) => m.id && !ids.has(m.id));
  S.cm = Object.fromEntries(st.classmates.map((c) => [c.id, c]));
  S.log = st.log.concat(extra);
  const orders = new Map(st.orders.map((o) => [o.id, o]));
  for (const [id, o] of S.orders) {
    const srv = orders.get(id);
    if (!srv || (o.timeline?.length || 0) > (srv.timeline?.length || 0)) orders.set(id, o);
  }
  S.orders = orders;
  S.duo = st.duo;
}

async function loadState() {
  try {
    const st = await getJSON(`/api/world/${S.wid}/state`);
    applySnapshot(st);
    $('#live')?.classList.remove('off');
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
  es.onopen = () => { $('#live')?.classList.remove('off'); if (!S.ended) loadState().catch(() => {}); };
  es.onerror = () => { $('#live')?.classList.add('off'); };
  es.onmessage = (e) => {
    const ev = JSON.parse(e.data);
    if (ev.kind === 'msg') {
      if (S.log.some((m) => m.id === ev.msg.id)) return;
      S.log.push(ev.msg); scheduleRender();
    } else if (ev.kind === 'order') { S.orders.set(ev.order.id, ev.order); scheduleRender(); }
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
    const who = S.cm[GUEST];
    toast(L(`${who?.zh || '同学'}已加入`, `${who?.en || 'Your classmate'} joined`));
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
function ratedBy(uid, thread) {
  return S.log.some((m) => m.from === `owner:${uid}` && m.thread === thread && m.type === 'owner_confirm' && m.body?.kind === 'rate' && m.body.decision === 'yes');
}
function fullyRated(order, thread) {
  if (order?.stage === 'rated' || order?.outcome === 'done') return true;
  const chat = S.log.findLast((m) => m.thread === thread && m.type === 'chat' && m.body.stage === 'rated');
  if (chat) return true;
  const ratings = order?.ratings || {};
  return !!(order?.deal && ratings[order.requester] && ratings[order.deal.runner]);
}
function doneBar(steps, role, fully) {
  return { steps, i: steps.length - 1, label: fully ? T(STAGE_NAME.rated) : L('完成', 'Done'), role };
}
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
    const role = L('我在帮人带', 'I\'m running it');
    if (fullyRated(S.orders.get(run.thread), run.thread) || ratedBy(uid, run.thread)) return doneBar(RUN_STEPS, role, fullyRated(S.orders.get(run.thread), run.thread));
    return { steps: RUN_STEPS, i: RUN_STEPS.indexOf(run.stage), label: T(STAGE_NAME[run.stage] || STAGE_NAME.deal), role };
  }
  if (!order) return { steps: REQ_STEPS, i: -1, label: uid === HOST ? L('还没发单', 'Nothing posted yet') : L('空闲', 'Free'), role: '' };
  let stage = order.stage;
  if (stage === 'heading_out') stage = 'deal';
  if (['on_the_way', 'arrived'].includes(stage)) stage = 'picked_up';
  if (stage === 'accepting') stage = 'matching';
  const role = L('我发的单', 'My errand');
  if (fullyRated(order, order.id) || ratedBy(uid, order.id)) return doneBar(REQ_STEPS, role, fullyRated(order, order.id));
  return { steps: REQ_STEPS, i: REQ_STEPS.indexOf(stage), label: T(STAGE_NAME[order.stage] || { zh: order.stage, en: order.stage }), role };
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
  const options = done ? '' : canAct
    ? `<div class="opts">${b.options.map((o, i) => `<button class="btn${i === 0 ? ' pri' : ''}" data-prompt="${esc(b.prompt_id)}" data-opt="${esc(o.id)}">${esc(T(o.label))}</button>`).join('')}</div>`
    : `<div class="ans">${esc(L(`等${name(uid)}在自己手机上点…`, `Waiting for ${name(uid)} to tap on their phone…`))}</div>`;
  const picked = answer ? (b.kind === 'rate' ? L(`${answer.body.stars} 星`, `${answer.body.stars} stars`) : (T(chosen?.label) || answer.body.choice)) : '';
  const result = answer ? `<div class="ans">${answer.body.decision === 'yes' ? '✓' : '✗'} ${esc(canAct ? L('你选了：', 'You chose: ') : L(`${name(uid)}选了：`, `${name(uid)} chose: `))}${esc(picked)}</div>` : stale ? `<div class="ans">${esc(L('这个问题已经过时了', 'This question is no longer current'))}</div>` : '';
  return `<div class="ask${done ? ' done' : ''}" data-kind="${esc(b.kind)}"><span class="kind">${esc(T(KIND[b.kind]))}</span><div class="q">${esc(T(b.say))}</div>${!done && b.kind !== 'rate' ? termsBlock(b.terms) : ''}${options}${result}</div>`;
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
  if (wantFocus) { wantFocus = false; $('#sayBox')?.focus({ preventScroll: true }); }
}
function renderTop(uid) {
  const c = S.cm[uid]; const w = c.wallet || {};
  const held = w.frozen ? L(` · 冻结 ${money(w.frozen)}`, ` · ${money(w.frozen)} on hold`) : '';
  $('#phTop').innerHTML = `<span class="av">${mascotSvg(c.persona, { size: 36, label: T(c) })}</span>
    <div class="nm"><b>${esc(S.watching ? L(`${c.zh}的手机`, `${c.en}'s phone`) : L(`我 · ${c.zh}`, `Me · ${c.en}`))}</b><span>${esc(place(c.building))} · ${esc(T(S.meta.personas[c.persona]))}</span></div>
    <span class="duo-wallet" data-tip="${esc(L('演示余额，不扣真钱。发单先冻结跑腿费，确认收到才付给对方。', 'Demo balance. The fee is held when you post and paid after you confirm delivery.'))}"><b>${esc(L(`演示余额 ${money(w.available)}`, `Demo balance ${money(w.available)}`))}</b><small>${esc(L('不扣真钱', 'not real money'))}${esc(held)}</small></span>`;
}
function renderPeer(uid) {
  const box = $('#peer');
  if (SOLO) {
    box.innerHTML = `<span class="duo-peer-st ok"><i></i>${esc(L('附近同学会自己回复', 'Nearby classmates reply on their own'))}</span><button class="btn sm out" type="button" id="btnToDuo">${esc(L('请同学用手机接', 'Ask a classmate to join'))}</button>`;
    return;
  }
  const peer = other(uid); const c = S.cm[peer];
  const joined = S.duo?.joined.includes(peer);
  if (S.watching) {
    box.innerHTML = `<span class="duo-note">${esc(L('只看：这一局已经有两位同学', 'Watching: two students are already in'))}</span><div class="seg" role="tablist">${[HOST, GUEST].map((u) => `<button type="button" role="tab" data-view="${u}" class="${u === uid ? 'cur' : ''}">${esc(name(u))}</button>`).join('')}</div>`;
    return;
  }
  const status = joined ? L(`${c.zh} · 已在自己的手机上`, `${c.en} · on their own phone`) : L(`等${c.zh}加入`, `Waiting for ${c.en}`);
  box.innerHTML = `<span class="mini">${mascotSvg(c.persona, { size: 28 })}</span><span class="duo-peer-st${joined ? ' ok' : ''}"><i></i>${esc(status)}</span>${uid === HOST ? `<button class="btn sm${joined ? ' ghost' : ' out'}" type="button" id="btnInvite">${esc(joined ? L('二维码', 'QR code') : L('邀请同学', 'Invite'))}</button>` : ''}`;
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
    if (m.type === 'owner_message') return `<div class="bub out">${esc(m.body.text)}</div>`;
    if (m.type === 'chat') return `<div class="bub in">${esc(T(m.body.say))}</div>`;
    if (m.type === 'confirm_request') return askCard(uid, m, answers[m.body.prompt_id], isStale(m), canAct);
    return '';
  }).join('');
  const c = S.cm[uid];
  const empty = uid === HOST
    ? L('说一句要什么、从哪带到哪。花钱和见面前会先问你。', 'Say what you need and where it goes. I ask before money moves or you meet.')
    : L(`${S.cm[HOST].zh}发单后，合适我再来问你接不接。`, `When ${S.cm[HOST].en} posts, I ask you if it fits.`);
  const html = bubbles || `<div class="empty-chat">${mascotSvg(c.persona, { size: 72 })}${esc(empty)}</div>`;
  if (chat.dataset.html === html) return;
  const grew = (chat.dataset.count | 0) < msgs.length;
  chat.dataset.html = html; chat.dataset.count = msgs.length;
  chat.innerHTML = html;
  if (nearBottom || grew) {
    const pin = () => { chat.scrollTop = chat.scrollHeight; };
    pin();
    requestAnimationFrame(pin);
  }
}
function renderBottom(uid) {
  const box = $('#bottom');
  if (S.watching) { if (S.bottomKey !== 'watch') { S.bottomKey = 'watch'; box.innerHTML = `<p class="hint">${esc(L('你在旁观，两位同学各自在自己的手机上点。', 'You are watching. Each student taps on their own phone.'))}</p>`; } return; }
  const run = runningErrand(uid);
  const next = run && NEXT_RUN[run.stage];
  const draft = $('#sayBox')?.value || '';
  const empty = ownerMsgs(uid).length === 0;
  const key = `${next || ''}|${run?.thread || ''}|${empty}|${document.documentElement.lang}`;
  if (key === S.bottomKey && !wantFocus) return;
  S.bottomKey = key;
  const runButtons = next ? `<div class="duo-run"><button class="btn pri" type="button" data-run="${esc(run.thread)}" data-stage="${next}">${esc(T(RUN_LABEL[next]))}</button></div>` : '';
  const sample = uid === HOST && empty ? `<div class="samples"><button type="button" data-sample="1">${esc(L('带份热干面', 'Hot-dry noodles'))}</button></div>` : '';
  box.innerHTML = `${runButtons}<div class="say"><textarea id="sayBox" rows="1" data-al-en="Tell your Tuntun" aria-label="跟你的豚豚说一句话" data-ph-en="${esc(uid === HOST ? 'What do you need?' : 'Tell your Tuntun')}" placeholder="${esc(uid === HOST ? '谁能帮我带份饭…' : '跟豚豚说一句…')}">${esc(draft)}</textarea><button class="send" id="btnSend" type="button" data-al-en="Send" aria-label="发给豚豚">${sendIcon}</button></div>${sample}`;
}

async function say(text) {
  text = String(text || '').trim();
  if (!text) { toast(L('先说一句话', 'Type something first'), true); $('#sayBox')?.focus(); return; }
  try {
    await postJSON(`/api/world/${S.wid}/say`, { uid: S.seat, token: S.token || '', text });
    wantFocus = true;
    const box = $('#sayBox'); if (box) box.value = '';
  } catch (e) { toast(errMsg(e), true); if (e.status === 404) await loadState(); }
}
async function answer(promptId, option) {
  try { await postJSON(`/api/world/${S.wid}/answer`, { uid: S.seat, token: S.token || '', prompt_id: promptId, option }); await loadState(); }
  catch (e) { toast(errMsg(e), true); }
}
async function runStep(thread, stage) {
  try { await postJSON(`/api/world/${S.wid}/say`, { uid: S.seat, token: S.token || '', text: T(RUN_LABEL[stage]), thread }); }
  catch (e) { toast(errMsg(e), true); }
}

function openInvite() {
  const link = (S.joinUrl || '').replace(/^https?:\/\//, '');
  const joined = S.duo?.joined.includes(GUEST);
  S.inviteSheet = sheet(`<h2>${esc(L('邀请同学', 'Invite a classmate'))}</h2>
    <p class="duo-code" id="joinCode">${esc(S.code || '')}</p>
    <p class="hint">${esc(L('对方在首页「我来帮忙」输入这 6 位，或用相机扫码。', 'They enter these 6 characters under I\'ll bring it, or scan with their camera.'))}</p>
    <canvas class="duo-qr" id="joinQr" width="240" height="240" role="img" aria-label="加入二维码" data-al-en="Join QR code"></canvas>
    <div class="duo-link"><code id="joinLink">${esc(link)}</code><button class="btn sm" type="button" id="btnCopy">${esc(L('复制链接', 'Copy link'))}</button></div>
    <p class="duo-wait${joined ? ' ok' : ''}"><i></i><span>${esc(joined ? L(`${S.cm[GUEST].zh}已加入`, `${S.cm[GUEST].en} has joined`) : L('等同学加入…', 'Waiting…'))}</span></p>
    <button class="btn ghost block" type="button" id="btnNew">${esc(L('换一个新邀请码', 'New code'))}</button>`, { onClose: () => { S.inviteSheet = null; } });
  paintJoinQr(S.inviteSheet?.el?.querySelector('#joinQr'));
}
function paintJoinQr(canvas) {
  if (!canvas || !S.code) return;
  const url = `/api/duo/${encodeURIComponent(S.code)}/qr.svg`;
  const draw = (attempt) => {
    if (!canvas.isConnected) return;
    fetch(url, { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('qr'); return r.text(); }).then((svg) => {
      if (!canvas.isConnected) return;
      const path = /<path d="([^"]*)"/.exec(svg)?.[1] || '';
      const size = Number(/viewBox="0 0 (\d+)/.exec(svg)?.[1] || 0);
      const ctx = canvas.getContext('2d');
      const w = canvas.width;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, w);
      if (!path || !size) throw new Error('empty');
      const scale = w / size;
      ctx.fillStyle = '#1d1d1f';
      ctx.beginPath();
      const re = /M(\d+(?:\.\d+)?),(\d+(?:\.\d+)?)h1v1h-1z/g;
      let n = 0; let m;
      while ((m = re.exec(path))) { ctx.rect(Number(m[1]) * scale, Number(m[2]) * scale, Math.ceil(scale), Math.ceil(scale)); n++; }
      ctx.fill();
      const px = ctx.getImageData(0, 0, w, w).data;
      let dark = 0;
      for (let i = 0; i < px.length; i += 16) if (px[i] < 128) dark++;
      if (n < 20 || dark < 8) throw new Error('blank');
    }).catch(() => { if (attempt < 5 && canvas.isConnected) setTimeout(() => draw(attempt + 1), 120 * (attempt + 1)); });
  };
  requestAnimationFrame(() => requestAnimationFrame(() => draw(0)));
}
async function copyLink() {
  try { await navigator.clipboard.writeText(S.joinUrl); toast(L('链接已复制', 'Link copied')); }
  catch { toast(L('复制不了，请长按链接', 'Could not copy. Long-press the link.'), true); }
}
async function freshDuo() {
  const ok = await confirmDialog({
    title: L('换一个新邀请码？', 'Start a new code?'),
    body: L('这一局会关掉。已经加入的同学需要新的码。', 'This session closes. Your classmate will need the new code.'),
    ok: L('换新码', 'New code'),
    danger: true,
  });
  if (ok) location.href = '/duo?new=1';
}
async function toDuo() {
  if (S.log.length) {
    const ok = await confirmDialog({
      title: L('请同学用手机接？', 'Invite a classmate onto their phone?'),
      body: L('会新开一局。当前这单还留在这台手机上。', 'This opens a new session. The current errand stays on this phone.'),
      ok: L('新开一局', 'New session'),
    });
    if (!ok) return;
  }
  location.href = '/duo';
}

function showEnded(text) {
  S.ended = true; S.es?.close();
  const again = SOLO ? '/me?new=1' : '/duo?new=1';
  $('#phone').innerHTML = `<div class="duo-ended">${mascotSvg('wenrou', { size: 72 })}<p>${esc(text)}</p><a class="btn pri" href="${again}">${esc(L('再开一局', 'Start again'))}</a><a class="btn ghost" href="/">${esc(L('回首页', 'Home'))}</a></div>`;
}

function wire() {
  document.addEventListener('click', (e) => {
    const t = e.target;
    const a = t.closest('[data-prompt]'); if (a) { busy(a, () => answer(a.dataset.prompt, a.dataset.opt)); return; }
    const r = t.closest('[data-run]'); if (r) { busy(r, () => runStep(r.dataset.run, r.dataset.stage)); return; }
    if (t.closest('[data-sample]')) { busy(t.closest('[data-sample]'), () => say(DEMO_SENTENCE)); return; }
    if (t.closest('#btnSend')) { busy(t.closest('#btnSend'), () => say($('#sayBox').value)); return; }
    if (t.closest('#btnInvite')) { openInvite(); return; }
    if (t.closest('#btnCopy')) { copyLink(); return; }
    if (t.closest('#btnNew')) { freshDuo(); return; }
    if (t.closest('#btnToDuo')) { toDuo(); return; }
    const v = t.closest('[data-view]'); if (v) { S.view = v.dataset.view; const chat = $('#chat'); if (chat) chat.dataset.html = ''; S.bottomKey = ''; renderAll(); }
  });
  document.addEventListener('keydown', (e) => { if (e.target.id === 'sayBox' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#btnSend')?.click(); } });
  document.addEventListener('langchange', () => { S.bottomKey = ''; const chat = $('#chat'); if (chat) chat.dataset.html = ''; renderAll(); });
}

window.__duo = { state: S };
boot().catch(() => { toast(L('加载失败，请刷新页面', 'Failed to load. Reload the page.'), true); });
