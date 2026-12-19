import { sha256 } from './sha256.mjs';

export const S = Object.freeze({ OPEN: 'OPEN', ACCEPTED: 'ACCEPTED', DELIVERED: 'DELIVERED', DISPUTED: 'DISPUTED', RELEASED: 'RELEASED', REFUNDED: 'REFUNDED', SPLIT: 'SPLIT' });
export const TERMINAL = new Set([S.RELEASED, S.REFUNDED, S.SPLIT]);
export const HOLDING = new Set([S.OPEN, S.ACCEPTED, S.DELIVERED, S.DISPUTED]);

export const STATE_INFO = Object.freeze({
  OPEN: { zh: '待接单', en: 'Waiting', money: { zh: '跑腿费已冻结', en: 'Fee frozen' } },
  ACCEPTED: { zh: '跑腿中', en: 'In progress', money: { zh: '仍冻结', en: 'Still frozen' } },
  DELIVERED: { zh: '待确认收货', en: 'To confirm', money: { zh: '仍冻结', en: 'Still frozen' } },
  DISPUTED: { zh: '争议·人工处理', en: 'In dispute', money: { zh: '冻结，等人工', en: 'Frozen for review' } },
  RELEASED: { zh: '已放款', en: 'Released', money: { zh: '钱到跑腿人', en: 'Paid to runner' } },
  REFUNDED: { zh: '已退回', en: 'Refunded', money: { zh: '钱回发单人', en: 'Back to requester' } },
  SPLIT: { zh: '按比例结算', en: 'Split', money: { zh: '双方各得一部分', en: 'Shared by both' } },
});

export const TRANSITIONS = Object.freeze([
  { action: 'create', from: null, to: S.OPEN, who: 'requester', money: 'FREEZE', zh: '下单·冻结', en: 'Post · freeze' },
  { action: 'accept', from: S.OPEN, to: S.ACCEPTED, who: 'runner', zh: '接单', en: 'Accept' },
  { action: 'expire', from: S.OPEN, to: S.REFUNDED, who: 'system', money: 'REFUND', zh: '超时没人接·自动退回', en: 'No taker in time · auto refund' },
  { action: 'cancel', from: S.OPEN, to: S.REFUNDED, who: 'requester', money: 'REFUND', zh: '发单人取消', en: 'Requester cancels' },
  { action: 'deliver', from: S.ACCEPTED, to: S.DELIVERED, who: 'runner', zh: '送达', en: 'Delivered' },
  { action: 'confirm', from: S.ACCEPTED, to: S.RELEASED, who: 'requester', money: 'RELEASE', zh: '提前确认收到', en: 'Confirm early' },
  { action: 'confirm', from: S.DELIVERED, to: S.RELEASED, who: 'requester', money: 'RELEASE', zh: '确认收到·放款', en: 'Confirm · release' },
  { action: 'autoConfirm', from: S.DELIVERED, to: S.RELEASED, who: 'system', money: 'RELEASE', zh: '超时未确认·自动放款', en: 'No reply · auto release' },
  { action: 'dispute', from: S.ACCEPTED, to: S.DISPUTED, who: 'party', zh: '发起争议·转人工', en: 'Dispute · to a person' },
  { action: 'dispute', from: S.DELIVERED, to: S.DISPUTED, who: 'party', zh: '发起争议·转人工', en: 'Dispute · to a person' },
  { action: 'resolve', outcome: 'release', from: S.DISPUTED, to: S.RELEASED, who: 'arbiter', money: 'RELEASE', zh: '人工判放款', en: 'Person: pay runner' },
  { action: 'resolve', outcome: 'refund', from: S.DISPUTED, to: S.REFUNDED, who: 'arbiter', money: 'REFUND', zh: '人工判退回', en: 'Person: refund' },
  { action: 'resolve', outcome: 'split', from: S.DISPUTED, to: S.SPLIT, who: 'arbiter', money: 'SPLIT', zh: '人工判按比例', en: 'Person: split' },
]);
export const findTransition = (action, from, outcome) => TRANSITIONS.find((t) => t.action === action && t.from === from && (!t.outcome || t.outcome === outcome));

