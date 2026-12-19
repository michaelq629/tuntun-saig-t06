import { $, $$, esc, L, T, lang, storeGet, storeSet, initLang, applyLang, initTips, toast, sheet, confirmDialog, getJSON, postJSON, errMsg, busy, hm, hmIso } from '/ui.js';
import { mascotSvg } from '/mascot.js';
import { initTour, startTour } from '/tour.js';
import { initJudge } from '/judge.js';

const ME = 'c01';
const S = { wid: null, meta: null, cm: {}, log: [], refused: [], orders: new Map(), humans: [ME], busF: 'all', tab: ME, es: null, clock: 0, auto: false, autoplay: false };
let focusSay = false;
export const state = S;
const SAMPLES = [
  { zh: '谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5块', en: 'Demo: hot-dry noodles', lab: { zh: '带饭（演示）', en: 'Food (demo)' } },
  { zh: '饿死了 谁顺路给我捎个煎饼果子 三栋 给6块', lab: { zh: '口语', en: 'Slang' } },
  { zh: '帮我去快递驿站拿个快递，送到3号楼门口，半小时内，给4块', lab: { zh: '取快递', en: 'Parcel' } },
  { zh: '谁能帮我带两份饭到3号楼，12:30前，给80块', lab: { zh: '超上限 80', en: 'Over cap 80' } },
  { zh: '帮我从西区食堂带份牛肉粉到8号楼，12:30前，6块', lab: { zh: '太远没人接', en: 'Too far: no taker' } },
];
const DEFAULT_HELPERS = ['c02', 'c03', 'c04'];
const REQ_STEPS = ['posted', 'matching', 'deal', 'picked_up', 'delivered', 'paid', 'rated'];
const RUN_STEPS = ['deal', 'heading_out', 'picked_up', 'on_the_way', 'arrived', 'delivered', 'paid', 'rated'];
const NEXT_RUN = { deal: 'heading_out', heading_out: 'picked_up', picked_up: 'on_the_way', on_the_way: 'arrived', arrived: 'delivered' };
const RUN_LABEL = { heading_out: { zh: '我出发了', en: 'I\'m heading out' }, picked_up: { zh: '取到了', en: 'Picked it up' }, on_the_way: { zh: '在路上了', en: 'On the way' }, arrived: { zh: '到楼下了', en: 'Arrived downstairs' }, delivered: { zh: '送到了', en: 'Delivered' } };
const STAGE = () => S.meta?.stageNames || {};
const KIND = { post: { zh: '发单 · 先冻结跑腿费', en: 'Post · holds the fee' }, take: { zh: '接单 · 要去见面', en: 'Take · you go meet' }, deal: { zh: '选人成交 · 付钱 + 见面', en: 'Deal · pay + meet' }, release: { zh: '付款', en: 'Pay' }, rate: { zh: '互评', en: 'Rate' } };

const sendIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const nm = (uid) => { const c = S.cm[uid]; return c ? T(c) : uid; };
const place = (id) => T(S.meta.places[id]) || id;
const persona = (uid) => S.cm[uid]?.persona || 'yuanqi';
const pcol = (uid) => S.meta.personas[persona(uid)] || {};

async function boot() {
  initLang(renderAll); initTips();
  $('#logo').innerHTML = mascotSvg('yuanqi', { size: 36, label: 'Tuntun' });
  S.meta = await getJSON('/api/meta');
  S.meta.stageNames = { posted: { zh: '已发出', en: 'Posted' }, matching: { zh: '在找人', en: 'Finding' }, deal: { zh: '已成交', en: 'Deal' }, heading_out: { zh: '出发了', en: 'Heading out' }, picked_up: { zh: '已取到', en: 'Picked up' }, on_the_way: { zh: '在路上', en: 'On the way' }, arrived: { zh: '到楼下了', en: 'Arrived' }, delivered: { zh: '已送到', en: 'Delivered' }, paid: { zh: '已付款', en: 'Paid' }, rated: { zh: '已互评 · 完成', en: 'Rated · done' }, cancelled: { zh: '已取消', en: 'Cancelled' }, draft: { zh: '任务卡待确认', en: 'Card to confirm' }, accepting: { zh: '等对方核对', en: 'Confirming' } };
  S.wid = storeGet('wid11');
  await loadWorld();
  wire();
  initTour({ app: api });
  initJudge(api);
}
async function loadWorld(fresh = false) {
  let st = null;
  if (S.wid && !fresh) { try { st = await getJSON(`/api/world/${S.wid}/state`); } catch { st = null; } }
  if (!st) { const r = await postJSON('/api/world'); S.wid = r.wid; storeSet('wid11', S.wid); st = await getJSON(`/api/world/${S.wid}/state`); }
  S.cm = Object.fromEntries(st.classmates.map((c) => [c.id, c]));
  S.log = st.log; S.refused = st.refused; S.orders = new Map(st.orders.map((o) => [o.id, o])); S.humans = st.humans; S.clock = st.clock; S.auto = st.feature === 0;
  $('#optAuto').checked = S.auto;
  connect();
  renderAll(); refreshAudit();
}
function connect() {
  S.es?.close();
  const es = new EventSource(`/api/world/${S.wid}/stream`);
  S.es = es;
  es.onmessage = (e) => {
    const ev = JSON.parse(e.data);
    if (ev.kind === 'msg') { if (!S.log.some((m) => m.id === ev.msg.id)) onMsg(ev.msg); }
    else if (ev.kind === 'refused') { S.refused.push(ev.refused); renderBus(); renderStrip(); }
    else if (ev.kind === 'order') { S.orders.set(ev.order.id, ev.order); S.clock = Math.max(S.clock, ev.order.clock || 0); renderOrder(); renderStrip(); schedulePhones(); }
    else if (ev.kind === 'humans') { S.humans = ev.humans; schedulePhones(); }
    else if (ev.kind === 'ledger') refreshAuditSoon();
    else if (ev.kind === 'roster') getJSON(`/api/world/${S.wid}/state`).then((st) => { S.cm = Object.fromEntries(st.classmates.map((c) => [c.id, c])); schedulePhones(); });
  };
  es.onopen = () => { resyncState(); };
  es.onerror = () => { $('.dot')?.classList.remove('live'); };
}
async function resyncState() {
  try {
    const st = await getJSON(`/api/world/${S.wid}/state`);
    const ids = new Set(st.log.map((m) => m.id));
    const extra = S.log.filter((m) => m.id && !ids.has(m.id));
    S.log = st.log.concat(extra); S.refused = st.refused;
    const orders = new Map(st.orders.map((o) => [o.id, o]));
    for (const [id, o] of S.orders) { const srv = orders.get(id); if (!srv || (o.timeline?.length || 0) > (srv.timeline?.length || 0)) orders.set(id, o); }
    S.orders = orders; S.humans = st.humans; S.clock = Math.max(S.clock, st.clock);
    $('.dot')?.classList.add('live');
    renderAll();
  } catch (error) {
    if (error.status === 404) await loadWorld(true);
  }
}
function onMsg(m) {
  S.log.push(m); if (S.log.length > 1500) S.log.splice(0, 300);
  renderBus(m); renderStrip(); refreshAuditSoon();
  const uid = m.to.startsWith('owner:') ? m.to.slice(6) : m.from.startsWith('owner:') ? m.from.slice(6) : null;
  if (uid) { phoneDirty.add(uid); schedulePhones(); if (m.type === 'confirm_request') flash(uid); }
}

