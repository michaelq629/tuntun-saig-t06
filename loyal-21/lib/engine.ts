import { createHash, randomBytes } from "node:crypto";
import { RULES, DAY, pointsToFen } from "./rules.ts";
import { dayOf, cst, yearOf, isLeap } from "./time.ts";
import { priceCart, yuan } from "./menu.ts";
import { ConsentBook, Gate, type SendResult } from "./gate.ts";
import type { Member, Order, Entry, Coupon, Consent, Message, Blocked, Campaign, Channel, MsgKind, L10n, Seg } from "./types.ts";

export type State = { v: 1; members: Member[]; orders: Order[]; ledger: Entry[]; coupons: Coupon[]; consents: Consent[]; messages: Message[]; blocked: Blocked[]; campaigns: Campaign[]; seq: Record<string, number> };
const hashKey = (k: string) => createHash("sha256").update(`loyal21|${k}`).digest("hex");
const CLAIM_MS = RULES.claimHours * 3600_000;

type Quote = {
  ok: boolean; zh?: string; en?: string;
  subtotal: number; couponId: string | null; couponOff: number; pointsUsed: number; pointsOff: number; paid: number; earned: number;
  balance: number; maxBlocks: number; coupons: { id: string; value: number; min: number; usable: boolean; why?: L10n }[];
};

export class Shop {
  members = new Map<string, Member>();
  byCode = new Map<string, Member>();
  byKey = new Map<string, Member>();
  orders: Order[] = [];
  orderById = new Map<string, Order>();
  ledger: Entry[] = [];
  ledgerBy = new Map<string, Entry[]>();
  coupons: Coupon[] = [];
  campaigns: Campaign[] = [];
  consents = new ConsentBook();
  gate = new Gate(this.consents, (id) => this.members.get(id));
  seq: Record<string, number> = { m: 0, o: 0, e: 0, camp: 0 };
  rnd: () => number;

  constructor(rnd?: () => number) { this.rnd = rnd ?? (() => randomBytes(4).readUInt32BE() / 2 ** 32); }

  static from(s: State): Shop {
    const shop = new Shop();
    shop.seq = { ...s.seq };
    for (const m of s.members) shop.#index(m);
    for (const o of s.orders) { shop.orders.push(o); shop.orderById.set(o.id, o); }
    for (const e of s.ledger) shop.#pushEntry(e);
    shop.coupons = s.coupons;
    shop.campaigns = s.campaigns;
    shop.consents.load(s.consents);
    shop.gate.load(s.messages, s.blocked);
    return shop;
  }
  toJSON(): State {
    return { v: 1, members: [...this.members.values()], orders: this.orders, ledger: this.ledger, coupons: this.coupons, consents: [...this.consents.all()], messages: [...this.gate.messages()], blocked: [...this.gate.blocked()], campaigns: this.campaigns, seq: this.seq };
  }
  #index(m: Member) { this.members.set(m.id, m); this.byCode.set(m.code, m); this.byKey.set(m.keyHash, m); }
  #pushEntry(e: Entry) { this.ledger.push(e); const a = this.ledgerBy.get(e.m) ?? []; a.push(e); this.ledgerBy.set(e.m, a); }
  #entry(e: Omit<Entry, "id">) { const full = { id: `e${++this.seq.e}`, ...e } as Entry; this.#pushEntry(full); return full; }
  #rand(n: number) { return Math.floor(this.rnd() * n); }
  memberByKey(key: unknown) { return typeof key === "string" && key.length >= 16 && key.length <= 80 ? this.byKey.get(hashKey(key)) : undefined; }