export const DEFAULTS = Object.freeze({
  perOrder: 5000,
  daily: 10000,
  acceptMins: 30,
  confirmHours: 24,
});
export const HARD = Object.freeze({ perOrder: 10000, daily: 50000, grant: 10000, maxOrders: 400, maxEntries: 4000 });
export const START_TIME = Date.UTC(2026, 11, 19, 4, 0, 0);
const TZ = 8 * 3600e3;
export const dayKey = (ms) => Math.floor((ms + TZ) / 86400e3);
export const fmtCents = (c) => (c < 0 ? '-' : '') + (Math.abs(c) / 100).toFixed(2);

export const SEED_USERS = Object.freeze([
  { id: 'u1', zh: '林小雨', en: 'Lin Xiaoyu', tag: { zh: '大二 · 会计', en: 'Year 2 · Accounting' }, grant: 10000 },
  { id: 'u2', zh: '陈一鸣', en: 'Chen Yiming', tag: { zh: '大三 · 计算机', en: 'Year 3 · CS' }, grant: 4000 },
  { id: 'u3', zh: '王可可', en: 'Wang Keke', tag: { zh: '大一 · 新闻', en: 'Year 1 · Journalism' }, grant: 8000 },
  { id: 'u4', zh: '赵子轩', en: 'Zhao Zixuan', tag: { zh: '研一 · 机械', en: 'MSc 1 · Mech. Eng.' }, grant: 6000 },
  { id: 'u5', zh: '周暖暖', en: 'Zhou Nuannuan', tag: { zh: '大四 · 设计', en: 'Year 4 · Design' }, grant: 12000 },
  { id: 'a1', zh: '许老师（客服）', en: 'Ms Xu (support)', tag: { zh: '人工仲裁', en: 'Human reviewer' }, arbiter: true },
]);

export class EscrowError extends Error {
  constructor(code, zh, en, extra) { super(en); this.code = code; this.zh = zh; this.en = en; Object.assign(this, extra); }
}
const E = (code, zh, en, extra) => new EscrowError(code, zh, en, extra);

export function parseAmount(v) {
  let s;
  if (typeof v === 'number') { if (!Number.isFinite(v)) throw E('E_AMOUNT', '金额不是有效数字', 'Amount is not a valid number'); s = String(v); }
  else if (typeof v === 'string') s = v.trim();
  else throw E('E_AMOUNT', '请填写金额', 'Please enter an amount');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) {
    if (/^-/.test(s)) throw E('E_AMOUNT', '金额不能是负数', 'Amount cannot be negative');
    if (/^\d+\.\d{3,}$/.test(s)) throw E('E_AMOUNT', '金额最多两位小数', 'At most 2 decimal places');
    throw E('E_AMOUNT', '金额格式不对，请填像 8 或 12.5 这样的数', 'Use a plain number like 8 or 12.5');
  }
  const [i, f = ''] = s.split('.');
  const cents = Number(i) * 100 + Number((f + '00').slice(0, 2));
  if (cents <= 0) throw E('E_AMOUNT', '金额必须大于 0', 'Amount must be greater than 0');
  return cents;
}
const cleanText = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const intIn = (v, lo, hi, dflt) => { if (v == null || v === '') return dflt; const n = Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : NaN; };

export const entryHash = (prev, e) => sha256([prev, e.seq, e.at, e.orderId || '-', e.type, e.debit, e.credit, e.amount, e.memo].join('|'));
export const GENESIS = '0'.repeat(64);

export function newState({ now = START_TIME, users = SEED_USERS, limits = {} } = {}) {
  const st = {
    v: 1, now, orderSeq: 0, entries: [], accounts: { pool: 0 }, orders: {}, users: {},
    limits: { perOrder: DEFAULTS.perOrder, daily: DEFAULTS.daily, ...limits }, limitLog: [], seen: [],
  };
  for (const u of users) {
    st.users[u.id] = { id: u.id, zh: u.zh, en: u.en, tag: u.tag, arbiter: !!u.arbiter };
    if (!u.arbiter) { st.accounts[`wallet:${u.id}`] = 0; if (u.grant) post(st, { orderId: null, type: 'GRANT', credit: 'pool', debit: `wallet:${u.id}`, amount: u.grant, memo: '开学发放虚拟积分 / starting virtual points' }); }
  }
  return st;
}