export function currentOrder() { return [...S.orders.values()].filter((o) => o.requester === ME).sort((a, b) => b.t0 - a.t0)[0] || null; }
function phoneUids() {
  const list = S.humans.filter((u) => u !== ME && S.cm[u] && !S.cm[u].external);
  const o = currentOrder();
  if (o) for (const c of o.contacted) if (list.length < 3 && !list.includes(c.uid) && S.cm[c.uid] && !S.cm[c.uid].external) list.push(c.uid);
  for (const d of DEFAULT_HELPERS) if (list.length < 3 && !list.includes(d)) list.push(d);
  return [ME, ...list.slice(0, 3)];
}
const phoneDirty = new Set(); let phoneT = null;
function schedulePhones() { clearTimeout(phoneT); phoneT = setTimeout(renderPhones, 40); }
let lastUids = '';
function renderPhones() {
  const uids = phoneUids();
  const box = $('#phones');
  if (uids.join() !== lastUids) {
    lastUids = uids.join();
    box.innerHTML = uids.map((u) => `<article class="phone${u === ME ? ' me' : ''}" id="ph-${u}" data-uid="${u}"></article>`).join('');
    for (const u of uids) renderPhone(u);
  } else for (const u of uids) renderPhone(u);
  phoneDirty.clear();
  renderTabs(uids);
}
function renderTabs(uids) {
  const tabs = $('#tabs');
  if (!uids.includes(S.tab)) S.tab = ME;
  tabs.innerHTML = uids.map((u) => `<button role="tab" data-tab="${u}" class="${u === S.tab ? 'cur' : ''}">${esc(u === ME ? L('我', 'Me') : nm(u))}${activePrompt(u) ? '<span class="badge" aria-hidden="true"></span>' : ''}</button>`).join('');
}
function flash(uid) {
  const el = $(`#ph-${uid}`); if (!el) return;
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
}

function ownerMsgs(uid) { return S.log.filter((m) => m.to === `owner:${uid}` || m.from === `owner:${uid}`); }
function promptsInfo(uid) {
  const msgs = ownerMsgs(uid);
  const answers = {}; for (const m of msgs) if (m.type === 'owner_confirm') answers[m.body.prompt_id] = m;
  const closed = new Set();
  for (const m of msgs) if (m.type === 'chat' && m.body.stage === 'cancelled') closed.add(m.thread);
  const latest = {}; for (const m of msgs) if (m.type === 'confirm_request') latest[`${m.thread}|${m.body.kind}`] = m.id;
  return { msgs, answers, closed, latest };
}
function activePrompt(uid) {
  const { msgs, answers, closed, latest } = promptsInfo(uid);
  for (let i = msgs.length - 1; i >= 0; i--) { const m = msgs[i]; if (m.type === 'confirm_request' && !answers[m.body.prompt_id] && latest[`${m.thread}|${m.body.kind}`] === m.id && !closed.has(m.thread)) return m; }
  return null;
}
function myRunThread(uid) {
  const msgs = S.log.filter((m) => m.to === `owner:${uid}` && m.type === 'chat' && m.body.stage);
  const last = msgs.at(-1); if (!last) return null;
  const isReq = S.orders.get(last.thread)?.requester === uid;
  if (isReq) return null;
  return { thread: last.thread, stage: last.body.stage };
}

