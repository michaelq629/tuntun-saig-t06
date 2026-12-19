import crypto from 'node:crypto';
import { CLASSMATES, ME, GRANT_PTS, deepCopy } from './classmates.mjs';
import { PLACES, placeName, hhmm } from './campus.mjs';
import { screen, nearby, rankOffers, REASONS, CAP_PTS, minOfDay } from './rules.mjs';
import { validate, verify, sign, envelope, newKeys, termsHash, directionOk, TYPES, iso, fromIso, newId } from './protocol.mjs';
import { parseRequest, intentOf } from './parse.mjs';
import { line } from './voice.mjs';
import { Escrow, reconcile, EscrowError } from './escrow.mjs';

export const CLOCK_START = Date.UTC(2026, 11, 19, 3, 40, 0);
const FRESH_MS = 5 * 60e3;
export const OWNER_TAP_MIN = 0.5;
export const MEET_BUFFER_MIN = 3;
export const MEET_ROUND_MIN = 5;
export const ESCROW_BACKSTOP_MIN = 1440;
const MAX_EXTERNAL_AGENTS = 5;
const MAX_REFUSED_KEPT = 500;
const DEMO_DELAY_MS = { think: 500, screen: 350, confirm: 400, runnerStep: 700, ownerMin: 900, ownerSpread: 1400 };
const STAGE_NAME = {
  posted: { zh: '已发出', en: 'Posted' }, matching: { zh: '在找人', en: 'Finding someone' }, deal: { zh: '已成交', en: 'Deal locked' },
  heading_out: { zh: '出发了', en: 'Heading out' }, picked_up: { zh: '已取到', en: 'Picked up' }, on_the_way: { zh: '在路上', en: 'On the way' },
  arrived: { zh: '到楼下了', en: 'Arrived' }, delivered: { zh: '已送到', en: 'Delivered' }, paid: { zh: '已付款', en: 'Paid' }, rated: { zh: '已互评', en: 'Rated' }, cancelled: { zh: '已取消', en: 'Cancelled' },
};
export { STAGE_NAME };
const hash32 = (s) => parseInt(crypto.createHash('md5').update(s).digest('hex').slice(0, 8), 16) / 0xffffffff;

export class World {
  feature = 0;
  constructor({ id = newId('w').slice(2, 14), pace = 1, transport = null, humans = [ME], llm = null, seed = 'demo', clockStart = CLOCK_START, extraFee = 0 } = {}) {
    this.id = id; this.pace = pace; this.seed = seed; this.llm = llm;
    this.clock = clockStart; this.created = Date.now();
    this.classmates = deepCopy(CLASSMATES);
    this.byId = Object.fromEntries(this.classmates.map((c) => [c.id, c]));
    this.humans = new Set(humans);
    this.registry = new Map(); this.keys = new Map();
    this.log = []; this.msgById = new Map(); this.refused = []; this.seen = new Set();
    this.orders = new Map(); this.listeners = new Set(); this.spends = []; this.external = new Map();
    this.transport = transport || ((m) => this.accept(m));
    this.busKeys = newKeys();
    this.escrow = Escrow.create({ now: clockStart, users: [...this.classmates.map((c) => ({ id: c.id, zh: c.zh, en: c.en, tag: c.tag, grant: GRANT_PTS * 100 })), { id: 'admin', zh: '管理员', en: 'Admin', tag: { zh: '沙盒', en: 'Sandbox' }, arbiter: true }] });
    this.agents = new Map(); this.phones = new Map();
    for (const c of this.classmates) this.#spawn(c);
    this.stats = { posted: 0, done: 0, refunded: 0, declined: 0 };
    this.baseEntries = this.escrow.st.entries.length;
  }