function post(st, { orderId, type, credit, debit, amount, memo }) {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw E('E_LEDGER', '记账金额无效', 'Invalid ledger amount');
  if (credit === debit) throw E('E_LEDGER', '借贷不能是同一账户', 'Debit and credit must differ');
  if (!(credit in st.accounts) || !(debit in st.accounts)) throw E('E_LEDGER', '账户不存在', 'Unknown account');
  if (credit !== 'pool' && st.accounts[credit] < amount) throw E('E_BALANCE', '余额不足', 'Insufficient balance');
  if (st.entries.length >= HARD.maxEntries) throw E('E_FULL', '沙盒流水已满，请点“重置沙盒”', 'Sandbox ledger is full; reset the sandbox');
  const prev = st.entries.length ? st.entries[st.entries.length - 1].hash : GENESIS;
  const e = { seq: st.entries.length + 1, at: st.now, orderId, type, debit, credit, amount, memo };
  e.hash = entryHash(prev, e);
  st.entries.push(e);
  st.accounts[credit] -= amount; st.accounts[debit] += amount;
  return e.seq;
}

export class Escrow {
  constructor(state) { this.st = state || newState(); }
  static create(opts) { return new Escrow(newState(opts)); }
  static fromJSON(json) { return new Escrow(typeof json === 'string' ? JSON.parse(json) : json); }
  toJSON() { return this.st; }
  get now() { return this.st.now; }
  get limits() { return { ...this.st.limits }; }
  user(id) { return this.st.users[id]; }
  balance(acct) { return this.st.accounts[acct] ?? 0; }
  order(id) { return this.st.orders[id]; }
  orders() { return Object.values(this.st.orders); }
  entriesFor(orderId) { return this.st.entries.filter((e) => e.orderId === orderId); }

  wallet(uid) {
    let frozen = 0, incoming = 0;
    for (const o of this.orders()) if (HOLDING.has(o.state)) { if (o.requester === uid) frozen += o.amount; if (o.runner === uid) incoming += o.amount; }
    return { available: this.balance(`wallet:${uid}`), frozen, incoming, usedToday: this.usedToday(uid) };
  }
  usedToday(uid, at = this.st.now) {
    const d = dayKey(at); let s = 0;
    for (const o of this.orders()) if (o.requester === uid && dayKey(o.createdAt) === d && o.state !== S.REFUNDED) s += o.amount;
    return s;
  }

  advance(ms) {
    if (!Number.isFinite(ms) || ms <= 0 || ms > 30 * 86400e3) throw E('E_INPUT', '快进时长无效（1 分钟到 30 天）', 'Invalid fast-forward (1 min to 30 days)');
    const target = this.st.now + Math.round(ms);
    const fired = this.runTimers(target);
    this.st.now = target;
    return fired;
  }
  nextTimer() {
    let best = null;
    for (const o of this.orders()) {
      const due = o.state === S.OPEN ? o.acceptBy : o.state === S.DELIVERED ? o.confirmBy : null;
      if (due != null && (!best || due < best.due || (due === best.due && o.id < best.order.id))) best = { due, order: o };
    }
    return best;
  }
  runTimers(until) {
    const fired = [];
    for (let t = this.nextTimer(); t && t.due <= until; t = this.nextTimer()) {
      this.st.now = Math.max(this.st.now, t.due);
      const o = t.order;
      if (o.state === S.OPEN) this.#move(o, { action: 'expire', actor: 'system', extra: { text: { zh: `${o.acceptMins} 分钟内没人接单，系统自动退回`, en: `No runner within ${o.acceptMins} min; refunded automatically` } } });
      else this.#move(o, { action: 'autoConfirm', actor: 'system', extra: { text: { zh: `送达后 ${o.confirmHours} 小时没确认，系统自动放款`, en: `Not confirmed within ${o.confirmHours} h of delivery; released automatically` } } });
      fired.push({ orderId: o.id, state: o.state, at: this.st.now });
    }
    return fired;
  }

  act(cmd) {
    if (!cmd || typeof cmd !== 'object') throw E('E_INPUT', '请求无效', 'Invalid request');
    const rid = cmd.requestId != null ? cleanText(cmd.requestId, 64) : null;
    const fp = `${cmd.type}|${cmd.actor}|${cmd.orderId || ''}`;
    if (rid) {
      const hit = this.st.seen.find((x) => x[0] === rid);
      if (hit) {
        if (hit[1] !== fp) throw E('E_IDEMPOTENCY', '同一个请求编号被用在了不同操作上', 'Request id reused for a different action');
        return { ...hit[2], replayed: true };
      }
    }
    this.runTimers(this.st.now);
    const res = this.#dispatch(cmd);
    if (rid) { this.st.seen.push([rid, fp, res]); if (this.st.seen.length > 300) this.st.seen.shift(); }
    return res;
  }