function renderPhone(uid) {
  const el = $(`#ph-${uid}`); if (!el) return;
  const c = S.cm[uid]; if (!c) return;
  const pc = pcol(uid);
  el.style.setProperty('--pc', uid === ME ? 'var(--acc)' : pc.color); el.style.setProperty('--pt', uid === ME ? 'var(--acc-soft)' : pc.tint);
  const human = S.humans.includes(uid);
  const chatEl = el.querySelector('.chat'); const keepBottom = !chatEl || chatEl.scrollTop + chatEl.clientHeight >= chatEl.scrollHeight - 40;
  const hadFocus = uid === ME && (focusSay || document.activeElement?.id === 'sayBox');
  const draft = el.querySelector('textarea')?.value || '';
  const { msgs, answers, closed, latest } = promptsInfo(uid);
  const bubbles = [];
  for (const m of msgs.slice(-80)) {
    if (m.type === 'owner_message') bubbles.push(`<div class="bub out">${esc(m.body.text)}</div>`);
    else if (m.type === 'chat') bubbles.push(`<div class="bub in">${esc(T(m.body.say))}</div>`);
    else if (m.type === 'confirm_request') bubbles.push(askCard(uid, m, answers[m.body.prompt_id], latest[`${m.thread}|${m.body.kind}`] !== m.id || closed.has(m.thread)));
  }
  const prog = progressOf(uid);
  const rulesTxt = ruleSummary(c);
  const run = uid !== ME ? myRunThread(uid) : null;
  const nextStage = run && NEXT_RUN[run.stage];
  const bottom = uid === ME
    ? `<div class="say"><textarea id="sayBox" rows="1" aria-label="${esc(L('跟你的豚豚说一句话', 'Tell your Tuntun'))}" placeholder="${esc(L('说一句：谁能帮我带份饭…', 'Say what you need…'))}">${esc(draft)}</textarea><button class="send" id="btnSend" type="button" aria-label="${esc(L('发给豚豚', 'Send to Tuntun'))}">${sendIcon}</button></div>
       ${bubbles.length ? '' : `<div class="samples" id="samples">${SAMPLES.map((s, i) => `<button type="button" data-sample="${i}">${esc(T(s.lab))}</button>`).join('')}</div>`}`
    : nextStage && human
      ? `<button class="btn pri block" data-run="${uid}" data-thread="${run.thread}" data-stage="${nextStage}">${esc(T(RUN_LABEL[nextStage]))}</button>`
      : `<div class="rules-mini"><b>${esc(L('主人给豚豚的规则：', 'Owner\'s rules: '))}</b>${esc(rulesTxt)}</div>`;
  const empty = uid === ME
    ? `<div class="empty-chat">${mascotSvg(c.persona, { size: 72 })}${esc(L('跟我说一句你要帮什么忙，我来拆成任务卡、找附近同学的豚豚商量。', 'Tell me what you need. I\'ll make a task card and talk to nearby classmates\' Tuntuns.'))}</div>`
    : `<div class="empty-chat">${mascotSvg(c.persona, { size: 72 })}${esc(L('还没收到任务卡。有人发单时，我会先按主人的规则筛，合适再问主人。', 'No task cards yet. When one comes, I screen it by my owner\'s rules and only then ask.'))}</div>`;
  el.innerHTML = `
    <div class="ph-top"><span class="av">${mascotSvg(c.persona, { size: 36, label: T(c) })}</span>
      <div class="nm" title="${esc(`${uid === ME ? L(`我 · ${c.zh}`, `Me · ${c.en}`) : L(`${c.zh}的豚豚`, `${c.en}'s Tuntun`)} · ${place(c.building)} · ${T(S.meta.personas[c.persona])}`)}"><b>${esc(uid === ME ? L(`我 · ${c.zh}`, `Me · ${c.en}`) : L(`${c.zh}的豚豚`, `${c.en}'s Tuntun`))}</b><span>${esc(place(c.building))} · ${esc(T(S.meta.personas[c.persona]))} · ${esc(L(`评分 ${c.rating}`, `Rating ${c.rating}`))}</span></div>
      <span class="who${human ? '' : ' auto'}" data-tip="${esc(human ? L('这部手机的问题等你来点（模拟这位同学本人）。', 'Questions on this phone wait for your tap (you play this classmate).') : L('这位同学由“模拟主人”按性格倾向作答，点击“更多选项”可切换。', 'This classmate is answered by a simulated owner based on their personality.'))}">${esc(human ? L('你来点', 'You tap') : L('自动作答', 'Auto'))}</span></div>
    <div class="prog" aria-hidden="true">${prog.steps.map((s, i) => `<i class="${i <= prog.i ? 'on' : ''}"></i>`).join('')}</div>
    <div class="prog-l"><span>${esc(L('进度', 'Progress'))}</span><b>${esc(prog.label)}</b></div>
    <div class="chat" id="chat-${uid}">${bubbles.length ? bubbles.join('') : empty}</div>
    <div class="ph-bot">${bottom}</div>`;
  const ch = el.querySelector('.chat'); if (keepBottom) ch.scrollTop = ch.scrollHeight;
  if (hadFocus) { focusSay = false; el.querySelector('#sayBox')?.focus({ preventScroll: true }); }
}
function ruleSummary(c) {
  const r = c.rules; const cats = r.cats.map((x) => T({ food: { zh: '带饭', en: 'food' }, drink: { zh: '饮料', en: 'drinks' }, parcel: { zh: '快递', en: 'parcels' }, shop: { zh: '代买', en: 'mart' } }[x])).join(L('、', ', '));
  return L(`最低 ¥${r.minFee} · 最多走 ${r.maxWalk} 分钟 · 每天 ≤${r.perDay} 单（今天 ${r.doneToday}）· 接：${cats} · 有空 ${r.free.map((f) => f.join('–')).join('、')}${c.online ? '' : ' · 不在线'}`,
    `min ¥${r.minFee} · walk ≤${r.maxWalk} min · ≤${r.perDay}/day (today ${r.doneToday}) · takes: ${cats} · free ${r.free.map((f) => f.join('–')).join(', ')}${c.online ? '' : ' · offline'}`);
}
function progressOf(uid) {
  if (uid === ME) {
    const o = currentOrder();
    if (!o) return { steps: REQ_STEPS, i: -1, label: L('还没发单', 'Nothing posted') };
    let st = o.stage; const name = STAGE()[st] || { zh: st, en: st };
    if (['heading_out', 'on_the_way', 'arrived'].includes(st)) st = st === 'heading_out' ? 'deal' : 'picked_up';
    if (st === 'accepting') st = 'matching';
    return { steps: REQ_STEPS, i: st === 'draft' ? -1 : st === 'cancelled' ? -1 : REQ_STEPS.indexOf(st), label: T(name) };
  }
  const run = myRunThread(uid);
  const ap = activePrompt(uid);
  if (ap && ap.body.kind === 'take') return { steps: RUN_STEPS, i: -1, label: L('在问你接不接', 'Asking you') };
  const lastTake = S.log.filter((m) => m.type === 'owner_confirm' && m.from === `owner:${uid}` && m.body.kind === 'take').at(-1);
  const takeStillOpen = lastTake && !S.log.some((m) => m.thread === lastTake.thread && m.to === `owner:${uid}` && m.type === 'chat' && m.body.stage);
  if (takeStillOpen) return { steps: RUN_STEPS, i: -1, label: lastTake.body.decision === 'yes' ? L('已愿意接，等对方选', 'Offered, waiting') : L('这次不接', 'Declined') };
  if (!run || run.stage === 'cancelled') return { steps: RUN_STEPS, i: -1, label: run?.stage === 'cancelled' ? L('这单不用去了', 'Not needed') : L('空闲', 'Idle') };
  return { steps: RUN_STEPS, i: RUN_STEPS.indexOf(run.stage), label: T(STAGE()[run.stage] || { zh: run.stage, en: run.stage }) };
}

function termsBlock(t) {
  if (!t) return '';
  const row = (k, v, tip) => `<dt>${esc(k)}</dt><dd${tip ? ` data-tip="${esc(tip)}"` : ''}>${esc(v)}</dd>`;
  return `<dl class="terms">${row(L('要什么', 'What'), t.what)}${row(L('从', 'From'), place(t.pickup))}${row(L('送到', 'To'), `${place(t.dropoff)}${lang() === 'en' ? '' : t.spot}`)}${row(L('几点前', 'By'), hmIso(t.deliver_by))}${t.meet_time ? row(L('见面', 'Meet'), hmIso(t.meet_time), L('对方豚豚按“走到取货点 + 排队 + 走到送达点 + 1 分钟交接 + 3 分钟余量”算的，向上取整到 5 分钟。', 'Their Tuntun\'s estimate: walk to pickup + queue + walk to drop-off + 1 min handover + 3 min buffer, rounded up to 5 min.')) : ''}${row(L('跑腿费', 'Fee'), `¥${t.fee}`, L('从豚豚钱包的演示余额付，不扣真钱；单笔上限 ¥50。', 'Paid from the demo wallet, no real money; cap ¥50 per errand.'))}</dl>`;
}
function askCard(uid, m, ans, stale) {
  const b = m.body; const human = S.humans.includes(uid);
  const done = !!ans || stale;
  const chosen = ans && b.options.find((o) => o.id === ans.body.choice);
  const showTerms = ['post', 'take', 'release'].includes(b.kind) || (b.kind === 'deal');
  const opts = done ? '' : `<div class="opts">${b.options.map((o, i) => `<button class="btn${i === 0 ? ' pri' : ''}" data-ans="${uid}" data-prompt="${b.prompt_id}" data-opt="${esc(o.id)}"${human ? '' : ' disabled'}>${esc(T(o.label))}</button>`).join('')}</div>${human ? '' : `<div class="ans">${esc(L('模拟主人马上会作答…', 'A simulated owner will answer shortly…'))}</div>`}`;
  const res = ans ? `<div class="ans">${ans.body.decision === 'yes' ? '✓' : '✗'} ${esc(L('主人选了：', 'Owner chose: '))}${esc(T(chosen?.label) || ans.body.choice)} · ${esc(L('已签名发回总线', 'signed and sent to the bus'))}</div>` : stale ? `<div class="ans">${esc(L('这个问题已经过时了', 'This question is no longer current'))}</div>` : '';
  return `<div class="ask${done ? ' done' : ''}"><span class="kind" data-tip="${esc(L('这是需要主人拍板的一步。主人点了，手机会签一条 owner_confirm；豚豚和担保账本都会核对这个签名。', 'A step that needs the owner. The tap is signed as an owner_confirm that the Tuntun and the escrow both check.'))}">${esc(T(KIND[b.kind]))}</span><div class="q">${esc(T(b.say))}</div>${showTerms && !done ? termsBlock(b.terms) : ''}${opts}${res}</div>`;
}

const SRC = { said: { zh: '你说的', en: 'you said' }, understood: { zh: 'AI 听懂', en: 'AI understood' }, default: { zh: '默认', en: 'default' }, suggested: { zh: '豚豚建议', en: 'suggested' }, adjusted: { zh: '已调整', en: 'adjusted' } };
const srcTag = (s) => (s ? `<span class="src ${s}">${esc(T(SRC[s] || { zh: s, en: s }))}</span>` : '');
const CT = { sent: ['wait', { zh: '已发出', en: 'Sent' }], asking: ['wait', { zh: '在问主人', en: 'Asking owner' }], offered: ['ok', { zh: '愿意接', en: 'Will do it' }], countered: ['ok', { zh: '加价接', en: 'Counter' }], declined: ['no', { zh: '主人说不', en: 'Owner said no' }], filtered: ['no', { zh: '规则婉拒', en: 'Rule: no' }], chosen: ['acc', { zh: '被选中', en: 'Chosen' }], not_chosen: ['no', { zh: '没选上', en: 'Not chosen' }] };
function renderOrder() {
  const o = currentOrder(); const box = $('#order');
  const stEl = $('#orderStage');
  if (!o) { stEl.textContent = '—'; stEl.className = 'st'; return; }
  const name = STAGE()[o.stage] || { zh: o.stage, en: o.stage };
  stEl.textContent = T(name); stEl.className = `st ${o.stage === 'rated' ? 'ok' : o.stage === 'cancelled' ? 'no' : 'acc'}`;
  const t = o.terms; const p = o.parsed || {}; const src = p.src || {};
  const feeTip = src.fee === 'suggested' ? L(`没说给多少，豚豚按公式建议：基础 ¥${S.meta.rules.fee.base} + 每走 1 分钟 ¥${S.meta.rules.fee.perMin} × ${p.suggest?.minutes} 分钟（取货点到送达点 + 4 分钟平均来回，假设）= ¥${p.suggest?.raw}，四舍五入为 ¥${t.fee}，范围 ¥${S.meta.rules.fee.min}–¥${S.meta.rules.fee.max}。`, `No fee given; suggested by formula: base ¥${S.meta.rules.fee.base} + ¥${S.meta.rules.fee.perMin} per walking minute × ${p.suggest?.minutes} min (pickup→drop-off + 4 min average approach, an assumption) = ¥${p.suggest?.raw}, rounded to ¥${t.fee}, kept within ¥${S.meta.rules.fee.min}–¥${S.meta.rules.fee.max}.`)
    : p.overCap ? L(`你说的 ${p.askedFee} 超过单笔上限 ${S.meta.rules.cap}，按 ${S.meta.rules.cap} 发（#13 担保账本也会拒绝超上限的冻结）。`, `You said ${p.askedFee}, over the ${S.meta.rules.cap} cap; posted at ${S.meta.rules.cap} (the #13 escrow also refuses over-cap freezes).`) : L('你在这句话里说的跑腿费。', 'The fee from your own sentence.');
  const dlTip = src.deadline === 'said' || src.deadline === 'understood' ? L(`从你的话里读到：${p.deadlineHow?.zh || ''}`, `Read from your words: ${p.deadlineHow?.en || ''}`) : src.deadline === 'adjusted' ? L('你给的时间太赶或太远，按“最快能送到的时间”调整过。', 'Your time was too tight or too far ahead, so it was adjusted.') : L('没说几点，默认 45 分钟内（假设：带饭一般等不了一小时）。', 'No time given; default 45 min (assumption: people rarely wait an hour for food).');
  const field = (k, v, s, tip) => `<div class="field"><div class="k">${esc(k)}${srcTag(s)}</div><div class="v"${tip ? ` data-tip="${esc(tip)}"` : ''}>${esc(v)}</div></div>`;
  const contacted = (o.contacted || []).map((x) => {
    const c = S.cm[x.uid]; const [cls, lab] = CT[x.status] || ['no', { zh: x.status, en: x.status }];
    const why = x.screen && x.status !== 'chosen' && x.status !== 'offered' && x.status !== 'countered' ? T(x.screen.why) : x.status === 'declined' ? L('主人看了说这次不接', 'Owner looked and said no this time') : '';
    return `<div class="who-row">${mascotSvg(c?.persona, { size: 28 })}<div><b>${esc(nm(x.uid))}</b> <span class="r">${esc(place(c?.building))}${x.screen ? ` · ${esc(L(`顺路 ${x.screen.detour} 分钟`, `${x.screen.detour} min walk`))}` : ''}</span>${why ? `<div class="r">${esc(why)}</div>` : ''}</div><span class="st ${cls}">${esc(T(lab))}</span></div>`;
  }).join('');
  const money = (o.escrow || []).map((e) => `<span class="st ${e.op === 'release' ? 'ok' : e.op === 'refund' ? 'no' : 'wait'}" data-tip="${esc(L('担保账本 #13 里的一笔：freeze 冻结 / refund 退回 / release 放款给跑腿人。', 'One line in the #13 escrow ledger: freeze / refund / release to the runner.'))}">${esc({ freeze: L('冻结', 'Freeze'), refund: L('退回', 'Refund'), release: L('付给跑腿人', 'Paid to runner') }[e.op])} ¥${e.pts} · ${esc(e.ref)}</span>`).join('');
  const notes = (p.notes || []).map((n) => `<li>${esc(T(n))}</li>`).join('');
  const llm = p.llm?.canonical ? `<p class="hint" style="margin-top:8px">${esc(L(`AI 把这句话听成：“${p.llm.canonical}”；数字只用你原话里有的，字段仍由规则代码定。`, `AI read it as: "${p.llm.canonical}"; only numbers from your own words are kept, and the fields are still set by rule code.`))}</p>` : '';
  const filtered = (o.contacted || []).filter((x) => x.status === 'filtered').length;
  box.innerHTML = `
    <p class="hint">“${esc(o.text)}”</p>${llm}
    <div class="fields" style="margin-top:12px">
      ${field(L('要什么', 'What'), t.what, src.what)}
      ${field(L('从哪取', 'From'), place(t.pickup), src.pickup)}
      ${field(L('送到哪', 'To'), `${place(t.dropoff)} ${t.spot}`, src.dropoff)}
      ${field(L('几点前', 'By'), hmIso(t.deliver_by), src.deadline, dlTip)}
      ${field(L('跑腿费', 'Errand fee'), `¥${t.fee}`, p.overCap ? 'adjusted' : src.fee, feeTip)}
      ${field(L('担保', 'Escrow'), o.escrow?.length ? o.escrow.at(-1).ref : L('还没冻结', 'Not frozen yet'), null, L('跑腿费先冻结在 #13 的担保账户里，主人确认收到才付给跑腿人；没人接就原路退回。', 'The fee is frozen in a #13 escrow account and only paid after the owner confirms; refunded if nobody takes it.'))}
    </div>
    ${notes ? `<ul class="hint" style="margin:8px 0 0;padding-left:20px">${notes}</ul>` : ''}
    ${money ? `<div class="money">${money}</div>` : ''}
    ${contacted ? `<h3 style="margin-top:16px" data-tip="${esc(L(`附近 = 在线、从自己楼走到取货点再到送达点总共 ≤${S.meta.rules.nearby.maxDetour} 分钟的同学，最近的 ${S.meta.rules.nearby.maxContacts} 位（按步行 ${S.meta.rules.walk} 米/分钟算）。`, `Nearby = online classmates whose walk (own dorm → pickup → drop-off) is ≤${S.meta.rules.nearby.maxDetour} min; the nearest ${S.meta.rules.nearby.maxContacts} (at ${S.meta.rules.walk} m/min).`))}">${esc(L(`发给了附近 ${o.contacted.length} 位同学的豚豚 · ${filtered} 位被规则婉拒`, `Sent to ${o.contacted.length} nearby Tuntuns · ${filtered} declined by rules`))}</h3><div class="who-list">${contacted}</div>` : ''}
    <ul class="tl">${(o.timeline || []).map((x) => `<li><span>${hm(x.at)}</span><div>${esc(T(x))}</div></li>`).join('')}</ul>`;
}