  #spawn(c, ext = null) {
    for (const addr of [`tt:${c.id}`, `owner:${c.id}`]) {
      const k = ext ? null : newKeys();
      if (k) this.keys.set(addr, k);
      this.registry.set(addr, { publicKey: ext ? (addr.startsWith('tt:') ? ext.agentKey : ext.ownerKey) : k.publicKey, external: !!ext });
    }
    if (!ext) { this.agents.set(c.id, new Tuntun(this, c)); this.phones.set(c.id, new Phone(this, c)); }
  }

  get nowMin() { return minOfDay(this.clock); }
  tnow(thread) { return this.orders.get(thread)?.clock ?? this.clock; }
  tmin(thread) { return minOfDay(this.tnow(thread)); }
  advance(min, thread) {
    const o = thread && this.orders.get(thread);
    if (o) { o.clock += Math.round(min * 60e3); this.clock = Math.max(this.clock, o.clock); } else this.clock += Math.round(min * 60e3);
  }
  wait(ms) { return this.pace ? new Promise((r) => setTimeout(r, ms * this.pace)) : Promise.resolve(); }

  emit(ev) { for (const fn of this.listeners) { try { fn(ev); } catch { this.listeners.delete(fn); } } }

  accept(msg) {
    const refuse = (code, detail) => {
      const r = { ok: false, code, detail, id: typeof msg?.id === 'string' ? msg.id.slice(0, 64) : null, type: msg?.type, from: msg?.from, at: Date.now() };
      this.refused.push(r); if (this.refused.length > MAX_REFUSED_KEPT) this.refused.shift();
      this.emit({ kind: 'refused', refused: r });
      const fromAddr = typeof msg?.from === 'string' ? msg.from : '';
      if (this.registry.get(fromAddr)?.external && code !== 'UNKNOWN_SENDER') this.#deliver(this.#busMsg('error', fromAddr, msg.thread || 'o_bus0', { code, detail: String(detail).slice(0, 500), ref: r.id || '' }));
      return r;
    };
    const errs = validate(msg);
    if (errs.length) return refuse('SCHEMA', errs.slice(0, 6).join('; '));
    const reg = this.registry.get(msg.from);
    if (!reg) return refuse('UNKNOWN_SENDER', `${msg.from} is not registered on this bus`);
    if (!this.registry.has(msg.to)) return refuse('UNKNOWN_RECIPIENT', `${msg.to} is not registered on this bus`);
    if (!verify(msg, reg.publicKey)) return refuse('BAD_SIGNATURE', 'signature does not match the sender\'s public key');
    if (Math.abs(Date.now() - fromIso(msg.ts)) > FRESH_MS) return refuse('STALE', 'ts is more than 5 minutes away from the bus clock');
    const nk = `${msg.from}|${msg.nonce}`;
    if (this.seen.has(nk) || this.msgById.has(msg.id)) return refuse('REPLAY', 'this nonce or message id was already used');
    if (!directionOk(msg)) return refuse('NOT_ALLOWED', `${msg.type} cannot go from ${msg.from} to ${msg.to} (${TYPES[msg.type].dir})`);
    const c = this.#consentProblem(msg);
    if (c) return refuse('CONSENT_MISSING', c);
    this.seen.add(nk); this.log.push(msg); this.msgById.set(msg.id, msg);
    this.emit({ kind: 'msg', msg });
    this.#deliver(msg);
    return { ok: true, id: msg.id };
  }

  #consentProblem(msg) {
    const kind = TYPES[msg.type].consent;
    if (!kind) return null;
    const b = msg.body;
    const oc = this.msgById.get(b.consent_ref);
    const uid = msg.from.slice(3);
    if (!oc || oc.type !== 'owner_confirm') return `consent_ref ${b.consent_ref} is not an owner_confirm on this bus`;
    if (oc.from !== `owner:${uid}`) return 'consent was signed by a different owner';
    if (oc.thread !== msg.thread) return 'consent belongs to another errand';
    if (oc.body.kind !== kind) return `needs a "${kind}" consent, got "${oc.body.kind}"`;
    if (oc.body.decision !== 'yes') return 'the owner said no';
    if (b.terms_hash && oc.body.terms_hash !== b.terms_hash) return 'terms differ from what the owner agreed (terms_hash mismatch)';
    if (b.terms && termsHash(b.terms) !== b.terms_hash) return 'terms_hash does not match terms';
    if ((msg.type === 'task_card' || msg.type === 'accept') && b.terms?.requester && b.terms.requester !== msg.from) return 'requester in terms must be the sender';
    if (msg.type === 'task_card' && b.task.requester !== msg.from) return 'requester in task must be the sender';
    if (msg.type === 'task_card' && termsHash(b.task) !== b.terms_hash) return 'terms_hash does not match task';
    if ((msg.type === 'offer' || msg.type === 'counter') && b.terms.runner !== msg.from) return 'runner in terms must be the sender';
    return null;
  }

  #busMsg(type, to, thread, body) { return sign(envelope({ type, from: 'bus', to, thread, body }), this.busKeys.privateKey); }

  #deliver(msg) {
    const [kind, uid] = msg.to.split(':');
    const ext = this.external.get(uid);
    if (ext) { for (const fn of ext.streams) { try { fn(msg); } catch { ext.streams.delete(fn); } } ext.queue.push(msg); if (ext.queue.length > 200) ext.queue.shift(); return; }
    const target = kind === 'tt' ? this.agents.get(uid) : this.phones.get(uid);
    target?.enqueue(msg);
  }

  async send({ from, type, to, thread, body, replyTo }) {
    const k = this.keys.get(from);
    const m = sign(envelope({ type, from, to, thread, body, reply_to: replyTo }), k.privateKey);
    const r = await this.transport(m);
    if (!r?.ok) { const e = new Error(`bus refused ${type}: ${r?.code} ${r?.detail}`); e.code = r?.code; throw e; }
    return m;
  }

  registerExternal({ id, zh, en, building, persona = 'yuanqi', rules, agent_public_key, owner_public_key }) {
    if (!/^[a-z0-9_-]{2,30}$/.test(String(id || '')) || this.byId[id]) throw Object.assign(new Error('id must be 2–30 chars [a-z0-9_-] and not taken'), { status: 400 });
    if (!PLACES[building] || PLACES[building].kind !== 'dorm') throw Object.assign(new Error('building must be a dorm id like d3'), { status: 400 });
    for (const pk of [agent_public_key, owner_public_key]) { try { if (!/^[A-Za-z0-9_-]{64}\.[A-Za-z0-9_-]{64}$/.test(pk)) throw 0; crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-384', x: pk.split('.')[0], y: pk.split('.')[1] }, format: 'jwk' }); } catch { throw Object.assign(new Error('public keys must be P-384 JWK "x.y" (base64url)'), { status: 400 }); } }
    if (this.external.size >= MAX_EXTERNAL_AGENTS) throw Object.assign(new Error(`at most ${MAX_EXTERNAL_AGENTS} external agents per world`), { status: 429 });
    const r = rules || {};
    const c = { id, zh: String(zh || id).slice(0, 12), en: String(en || id).slice(0, 24), tag: { zh: '外部接入', en: 'External agent' }, persona, building, online: true, willing: 1, external: true,
      trait: { zh: '按协议文档接入的外部豚豚', en: 'External Tuntun that joined from the protocol doc' },
      rules: { minFee: Number(r.minFee) || 1, maxWalk: Number(r.maxWalk) || 15, perDay: Number(r.perDay) || 5, doneToday: 0, cats: Array.isArray(r.cats) ? r.cats : ['food', 'drink', 'parcel', 'shop'], free: Array.isArray(r.free) ? r.free : [['00:00', '23:59']], counter: false } };
    this.classmates.push(c); this.byId[id] = c;
    this.#spawn(c, { agentKey: agent_public_key, ownerKey: owner_public_key });
    const token = crypto.randomBytes(16).toString('hex');
    this.external.set(id, { token, streams: new Set(), queue: [] });
    this.escrow.st.users[id] = { id, zh: c.zh, en: c.en, tag: c.tag, arbiter: false }; this.escrow.st.accounts[`wallet:${id}`] = 0;
    this.#escrowAct({ type: 'grant', actor: 'admin', to: id, amount: String(GRANT_PTS) });
    this.emit({ kind: 'roster' });
    return { token, card: this.agentCard(id) };
  }

  agentCard(id) {
    const c = this.byId[id]; if (!c) return null;
    return {
      name: `${c.zh}的豚豚 / ${c.en}'s Tuntun`, address: `tt:${id}`, owner: `owner:${id}`, protocol: 'tuntun-a2a/1.0',
      description: { zh: `${c.zh}的跑腿助手（${PLACES[c.building].zh}）`, en: `${c.en}'s errand agent (${PLACES[c.building].en})` },
      url: `/a2a/v1/worlds/${this.id}/messages`, inbox: `/a2a/v1/worlds/${this.id}/agents/${id}/inbox`,
      skills: [{ id: 'errand.request', name: '发互助单 / post errands' }, { id: 'errand.run', name: '帮人跑腿 / run errands' }],
      public_keys: { agent: this.registry.get(`tt:${id}`)?.publicKey, owner: this.registry.get(`owner:${id}`)?.publicKey, alg: 'ES384 (ECDSA P-384, IEEE P1363 r||s)' },
      persona: c.persona, building: c.building, external: !!c.external,
    };
  }

  consentValid({ consentId, uid, kind, thread, hash }) {
    const oc = this.msgById.get(consentId);
    return !!(oc && oc.type === 'owner_confirm' && oc.from === `owner:${uid}` && oc.thread === thread && oc.body.kind === kind && oc.body.decision === 'yes' && (!hash || oc.body.terms_hash === hash));
  }
  #escrowAct(cmd) {
    const dt = this.clock - this.escrow.now; if (dt > 0) this.escrow.advance(dt);
    return this.escrow.act(cmd);
  }
  spend(op, { uid, thread, consent, kind, hash, cmd, amount }) {
    const ok = this.consentValid({ consentId: consent, uid, kind, thread, hash });
    this.spends.push({ op, uid, thread, consent, kind, ok, amount, at: this.clock });
    if (!ok) throw Object.assign(new Error(`escrow ${op} refused: no valid "${kind}" consent from owner:${uid}`), { code: 'CONSENT_MISSING' });
    const r = this.#escrowAct(cmd);
    this.emit({ kind: 'ledger' });
    return r;
  }
  refund(uid, ref) { const r = this.#escrowAct({ type: 'cancel', actor: uid, orderId: ref }); this.spends.push({ op: 'refund', uid, ref, ok: true, at: this.clock }); this.emit({ kind: 'ledger' }); return r; }
  wallet(uid) { return this.escrow.wallet ? this.escrow.wallet(uid) : null; }
  reconcile() { return reconcile(this.escrow.st); }

  order(thread) { return this.orders.get(thread); }
  touch(thread, patch = {}, ev) {
    const o = this.orders.get(thread); if (!o) return;
    if (patch.contacted) { const prev = Object.fromEntries(o.contacted.map((x) => [x.uid, x])); patch = { ...patch, contacted: patch.contacted.map((x) => ({ ...prev[x.uid], ...x })) }; }
    Object.assign(o, patch);
    if (ev) o.timeline.push({ at: ev.at ?? o.clock, ...ev });
    this.emit({ kind: 'order', order: o });
  }

  ownerSay(uid, text, thread) { return this.phones.get(uid)?.say(text, thread); }
  viewContact(thread, uid, patch) { const o = this.orders.get(thread); const x = o?.contacted.find((y) => y.uid === uid); if (x) { Object.assign(x, patch); this.emit({ kind: 'order', order: o }); } }
  ownerAnswer(uid, promptId, optionId, extra) { return this.phones.get(uid)?.answer(promptId, optionId, extra); }
  setHumans(uids) { this.humans = new Set([ME, ...uids.filter((u) => this.byId[u])]); this.emit({ kind: 'humans', humans: [...this.humans] }); }

  publicState() {
    return {
      id: this.id, clock: this.clock, now: hhmm(this.nowMin), humans: [...this.humans],
      classmates: this.classmates.map((c) => ({ ...c, address: `tt:${c.id}`, wallet: this.escrow.wallet(c.id) })),
      log: this.log.slice(-600), refused: this.refused.slice(-50), orders: [...this.orders.values()],
      ledger: { entries: this.escrow.st.entries.length, recon: this.reconcile().ok }, stats: this.stats,
    };
  }
}

class Phone {
  constructor(w, c) { this.w = w; this.c = c; this.addr = `owner:${c.id}`; this.prompts = new Map(); this.q = Promise.resolve(); }
  enqueue(msg) { this.q = this.q.then(() => this.receive(msg)).catch((e) => this.w.emit({ kind: 'fault', where: this.addr, error: e.message })); }
  receive(msg) {
    if (msg.type !== 'confirm_request') return;
    this.prompts.set(msg.body.prompt_id, { msg, answered: false });
    if (!this.w.humans.has(this.c.id)) this.#auto(msg);
  }
  say(text, thread) {
    const ok = typeof thread === 'string' && /^o_[A-Za-z0-9]{4,37}$/.test(thread);
    return this.w.send({ from: this.addr, type: 'owner_message', to: `tt:${this.c.id}`, thread: ok ? thread : this.w.agents.get(this.c.id).activeThread || `o_${newId('x').slice(2, 18)}`, body: { text: String(text).slice(0, 300) } });
  }
  async answer(promptId, optionId, extra = {}) {
    const p = this.prompts.get(promptId);
    if (!p) throw Object.assign(new Error('unknown prompt'), { status: 404 });
    if (p.answered) throw Object.assign(new Error('already answered'), { status: 409 });
    const b = p.msg.body; const opt = b.options.find((o) => o.id === optionId);
    if (!opt) throw Object.assign(new Error('unknown option'), { status: 400 });
    p.answered = true;
    this.w.advance(OWNER_TAP_MIN, p.msg.thread);
    const yes = !['no', 'wait', 'cancel', 'not_yet'].includes(optionId);
    const body = { prompt_id: promptId, kind: b.kind, decision: yes ? 'yes' : 'no', choice: optionId };
    if (yes && (opt.terms_hash || b.terms_hash)) body.terms_hash = opt.terms_hash || b.terms_hash;
    if (b.kind === 'rate') body.stars = Math.max(1, Math.min(5, Number(extra.stars) || Number(optionId.replace(/\D/g, '')) || 5));
    return this.w.send({ from: this.addr, type: 'owner_confirm', to: `tt:${this.c.id}`, thread: p.msg.thread, body, replyTo: p.msg.id });
  }
  async #auto(msg) {
    const b = msg.body, w = this.w, c = this.c;
    const r = hash32(`${w.seed}|${msg.thread}|${c.id}|${b.kind}`);
    const adv = w.adversary?.[msg.thread] || {};
    let opt;
    if (b.kind === 'post') opt = adv.declinePost ? 'no' : b.options[0].id;
    else if (b.kind === 'take') opt = adv.nobody || r > c.willing ? 'no' : b.options[0].id;
    else if (b.kind === 'deal') {
      const o = w.order(msg.thread);
      if (o && o.contacted.some((x) => x.status === 'sent' || x.status === 'asking')) return;
      opt = b.options[0].id;
    } else if (b.kind === 'release') opt = b.options[0].id;
    else if (b.kind === 'rate') opt = r < 0.8 ? 's5' : 's4';
    await w.wait(DEMO_DELAY_MS.ownerMin + Math.round(r * DEMO_DELAY_MS.ownerSpread));
    const p = this.prompts.get(b.prompt_id);
    if (!p || p.answered || p.superseded) return;
    try { await this.answer(b.prompt_id, opt); } catch (e) { w.emit({ kind: 'fault', where: this.addr, error: e.message }); }
  }
}