  #dispatch(c) {
    const u = this.st.users[c.actor];
    if (!u) throw E('E_ROLE', '不认识这个操作人', 'Unknown actor');
    switch (c.type) {
      case 'create': return this.#create(u, c);
      case 'accept': case 'deliver': case 'confirm': case 'cancel': case 'dispute': case 'resolve': return this.#orderAction(u, c);
      case 'setLimits': return this.#setLimits(u, c);
      case 'grant': return this.#grant(u, c);
      default: throw E('E_INPUT', `不支持的操作：${String(c.type).slice(0, 20)}`, `Unsupported action: ${String(c.type).slice(0, 20)}`);
    }
  }

  #create(u, c) {
    if (u.arbiter) throw E('E_ROLE', '客服不能发互助单', 'Support staff cannot post orders');
    const title = cleanText(c.title, 60);
    if (!title) throw E('E_INPUT', '请写一句要帮什么忙', 'Say what you need help with');
    const amount = parseAmount(c.amount);
    const { perOrder, daily } = this.st.limits;
    if (amount > perOrder) throw E('E_LIMIT_ORDER', `超过单笔上限 ${fmtCents(perOrder)} 积分`, `Over the per-order limit of ${fmtCents(perOrder)} points`, { limit: perOrder });
    const used = this.usedToday(u.id);
    if (used + amount > daily) throw E('E_LIMIT_DAILY', `超过每日上限：今天已用 ${fmtCents(used)}，上限 ${fmtCents(daily)}，最多还能发 ${fmtCents(Math.max(0, daily - used))}`, `Over the daily limit: used ${fmtCents(used)} of ${fmtCents(daily)} today; ${fmtCents(Math.max(0, daily - used))} left`, { limit: daily, used });
    const bal = this.balance(`wallet:${u.id}`);
    if (bal < amount) throw E('E_BALANCE', `可用积分不够：还有 ${fmtCents(bal)}，这单要 ${fmtCents(amount)}`, `Not enough points: ${fmtCents(bal)} available, ${fmtCents(amount)} needed`);
    const acceptMins = intIn(c.acceptMins, 1, 1440, DEFAULTS.acceptMins);
    const confirmHours = intIn(c.confirmHours, 1, 72, DEFAULTS.confirmHours);
    if (Number.isNaN(acceptMins)) throw E('E_INPUT', '接单时限要在 1～1440 分钟之间', 'Accept window must be 1–1440 minutes');
    if (Number.isNaN(confirmHours)) throw E('E_INPUT', '确认时限要在 1～72 小时之间', 'Confirm window must be 1–72 hours');
    if (Object.keys(this.st.orders).length >= HARD.maxOrders) throw E('E_FULL', '沙盒订单已满，请点“重置沙盒”', 'Sandbox is full; reset the sandbox');
    const id = `HZ-${String(++this.st.orderSeq).padStart(4, '0')}`;
    const o = {
      id, title, note: cleanText(c.note, 200), amount,
      titleEn: cleanText(c.titleEn, 60) || null, requester: u.id, runner: null, state: null,
      createdAt: this.st.now, acceptMins, confirmHours, acceptBy: this.st.now + acceptMins * 60e3,
      acceptedAt: null, deliveredAt: null, confirmBy: null, closedAt: null, dispute: null, history: [],
    };
    this.st.accounts[`escrow:${id}`] = 0;
    this.st.orders[id] = o;
    this.#move(o, { action: 'create', actor: u.id, extra: { text: { zh: `冻结跑腿费 ${fmtCents(amount)} 积分到担保账户`, en: `Froze ${fmtCents(amount)} points in escrow` } } });
    return { ok: true, orderId: id, state: o.state };
  }

  #orderAction(u, c) {
    const o = this.st.orders[c.orderId];
    if (!o) throw E('E_NOT_FOUND', '找不到这张互助单', 'Order not found');
    const t = findTransition(c.type, o.state, c.outcome);
    if (!t) {
      const name = STATE_INFO[o.state];
      throw E('E_STATE', `这张单现在是“${name.zh}”，不能${actionZh(c.type)}`, `This order is “${name.en}”; cannot ${c.type} now`, { state: o.state });
    }
    const isReq = u.id === o.requester, isRun = u.id === o.runner;
    if (t.who === 'requester' && !isReq) throw E('E_ROLE', '只有发单人能做这一步', 'Only the requester can do this');
    if (t.who === 'party' && !isReq && !isRun) throw E('E_ROLE', '只有发单人或跑腿人能发起争议', 'Only the requester or runner can dispute');
    if (t.who === 'arbiter' && !u.arbiter) throw E('E_ROLE', '争议只能由人工客服处理', 'Only a human reviewer can resolve disputes');
    if (t.who === 'runner') {
      if (c.type === 'accept') {
        if (u.arbiter) throw E('E_ROLE', '客服不能接单', 'Support staff cannot accept orders');
        if (isReq) throw E('E_SELF', '不能接自己发的单', 'You cannot accept your own order');
      } else if (!isRun) throw E('E_ROLE', '只有接单的人能做这一步', 'Only the runner can do this');
    }
    const extra = {};
    if (c.type === 'accept') { o.runner = u.id; o.acceptedAt = this.st.now; extra.text = { zh: `${u.zh} 接单`, en: `${u.en} accepted` }; }
    if (c.type === 'deliver') { o.deliveredAt = this.st.now; o.confirmBy = this.st.now + o.confirmHours * 3600e3; extra.text = { zh: `标记已送达；${o.confirmHours} 小时内不确认将自动放款`, en: `Marked delivered; auto-release in ${o.confirmHours} h if not confirmed` } }
    if (c.type === 'dispute') {
      const reason = cleanText(c.reason, 200);
      if (!reason) throw E('E_REASON', '请写一句争议原因，客服要看', 'Please give a reason for the reviewer');
      const reasonEn = cleanText(c.reasonEn, 200) || null;
      o.dispute = { by: u.id, reason, reasonEn, at: this.st.now, outcome: null };
      extra.text = { zh: `${u.zh} 发起争议：${reason}（已转人工，钱继续冻结）`, en: `${u.en} disputed: ${reasonEn || reason} (sent to a person; funds stay frozen)` };
    }
    if (c.type === 'resolve') {
      const note = cleanText(c.note, 200);
      if (!note) throw E('E_REASON', '请写处理说明（双方都会看到）', 'Please write a note both sides will see');
      let runnerShare = c.outcome === 'release' ? o.amount : c.outcome === 'refund' ? 0 : null;
      if (c.outcome === 'split') {
        runnerShare = parseAmount(c.runnerShare);
        if (runnerShare >= o.amount) throw E('E_AMOUNT', `按比例分时，跑腿人那份要小于 ${fmtCents(o.amount)}`, `Runner's share must be below ${fmtCents(o.amount)}`);
      }
      const noteEn = cleanText(c.noteEn, 200) || null;
      Object.assign(o.dispute, { outcome: c.outcome, runnerShare, arbiter: u.id, note, noteEn, resolvedAt: this.st.now });
      extra.runnerShare = runnerShare;
      extra.text = { zh: `${u.zh} 处理：${t.zh}（${note}）`, en: `${u.en}: ${t.en} (${noteEn || note})` };
    }
    if (c.type === 'confirm') extra.text = { zh: `${u.zh} 确认收到，放款 ${fmtCents(o.amount)} 给跑腿人`, en: `${u.en} confirmed receipt; released ${fmtCents(o.amount)}` };
    if (c.type === 'cancel') extra.text = { zh: '没人接单前取消，全额退回', en: 'Cancelled before anyone accepted; full refund' };
    this.#move(o, { action: c.type, actor: u.id, extra: extra, outcome: c.outcome });
    return { ok: true, orderId: o.id, state: o.state };
  }

  #move(o, { action, actor, extra = {}, outcome }) {
    const t = findTransition(action, o.state, outcome);
    if (!t) throw E('E_STATE', '状态不允许', 'Transition not allowed');
    const esc = `escrow:${o.id}`, req = `wallet:${o.requester}`, run = o.runner ? `wallet:${o.runner}` : null;
    const seqs = [];
    if (t.money === 'FREEZE') seqs.push(post(this.st, { orderId: o.id, type: 'FREEZE', credit: req, debit: esc, amount: o.amount, memo: '冻结跑腿费 / freeze fee' }));
    if (t.money === 'RELEASE') seqs.push(post(this.st, { orderId: o.id, type: 'RELEASE', credit: esc, debit: run, amount: o.amount, memo: '放款给跑腿人 / release to runner' }));
    if (t.money === 'REFUND') seqs.push(post(this.st, { orderId: o.id, type: 'REFUND', credit: esc, debit: req, amount: o.amount, memo: '退回发单人 / refund requester' }));
    if (t.money === 'SPLIT') {
      const r = extra.runnerShare;
      seqs.push(post(this.st, { orderId: o.id, type: 'SPLIT_RELEASE', credit: esc, debit: run, amount: r, memo: '按比例：给跑腿人 / split: runner part' }));
      seqs.push(post(this.st, { orderId: o.id, type: 'SPLIT_REFUND', credit: esc, debit: req, amount: o.amount - r, memo: '按比例：退发单人 / split: requester part' }));
    }
    const from = o.state;
    o.state = t.to;
    if (TERMINAL.has(t.to)) o.closedAt = this.st.now;
    o.history.push({ at: this.st.now, action, from, to: t.to, actor, entries: seqs, text: extra.text || { zh: t.zh, en: t.en } });
  }

  #setLimits(u, c) {
    if (!u.arbiter) throw E('E_ROLE', '只有管理员能改上限', 'Only an admin can change limits');
    const next = { ...this.st.limits };
    if (c.perOrder != null && c.perOrder !== '') next.perOrder = parseAmount(c.perOrder);
    if (c.daily != null && c.daily !== '') next.daily = parseAmount(c.daily);
    if (next.perOrder > HARD.perOrder) throw E('E_LIMIT_HARD', `单笔上限最多只能设到 ${fmtCents(HARD.perOrder)}（系统硬上限，防止变成大额交易）`, `Per-order limit cannot exceed ${fmtCents(HARD.perOrder)} (hard cap against large deals)`);
    if (next.daily > HARD.daily) throw E('E_LIMIT_HARD', `每日上限最多只能设到 ${fmtCents(HARD.daily)}`, `Daily limit cannot exceed ${fmtCents(HARD.daily)}`);
    if (next.perOrder > next.daily) throw E('E_LIMIT_HARD', '单笔上限不能大于每日上限', 'Per-order limit cannot exceed the daily limit');
    this.st.limitLog.push({ at: this.st.now, by: u.id, from: { ...this.st.limits }, to: { ...next } });
    if (this.st.limitLog.length > 200) this.st.limitLog.shift();
    this.st.limits = next;
    return { ok: true, limits: { ...next } };
  }

  #grant(u, c) {
    if (!u.arbiter) throw E('E_ROLE', '只有管理员能发放虚拟积分', 'Only an admin can grant virtual points');
    const to = this.st.users[c.to];
    if (!to || to.arbiter) throw E('E_NOT_FOUND', '找不到这个同学', 'Student not found');
    const amount = parseAmount(c.amount);
    if (amount > HARD.grant) throw E('E_LIMIT_HARD', `一次最多发放 ${fmtCents(HARD.grant)}`, `At most ${fmtCents(HARD.grant)} per grant`);
    const seq = post(this.st, { orderId: null, type: 'GRANT', credit: 'pool', debit: `wallet:${to.id}`, amount: amount, memo: '管理员发放虚拟积分 / admin grant' });
    return { ok: true, entry: seq };
  }
}