const TYC = { confirm_request: 'c', owner_confirm: 'o' };
function summary(m) {
  const b = m.body;
  switch (m.type) {
    case 'owner_message': return `“${b.text}”`;
    case 'chat': return T(b.say);
    case 'confirm_request': return `${T(KIND[b.kind])}`;
    case 'owner_confirm': return `${b.kind} → ${b.decision}${b.stars ? ` ${b.stars}★` : ''}`;
    case 'task_card': return L(`${b.task.what} · ¥${b.task.fee} · ${hmIso(b.task.deliver_by)}前`, `${b.task.what} · ¥${b.task.fee} · by ${hmIso(b.task.deliver_by)}`);
    case 'ack': return L('规则筛过，在问主人', 'passed rules, asking owner');
    case 'offer': return L(`愿意接 · ${hmIso(b.terms.meet_time)} 到`, `will do · ${hmIso(b.terms.meet_time)}`);
    case 'counter': return L(`加价到 ¥${b.terms.fee}`, `counter ¥${b.terms.fee}`);
    case 'reject': return `${b.reason}${b.why ? ` · ${T(b.why)}` : ''}`;
    case 'accept': return L(`选中 · ¥${b.terms.fee}`, `chosen · ¥${b.terms.fee}`);
    case 'confirm': return L('条件指纹一致，成交', 'fingerprint matches, deal');
    case 'status': return b.stage;
    case 'deliver': return b.spot;
    case 'receipt': return L(`已付 ¥${b.paid_pts}`, `paid ¥${b.paid_pts}`);
    case 'rate': return `${b.stars}★`;
    case 'cancel': return `${b.reason}${b.refund_pts ? ` · ${L('退回', 'refund')} ¥${b.refund_pts}` : ''}`;
    default: return '';
  }
}
const addr = (a) => { const [k, id] = a.split(':'); return k === 'tt' ? L(`${nm(id)}的豚豚`, `${nm(id)}'s Tuntun`) : k === 'owner' ? L(`${nm(id)}（手机）`, `${nm(id)} (phone)`) : a; };
function busRows() {
  const f = S.busF;
  if (f === 'x') return S.refused.slice(-200).reverse().map((r) => ({ x: r }));
  const ms = S.log.filter((m) => f === 'all' || (f === 'a2a' ? m.from.startsWith('tt:') && m.to.startsWith('tt:') : m.from.startsWith('owner:') || m.to.startsWith('owner:')));
  const idx = new Map(S.log.map((m, i) => [m.id, i + 1]));
  const rows = ms.slice(-200).map((m) => ({ m, n: idx.get(m.id) }));
  if (f === 'all') for (const r of S.refused.slice(-20)) rows.push({ x: r });
  return rows.reverse();
}
function rowHtml(r, fresh) {
  if (r.x) return `<button class="msg${fresh ? ' new' : ''}" data-ref="${esc(r.x.id || '')}" data-x="1"><time>✗</time><span class="ty x">${esc(r.x.code)}</span><span class="fr">${esc(r.x.type || '')} <small>${esc(String(r.x.detail || '').slice(0, 90))}</small></span></button>`;
  const m = r.m;
  return `<button class="msg${fresh ? ' new' : ''}" data-mid="${m.id}"><time>#${r.n}</time><span class="ty ${TYC[m.type] || ''}">${m.type}</span><span class="fr">${esc(addr(m.from))} → ${esc(addr(m.to))} <small>${esc(summary(m).slice(0, 80))}</small></span></button>`;
}
let busT = null;
function renderBus(fresh) {
  clearTimeout(busT);
  busT = setTimeout(() => {
    const rows = busRows();
    $('#bus').innerHTML = rows.length ? rows.map((r) => rowHtml(r, fresh && r.m === fresh)).join('') : `<p class="hint" style="padding:12px 0">${esc(L('还没有消息。发一单试试。', 'No messages yet. Post an errand.'))}</p>`;
  }, 30);
}
function openMsg(id) {
  const m = S.log.find((x) => x.id === id); if (!m) return;
  const t = S.meta.types[m.type];
  const consent = m.body.consent_ref && S.log.find((x) => x.id === m.body.consent_ref);
  sheet(`<h2>${esc(m.type)}</h2><p class="hint">${esc(T(t))}</p>
    <div class="checks"><span class="st ok">✓ ${esc(L('格式符合 Schema', 'Matches schema'))}</span><span class="st ok">✓ ${esc(L('ES384 签名有效', 'ES384 signature valid'))}</span><span class="st ok">✓ ${esc(L('防重放：nonce 第一次出现', 'Anti-replay: fresh nonce'))}</span>${t.consent ? `<span class="st ok">✓ ${esc(L(`主人授权（${t.consent}）`, `Owner consent (${t.consent})`))}</span>` : ''}</div>
    ${consent ? `<p class="hint">${esc(L(`consent_ref 指向 ${addr(consent.from)} 在 ${hmIso(consent.ts)} 签的 owner_confirm：${consent.body.kind} → ${consent.body.decision}`, `consent_ref points to the owner_confirm signed by ${addr(consent.from)} at ${hmIso(consent.ts)}: ${consent.body.kind} → ${consent.body.decision}`))}</p>` : ''}
    <p class="hint" style="margin:8px 0">${esc(L('总线只认这几样：格式、签名、时间戳、nonce、方向、主人授权。全部通过才投递。', 'The bus checks shape, signature, timestamp, nonce, direction and owner consent; only then does it deliver.'))} <a href="/protocol#${esc(m.type)}">${esc(L('看这种消息的 Schema →', 'See this message\'s schema →'))}</a></p>
    <pre class="json">${esc(JSON.stringify(m, null, 2))}</pre>`, { wide: true });
}

