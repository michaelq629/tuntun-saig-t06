import { Shop } from "./engine.ts";
import { MENU } from "./menu.ts";
import { DAY } from "./rules.ts";
import { cst, dayOf, weekdayOf, dayStart, addDays } from "./time.ts";
import type { Member, Seg, Channel, MsgKind } from "./types.ts";

export const SIM = Object.freeze({ seed: 20261218, members: 240, start: "2026-06-01", end: cst(2026, 12, 18, 10, 0) });

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const SLOTS = [
  { from: 7 * 60, to: 9 * 60, w: 14, zh: "过早 7–9 点", en: "Breakfast 7–9" },
  { from: 9 * 60, to: 11 * 60, w: 4, zh: "上午 9–11 点", en: "Morning 9–11" },
  { from: 11 * 60, to: 13 * 60 + 30, w: 46, zh: "午市 11:00–13:30", en: "Lunch 11:00–13:30" },
  { from: 13 * 60 + 30, to: 17 * 60, w: 6, zh: "下午 13:30–17:00", en: "Afternoon 13:30–17:00" },
  { from: 17 * 60, to: 19 * 60 + 30, w: 27, zh: "晚市 17:00–19:30", en: "Dinner 17:00–19:30" },
  { from: 19 * 60 + 30, to: 21 * 60, w: 3, zh: "晚上 19:30–21:00", en: "Evening 19:30–21:00" },
];
const WALK_IN_BASE = 6;
const WALK_IN_SPREAD = 5;
const UNSUB_AFTER_REMINDER = 0.02;
const SEGS: { seg: Seg; share: number; p: number }[] = [
  { seg: "regular", share: 0.15, p: 0.2 },
  { seg: "frequent", share: 0.25, p: 0.075 },
  { seg: "occasional", share: 0.3, p: 0.03 },
  { seg: "trial", share: 0.3, p: 0.005 },
];
const SURNAMES = [["王", "Wang"], ["李", "Li"], ["张", "Zhang"], ["刘", "Liu"], ["陈", "Chen"], ["杨", "Yang"], ["黄", "Huang"], ["赵", "Zhao"], ["吴", "Wu"], ["周", "Zhou"], ["徐", "Xu"], ["孙", "Sun"], ["胡", "Hu"], ["朱", "Zhu"], ["高", "Gao"], ["林", "Lin"], ["何", "He"], ["郭", "Guo"], ["罗", "Luo"], ["熊", "Xiong"], ["汪", "Wang"], ["彭", "Peng"], ["程", "Cheng"], ["喻", "Yu"]];
const TITLES = [["女士", "Ms"], ["先生", "Mr"], ["阿姨", "Auntie"], ["师傅", "Master"], ["同学", ""], ["姐", ""], ["哥", ""]];