const actionZh = (a) => ({ accept: '接单', deliver: '标记送达', confirm: '确认收货放款', cancel: '取消', dispute: '发起争议', resolve: '做人工处理' }[a] || '这样操作');

export function reconcile(st) {
  const checks = [];
  const add = (id, ok, zh, en, detail) => checks.push({ id, ok, zh, en, detail });
  const known = new Set(Object.keys(st.accounts));
  const badEntries = st.entries.filter((e) => !Number.isSafeInteger(e.amount) || e.amount <= 0 || e.debit === e.credit || !known.has(e.debit) || !known.has(e.credit));
  add('pairs', badEntries.length === 0, '每条流水都有借方和贷方、金额相等且为正', 'Every entry has a debit and a credit of the same positive amount', { entries: st.entries.length, bad: badEntries.map((e) => e.seq) });
  let prev = GENESIS; const broken = [];
  st.entries.forEach((e, i) => { if (e.seq !== i + 1 || entryHash(prev, e) !== e.hash) broken.push(e.seq); prev = e.hash; });
  add('chain', broken.length === 0, '流水指纹链完整（没有被改过、删过、插过）', 'Hash chain intact (no edits, deletions or insertions)', { entries: st.entries.length, broken });
  const replay = Object.fromEntries([...known].map((k) => [k, 0]));
  let debitSum = 0, creditSum = 0;
  for (const e of st.entries) { if (e.debit in replay) replay[e.debit] += e.amount; if (e.credit in replay) replay[e.credit] -= e.amount; debitSum += e.amount; creditSum += e.amount; }
  const mism = [...known].filter((k) => replay[k] !== st.accounts[k]).map((k) => ({ account: k, recorded: st.accounts[k], replayed: replay[k] }));
  add('replay', mism.length === 0, '按流水从头重算的余额 = 账上余额', 'Balances replayed from the ledger equal recorded balances', { accounts: known.size, mismatches: mism });
  const total = Object.values(replay).reduce((a, b) => a + b, 0);
  add('zero', total === 0 && debitSum === creditSum, '借方合计 = 贷方合计，全部账户相加 = 0', 'Total debits = total credits; all accounts sum to 0', { debitSum, creditSum, total });
  const issued = -replay.pool;
  let wallets = 0, escrow = 0;
  for (const [k, v] of Object.entries(replay)) { if (k.startsWith('wallet:')) wallets += v; else if (k.startsWith('escrow:')) escrow += v; }
  add('conserve', issued === wallets + escrow, '积分守恒：发放总额 = 钱包合计 + 冻结合计', 'Conservation: issued = wallets + frozen in escrow', { issued, wallets, escrow });
  const neg = Object.entries(replay).filter(([k, v]) => k !== 'pool' && v < 0).map(([k, v]) => ({ account: k, balance: v }));
  add('nonneg', neg.length === 0, '没有任何钱包或担保账户是负数', 'No wallet or escrow account is negative', { negative: neg });
  const badOrders = [];
  const per = {};
  for (const e of st.entries) if (e.orderId) { const p = (per[e.orderId] ||= { FREEZE: 0, out: 0, rel: 0, ref: 0, n: 0 }); p.n++; if (e.type === 'FREEZE') p.FREEZE += e.amount; if (e.type === 'RELEASE' || e.type === 'SPLIT_RELEASE') { p.rel += e.amount; p.out += e.amount; } if (e.type === 'REFUND' || e.type === 'SPLIT_REFUND') { p.ref += e.amount; p.out += e.amount; } }
  for (const o of Object.values(st.orders)) {
    const p = per[o.id] || { FREEZE: 0, out: 0, rel: 0, ref: 0 };
    const bal = replay[`escrow:${o.id}`] ?? NaN;
    const want = HOLDING.has(o.state) ? o.amount : 0;
    let why = null;
    if (p.FREEZE !== o.amount) why = 'freeze≠amount';
    else if (bal !== want) why = `escrow ${bal}≠${want}`;
    else if (p.FREEZE !== p.out + bal) why = 'in≠out+held';
    else if (o.state === S.RELEASED && p.rel !== o.amount) why = 'released≠amount';
    else if (o.state === S.REFUNDED && p.ref !== o.amount) why = 'refunded≠amount';
    else if (o.state === S.SPLIT && (p.rel <= 0 || p.ref <= 0)) why = 'split parts';
    else if (HOLDING.has(o.state) && p.out !== 0) why = 'paid out while frozen';
    if (why) badOrders.push({ id: o.id, state: o.state, why });
  }
  add('orders', badOrders.length === 0, '每一单：冻结额 = 放款 + 退回 + 仍冻结，并且和状态对得上', 'Each order: frozen = released + refunded + still held, matching its state', { orders: Object.keys(st.orders).length, bad: badOrders });
  return { ok: checks.every((c) => c.ok), checks, totals: { entries: st.entries.length, issued, wallets, escrow, debitSum, creditSum, orders: Object.keys(st.orders).length } };
}

export function tamperCopy(st, seq) {
  const copy = JSON.parse(JSON.stringify(st));
  const e = copy.entries.find((x) => x.seq === seq) || copy.entries[copy.entries.length - 1];
  if (!e) return null;
  const before = e.amount;
  e.amount += 100;
  return { seq: e.seq, before, after: e.amount, result: reconcile(copy) };
}