function renderStrip() {
  const clock = $('#clock'); if (clock) clock.textContent = hm(S.clock || S.meta.clockStart);
  if ($('#nMsg')) $('#nMsg').textContent = S.log.length;
  if ($('#nRef')) $('#nRef').textContent = S.refused.length;
}
let auditT = null;
function refreshAuditSoon() { clearTimeout(auditT); auditT = setTimeout(refreshAudit, 700); }
async function refreshAudit() {
  try {
    const [a, l] = await Promise.all([getJSON(`/api/world/${S.wid}/audit`), getJSON(`/api/world/${S.wid}/ledger`)]);
    S.audit = a; S.ledger = l;
    if ($('#nConsent')) {
      $('#nConsent').textContent = `${a.consent.ok}/${a.consent.total}`;
      $('#chipConsent').className = `chip ${a.consent.ok === a.consent.total ? 'ok' : 'bad'}`;
    }
    if ($('#ledgerOk')) {
      $('#ledgerOk').textContent = l.reconcile.ok ? '✓' : '✗';
      $('#chipLedger').className = `chip ${l.reconcile.ok ? 'ok' : 'bad'}`;
    }
  } catch {
    if ($('#nConsent')) $('#nConsent').textContent = '—';
    if ($('#ledgerOk')) $('#ledgerOk').textContent = '—';
  }
}
function openLedger() {
  const l = S.ledger; if (!l) return;
  const rows = l.entries.slice(-40).reverse().map((e) => `<tr><td class="n">${e.seq}</td><td>${esc(e.type)}</td><td>${esc(e.credit)} → ${esc(e.debit)}</td><td class="n">¥${(e.amount / 100).toFixed(0)}</td><td>${esc(e.orderId || '')}</td></tr>`).join('');
  sheet(`<h2>${esc(L('担保账本（#13 复用）', 'Escrow ledger (reused from #13)'))}</h2>
    <p class="hint">${esc(L('复式记账：每一笔从一个账户（贷方）转到另一个账户（借方）。开学每人发 ¥100 演示余额（不扣真钱），所以前 24 条是发放。', 'Double entry: each line moves money from one account (credit) to another (debit). Everyone starts with a ¥100 demo balance (no real money), so the first 24 lines are grants.'))}</p>
    <div class="checks">${l.reconcile.checks.map((c) => `<span class="st ${c.ok ? 'ok' : 'bad'}">${c.ok ? '✓' : '✗'} ${esc(T(c))}</span>`).join('')}</div>
    <div class="tablewrap"><table class="t"><thead><tr><th class="n">#</th><th>${esc(L('类型', 'Type'))}</th><th>${esc(L('从 → 到', 'From → to'))}</th><th class="n">${esc(L('金额', 'Amount'))}</th><th>${esc(L('担保单', 'Escrow'))}</th></tr></thead><tbody>${rows}</tbody></table></div>`, { wide: true });
}
function openConsent() {
  const a = S.audit; if (!a) return;
  sheet(`<h2>${esc(L('主人确认覆盖率', 'Owner-consent coverage'))}</h2>
    <p class="hint">${esc(L('每一次动钱（担保网关）和每一条需要授权的消息（总线），都要引用一条同一个主人、同一张单、同一种决定、答案是“同意”、条件指纹一致的 owner_confirm。没有就拒绝。', 'Every money move (escrow gateway) and every consent-carrying message (bus) must cite an owner_confirm from the same owner, same errand, same decision kind, answer yes, same terms fingerprint. Otherwise it is refused.'))}</p>
    <div class="tablewrap"><table class="t"><thead><tr><th>${esc(L('步骤', 'Step'))}</th><th class="n">${esc(L('有主人签名', 'With owner signature'))}</th></tr></thead><tbody>${Object.entries(a.consent.byWhat).map(([k, [n, ok]]) => `<tr><td>${esc(k)}</td><td class="n">${ok}/${n}</td></tr>`).join('') || `<tr><td colspan="2">${esc(L('还没有', 'None yet'))}</td></tr>`}</tbody></table></div>`);
}