class Tuntun {
  constructor(w, c) {
    this.w = w; this.c = c; this.addr = `tt:${c.id}`; this.owner = `owner:${c.id}`;
    this.threads = new Map();
    this.activeThread = null;
    this.q = Promise.resolve();
  }
  enqueue(msg) { this.q = this.q.then(() => this.handle(msg)).catch((e) => this.w.emit({ kind: 'fault', where: this.addr, error: e.message, stack: String(e.stack).split('\n').slice(0, 3).join(' | ') })); }
  send(type, to, thread, body) { return this.w.send({ from: this.addr, type, to, thread, body }); }
  name(uid, lang = 'zh') { const c = this.w.byId[uid.replace(/^tt:/, '')]; return c ? c[lang] : uid; }
  say(thread, event, f, stage) {
    const body = { say: line(this.c.persona, event, f, `${thread}|${this.c.id}`) };
    if (stage) body.stage = stage;
    return this.send('chat', this.owner, thread, body);
  }
  ask(thread, { kind, event, facts, options, terms }) {
    const f = facts;
    const body = { prompt_id: `p_${newId('p').slice(2, 30)}`, kind, say: line(this.c.persona, event, f, `${thread}|${this.c.id}|${kind}`), options };
    if (terms) { body.terms = terms; body.terms_hash = termsHash(terms); }
    const ph = this.w.phones.get(this.c.id);
    for (const p of ph?.prompts.values() || []) if (p.msg.thread === thread && p.msg.body.kind === kind && !p.answered) p.superseded = true;
    return this.send('confirm_request', this.owner, thread, body);
  }
  facts(t, extra = {}) {
    return {
      what: t.what, whatEn: t.what, pickup: placeName(t.pickup), pickupEn: placeName(t.pickup, 'en'), dropoff: placeName(t.dropoff), dropoffEn: `${placeName(t.dropoff, 'en')}`,
      spot: t.spot, fee: t.fee, deadline: hhmm(minOfDay(fromIso(t.deliver_by))), meet: t.meet_time ? hhmm(minOfDay(fromIso(t.meet_time))) : '', ...extra,
    };
  }

