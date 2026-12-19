import { FOODS, PEOPLE, toMin, toHHMM } from './world.mjs';

const LOG_VERSION = 'tuntun-eventlog/1';


export const NEGOTIATION_RULES = {
  OPENING_OFFER_RATIO: 0.6,
  HELPER_MARKUP: 1,
  ACCEPT_GAP: 1,
  MAX_ROUNDS: 4,
  MAX_SPEND_ASKS: 3,
  OWNER_NO_CONCESSION: 1,
  MIN_FEE: 1,
  MINUTES_PER_MESSAGE: 1,
  DELIVERY_EARLY_MINUTES: 2,
};
const { OPENING_OFFER_RATIO, HELPER_MARKUP, ACCEPT_GAP, MAX_ROUNDS, MAX_SPEND_ASKS, OWNER_NO_CONCESSION, MIN_FEE, MINUTES_PER_MESSAGE, DELIVERY_EARLY_MINUTES } = NEGOTIATION_RULES;

export function negotiate(sc, answers = [], opts = {}) {
  const req = sc.request;
  const events = [];
  let clock = toMin(req.postedAt);
  let pending = null;
  let ai = 0;
  const used = [];
  const askedCount = { spend: 0, meet: 0, receive: 0 };

  const emit = (actor, type, data = {}, dt = MINUTES_PER_MESSAGE) => {
    const e = { id: `e${events.length + 1}`, seq: events.length + 1, at: toHHMM(clock), actor, type, data };
    events.push(e); clock += dt; return e;
  };
  const askMe = (kind, data) => {
    const q = emit('me', 'ask_owner', { who: 'me', kind, ...data }, 0);
    let ans = answers[ai];
    if (ans == null && opts.auto) ans = sc.script?.[kind]?.[askedCount[kind]] ?? 'yes';
    askedCount[kind]++;
    if (ans !== 'yes' && ans !== 'no') { pending = { eventId: q.id, kind, data }; return null; }
    ai++; used.push(ans);
    clock += MINUTES_PER_MESSAGE;
    emit('owner:me', 'owner_reply', { who: 'me', ref: q.id, kind, decision: ans });
    return ans;
  };

  emit('owner:me', 'say', { text: sc.say }, 0);
  const food = FOODS[req.food];
  emit('me', 'task', { food: req.food, foodPrice: food.price, from: req.from, place: req.place, deadline: req.deadline, maxFee: req.maxFee });

  const result = (outcome, deal = null) => ({ version: LOG_VERSION, scenario: sc.id, date: sc.date, events, pending, outcome, deal, answersUsed: used });

  const helpers = sc.helpers || [];
  for (let hi = 0; hi < helpers.length; hi++) {
    const h = helpers[hi]; const r = h.rules; const hid = `h${hi}`;
    const open = Math.max(MIN_FEE, Math.ceil(req.maxFee * OPENING_OFFER_RATIO));
    emit('me', 'ask', { to: hid, food: req.food, from: req.from, place: req.place, time: req.deadline, fee: open });

    const reasons = [];
    if (toMin(r.freeFrom) > toMin(req.latest) || toMin(r.freeTo) < toMin(req.postedAt)) reasons.push({ code: 'busy', freeFrom: r.freeFrom, freeTo: r.freeTo });
    const commonPlaces = req.places.filter((p) => r.places.includes(p));
    if (!commonPlaces.length) reasons.push({ code: 'place' });
    if (!r.acceptJobs) reasons.push({ code: 'off' });
    emit(hid, 'filter', { ok: reasons.length === 0, reasons }, 0);
    if (reasons.length) { clock += MINUTES_PER_MESSAGE; emit(hid, 'decline', { to: 'me', reasons }); continue; }

    const hq = emit(hid, 'ask_owner', { who: hid, kind: 'accept_job', fee: open, time: req.deadline, place: req.place }, 0);
    clock += MINUTES_PER_MESSAGE;
    emit(`owner:${hid}`, 'owner_reply', { who: hid, ref: hq.id, kind: 'accept_job', decision: 'yes', simulated: true });

    let theirFee = Math.max(open, r.minFee + HELPER_MARKUP);
    const theirTime = toMin(r.earliest) > toMin(req.deadline) ? r.earliest : req.deadline;
    const place = r.places.includes(req.place) ? req.place : commonPlaces[0];
    let myFee = open;
    let terms = null;
    let round = 0;
    emit(hid, 'counter', { to: 'me', fee: theirFee, time: theirTime, place, round: ++round });
    while (round < MAX_ROUNDS) {
      if (toMin(theirTime) > toMin(req.latest)) break;
      if (theirFee <= req.maxFee && theirFee - myFee <= ACCEPT_GAP) {
        emit('me', 'accept', { to: hid, fee: theirFee, time: theirTime, place });
        terms = { fee: theirFee, time: theirTime, place }; break;
      }
      myFee = Math.min(req.maxFee, Math.ceil((myFee + theirFee) / 2));
      emit('me', 'counter', { to: hid, fee: myFee, time: theirTime, place, round: ++round });
      if (myFee >= r.minFee) { emit(hid, 'accept', { to: 'me', fee: myFee, time: theirTime, place }); terms = { fee: myFee, time: theirTime, place }; break; }
      theirFee = r.minFee;
      emit(hid, 'counter', { to: 'me', fee: theirFee, time: theirTime, place, round: ++round });
      if (theirFee > req.maxFee) break;
    }
    if (!terms) { emit('me', 'decline', { to: hid, reasons: [{ code: 'no_deal', maxFee: req.maxFee }] }); continue; }

    let spendOk = false;
    for (let tries = 0; tries < MAX_SPEND_ASKS; tries++) {
      const total = food.price + terms.fee;
      const a = askMe('spend', { fee: terms.fee, foodPrice: food.price, total, to: hid });
      if (a == null) return result('pending');
      if (a === 'yes') { spendOk = true; break; }
      const lower = terms.fee - OWNER_NO_CONCESSION;
      if (lower < MIN_FEE || lower < r.minFee) { emit(hid, 'decline', { to: 'me', reasons: [{ code: 'floor', minFee: r.minFee }] }); break; }
      emit('me', 'counter', { to: hid, fee: lower, time: terms.time, place: terms.place, why: 'owner_no', round: ++round });
      emit(hid, 'accept', { to: 'me', fee: lower, time: terms.time, place: terms.place });
      terms = { ...terms, fee: lower };
    }
    if (!spendOk) { emit('me', 'end_try', { to: hid }); continue; }

    let mode = 'meet';
    const m = askMe('meet', { time: terms.time, place: terms.place, to: hid });
    if (m == null) return result('pending');
    if (m === 'no') {
      mode = 'drop';
      emit('me', 'counter', { to: hid, mode: 'drop', fee: terms.fee, time: terms.time, place: terms.place, why: 'no_meet', round: ++round });
      emit(hid, 'accept', { to: 'me', mode: 'drop', fee: terms.fee, time: terms.time, place: terms.place });
    } else {
      const q2 = emit(hid, 'ask_owner', { who: hid, kind: 'meet', time: terms.time, place: terms.place }, 0);
      clock += MINUTES_PER_MESSAGE;
      emit(`owner:${hid}`, 'owner_reply', { who: hid, ref: q2.id, kind: 'meet', decision: r.okMeet ? 'yes' : 'no', simulated: true });
    }

    const total = food.price + terms.fee;
    const deal = { helper: hid, person: h.person, persona: h.persona, fee: terms.fee, foodPrice: food.price, total, time: terms.time, place: terms.place, mode, food: req.food, rounds: round };
    emit('me', 'deal', { ...deal });
    emit('sys', 'freeze', { amount: total, from: 'me' });
    clock = Math.max(clock, toMin(terms.time) - DELIVERY_EARLY_MINUTES);
    emit(hid, 'deliver', { place: terms.place, mode, time: toHHMM(clock) });
    const rcv = askMe('receive', { total, to: hid });
    if (rcv == null) return result('pending', deal);
    if (rcv === 'no') { emit('sys', 'dispute', { amount: total }); emit('sys', 'end', { outcome: 'disputed' }); return result('disputed', deal); }
    emit('sys', 'release', { amount: total, to: hid, fee: terms.fee, foodPrice: food.price });
    emit('sys', 'end', { outcome: 'done' });
    return result('done', deal);
  }
  emit('sys', 'end', { outcome: 'failed' });
  return result('failed');
}