async function say(text) {
  text = String(text || '').trim(); if (!text) { toast(L('先说一句话', 'Type something first'), true); return; }
  try { await postJSON(`/api/world/${S.wid}/say`, { uid: ME, text }); focusSay = true; const b = $('#sayBox'); if (b) { b.value = ''; b.focus({ preventScroll: true }); } }
  catch (e) { if (e.status === 404) { toast(L('演示世界过期了，已重新开始', 'Demo world expired; started a new one'), true); await loadWorld(true); } else toast(errMsg(e), true); }
}
async function answer(uid, promptId, opt) {
  try { await postJSON(`/api/world/${S.wid}/answer`, { uid, prompt_id: promptId, option: opt }); }
  catch (e) { toast(errMsg(e), true); }
}
async function runStep(uid, thread, stage) {
  try { await postJSON(`/api/world/${S.wid}/say`, { uid, text: T(RUN_LABEL[stage]), thread }); } catch (e) { toast(errMsg(e), true); }
}
function wire() {
  document.addEventListener('click', (e) => {
    const t = e.target;
    const a = t.closest('[data-ans]'); if (a) { busy(a, () => answer(a.dataset.ans, a.dataset.prompt, a.dataset.opt)); return; }
    const r = t.closest('[data-run]'); if (r) { busy(r, () => runStep(r.dataset.run, r.dataset.thread, r.dataset.stage)); return; }
    const s = t.closest('[data-sample]'); if (s) { const x = SAMPLES[s.dataset.sample]; const b = $('#sayBox'); b.value = x.zh; b.focus(); return; }
    if (t.closest('#btnSend')) { busy(t.closest('#btnSend'), () => say($('#sayBox').value)); return; }
    const m = t.closest('[data-mid]'); if (m) { openMsg(m.dataset.mid); return; }
    const tab = t.closest('[data-tab]'); if (tab) { S.tab = tab.dataset.tab; $(`#ph-${S.tab}`)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); renderTabs(phoneUids()); return; }
    const f = t.closest('#busSeg [data-f]'); if (f) { S.busF = f.dataset.f; $$('#busSeg button').forEach((x) => x.classList.toggle('cur', x === f)); renderBus(); return; }
  });
  document.addEventListener('keydown', (e) => { if (e.target.id === 'sayBox' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#btnSend')?.click(); } });
  $('#phones').addEventListener('scroll', () => { const box = $('#phones'); const i = Math.round(box.scrollLeft / (box.clientWidth || 1)); const u = phoneUids()[i]; if (u && u !== S.tab) { S.tab = u; renderTabs(phoneUids()); } }, { passive: true });
  $('#chipBus')?.addEventListener('click', () => { $('#busCard')?.scrollIntoView({ behavior: 'smooth' }); });
  $('#chipLedger')?.addEventListener('click', openLedger);
  $('#chipConsent')?.addEventListener('click', openConsent);
  $('#btnReset').onclick = (e) => busy(e.currentTarget, async () => {
    const ok = await confirmDialog({ title: L('重新开始？', 'Start over?'), body: L('当前这一单和账本会清掉。', 'This errand and the ledger will be cleared.'), ok: L('重新开始', 'Start over'), danger: true });
    if (!ok) return;
    S.autoplay = false; const r = await postJSON(`/api/world/${S.wid}/reset`); S.wid = r.wid; storeSet('wid11', S.wid); lastUids = ''; await loadWorld(); toast(L('已重新开始', 'Started over'));
  });
  $('#optAuto').onchange = async (e) => { S.auto = e.target.checked; await postJSON(`/api/world/${S.wid}/feature`, { auto: S.auto }); toast(S.auto ? L('之后的新单：同学们会自己回答', 'From the next errand, classmates answer by themselves') : L('之后的新单：前 3 位同学等你来点', 'From the next errand, the first 3 classmates wait for your tap')); };
  $('#btnAutoplay').onclick = () => autoplay();
  $('#btnAsk')?.addEventListener('click', () => say('到哪了？'));
}

export async function autoplay({ text = SAMPLES[0].zh, declineSecond = true, onDone } = {}) {
  if (S.autoplay) return;
  S.autoplay = true;
  const t0 = Date.now(); const before = currentOrder()?.id;
  const box = $('#sayBox'); box.value = text; await sleep(500); $('#btnSend').click();
  let declined = false; let guard = 0;
  let lastLogSize = -1, quietTicks = 0;
  while (S.autoplay && guard++ < 220) {
    await sleep(650);
    if (S.log.length === lastLogSize && ++quietTicks >= 5) { quietTicks = 0; await resyncState(); } else if (S.log.length !== lastLogSize) { quietTicks = 0; lastLogSize = S.log.length; }
    const o = currentOrder();
    if (o && o.id !== before && ['rated', 'cancelled'].includes(o.stage)) break;
    for (const u of phoneUids()) {
      const ap = activePrompt(u);
      if (ap && S.humans.includes(u)) {
        let opt = ap.body.options[0].id;
        if (ap.body.kind === 'take' && declineSecond && !declined && u !== phoneUids()[1]) { opt = 'no'; declined = true; }
        if (ap.body.kind === 'deal' && o && o.contacted.some((x) => x.status === 'asking' || x.status === 'sent')) continue;
        const btn = $(`[data-prompt="${ap.body.prompt_id}"][data-opt="${CSS.escape(opt)}"]`);
        if (btn && !btn.disabled) { showTap(btn); btn.click(); await sleep(500); break; }
      }
      const run = $(`[data-run="${u}"]`);
      if (run && !run.disabled) { showTap(run); run.click(); await sleep(400); break; }
    }
  }
  S.autoplay = false;
  const o = currentOrder();
  const res = { ok: o?.stage === 'rated', stage: o?.stage, ms: Date.now() - t0, msgs: S.log.filter((m) => m.thread === o?.id).length };
  onDone?.(res);
  return res;
}
function showTap(el) {
  const ph = el.closest('.phone'); if (ph && innerWidth <= 640) ph.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  el.animate([{ boxShadow: '0 0 0 0 rgba(194,37,92,.6)' }, { boxShadow: '0 0 0 10px rgba(194,37,92,0)' }], { duration: 600 });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function renderAll() { lastUids = ''; renderPhones(); renderOrder(); renderBus(); renderStrip(); applyLang(); }

window.__app = null;
export const api = { state: S, autoplay, say, currentOrder, renderAll, phoneUids, activePrompt, refreshAudit, get wid() { return S.wid; }, stop() { S.autoplay = false; }, openLedger, openConsent };
window.__app = api;
boot().catch((e) => { console.error(e); toast(L('加载失败，请刷新页面', 'Failed to load; please reload'), true); });
