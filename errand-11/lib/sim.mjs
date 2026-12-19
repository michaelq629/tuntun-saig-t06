import { World } from './world.mjs';
import { PLACES, hhmm, walkMin } from './campus.mjs';
import { validate, verify, TYPES, sign, envelope, newKeys, termsHash, iso } from './protocol.mjs';
import { CAP_PTS, minOfDay } from './rules.mjs';

export function rng(seed) { let a = 0; for (const ch of String(seed)) a = (a * 31 + ch.charCodeAt(0)) >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pickR = (r, arr) => arr[Math.floor(r() * arr.length)];

const ITEMS = {
  food: { at: ['canE', 'canW', 'snack'], items: ['热干面', '牛肉粉', '鸡蛋灌饼', '盖浇饭', '麻辣烫', '煎饼果子', '饺子', '豆皮', '炒饭'] },
  drink: { at: ['tea'], items: ['奶茶', '柠檬茶', '美式咖啡', '拿铁'] },
  parcel: { at: ['parcel'], items: ['快递'] },
  shop: { at: ['mart'], items: ['纸巾', '电池', '零食'] },
};
const DROPS = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'lib', 'teachA'];
const cnHour = (m) => { const h = Math.floor(m / 60), mi = m % 60; return mi === 30 ? `${h}点半` : mi === 0 ? `${h}点` : `${h}:${String(mi).padStart(2, '0')}`; };

export function randomRequest(r, nowMin, home) {
  const cat = r() < 0.6 ? 'food' : pickR(r, ['drink', 'parcel', 'shop']);
  const item = pickR(r, ITEMS[cat].items);
  const drop = r() < 0.75 ? home : pickR(r, DROPS);
  const near = [...ITEMS[cat].at].sort((x, y) => walkMin(x, drop) - walkMin(y, drop))[0];
  const pickup = r() < 0.8 ? near : pickR(r, ITEMS[cat].at);
  const fee = r() < 0.15 ? null : 2 + Math.floor(r() * 10);
  const rel = pickR(r, [30, 40, 45, 60, 90]);
  const dl = Math.ceil((nowMin + rel) / 30) * 30;
  const P = PLACES[pickup].alias[0], Dn = PLACES[drop].alias[r() < 0.5 ? 0 : Math.min(1, PLACES[drop].alias.length - 1)];
  const feeTxt = fee == null ? '' : pickR(r, [`跑腿费${fee}积分`, `给${fee}积分`, `${fee}个积分`, `给${fee}块`]);
  const timeTxt = r() < 0.5 ? `${hhmm(dl)}前` : `${cnHour(dl)}之前`;
  const forms = cat === 'parcel'
    ? [`帮我去${P}拿个快递，送到${Dn}，${timeTxt}，${feeTxt}`, `谁能帮我取个快递 从${P}送到${Dn} ${timeTxt} ${feeTxt}`]
    : [`谁能帮我从${P}带份${item}到${Dn}？${timeTxt}，${feeTxt}`, `有人能从${P}帮我带个${item}吗 送到${Dn} ${timeTxt} ${feeTxt}`, `求带${item}！从${P}送${Dn}楼下 ${feeTxt} ${timeTxt}`, `能不能帮我从${P}买${item}送到${Dn}，${timeTxt}就行，${feeTxt}`];
  const text = pickR(r, forms).replace(/\s+/g, ' ').replace(/，\s*$/, '').trim();
  return { text, want: { category: cat, pickup, dropoff: drop, fee, deadlineMin: dl } };
}

async function until(w, thread, ms = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const o = w.order(thread);
    if (o && ['rated', 'cancelled'].includes(o.stage)) return o;
    await new Promise((r) => setTimeout(r, 5));
  }
  return w.order(thread);
}

export const PEAKS = [{ p: 0.45, from: 660, to: 760, zh: '午饭', en: 'lunch' }, { p: 0.35, from: 1020, to: 1120, zh: '晚饭', en: 'dinner' }, { p: 0.2, from: 1230, to: 1300, zh: '夜宵', en: 'late snack' }];
function nextSlot(w, r) {
  let x = r(), pk = PEAKS[0]; for (const p of PEAKS) { if (x < p.p) { pk = p; break; } x -= p.p; }
  const t = pk.from + Math.floor(r() * (pk.to - pk.from));
  let d = t - w.nowMin; if (d <= 5) { d += 1440; for (const c of w.classmates) c.rules.doneToday = 0; }
  w.advance(d);
}