export function cast(sc) {
  const me = PEOPLE[sc.me.person];
  const c = { me: { id: 'me', person: sc.me.person, persona: sc.me.persona, owner: me, tuntun: me.tuntun } };
  (sc.helpers || []).forEach((h, i) => { const p = PEOPLE[h.person]; c[`h${i}`] = { id: `h${i}`, person: h.person, persona: h.persona, owner: p, tuntun: p.tuntun, rules: h.rules }; });
  return c;
}

export function validateLog(log) {
  const errs = [];
  log.events.forEach((e, i) => { if (e.seq !== i + 1 || e.id !== `e${i + 1}`) errs.push(`seq ${e.id}`); if (i && toMin(e.at) < toMin(log.events[i - 1].at)) errs.push(`time goes back at ${e.id}`); });
  const deal = log.events.find((e) => e.type === 'deal');
  const fr = log.events.find((e) => e.type === 'freeze');
  const rl = log.events.find((e) => e.type === 'release');
  if (deal && fr && fr.data.amount !== deal.data.total) errs.push('freeze != deal total');
  if (deal && rl && rl.data.amount !== deal.data.total) errs.push('release != deal total');
  if (deal && deal.data.total !== deal.data.fee + deal.data.foodPrice) errs.push('total != fee + food');
  for (const e of log.events) if (e.type === 'owner_reply' && !log.events.find((q) => q.id === e.data.ref && q.type === 'ask_owner')) errs.push(`orphan reply ${e.id}`);
  if (deal && !log.events.some((e) => e.type === 'owner_reply' && e.data.who === 'me' && e.data.kind === 'spend' && e.data.decision === 'yes' && e.seq < deal.seq)) errs.push('deal without spend approval');
  return errs;
}