  join(now: number, opts: { key?: string; claim?: string; taps?: number | null; src?: Member["joinSrc"]; nick?: string; nickEn?: string; seg?: Seg | null; demo?: boolean } = {}) {
    const old = opts.key ? this.memberByKey(opts.key) : undefined;
    let m: Member;
    let key = opts.key ?? "";
    if (old) {
      m = old;
      if (m.status === "left") { m.status = "active"; m.leftAt = null; }
    } else {
      if (!key || key.length < 16) key = randomBytes(18).toString("base64url");
      let code = "";
      do code = String(100000 + this.#rand(900000)); while (this.byCode.has(code));
      m = {
        id: `m${++this.seq.m}`, code, nick: opts.nick ?? "", nickEn: opts.nickEn ?? "", joinedAt: now, joinSrc: opts.src ?? "member-tab",
        joinTaps: opts.taps ?? null, status: "active", leftAt: null, birthday: null, birthdaySetAt: null, phone: null,
        keyHash: hashKey(key), seg: opts.seg ?? null, ...(opts.demo ? { demo: true } : {}),
      };
      if (!m.nick) m.nick = `会员${m.code.slice(-4)}`;
      if (!m.nickEn) m.nickEn = `Member ${m.code.slice(-4)}`;
      this.#index(m);
    }
    let claimed: Order | null = null;
    if (opts.claim) {
      const o = this.orders.find((x) => x.claim === opts.claim);
      if (o && !o.m && o.status === "done" && now - o.at <= CLAIM_MS && now >= o.at) {
        o.m = m.id; o.claim = null; claimed = o; o.earnedAt = now;
        o.earned = Math.floor(o.paid / 100) * RULES.pointsPerYuan;
        if (o.earned > 0) this.#entry({ m: m.id, at: now, kind: "earn", pts: o.earned, order: o.id, lot: o.id, ...(m.demo ? { demo: true } : {}) });
      }
    }
    this.issueBirthday(m, now);
    return { member: m, key, claimed, rejoined: !!old };
  }

  leave(m: Member, now: number) {
    if (m.status === "left") return m;
    for (const ch of this.consents.channels(m.id, now)) this.consents.record(m.id, ch, "revoke", "leave", now, m.demo);
    m.status = "left"; m.leftAt = now;
    return m;
  }

  setConsent(m: Member, ch: Channel, on: boolean, now: number, src: "member" | "member-off" | "unsub-link" | "sms-reply" = on ? "member" : "member-off", phone?: string) {
    if (m.status !== "active" && on) return { ok: false as const, zh: "请先重新加入会员", en: "Please rejoin first" };
    if (on && ch === "sms") {
      const p = String(phone ?? m.phone ?? "").replace(/\s|-/g, "");
      if (!/^1[3-9]\d{9}$/.test(p)) return { ok: false as const, zh: "请填 11 位手机号", en: "Please enter an 11-digit mobile number" };
      m.phone = p;
    }
    const cur = this.consents.grantAt(m.id, ch);
    if (on && cur) return { ok: true as const, record: cur, changed: false };
    if (!on && !cur) return { ok: true as const, record: this.consents.latest(m.id, ch), changed: false };
    const rec = this.consents.record(m.id, ch, on ? "grant" : "revoke", on ? "member" : src === "member" ? "member-off" : src, now, m.demo);
    return { ok: true as const, record: rec, changed: true };
  }

  smsReply(phone: string, text: string, now: number) {
    const t = String(text ?? "").trim().toUpperCase().replace(/[\s。.!！]/g, "");
    const isUnsub = ["T", "TD", "N", "退订", "退定", "取消", "不要", "STOP", "UNSUBSCRIBE", "QX", "0000"].includes(t) || /^退订/.test(t);
    const p = String(phone ?? "").replace(/\D/g, "");
    const hits = [...this.members.values()].filter((m) => m.phone === p);
    let changed = 0;
    if (isUnsub) for (const m of hits) if (this.setConsent(m, "sms", false, now, "sms-reply").changed) changed++;
    return { understood: isUnsub, matched: hits.length, changed };
  }

  setBirthday(m: Member, mmdd: string, now: number) {
    if (m.birthday) return { ok: false as const, zh: "生日已经填过了，如需更改请找店员", en: "Your birthday is already set — ask the staff to change it" };
    if (!/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(mmdd)) return { ok: false as const, zh: "日期不对", en: "That date isn't valid" };
    const [mo, d] = mmdd.split("-").map(Number);
    if (d > [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1]) return { ok: false as const, zh: "日期不对", en: "That date isn't valid" };
    m.birthday = mmdd; m.birthdaySetAt = now;
    const c = this.issueBirthday(m, now);
    return { ok: true as const, coupon: c };
  }

  static bdayIn(mmdd: string, y: number) {
    let [mo, d] = mmdd.split("-").map(Number);
    if (mo === 2 && d === 29 && !isLeap(y)) d = 28;
    return cst(y, mo, d);
  }
  static bdayWindow(mmdd: string, y: number) {
    const b = Shop.bdayIn(mmdd, y);
    return { from: b - RULES.bday.before * DAY, to: b + (RULES.bday.after + 1) * DAY - 1, year: y };
  }
  issueBirthday(m: Member, now: number): Coupon | null {
    if (!m.birthday || m.status !== "active") return null;
    const y0 = yearOf(now);
    for (const y of [y0 - 1, y0, y0 + 1]) {
      const w = Shop.bdayWindow(m.birthday, y);
      if (now < w.from || now > w.to) continue;
      const id = `bday-${m.id}-${y}`;
      if (this.coupons.some((c) => c.id === id)) return null;
      const prev = this.coupons.filter((c) => c.m === m.id && c.kind === "bday").at(-1);
      if (prev && now - prev.issuedAt < RULES.bday.minGapDays * DAY) return null;
      const c: Coupon = { id, m: m.id, kind: "bday", year: y, value: RULES.bday.value, min: RULES.bday.min, from: w.from, to: w.to, issuedAt: now, status: "open", usedAt: null, order: null, ...(m.demo ? { demo: true } : {}) };
      this.coupons.push(c);
      return c;
    }
    return null;
  }
  issueAllBirthdays(now: number) { const out: Coupon[] = []; for (const m of this.members.values()) { const c = this.issueBirthday(m, now); if (c) out.push(c); } return out; }

  lots(m: string, now: number) {
    const es = this.ledgerBy.get(m) ?? [];
    const lots = es.filter((e) => e.kind === "earn").map((e) => ({ lot: e.lot ?? e.id, at: e.at, exp: e.at + RULES.pointsLifeDays * DAY, pts: e.pts, left: e.pts }));
    const by = new Map(lots.map((l) => [l.lot, l]));
    for (const e of es) {
      if (e.kind === "redeem") for (const a of e.alloc ?? []) { const l = by.get(a.lot); if (l) l.left -= a.pts; }
      if (e.kind === "expire" && e.lot) { const l = by.get(e.lot); if (l) l.left -= -e.pts; }
    }
    return lots.filter((l) => l.left > 0 || l.exp > now);
  }
  settle(m: string, now: number) {
    for (const l of this.lots(m, now)) if (l.exp <= now && l.left > 0) this.#entry({ m, at: l.exp, kind: "expire", pts: -l.left, lot: l.lot, ...(this.members.get(m)?.demo ? { demo: true } : {}) });
    for (const c of this.coupons) if (c.m === m && c.status === "open" && now > c.to) c.status = "expired";
  }
  balance(m: string, now: number) { this.settle(m, now); return (this.ledgerBy.get(m) ?? []).reduce((s, e) => s + e.pts, 0); }
  expiringSoon(m: string, now: number, days = 30) {
    this.settle(m, now);
    const soon = this.lots(m, now).filter((l) => l.left > 0 && l.exp > now && l.exp <= now + days * DAY);
    return { pts: soon.reduce((s, l) => s + l.left, 0), first: soon.length ? Math.min(...soon.map((l) => l.exp)) : null };
  }

  quote(m: Member | null, subtotal: number, want: { coupon?: string | null; blocks?: number | "max" } = {}, now: number): Quote {
    const base: Quote = { ok: true, subtotal, couponId: null, couponOff: 0, pointsUsed: 0, pointsOff: 0, paid: subtotal, earned: 0, balance: 0, maxBlocks: 0, coupons: [] };
    if (!m || m.status !== "active") return { ...base, earned: 0 };
    const bal = this.balance(m.id, now);
    base.balance = bal;
    const open = this.coupons.filter((c) => c.m === m.id && c.status === "open" && c.from <= now && now <= c.to);
    base.coupons = open.map((c) => ({ id: c.id, value: c.value, min: c.min, usable: subtotal >= c.min, ...(subtotal < c.min ? { why: { zh: `满 ¥${yuan(c.min)} 可用，还差 ¥${yuan(c.min - subtotal)}`, en: `Needs ¥${yuan(c.min)} or more — ¥${yuan(c.min - subtotal)} to go` } } : {}) }));
    let q = { ...base };
    if (want.coupon) {
      const c = this.coupons.find((x) => x.id === want.coupon);
      if (!c || c.m !== m.id) return { ...q, ok: false, zh: "这张券不是你的", en: "That coupon isn't yours" };
      if (c.status === "used") return { ...q, ok: false, zh: "这张券已经用过了", en: "That coupon has already been used" };
      if (c.status === "expired" || now > c.to) return { ...q, ok: false, zh: "这张券已过期", en: "That coupon has expired" };
      if (now < c.from) return { ...q, ok: false, zh: "这张券还没到可用日期", en: "That coupon isn't valid yet" };
      if (subtotal < c.min) return { ...q, ok: false, zh: `满 ¥${yuan(c.min)} 才能用这张券`, en: `This coupon needs an order of ¥${yuan(c.min)} or more` };
      q.couponId = c.id; q.couponOff = Math.min(c.value, subtotal);
    }
    const afterCoupon = subtotal - q.couponOff;
    const capBlocks = Math.floor(Math.floor(afterCoupon * RULES.redeemMaxShare) / RULES.redeemValue);
    q.maxBlocks = Math.max(0, Math.min(Math.floor(bal / RULES.redeemBlock), capBlocks));
    const blocks = want.blocks === "max" ? q.maxBlocks : Number(want.blocks ?? 0);
    if (!Number.isInteger(blocks) || blocks < 0) return { ...q, ok: false, zh: "抵扣数量不对", en: "That discount amount isn't valid" };
    if (blocks > q.maxBlocks) return { ...q, ok: false, zh: `这一单最多抵 ¥${yuan(q.maxBlocks * RULES.redeemValue)}`, en: `You can take at most ¥${yuan(q.maxBlocks * RULES.redeemValue)} off this order` };
    q.pointsUsed = blocks * RULES.redeemBlock; q.pointsOff = pointsToFen(q.pointsUsed);
    q.paid = subtotal - q.couponOff - q.pointsOff;
    q.earned = Math.floor(q.paid / 100) * RULES.pointsPerYuan;
    return q;
  }

  placeOrder(now: number, o: { lines: unknown; m?: Member | null; coupon?: string | null; blocks?: number | "max"; mode?: "dine" | "take"; src?: Order["src"]; demo?: boolean; test?: boolean; subtotal?: number }) {
    let lines: Order["lines"], subtotal: number;
    if (o.src === "counter" && o.lines === null) {
      subtotal = Number(o.subtotal);
      if (!Number.isInteger(subtotal) || subtotal < 1 || subtotal > 100000) return { ok: false as const, zh: "金额要在 0.01 到 1000 元之间", en: "Amount must be 0.01 to 1000 yuan" };
      lines = [];
    } else {
      const p = priceCart(o.lines);
      if (!p.ok) return { ok: false as const, zh: p.zh, en: p.en };
      lines = p.lines; subtotal = p.subtotal;
    }
    const m = o.m && o.m.status === "active" ? o.m : null;
    const q = this.quote(m, subtotal, { coupon: o.coupon ?? null, blocks: o.blocks ?? 0 }, now);
    if (!q.ok) return { ok: false as const, zh: q.zh!, en: q.en! };
    const id = `o${++this.seq.o}`;
    const order: Order = {
      id, no: `L${String(this.seq.o).padStart(5, "0")}`, m: m?.id ?? null, at: now, day: dayOf(now), lines, subtotal,
      couponId: q.couponId, couponOff: q.couponOff, pointsUsed: q.pointsUsed, pointsOff: q.pointsOff, paid: q.paid, earned: m ? q.earned : 0,
      mode: o.mode === "take" ? "take" : "dine", src: o.src ?? "phone", status: "done", cancelledAt: null, earnedAt: m ? now : null,
      claim: m ? null : randomBytes(9).toString("base64url"),
      ...(o.demo ? { demo: true } : {}), ...(o.test ? { test: true } : {}),
    };
    const tag = m?.demo || o.demo ? { demo: true } : {};
    if (m && q.couponId) { const c = this.coupons.find((x) => x.id === q.couponId)!; c.status = "used"; c.usedAt = now; c.order = id; }
    if (m && q.pointsUsed) {
      let need = q.pointsUsed; const alloc: { lot: string; pts: number }[] = [];
      for (const l of this.lots(m.id, now).filter((l) => l.left > 0 && l.exp > now).sort((a, b) => a.at - b.at)) {
        if (!need) break;
        const take = Math.min(need, l.left); alloc.push({ lot: l.lot, pts: take }); need -= take;
      }
      this.#entry({ m: m.id, at: now, kind: "redeem", pts: -q.pointsUsed, order: id, alloc, ...tag });
    }
    if (m && order.earned > 0) this.#entry({ m: m.id, at: now, kind: "earn", pts: order.earned, order: id, lot: id, ...tag });
    this.orders.push(order); this.orderById.set(id, order);
    return { ok: true as const, order, quote: q };
  }

  cancelOrder(o: Order, now: number): { ok: true; order: Order } | { ok: false; zh: string; en: string } {
    if (o.status === "cancelled") return { ok: true, order: o };
    if (o.day !== dayOf(now)) return { ok: false, zh: "只能撤销当天的订单", en: "Only today's orders can be cancelled" };
    if (o.m && o.earned) {
      const lot = this.lots(o.m, now).find((l) => l.lot === o.id);
      if (!lot || lot.left !== o.earned) return { ok: false, zh: "这一单记入的钱已经用掉了，不能撤销", en: "The credit from this order was already used — it can't be cancelled" };
    }
    o.status = "cancelled"; o.cancelledAt = now;
    if (o.m) {
      const tag = o.demo ? { demo: true } : {};
      if (o.earned) this.#entry({ m: o.m, at: now, kind: "redeem", pts: -o.earned, order: o.id, alloc: [{ lot: o.id, pts: o.earned }], ...tag });
      if (o.pointsUsed) this.#entry({ m: o.m, at: now, kind: "earn", pts: o.pointsUsed, order: o.id, lot: `${o.id}-refund`, ...tag });
      if (o.couponId) { const c = this.coupons.find((x) => x.id === o.couponId); if (c) { c.status = now > c.to ? "expired" : "open"; c.usedAt = null; c.order = null; } }
    }
    return { ok: true, order: o };
  }

  text(m: Member, kind: MsgKind, now: number, custom?: L10n): L10n {
    if (kind === "custom") return custom ?? { zh: "", en: "" };
    if (kind === "birthday") {
      const c = this.coupons.find((x) => x.m === m.id && x.status === "open" && x.kind === "bday");
      const to = c ? dayOf(c.to).slice(5).replace("-", "月") + "日" : "";
      return { zh: `${m.nick}，生日快乐！送你一张 ¥${yuan(RULES.bday.value)} 生日券（满 ¥${yuan(RULES.bday.min)} 可用）${to ? `，${to}前到店可用` : ""}。`, en: `Happy birthday! Here's a ¥${yuan(RULES.bday.value)} birthday coupon (on orders of ¥${yuan(RULES.bday.min)}+)${c ? `, valid until ${dayOf(c.to)}` : ""}.` };
    }
    if (kind === "points") {
      const s = this.expiringSoon(m.id, now);
      return { zh: `${m.nick}，你有 ¥${yuan(s.pts * 5)} 将在 ${s.first ? dayOf(s.first) : ""} 到期，满 ¥5 就能抵，下次到店记得用。`, en: `¥${yuan(s.pts * 5)} of your credit expires on ${s.first ? dayOf(s.first) : ""}. It can be used once it reaches ¥5 — bring it on your next visit.` };
    }
    return { zh: `${m.nick}，好久不见！鱼籽炸酱面还是老味道，这周有空来店里坐坐？`, en: `Long time no see! The fish-roe zhajiang noodles are waiting — drop by this week?` };
  }
  campaign(now: number, kind: MsgKind, ids: string[], opts: { audience: string; by: Campaign["by"]; custom?: L10n; demo?: boolean; channel?: unknown }) {
    const camp: Campaign = { id: `camp${++this.seq.camp}`, at: now, kind, audience: opts.audience, by: opts.by, sent: 0, blocked: 0, ...(opts.demo ? { demo: true } : {}) };
    const results: { m: string; ch: string; r: SendResult }[] = [];
    for (const id of ids) {
      const m = this.members.get(id);
      const granted = m ? this.consents.channels(m.id, now) : [];
      const ch = opts.channel !== undefined ? opts.channel : granted[0] ?? "wechat";
      const r = this.gate.send({ m: id, ch, kind, text: m ? this.text(m, kind, now, opts.custom) : { zh: "", en: "" }, campaign: camp.id, demo: opts.demo || m?.demo }, now);
      if (r.ok) camp.sent++; else camp.blocked++;
      results.push({ m: id, ch: String(ch), r });
    }
    this.campaigns.push(camp);
    return { campaign: camp, results };
  }

  visitDays(m: string, from?: string, to?: string, includeDemo = false) {
    const days = new Set<string>();
    for (const o of this.orders) if (o.m === m && o.status === "done" && !o.test && (includeDemo || !o.demo) && (!from || o.day >= from) && (!to || o.day <= to)) days.add(o.day);
    return days;
  }
}