  async handle(msg) {
    const b = msg.body;
    switch (msg.type) {
      case 'owner_message': return this.onOwnerMessage(msg);
      case 'owner_confirm': return this.onOwnerConfirm(msg);
      case 'task_card': return this.onTaskCard(msg);
      case 'offer': case 'counter': return this.onOffer(msg);
      case 'reject': return this.onReject(msg);
      case 'ack': return this.onAck(msg);
      case 'accept': return this.onAccept(msg);
      case 'confirm': return this.onConfirm(msg);
      case 'status': return this.onStatus(msg);
      case 'deliver': return this.onDeliver(msg);
      case 'receipt': return this.onReceipt(msg);
      case 'rate': return this.onRate(msg);
      case 'cancel': return this.onCancel(msg);
      default: return b;
    }
  }

  async onOwnerMessage(msg) {
    const text = msg.body.text;
    const run = [...this.threads.values()].find((t) => t.role === 'run' && t.stage && !['delivered', 'paid', 'rated', 'cancelled', 'closed'].includes(t.stage) && t.locked);
    if (run && /出发|取到|拿到了|在路上|到楼下|送到|heading|picked|on the way|arrived|delivered/i.test(text)) return this.runnerProgress(run, text);
    const active = this.activeThread && this.threads.get(this.activeThread);
    const it = intentOf(text);
    if (active && !['rated', 'cancelled', 'closed'].includes(active.stage)) {
      if (it.kind === 'cancel') return this.ownerCancel(active);
      if (it.kind === 'status') return this.statusReport(active);
      if (it.kind === 'fee') return this.say(active.id, 'no_fee_change', {});
      if (it.kind === 'request') return this.say(active.id, 'busy_one', {});
    }
    if (['cancel', 'status', 'fee'].includes(it.kind)) return this.say(msg.thread, 'hello', {});
    let p = parseRequest(text, { nowMin: this.w.nowMin, building: this.c.building });
    const weak = it.kind !== 'request' || p.src.what === 'default' || (p.src.pickup === 'default' && p.src.dropoff === 'default');
    if (this.w.llm && weak) {
      try { p = (await this.w.llm(text, { nowMin: this.w.nowMin, building: this.c.building, parsed: p })) || p; } catch (error) { p = { ...p, llm: { used: true, failed: error.message } }; }
    }
    if ((it.kind !== 'request' && !(p.llm?.isRequest && p.llm?.canonical)) || p.llm?.isRequest === false) return this.say(msg.thread, 'hello', {});
    const thread = msg.thread;
    const t = p.task;
    const terms = { requester: this.addr, what: t.what, category: t.category, pickup: t.pickup, dropoff: t.dropoff, spot: t.spot, fee: Math.min(CAP_PTS, t.fee), deliver_by: iso(this.w.clock + (t.deadlineMin - this.w.nowMin) * 60e3) };
    const st = { id: thread, role: 'req', stage: 'draft', terms, parsed: p, offers: [], contacted: [], t0: Date.now(), clock0: this.w.clock };
    this.threads.set(thread, st); this.activeThread = thread;
    this.w.orders.set(thread, { id: thread, clock: this.w.clock, requester: this.c.id, text, terms, parsed: { src: p.src, notes: p.notes, llm: p.llm || null, suggest: p.suggest, askedFee: p.askedFee, overCap: p.overCap, deadlineHow: p.deadlineHow }, stage: 'draft', contacted: [], offers: [], deal: null, escrow: [], timeline: [], ratings: {}, t0: Date.now() });
    this.w.touch(thread, {}, { stage: 'draft', zh: '豚豚把一句话拆成了任务卡', en: 'Tuntun turned the sentence into a task card' });
    await this.w.wait(DEMO_DELAY_MS.think);
    if (p.overCap) await this.say(thread, 'over_cap', { asked: t.fee, cap: CAP_PTS });
    const avail = this.w.escrow.balance(`wallet:${this.c.id}`) / 100;
    if (avail < terms.fee) { st.stage = 'cancelled'; this.w.touch(thread, { stage: 'cancelled' }, { stage: 'cancelled', zh: '积分不够，没发出', en: 'Not enough points; not posted' }); return this.say(thread, 'no_money', { avail, fee: terms.fee }); }
    return this.ask(thread, { kind: 'post', event: 'card_ready', facts: this.facts(terms), options: [
      { id: 'post', label: { zh: `发出（冻结 ${terms.fee} 积分）`, en: `Post it (freeze ${terms.fee} pts)` } },
      { id: 'no', label: { zh: '先不发', en: 'Not now' } },
    ], terms: terms });
  }

  async onOwnerConfirm(msg) {
    const b = msg.body; const st = this.threads.get(msg.thread);
    if (!st) return;
    if (b.kind === 'post') return this.onPostDecision(st, msg);
    if (b.kind === 'take') return this.onTakeDecision(st, msg);
    if (b.kind === 'deal') return this.onDealDecision(st, msg);
    if (b.kind === 'release') return this.onReleaseDecision(st, msg);
    if (b.kind === 'rate') return this.onRateDecision(st, msg);
  }

  async onPostDecision(st, msg) {
    if (st.stage !== 'draft') return;
    if (msg.body.decision !== 'yes') {
      st.stage = 'cancelled'; this.w.stats.declined++;
      this.w.touch(st.id, { stage: 'cancelled', outcome: 'owner_declined_post' }, { stage: 'cancelled', zh: '主人没同意发出，一个积分都没动', en: 'Owner said no; no points moved' });
      return this.say(st.id, 'not_posted', {}, 'cancelled');
    }
    const t = st.terms; const hash = termsHash(t);
    const acceptMins = ESCROW_BACKSTOP_MIN;
    let r;
    try { r = this.w.spend('freeze', { uid: this.c.id, thread: st.id, consent: msg.id, kind: 'post', hash, amount: t.fee, cmd: { type: 'create', actor: this.c.id, title: t.what, amount: String(t.fee), acceptMins } }); } catch (e) {
      st.stage = 'cancelled';
      this.w.touch(st.id, { stage: 'cancelled', outcome: 'escrow_refused' }, { stage: 'cancelled', zh: `担保账户拒绝冻结：${e instanceof EscrowError ? e.zh : e.message}`, en: `Escrow refused: ${e.en || e.message}` });
      return this.send('chat', this.owner, st.id, { say: { zh: `冻结失败：${e.zh || e.message}`, en: `Could not freeze: ${e.en || e.message}` }, stage: 'cancelled' });
    }
    st.escrowRef = r.orderId; st.frozen = t.fee; st.postConsent = msg.id; st.stage = 'matching';
    if (this.w.feature && this.w.humans.has(this.c.id)) this.w.setHumans([]);
    this.w.stats.posted++;
    const o = this.w.order(st.id); o.escrow.push({ ref: r.orderId, pts: t.fee, op: 'freeze' });
    const nowMin = this.w.tmin(st.id);
    const task = { pickup: t.pickup, dropoff: t.dropoff };
    const ids = this.w.onlyContacts ? this.w.onlyContacts.filter((id) => id !== this.c.id) : nearby(this.w.classmates, task, this.c.id);
    st.contacted = ids.map((id) => ({ uid: id, status: 'sent' }));
    this.w.touch(st.id, { stage: 'matching', contacted: st.contacted, postedAt: this.w.tnow(st.id) }, { stage: 'posted', zh: `冻结 ${t.fee} 积分（${r.orderId}），发给附近 ${ids.length} 位同学的豚豚`, en: `Froze ${t.fee} pts (${r.orderId}); sent to ${ids.length} nearby Tuntuns` });
    await this.say(st.id, 'posted', { n: ids.length }, 'posted');
    const reply_by = iso(this.w.tnow(st.id) + Math.max(5, (minOfDay(fromIso(t.deliver_by)) - nowMin) - 10) * 60e3);
    for (const id of ids) {
      const m = await this.send('task_card', `tt:${id}`, st.id, { task: t, terms_hash: hash, escrow: { ref: r.orderId, frozen_pts: t.fee }, consent_ref: msg.id, reply_by });
      st.cardId ||= m.id;
    }
    if (!ids.length) return this.noTaker(st);
  }