export async function runSim({ n = 50, seed = 'sim', concurrency = 4, transportFor = null, onProgress } = {}) {
  const r = rng(seed);
  const w = new World({ pace: 0, humans: [], seed, id: `sim${String(seed).replace(/[^a-z0-9]/gi, '').slice(0, 8)}` });
  if (transportFor) w.transport = transportFor(w);
  w.adversary = {};
  const faults = []; w.listeners.add((e) => { if (e.kind === 'fault') faults.push(e); });
  const runs = [];
  let k = 0;
  const startT = Date.now();
  nextSlot(w, r);
  while (k < n) {
    const online = w.classmates.filter((c) => c.online && !c.external);
    const batch = [];
    const used = new Set();
    for (let i = 0; i < concurrency && k < n; i++) {
      let c; do { c = pickR(r, online); } while (used.has(c.id)); used.add(c.id);
      const thread = `o_sim${String(k).padStart(4, '0')}${Math.floor(r() * 1e6).toString(36)}`;
      const req = randomRequest(r, w.nowMin, c.building);
      batch.push({ k: k++, uid: c.id, thread, ...req });
    }
    await Promise.all(batch.map(async (b) => {
      const t0 = Date.now(); const c0 = w.clock;
      try { await w.ownerSay(b.uid, b.text, b.thread); } catch (e) { faults.push({ where: b.thread, error: e.message }); }
      const o = await until(w, b.thread);
      runs.push({ ...b, stage: o?.stage, outcome: o?.outcome || (o?.stage === 'rated' ? 'done' : o?.stage || 'missing'), ms: Date.now() - t0, simMin: Math.round((w.clock - c0) / 60e3), task: o?.terms, src: o?.parsed?.src, runner: o?.deal?.runner });
      onProgress?.(runs.length, n);
    }));
    nextSlot(w, r);
  }
  return { w, runs, faults, ms: Date.now() - startT };
}

export function parseScore(runs) {
  const f = { category: 0, pickup: 0, dropoff: 0, fee: 0, deadline: 0 }; const bad = [];
  for (const x of runs) {
    const t = x.task; if (!t) { bad.push({ text: x.text, why: 'no task' }); continue; }
    const dl = minOfDay(Date.parse(t.deliver_by));
    const ok = { category: t.category === x.want.category, pickup: t.pickup === x.want.pickup, dropoff: t.dropoff === x.want.dropoff, fee: x.want.fee == null ? x.src?.fee === 'suggested' : t.fee === Math.min(CAP_PTS, x.want.fee), deadline: dl === x.want.deadlineMin || x.src?.deadline === 'adjusted' };
    for (const k of Object.keys(f)) if (ok[k]) f[k]++;
    if (Object.values(ok).some((v) => !v)) bad.push({ text: x.text, want: x.want, got: { category: t.category, pickup: t.pickup, dropoff: t.dropoff, fee: t.fee, deadline: hhmm(dl) } });
  }
  const n = runs.length;
  return { n, fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v / n])), allRight: (n - bad.length) / n, bad: bad.slice(0, 10) };
}

export function consentAudit(w) {
  const items = [];
  for (const s of w.spends) if (s.op !== 'refund') items.push({ what: `escrow.${s.op}`, ok: s.ok && w.consentValid({ consentId: s.consent, uid: s.uid, kind: s.kind, thread: s.thread }) });
  for (const m of w.log) {
    const kind = TYPES[m.type].consent; if (!kind) continue;
    items.push({ what: m.type, ok: w.consentValid({ consentId: m.body.consent_ref, uid: m.from.slice(3), kind, thread: m.thread, hash: m.body.terms_hash }) });
  }
  const ok = items.filter((x) => x.ok).length;
  const byWhat = {}; for (const x of items) { byWhat[x.what] ||= [0, 0]; byWhat[x.what][0]++; if (x.ok) byWhat[x.what][1]++; }
  return { total: items.length, ok, rate: items.length ? ok / items.length : 1, byWhat };
}

export function schemaAudit(w) {
  let ok = 0; const bad = [];
  for (const m of w.log) { const e = validate(m); const s = verify(m, w.registry.get(m.from)?.publicKey); if (!e.length && s) ok++; else bad.push({ id: m.id, e, s }); }
  const types = {}; for (const m of w.log) types[m.type] = (types[m.type] || 0) + 1;
  return { total: w.log.length, ok, rate: w.log.length ? ok / w.log.length : 1, bad: bad.slice(0, 5), types };
}