export function simulate(seed = SIM.seed) {
  const r = mulberry32(seed);
  const shop = new Shop(r);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const wpick = <T extends { w: number }>(a: T[]) => { let x = r() * a.reduce((s, b) => s + b.w, 0); for (const b of a) { x -= b.w; if (x < 0) return b; } return a[a.length - 1]; };
  const days: string[] = [];
  for (let d: string = SIM.start; dayStart(d) < SIM.end; d = addDays(d, 1)) days.push(d);

  type Plan = { idx: number; joinDay: string; seg: Seg; p: number; lapseAt: number; consent: Channel[]; revokeAt: number | null; bday: string | null; nick: [string, string]; m?: Member; key?: string };
  const plans: Plan[] = [];
  for (let i = 0; i < SIM.members; i++) {
    const joinDay = days[Math.min(days.length - 1, Math.floor(Math.pow(r(), 1.7) * days.length))];
    let x = r(), s = SEGS[0];
    for (const g of SEGS) { if (x < g.share) { s = g; break; } x -= g.share; }
    const cx = r();
    const consent: Channel[] = cx < 0.42 ? ["wechat"] : cx < 0.54 ? ["sms"] : cx < 0.6 ? ["wechat", "sms"] : [];
    const sur = pick(SURNAMES), tt = pick(TITLES);
    const enTitle = tt[1] ? `${tt[1]} ${sur[1]}` : `${sur[1]}`;
    plans.push({
      idx: i, joinDay, seg: s.seg, p: s.p * (0.7 + r() * 0.6),
      lapseAt: r() < 0.25 ? dayStart(joinDay) + (30 + r() * 150) * DAY : Infinity,
      consent, revokeAt: consent.length && r() < 0.08 ? dayStart(joinDay) + (10 + r() * 140) * DAY : null,
      bday: r() < 0.65 ? (() => { const mo = 1 + Math.floor(r() * 12); const dd = 1 + Math.floor(r() * [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1]); return `${String(mo).padStart(2, "0")}-${String(dd).padStart(2, "0")}`; })() : null,
      nick: [`${sur[0]}${tt[0]}`, enTitle],
    });
  }
  const planOf = new Map<string, Plan>();
  const remind = (now: number, kind: MsgKind, ids: string[], audience: string) => {
    for (const x of shop.campaign(now, kind, ids, { audience, by: "sim" }).results) {
      const pl = planOf.get(x.m);
      if (!x.r.ok || !pl || r() >= UNSUB_AFTER_REMINDER) continue;
      const at = Math.floor(now + (1 + r() * 2) * DAY);
      if (pl.revokeAt === null || pl.revokeAt > at) pl.revokeAt = at;
    }
  };
  const timeIn = (day: string) => { const s = wpick(SLOTS); return dayStart(day) + (s.from + Math.floor(r() * (s.to - s.from))) * 60_000 + Math.floor(r() * 60) * 1000; };
  const noodles = MENU.items.filter((i) => i.cat === "noodle" || i.cat === "set");
  const sides = MENU.items.filter((i) => i.cat === "snack" || i.cat === "drink" || i.cat === "extra");
  const basket = () => {
    const lines: { itemId: string; specId: string; qty: number }[] = [];
    const main = r() < 0.55 ? MENU.items.find((i) => i.id === "yuzi-zhajiang")! : pick(noodles);
    lines.push({ itemId: main.id, specId: pick(main.specs).id, qty: r() < 0.2 ? 2 : 1 });
    const extra = r() < 0.55 ? 1 + (r() < 0.25 ? 1 : 0) : 0;
    for (let k = 0; k < extra; k++) { const s = pick(sides); lines.push({ itemId: s.id, specId: s.specs[0].id, qty: 1 }); }
    return lines;
  };

  for (const day of days) {
    const d0 = dayStart(day);
    shop.issueAllBirthdays(d0 + 5 * 60_000);
    type Ev = { at: number; run: () => void };
    const evs: Ev[] = [];
    const weekend = [0, 6].includes(weekdayOf(d0));
    for (const pl of plans) {
      if (pl.joinDay === day) {
        const t = timeIn(day);
        evs.push({ at: t, run: () => {
          const o = shop.placeOrder(t, { lines: basket(), src: "sim", mode: r() < 0.75 ? "dine" : "take" });
          if (!o.ok) return;
          const j = shop.join(t + (2 + Math.floor(r() * 10)) * 60_000, { claim: o.order.claim!, src: "sim", taps: 1, nick: pl.nick[0], nickEn: pl.nick[1], seg: pl.seg });
          pl.m = j.member; pl.key = j.key; planOf.set(j.member.id, pl);
          const t2 = t + 15 * 60_000;
          for (const ch of pl.consent) shop.setConsent(j.member, ch, true, t2, "member", ch === "sms" ? `1${pick(["35", "36", "37", "38", "39", "58", "86", "88"])}${String(Math.floor(r() * 1e8)).padStart(8, "0")}` : undefined);
          if (pl.bday) shop.setBirthday(j.member, pl.bday, t2 + 60_000);
        } });
        continue;
      }
      const m = pl.m;
      if (!m || m.status !== "active") continue;
      if (pl.revokeAt !== null && pl.revokeAt >= d0 && pl.revokeAt < d0 + DAY) {
        const at = pl.revokeAt;
        evs.push({ at, run: () => { for (const ch of shop.consents.channels(m.id, at)) shop.setConsent(m, ch, false, at, ch === "sms" && r() < 0.5 ? "sms-reply" : r() < 0.7 ? "unsub-link" : "member-off"); } });
      }
      let p = pl.p * (weekend ? 1.25 : 1);
      const last = shop.gate.lastTo(m.id);
      if (last !== null && d0 - last < 7 * DAY) p *= 1.8;
      if (shop.coupons.some((c) => c.m === m.id && c.status === "open" && c.from <= d0 + DAY && c.to >= d0)) p *= 1.8;
      if (d0 >= pl.lapseAt) p *= 0.08;
      if (r() < p) {
        const t = timeIn(day);
        evs.push({ at: t, run: () => {
          let lines = basket();
          const c = shop.coupons.find((x) => x.m === m.id && x.status === "open" && x.from <= t && t <= x.to);
          let coupon: string | null = null;
          if (c && r() < 0.9) {
            const price = (ls: typeof lines) => ls.reduce((s, l) => s + MENU.items.find((i) => i.id === l.itemId)!.specs.find((x) => x.id === l.specId)!.price * l.qty, 0);
            if (price(lines) < c.min && r() < 0.7) lines.push({ itemId: "lotus-sandwich", specId: "std", qty: 1 });
            if (price(lines) >= c.min) coupon = c.id;
          }
          const bal = shop.balance(m.id, t);
          const blocks = bal >= 100 && r() < 0.55 ? (r() < 0.4 ? "max" : 1) : 0;
          const o = shop.placeOrder(t, { lines, m, coupon, blocks, src: "sim", mode: r() < 0.75 ? "dine" : "take" });
          if (o.ok && r() < 0.012) shop.cancelOrder(o.order, t + 3 * 60_000);
        } });
      }
      if (d0 >= pl.lapseAt && r() < 0.0015) evs.push({ at: d0 + 20 * 3600_000, run: () => shop.leave(m, d0 + 20 * 3600_000) });
    }
    const walkIns = WALK_IN_BASE + Math.floor(r() * WALK_IN_SPREAD);
    for (let k = 0; k < walkIns; k++) {
      const t = timeIn(day);
      evs.push({ at: t, run: () => {
        const placed = shop.placeOrder(t, { lines: basket(), src: "sim", mode: r() < 0.75 ? "dine" : "take" });
        if (placed.ok) placed.order.claim = null;
      } });
    }
    const wd = weekdayOf(d0);
    const active = () => plans.filter((p) => p.m && p.m.status === "active").map((p) => p.m!);
    if (wd === 2) evs.push({ at: d0 + 10.5 * 3600_000, run: () => {
      const now = d0 + 10.5 * 3600_000;
      const ids = active().filter((m) => { const v = [...shop.visitDays(m.id)].sort().at(-1); return v && dayStart(v) <= now - 21 * DAY; }).map((m) => m.id);
      if (ids.length) remind(now, "comeback", ids, "lapsed-21");
    } });
    evs.push({ at: d0 + 10 * 3600_000, run: () => {
      const now = d0 + 10 * 3600_000;
      const ids = shop.coupons.filter((c) => c.kind === "bday" && c.status === "open" && dayOf(c.issuedAt) === day).map((c) => c.m);
      if (ids.length) remind(now, "birthday", ids, "bday-new");
    } });
    if (day.endsWith("-01") || day.endsWith("-15")) evs.push({ at: d0 + 16.5 * 3600_000, run: () => {
      const now = d0 + 16.5 * 3600_000;
      const ids = active().filter((m) => shop.expiringSoon(m.id, now).pts >= 50).map((m) => m.id);
      if (ids.length) remind(now, "points", ids, "points-expiring");
    } });
    evs.sort((a, b) => a.at - b.at);
    for (const e of evs) if (e.at < SIM.end) e.run();
  }
  for (const m of shop.members.values()) shop.settle(m.id, SIM.end);
  return shop;
}