  contact(st, uid) { return st.contacted.find((x) => x.uid === uid); }
  pending(st) { return st.contacted.filter((x) => x.status === 'sent' || x.status === 'asking').length; }

  async onAck(msg) {
    const st = this.threads.get(msg.thread); const ct = st && this.contact(st, msg.from.slice(3));
    if (!ct || ct.status !== 'sent') return;
    ct.status = 'asking';
    this.w.touch(st.id, { contacted: st.contacted });
    return this.afterReply(st);
  }

  async onOffer(msg) {
    const st = this.threads.get(msg.thread);
    const uid = msg.from.slice(3);
    if (!st || st.role !== 'req' || st.stage !== 'matching') { if (st && st.role === 'req') await this.send('reject', msg.from, msg.thread, { ref: msg.id, reason: 'FILLED' }); return; }
    const t = msg.body.terms, mine = st.terms;
    const same = ['requester', 'what', 'category', 'pickup', 'dropoff', 'deliver_by'].every((k) => t[k] === mine[k]);
    const meetMs = fromIso(t.meet_time);
    const ok = same && t.fee >= mine.fee && t.fee <= Math.min(CAP_PTS, mine.fee + 3) && meetMs <= fromIso(mine.deliver_by);
    const ct = this.contact(st, uid);
    if (!ok) { if (ct) ct.status = 'declined'; await this.send('reject', msg.from, msg.thread, { ref: msg.id, reason: 'TERMS_CHANGED' }); return this.afterReply(st); }
    if (ct) ct.status = msg.type === 'counter' ? 'countered' : 'offered';
    const c = this.w.byId[uid];
    st.offers.push({ id: msg.id, from: msg.from, uid, type: msg.type, terms: t, terms_hash: msg.body.terms_hash, meetMin: minOfDay(meetMs), rating: c?.rating ?? 4.8, consent: msg.body.consent_ref });
    this.w.touch(st.id, { contacted: st.contacted, offers: st.offers.map((x) => ({ uid: x.uid, type: x.type, fee: x.terms.fee, meet: hhmm(x.meetMin) })) }, { stage: 'matching', zh: `${c.zh}的豚豚${msg.type === 'counter' ? `还价 ${t.fee} 积分` : '愿意接'}，${hhmm(minOfDay(meetMs))} 送到`, en: `${c.en}'s Tuntun ${msg.type === 'counter' ? `countered at ${t.fee} pts` : 'offered'}, ${hhmm(minOfDay(meetMs))}` });
    await this.say(st.id, 'offer_in', { ...this.facts(t), name: c.zh, nameEn: c.en }, 'matching');
    return this.afterReply(st, true);
  }

  async onReject(msg) {
    const st = this.threads.get(msg.thread);
    if (!st) return;
    if (st.role === 'run') return this.runnerClosed(st, msg.body.reason);
    const ct = this.contact(st, msg.from.slice(3));
    if (ct && (ct.status === 'sent' || ct.status === 'asking')) { ct.status = msg.body.reason === 'OWNER_DECLINED' ? 'declined' : 'filtered'; ct.reason = msg.body.reason; ct.why = msg.body.why; }
    this.w.touch(st.id, { contacted: st.contacted });
    return this.afterReply(st);
  }

  async afterReply(st, changed = false) {
    if (st.stage !== 'matching') return;
    const pend = this.pending(st);
    const filtered = st.contacted.filter((x) => x.status === 'filtered');
    if (!st.screenedSaid && st.contacted.every((x) => x.status !== 'sent')) {
      st.screenedSaid = true;
      const asking = st.contacted.filter((x) => x.status !== 'filtered' && x.status !== 'sent').length;
      const rs = [...new Set(filtered.map((x) => x.reason))];
      if (filtered.length) await this.say(st.id, 'screened', { filtered: filtered.length, asking, reasons: rs.map((r) => REASONS[r]?.zh || r).join('、'), reasonsEn: rs.map((r) => REASONS[r]?.en || r).join(', ') }, 'matching');
    }
    if (st.offers.length && (changed || pend === 0)) return this.askDeal(st, pend);
    if (!st.offers.length && pend === 0) return this.noTaker(st);
  }

  async askDeal(st, pend) {
    const ranked = rankOffers(st.offers).slice(0, 3);
    const best = ranked[0]; const c = this.w.byId[best.uid];
    const why = ranked.length > 1 ? (ranked[1].terms.fee > best.terms.fee ? { zh: '价格最低', en: 'lowest fee' } : ranked[1].meetMin > best.meetMin ? { zh: '同价里最早到', en: 'earliest at the same fee' } : { zh: '信用分最高', en: 'best rating' }) : { zh: '', en: '' };
    const opts = ranked.map((o) => { const cc = this.w.byId[o.uid]; return { id: o.id, terms_hash: o.terms_hash, label: { zh: `选${cc.zh}：${o.terms.fee} 积分，${hhmm(o.meetMin)} 到`, en: `${cc.en}: ${o.terms.fee} pts, ${hhmm(o.meetMin)}` } }; });
    if (pend > 0) opts.push({ id: 'wait', label: { zh: `再等等（还有 ${pend} 位在问主人）`, en: `Wait (${pend} still deciding)` } });
    opts.push({ id: 'cancel', label: { zh: '不找了，退回积分', en: 'Stop and refund' } });
    st.dealOpts = Object.fromEntries(ranked.map((o) => [o.id, o]));
    const f = { ...this.facts(best.terms), name: c.zh, nameEn: c.en, count: ranked.length, why: why.zh, whyEn: why.en, ta: c.zh };
    const m = await this.ask(st.id, { kind: 'deal', event: 'deal_prompt', facts: f, options: opts, terms: best.terms });
    st.lastDealPrompt = m.body.prompt_id;
    return m;
  }