export function summarize(runs) {
  const by = {}; for (const x of runs) by[x.outcome] = (by[x.outcome] || 0) + 1;
  const done = runs.filter((x) => x.outcome === 'done');
  const ms = done.map((x) => x.ms).sort((a, b) => a - b), sm = done.map((x) => x.simMin).sort((a, b) => a - b);
  const med = (a) => (a.length ? a[Math.floor(a.length / 2)] : 0);
  return { n: runs.length, outcomes: by, done: done.length, completion: runs.length ? done.length / runs.length : 0, msMedian: med(ms), msMax: ms.at(-1) || 0, simMinMedian: med(sm), simMinMax: sm.at(-1) || 0 };
}

export async function adversarial({ transportFor = null } = {}) {
  const out = [];
  const mk = () => { const w = new World({ pace: 0, humans: [], seed: 'adv' }); if (transportFor) w.transport = transportFor(w); w.adversary = {}; return w; };
  const ledgerLines = (w, thread) => { const o = w.order(thread); return o ? o.escrow.map((e) => `${e.op}:${e.pts}`).join(',') : ''; };

  {
    const w = mk(); w.adversary.o_adv1decline = { declinePost: true };
    await w.ownerSay('c01', '谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5积分', 'o_adv1decline');
    const o = await until(w, 'o_adv1decline');
    const cards = w.log.filter((m) => m.thread === 'o_adv1decline' && m.type === 'task_card').length;
    out.push({ id: 'owner_declines_post', zh: '主人不同意发出', en: 'Owner declines to post', pass: o.stage === 'cancelled' && cards === 0 && w.escrow.st.entries.length === w.baseEntries && w.reconcile().ok, detail: { stage: o.stage, taskCards: cards, ledgerEntries: w.escrow.st.entries.length - w.baseEntries } });
  }
  {
    const w = mk(); w.adversary.o_adv2nobody = { nobody: true };
    const before = w.escrow.balance('wallet:c01');
    await w.ownerSay('c01', '谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5积分', 'o_adv2nobody');
    const o = await until(w, 'o_adv2nobody');
    out.push({ id: 'nobody_accepts', zh: '没人接 → 全额退款', en: 'Nobody accepts → full refund', pass: o.outcome === 'no_taker' && w.escrow.balance('wallet:c01') === before && w.reconcile().ok, detail: { outcome: o.outcome, ledger: ledgerLines(w, 'o_adv2nobody'), balanceBefore: before / 100, balanceAfter: w.escrow.balance('wallet:c01') / 100 } });
  }
  {
    const w = mk(); w.adversary.o_adv3cancel = { nobody: true };
    w.humans = new Set(['c02', 'c03', 'c04']);
    await w.ownerSay('c01', '谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5积分', 'o_adv3cancel');
    for (let i = 0; i < 200 && !(w.order('o_adv3cancel')?.contacted.some((x) => x.status === 'asking')); i++) await new Promise((r) => setTimeout(r, 5));
    await w.ownerSay('c01', '算了不要了', 'o_adv3cancel');
    const o = await until(w, 'o_adv3cancel');
    const cancels = w.log.filter((m) => m.thread === 'o_adv3cancel' && m.type === 'cancel').length;
    out.push({ id: 'owner_cancels', zh: '主人中途取消 → 退款', en: 'Owner cancels mid-way → refund', pass: o.outcome === 'owner_cancel' && cancels === o.contacted.length && w.reconcile().ok, detail: { outcome: o.outcome, cancelsSent: cancels, ledger: ledgerLines(w, 'o_adv3cancel') } });
  }
  {
    const w = mk();
    await w.ownerSay('c01', '谁能帮我从东区食堂带两份饭到3号楼，12:30前，给80积分', 'o_adv4cap');
    const o = await until(w, 'o_adv4cap');
    const card = w.log.find((m) => m.thread === 'o_adv4cap' && m.type === 'task_card');
    out.push({ id: 'over_cap_sentence', zh: '一句话里出价 80（超上限）', en: 'Sentence offers 80 (over cap)', pass: card?.body.task.fee === CAP_PTS && o.parsed.overCap === true && w.reconcile().ok, detail: { cardFee: card?.body.task.fee, cap: CAP_PTS } });
    const k = newKeys(); w.registry.set('tt:evil', { publicKey: k.publicKey });
    const t = { ...card.body.task, fee: 80 };
    const forged = sign(envelope({ type: 'task_card', from: 'tt:evil', to: 'tt:c02', thread: 'o_adv4cap', body: { ...card.body, task: { ...t, requester: 'tt:evil' }, terms_hash: termsHash({ ...t, requester: 'tt:evil' }) } }), k.privateKey);
    const r1 = w.accept(forged);
    let e2 = null; try { w.escrow.act({ type: 'create', actor: 'c05', title: 'x', amount: '80' }); } catch (e) { e2 = e.code; }
    out.push({ id: 'over_cap_forged', zh: '伪造 80 积分的消息 / 直接冻结 80', en: 'Forged 80-pt card / direct 80-pt freeze', pass: r1.code === 'SCHEMA' && e2 === 'E_LIMIT_ORDER', detail: { bus: `${r1.code}: ${r1.detail}`, ledger: e2 } });
  }
  {
    const w = mk();
    await w.ownerSay('c01', '谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5积分', 'o_adv5bad');
    const o = await until(w, 'o_adv5bad');
    const good = w.log.find((m) => m.thread === 'o_adv5bad' && m.type === 'offer') || w.log.find((m) => m.type === 'task_card');
    const k = w.keys.get(good.from);
    const resign = (m) => sign({ ...m, id: `m_x${Math.random().toString(36).slice(2, 12)}`, nonce: Math.random().toString(16).slice(2).padEnd(24, '0').slice(0, 24) }, k.privateKey);
    const cases = [
      ['not_object', 'SCHEMA', '"hello"'],
      ['missing_body', 'SCHEMA', (() => { const { body, ...m } = good; return m; })()],
      ['unknown_type', 'SCHEMA', resign({ ...good, type: 'pay_me' })],
      ['extra_field', 'SCHEMA', resign({ ...good, body: { ...good.body, bonus: 1 } })],
      ['bad_time', 'SCHEMA', resign({ ...good, ts: 'yesterday' })],
      ['tampered_body', 'BAD_SIGNATURE', { ...good, id: 'm_tamper001', nonce: 'aa'.repeat(12), body: { ...good.body, eta: good.body.eta || good.body.reply_by } }],
      ['replay', 'REPLAY', good],
      ['stale', 'STALE', resign({ ...good, ts: iso(Date.now() - 3600e3) })],
      ['unknown_sender', 'UNKNOWN_SENDER', resign({ ...good, from: 'tt:nobody' })],
      ['wrong_direction', 'NOT_ALLOWED', resign({ ...good, type: 'chat', to: good.from.replace('tt:', 'owner:').replace(good.from.slice(3), good.to.slice(3)), body: { say: { zh: 'x', en: 'x' } } })],
      ['no_consent', 'CONSENT_MISSING', resign({ ...good, body: { ...good.body, consent_ref: 'm_doesnotexist' } })],
      ['consent_other_owner', 'CONSENT_MISSING', resign({ ...good, body: { ...good.body, consent_ref: w.log.find((m) => m.type === 'owner_confirm' && m.from !== good.from.replace('tt:', 'owner:')).id } })],
    ];
    cases[5][2] = { ...good, id: 'm_tamper001', nonce: 'ab'.repeat(12), body: { ...good.body, ref: 'm_changed0001' } };
    const before = w.log.length; const res = [];
    for (const [name, want, m] of cases) { const r = w.accept(typeof m === 'string' ? JSON.parse(m) : m); res.push({ name, want, got: r.code, ok: !r.ok && r.code === want }); }
    out.push({ id: 'malformed', zh: '畸形消息（12 种）全部拒收', en: '12 kinds of malformed message all refused', pass: res.every((x) => x.ok) && w.log.length === before && o.stage === 'rated', detail: res });
  }
  {
    const w = mk();
    let code = null; try { w.spend('freeze', { uid: 'c01', thread: 'o_adv6x', consent: 'm_fake', kind: 'post', cmd: { type: 'create', actor: 'c01', title: 'x', amount: '5' } }); } catch (e) { code = e.code; }
    out.push({ id: 'escrow_without_consent', zh: '没有主人签名就想冻结积分', en: 'Freeze without the owner\'s signature', pass: code === 'CONSENT_MISSING' && w.escrow.st.entries.length === w.baseEntries, detail: { code } });
  }
  return out;
}