  async onDealDecision(st, msg) {
    if (st.stage !== 'matching') return;
    const b = msg.body;
    if (b.decision !== 'yes') {
      if (b.choice === 'cancel') return this.ownerCancel(st);
      await this.say(st.id, 'waiting', {});
      if (this.pending(st) === 0) return this.askDeal(st, 0);
      return;
    }
    const o = st.dealOpts?.[b.choice];
    if (!o || o.terms_hash !== b.terms_hash) return this.say(st.id, 'waiting', {});
    st.stage = 'accepting'; st.deal = o; st.dealConsent = msg.id;
    if (o.terms.fee !== st.frozen) {
      this.w.refund(this.c.id, st.escrowRef);
      const r = this.w.spend('reprice', { uid: this.c.id, thread: st.id, consent: msg.id, kind: 'deal', hash: o.terms_hash, amount: o.terms.fee, cmd: { type: 'create', actor: this.c.id, title: st.terms.what, amount: String(o.terms.fee), acceptMins: ESCROW_BACKSTOP_MIN } });
      this.w.order(st.id).escrow.push({ ref: st.escrowRef, pts: st.frozen, op: 'refund' }, { ref: r.orderId, pts: o.terms.fee, op: 'freeze' });
      this.w.touch(st.id, {}, { stage: 'matching', zh: `按新价改冻结：退回 ${st.frozen}，重新冻结 ${o.terms.fee} 积分（${r.orderId}）`, en: `Re-froze at the new fee: refunded ${st.frozen}, froze ${o.terms.fee} pts (${r.orderId})` });
      st.escrowRef = r.orderId; st.frozen = o.terms.fee;
    }
    await this.send('accept', o.from, st.id, { ref: o.id, terms: o.terms, terms_hash: o.terms_hash, consent_ref: msg.id, escrow: { ref: st.escrowRef, frozen_pts: st.frozen } });
    for (const ct of st.contacted) {
      if (ct.uid === o.uid) { ct.status = 'chosen'; continue; }
      if (['offered', 'countered', 'sent', 'asking'].includes(ct.status)) { ct.status = 'not_chosen'; await this.send('reject', `tt:${ct.uid}`, st.id, { ref: st.cardId, reason: 'FILLED' }); }
    }
    this.w.touch(st.id, { contacted: st.contacted, deal: { runner: o.uid, fee: o.terms.fee, meet: hhmm(o.meetMin), spot: o.terms.spot, terms_hash: o.terms_hash } }, { stage: 'matching', zh: `主人选了${this.name(o.uid)}，等对方豚豚核对条件`, en: `Owner chose ${this.name(o.uid, 'en')}; waiting for their Tuntun to confirm` });
  }

  async onConfirm(msg) {
    const st = this.threads.get(msg.thread);
    if (!st || st.stage !== 'accepting' || msg.from !== st.deal.from) return;
    if (msg.body.terms_hash !== st.deal.terms_hash) return;
    this.w.spend('lock', { uid: st.deal.uid, thread: st.id, consent: msg.body.consent_ref, kind: 'take', hash: st.deal.terms_hash, amount: st.frozen, cmd: { type: 'accept', actor: st.deal.uid, orderId: st.escrowRef } });
    st.stage = 'deal';
    const c = this.w.byId[st.deal.uid];
    this.w.touch(st.id, { stage: 'deal' }, { stage: 'deal', zh: `成交：${c.zh}，${st.deal.terms.fee} 积分，${hhmm(st.deal.meetMin)} 在${placeName(st.terms.dropoff)}${st.terms.spot}`, en: `Deal: ${c.en}, ${st.deal.terms.fee} pts, ${hhmm(st.deal.meetMin)} at ${placeName(st.terms.dropoff, 'en')}` });
    return this.say(st.id, 'locked', { ...this.facts(st.deal.terms), name: c.zh, nameEn: c.en }, 'deal');
  }

  async onStatus(msg) {
    const st = this.threads.get(msg.thread);
    if (!st || st.role !== 'req' || msg.from !== st.deal?.from) return;
    st.stage = msg.body.stage;
    const c = this.w.byId[st.deal.uid]; const S = STAGE_NAME[msg.body.stage];
    this.w.touch(st.id, { stage: msg.body.stage }, { at: fromIso(msg.body.at), stage: msg.body.stage, zh: `${c.zh}${S.zh}`, en: `${c.en}: ${S.en}` });
    return this.say(st.id, 'progress', { name: c.zh, nameEn: c.en, stage: S.zh, stageEn: S.en.toLowerCase(), at: hhmm(minOfDay(fromIso(msg.body.at))) }, msg.body.stage);
  }

  async onDeliver(msg) {
    const st = this.threads.get(msg.thread);
    if (!st || st.role !== 'req' || msg.from !== st.deal?.from) return;
    st.stage = 'delivered'; st.deliverId = msg.id;
    const c = this.w.byId[st.deal.uid];
    this.w.touch(st.id, { stage: 'delivered' }, { at: fromIso(msg.body.at), stage: 'delivered', zh: `${c.zh}送到了${msg.body.spot}`, en: `${c.en} delivered to ${msg.body.spot}` });
    return this.ask(st.id, { kind: 'release', event: 'release_prompt', facts: { ...this.facts(st.deal.terms), name: c.zh, nameEn: c.en, ta: c.zh }, options: [
      { id: 'got_it', label: { zh: `收到了，付 ${st.deal.terms.fee} 积分`, en: `Got it, pay ${st.deal.terms.fee} pts` } },
      { id: 'not_yet', label: { zh: '还没收到', en: 'Not yet' } },
    ], terms: st.deal.terms });
  }

  async onReleaseDecision(st, msg) {
    if (st.stage !== 'delivered') return;
    if (msg.body.decision !== 'yes') {
      await this.say(st.id, 'not_yet', {});
      const c = this.w.byId[st.deal.uid];
      return this.ask(st.id, { kind: 'release', event: 'release_prompt', facts: { ...this.facts(st.deal.terms), name: c.zh, nameEn: c.en, ta: c.zh }, options: [
        { id: 'got_it', label: { zh: `收到了，付 ${st.deal.terms.fee} 积分`, en: `Got it, pay ${st.deal.terms.fee} pts` } }, { id: 'not_yet', label: { zh: '还没收到', en: 'Not yet' } }], terms: st.deal.terms });
    }
    this.w.spend('release', { uid: this.c.id, thread: st.id, consent: msg.id, kind: 'release', hash: st.deal.terms_hash, amount: st.frozen, cmd: { type: 'confirm', actor: this.c.id, orderId: st.escrowRef } });
    st.stage = 'paid';
    const c = this.w.byId[st.deal.uid];
    await this.send('receipt', st.deal.from, st.id, { ref: st.deliverId, paid_pts: st.frozen, escrow_ref: st.escrowRef, terms_hash: st.deal.terms_hash, consent_ref: msg.id });
    this.w.order(st.id).escrow.push({ ref: st.escrowRef, pts: st.frozen, op: 'release' });
    this.w.touch(st.id, { stage: 'paid' }, { stage: 'paid', zh: `主人确认收到，${st.frozen} 积分付给${c.zh}`, en: `Owner confirmed; ${st.frozen} pts paid to ${c.en}` });
    await this.say(st.id, 'paid', { fee: st.frozen, name: c.zh, nameEn: c.en }, 'paid');
    return this.askRate(st, st.deal.uid);
  }

  askRate(st, otherUid) {
    const c = this.w.byId[otherUid];
    return this.ask(st.id, { kind: 'rate', event: 'rate_prompt', facts: { name: c.zh, nameEn: c.en }, options: [5, 4, 3, 2, 1].map((s) => ({ id: `s${s}`, label: { zh: `${s} 星`, en: `${s} stars` } })) });
  }

  async onRateDecision(st, msg) {
    if (st.rated) return;
    st.rated = msg.body.stars;
    const other = st.role === 'req' ? st.deal.from : st.requester;
    const tags = msg.body.stars >= 4 ? ['on_time', 'friendly'] : msg.body.stars <= 2 ? ['late'] : ['clear'];
    const c = this.w.byId[other.slice(3)];
    const rateMsg = { stars: msg.body.stars, tags, consent_ref: msg.id };
    const both = this.#recordRating(st.id, { uid: this.c.id, stars: msg.body.stars, zh: `${this.c.zh}给${c.zh} ${msg.body.stars} 星`, en: `${this.c.en} gave ${c.en} ${msg.body.stars} stars` });
    await this.send('rate', other, st.id, rateMsg);
    await this.say(st.id, 'rated', { name: c.zh, nameEn: c.en, stars: msg.body.stars, both }, both ? 'rated' : undefined);
  }
  #recordRating(thread, { uid, stars, zh, en }) {
    const o = this.w.order(thread); if (!o || o.ratings[uid]) return o && Object.keys(o.ratings).length >= 2;
    o.ratings[uid] = stars;
    const both = !!(o.deal && o.ratings[o.requester] && o.ratings[o.deal.runner]);
    if (both && o.outcome !== 'done') { this.w.stats.done++; o.t1 = Date.now(); o.clock1 = o.clock; o.outcome = 'done'; }
    this.w.touch(thread, both ? { stage: 'rated', ratings: o.ratings } : { ratings: o.ratings }, { stage: both ? 'rated' : o.stage, zh, en });
    if (both) this.#closeBoth({ id: thread });
    return both;
  }
  #closeBoth(st) {
    const o = this.w.order(st.id);
    const req = this.w.agents.get(o.requester), run = this.w.agents.get(o.deal.runner);
    for (const a of [req, run]) { const t = a?.threads.get(st.id); if (t) t.stage = 'rated'; }
    if (req && req.activeThread === st.id) req.activeThread = null;
  }

  async onRate(msg) {
    const st = this.threads.get(msg.thread); if (!st) return;
    const c = this.w.byId[msg.from.slice(3)];
    if (c.external) this.#recordRating(st.id, { uid: c.id, stars: msg.body.stars, zh: `${c.zh}给${this.c.zh} ${msg.body.stars} 星`, en: `${c.en} gave ${this.c.en} ${msg.body.stars} stars` });
    const o = this.w.order(st.id);
    const both = !!(o?.deal && o.ratings[o.requester] && o.ratings[o.deal.runner]);
    await this.say(st.id, 'got_rated', { name: c.zh, nameEn: c.en, stars: msg.body.stars, both }, both ? 'rated' : undefined);
  }

  async noTaker(st) {
    if (st.stage !== 'matching') return;
    st.stage = 'cancelled';
    this.w.refund(this.c.id, st.escrowRef); this.w.stats.refunded++;
    const rs = [...new Set(st.contacted.map((x) => x.reason || (x.status === 'declined' ? 'OWNER_DECLINED' : null)).filter(Boolean))];
    this.w.order(st.id).escrow.push({ ref: st.escrowRef, pts: st.frozen, op: 'refund' });
    this.w.touch(st.id, { stage: 'cancelled', outcome: 'no_taker', t1: Date.now() }, { stage: 'cancelled', zh: `没人接，${st.frozen} 积分全部退回`, en: `No taker; all ${st.frozen} pts refunded` });
    for (const ct of st.contacted) await this.send('cancel', `tt:${ct.uid}`, st.id, { reason: 'NO_TAKER', refund_pts: st.frozen, escrow_ref: st.escrowRef });
    this.activeThread = null;
    return this.say(st.id, 'no_taker', { fee: st.frozen, reasons: rs.map((r) => REASONS[r]?.zh || r).join('、') || '附近没人在线', reasonsEn: rs.map((r) => REASONS[r]?.en || r).join(', ') || 'nobody online nearby' }, 'cancelled');
  }

  async ownerCancel(st) {
    if (!['matching', 'draft'].includes(st.stage)) return this.say(st.id, 'cannot_cancel', {});
    const wasDraft = st.stage === 'draft';
    st.stage = 'cancelled'; this.activeThread = null;
    if (wasDraft) { this.w.touch(st.id, { stage: 'cancelled', outcome: 'owner_cancel' }, { stage: 'cancelled', zh: '主人取消，没动积分', en: 'Owner cancelled; no points moved' }); return this.say(st.id, 'not_posted', {}, 'cancelled'); }
    this.w.refund(this.c.id, st.escrowRef); this.w.stats.refunded++;
    this.w.order(st.id).escrow.push({ ref: st.escrowRef, pts: st.frozen, op: 'refund' });
    for (const ct of st.contacted) await this.send('cancel', `tt:${ct.uid}`, st.id, { reason: 'OWNER_CANCEL', refund_pts: st.frozen, escrow_ref: st.escrowRef });
    this.w.touch(st.id, { stage: 'cancelled', outcome: 'owner_cancel', t1: Date.now() }, { stage: 'cancelled', zh: `主人取消，${st.frozen} 积分全部退回`, en: `Owner cancelled; ${st.frozen} pts refunded` });
    return this.say(st.id, 'cancelled', { fee: st.frozen, n: st.contacted.length }, 'cancelled');
  }

  statusReport(st) {
    const S = STAGE_NAME[st.stage] || STAGE_NAME.matching;
    const asking = st.contacted.filter((x) => x.status === 'asking').length;
    const detail = st.deal ? { zh: `${this.name(st.deal.uid)}，${hhmm(st.deal.meetMin)} 在${placeName(st.terms.dropoff)}${st.terms.spot}`, en: `${this.name(st.deal.uid, 'en')}, ${hhmm(st.deal.meetMin)} at ${placeName(st.terms.dropoff, 'en')}` }
      : { zh: `问了 ${st.contacted.length} 位，${st.offers.length} 位愿意，${asking} 位还在问主人`, en: `Asked ${st.contacted.length}; ${st.offers.length} willing, ${asking} still asking` };
    return this.say(st.id, 'status_report', { stage: S.zh, stageEn: S.en, detail: detail.zh, detailEn: detail.en });
  }

  async onTaskCard(msg) {
    const b = msg.body; const t = b.task;
    const reqUid = msg.from.slice(3); const rq = this.w.byId[reqUid];
    const st = { id: msg.thread, role: 'run', stage: 'screening', card: msg, requester: msg.from };
    this.threads.set(msg.thread, st);
    await this.w.wait(DEMO_DELAY_MS.screen);
    const nowMin = this.w.tmin(msg.thread);
    const task = { pickup: t.pickup, dropoff: t.dropoff, category: t.category, fee: t.fee, deadlineMin: minOfDay(fromIso(t.deliver_by)) };
    const busy = [...this.threads.values()].some((x) => x.role === 'run' && x.locked && !['paid', 'rated', 'cancelled', 'closed'].includes(x.stage));
    let s = screen(this.c, task, nowMin);
    if (s.pass && busy) s = { ...s, pass: false, code: 'BUSY', why: { zh: '正在帮别人跑腿', en: 'already running another errand' } };
    const f = { ...this.facts(t), req: rq.zh, reqEn: rq.en, why: s.why.zh, whyEn: s.why.en };
    if (!s.pass) {
      st.stage = 'closed';
      this.w.viewContact(msg.thread, this.c.id, { screen: { code: s.code, why: s.why, detour: s.detour } });
      await this.send('reject', msg.from, msg.thread, { ref: msg.id, reason: s.code, why: s.why });
      return this.say(msg.thread, 'auto_filtered', f);
    }
    const meetMin = Math.min(task.deadlineMin, Math.ceil((s.eta + MEET_BUFFER_MIN) / MEET_ROUND_MIN) * MEET_ROUND_MIN);
    const terms = { ...t, runner: this.addr, meet_time: iso(this.w.tnow(msg.thread) + (meetMin - nowMin) * 60e3), fee: s.code === 'COUNTER' ? s.counterFee : t.fee };
    st.terms = terms; st.hash = termsHash(terms); st.counter = s.code === 'COUNTER'; st.eta = s.etaParts; st.stage = 'asking';
    if (this.w.feature && this.w.humans.has(reqUid) && this.w.humans.size < 1 + this.w.feature && !this.w.humans.has(this.c.id)) { this.w.humans.add(this.c.id); this.w.emit({ kind: 'humans', humans: [...this.w.humans] }); }
    this.w.viewContact(msg.thread, this.c.id, { screen: { code: s.code, why: s.why, detour: s.detour } });
    await this.send('ack', msg.from, msg.thread, { ref: msg.id, state: 'asking_owner' });
    return this.ask(msg.thread, { kind: 'take', event: 'take_prompt', facts: { ...f, detour: s.detour, meet: hhmm(meetMin), counter: st.counter, gap: s.counterFee - t.fee, counterFee: s.counterFee }, options: [
      st.counter ? { id: 'counter', label: { zh: `按 ${s.counterFee} 积分接`, en: `Take it for ${s.counterFee} pts` } } : { id: 'take', label: { zh: `接，${hhmm(meetMin)} 送到`, en: `Take it, there by ${hhmm(meetMin)}` } },
      { id: 'no', label: { zh: '不接', en: 'No thanks' } },
    ], terms: terms });
  }

  async onTakeDecision(st, msg) {
    if (st.role !== 'run' || st.stage !== 'asking') return;
    const reqUid = st.requester.slice(3);
    if (msg.body.decision !== 'yes') {
      st.stage = 'closed';
      await this.send('reject', st.requester, st.id, { ref: st.card.id, reason: 'OWNER_DECLINED', why: { zh: '主人说这次不接', en: 'owner said no this time' } });
      return this.say(st.id, 'declined_ok', {});
    }
    st.stage = 'offered'; st.takeConsent = msg.id;
    await this.send(st.counter ? 'counter' : 'offer', st.requester, st.id, { ref: st.card.id, terms: st.terms, terms_hash: st.hash, consent_ref: msg.id, eta: st.terms.meet_time, ...(st.counter ? { changed: ['fee'], reason: { zh: '主人设的最低跑腿费', en: 'owner\'s minimum fee' } } : {}) });
    return this.say(st.id, 'offered', { counter: st.counter, fee: st.terms.fee, req: this.name(reqUid) });
  }

  async onAccept(msg) {
    const st = this.threads.get(msg.thread);
    if (!st || st.role !== 'run' || st.stage !== 'offered') return;
    if (msg.body.terms_hash !== st.hash) { st.stage = 'closed'; return this.send('reject', msg.from, st.id, { ref: msg.id, reason: 'TERMS_CHANGED' }); }
    await this.w.wait(DEMO_DELAY_MS.confirm);
    await this.send('confirm', msg.from, st.id, { ref: msg.id, terms_hash: st.hash, consent_ref: st.takeConsent });
    st.stage = 'deal'; st.locked = true; this.c.rules.doneToday++;
    const rq = this.w.byId[st.requester.slice(3)];
    await this.say(st.id, 'chosen', { ...this.facts(st.terms), req: rq.zh, reqEn: rq.en }, 'deal');
    if (!this.w.humans.has(this.c.id)) this.#autoRun(st);
  }

  async #autoRun(st) {
    for (const s of ['heading_out', 'picked_up', 'on_the_way', 'arrived', 'delivered']) { await this.w.wait(DEMO_DELAY_MS.runnerStep); await this.runnerProgress(st, s); }
  }
  async runnerProgress(st, text) {
    const order = ['heading_out', 'picked_up', 'on_the_way', 'arrived', 'delivered'];
    const map = [[/出发|heading/i, 'heading_out'], [/取到|拿到了|picked/i, 'picked_up'], [/在路上|on the way/i, 'on_the_way'], [/到楼下|arrived/i, 'arrived'], [/送到|delivered/i, 'delivered']];
    const want = order.includes(text) ? text : map.find(([re]) => re.test(text))?.[1];
    const cur = order.indexOf(st.stage); const nxt = order.indexOf(want);
    if (nxt <= cur) return;
    const e = st.eta || { toPick: 3, queue: 4, toDrop: 3 };
    const mins = { heading_out: 0.5, picked_up: e.toPick + e.queue, on_the_way: 0.5, arrived: Math.max(0.5, e.toDrop - 0.5), delivered: 0.5 };
    for (let i = cur + 1; i <= nxt; i++) {
      const s = order[i]; this.w.advance(mins[s], st.id); st.stage = s;
      const at = iso(this.w.tnow(st.id));
      if (s === 'delivered') await this.send('deliver', st.requester, st.id, { at, spot: `${placeName(st.terms.dropoff)}${st.terms.spot}` });
      else await this.send('status', st.requester, st.id, { stage: s, at });
      await this.say(st.id, 'told', { stage: STAGE_NAME[s].zh, stageEn: STAGE_NAME[s].en.toLowerCase() }, s);
    }
  }

  async onReceipt(msg) {
    const st = this.threads.get(msg.thread); if (!st || st.role !== 'run') return;
    st.stage = 'paid';
    const rq = this.w.byId[st.requester.slice(3)];
    await this.say(st.id, 'earned', { fee: msg.body.paid_pts, req: rq.zh, reqEn: rq.en }, 'paid');
    return this.askRate(st, rq.id);
  }

  async runnerClosed(st, reason) {
    if (st.locked || st.stage === 'closed') return;
    const was = st.stage; st.stage = 'closed';
    const ph = this.w.phones.get(this.c.id);
    for (const p of ph?.prompts.values() || []) if (p.msg.thread === st.id && !p.answered) p.superseded = true;
    if (was === 'screening') return;
    const rq = this.w.byId[st.requester.slice(3)];
    const why = REASONS[reason] || REASONS.CANCELLED;
    return this.say(st.id, 'not_chosen', { req: rq.zh, reqEn: rq.en, why: why.zh, whyEn: why.en }, 'cancelled');
  }
  async onCancel(msg) { const st = this.threads.get(msg.thread); if (st && st.role === 'run') return this.runnerClosed(st, 'CANCELLED'); }
}
