import { Shop } from "./engine.ts";
import { cst, dayOf } from "./time.ts";
import { replayPoints, checkOrders, checkBirthdayCoupons, repurchaseIndependent } from "./check.ts";
import { repurchase, trend, readFilters, type Filters } from "./stats.ts";
import { mulberry32 } from "./sim.ts";
import { MENU } from "./menu.ts";
import type { Member } from "./types.ts";

type Step = { zh: string; en: string; expect: string | number; got: string | number; ok: boolean };
const step = (zh: string, en: string, expect: string | number, got: string | number): Step => ({ zh, en, expect, got, ok: String(expect) === String(got) });
const H = 3600_000, D = 24 * H;

export function judgeScenario() {
  const s = new Shop(mulberry32(7));
  const T0 = cst(2026, 12, 1, 12, 0);
  const steps: Step[] = [];
  const o1 = s.placeOrder(T0, { lines: [{ itemId: "yuzi-zhajiang", specId: "l", qty: 1 }, { itemId: "lu-egg", specId: "std", qty: 1 }] });
  const j = s.join(T0 + 3 * 60_000, { claim: o1.ok ? o1.order.claim! : "", taps: 1, src: "after-order" });
  const m = j.member;
  steps.push(step("先点单 ¥22 再入会：这一单补记积分", "Order ¥22, then join: this order earns points", 22, s.balance(m.id, T0 + 4 * 60_000)));
  s.placeOrder(T0 + D, { lines: [{ itemId: "set-duo", specId: "std", qty: 2 }], m });
  steps.push(step("第 2 天点双人套餐 ×2（¥104）后余额", "Day 2: two Sets for two (¥104) — balance", 126, s.balance(m.id, T0 + D + 60_000)));
  const r3 = s.placeOrder(T0 + 2 * D, { lines: [{ itemId: "yuzi-zhajiang", specId: "s", qty: 1 }], m, blocks: 2 });
  steps.push(step("¥16 的单想用 200 分抵 ¥10", "Use 200 points (¥10) on a ¥16 order", "拒绝 refused", r3.ok ? "通过 accepted" : "拒绝 refused"));
  const r4 = s.placeOrder(T0 + 2 * D, { lines: [{ itemId: "yuzi-zhajiang", specId: "s", qty: 1 }], m, blocks: 1 });
  steps.push(step("改用 100 分：实付（分）", "Use 100 points instead: paid (fen)", 1100, r4.ok ? r4.order.paid : "—"));
  steps.push(step("这一单积分", "Points earned on it", 11, r4.ok ? r4.order.earned : "—"));
  steps.push(step("余额 = 126 − 100 + 11", "Balance = 126 − 100 + 11", 37, s.balance(m.id, T0 + 2 * D + 60_000)));
  const b = s.setBirthday(m, "12-06", T0 + 3 * D);
  steps.push(step("12 月 4 日填生日 12-06：发券面额（分）", "Dec 4, birthday set to 12-06: coupon value (fen)", 1000, b.ok && b.coupon ? b.coupon.value : "—"));
  steps.push(step("券有效期", "Coupon valid", "2026-11-29 ~ 2026-12-13", b.ok && b.coupon ? `${dayOf(b.coupon.from)} ~ ${dayOf(b.coupon.to)}` : "—"));
  const cid = b.ok && b.coupon ? b.coupon.id : "";
  const r6 = s.placeOrder(T0 + 3 * D + H, { lines: [{ itemId: "yuzi-zhajiang", specId: "s", qty: 1 }], m, coupon: cid });
  steps.push(step("¥16 的单用满 ¥20 的券", "Use the ¥20-minimum coupon on ¥16", "拒绝 refused", r6.ok ? "通过 accepted" : "拒绝 refused"));
  const r7 = s.placeOrder(T0 + 3 * D + H, { lines: [{ itemId: "beef-yuzi", specId: "l", qty: 1 }], m, coupon: cid });
  steps.push(step("¥26 的单用券：实付（分）", "Coupon on ¥26: paid (fen)", 1600, r7.ok ? r7.order.paid : "—"));
  steps.push(step("余额 = 37 + 16", "Balance = 37 + 16", 53, s.balance(m.id, T0 + 3 * D + 2 * H)));
  const r8 = s.placeOrder(T0 + 3 * D + 2 * H, { lines: [{ itemId: "beef-yuzi", specId: "l", qty: 1 }], m, coupon: cid });
  steps.push(step("同一张券再用一次", "Use the same coupon again", "拒绝 refused", r8.ok ? "通过 accepted" : "拒绝 refused"));
  const again = s.issueBirthday(m, T0 + 5 * D);
  const change = s.setBirthday(m, "12-20", T0 + 5 * D);
  steps.push(step("同一年再发生日券 / 改生日", "Issue again this year / change birthday", "不发 none / 拒绝 refused", `${again ? "发了 issued" : "不发 none"} / ${change.ok ? "改了 changed" : "拒绝 refused"}`));
  steps.push(step("2027-06-01 0 点余额（12/2 那批剩的 26 分已过期）", "Balance on 2027-06-01 (the 26 left from Dec 2 expired)", 27, s.balance(m.id, cst(2027, 6, 1))));
  steps.push(step("2027-06-03 余额（全部满 180 天）", "Balance on 2027-06-03 (all 180 days old)", 0, s.balance(m.id, cst(2027, 6, 3))));
  s.issueBirthday(m, cst(2027, 11, 29, 0, 0, 1));
  steps.push(step("2027 年生日前 7 天：累计生日券张数", "7 days before the 2027 birthday: coupons in total", 2, s.coupons.filter((c) => c.m === m.id).length));
  const c27 = s.coupons.find((c) => c.year === 2027)!;
  const r12 = s.placeOrder(cst(2027, 12, 14, 12), { lines: [{ itemId: "beef-yuzi", specId: "l", qty: 1 }], m, coupon: c27?.id });
  steps.push(step("2027-12-14 用已过期的生日券", "Use the expired coupon on 2027-12-14", "拒绝 refused", r12.ok ? "通过 accepted" : "拒绝 refused"));
  const rp = replayPoints(s.orders, m.id, cst(2027, 6, 3));
  steps.push(step("独立重放（只看订单）算出的 2027-06-03 余额", "Independent replay (orders only): balance on 2027-06-03", 0, rp.balance));
  steps.push(step("逐单核对的问题数", "Problems found checking every order", 0, checkOrders(s.orders, s.coupons).length + checkBirthdayCoupons(s.coupons, [m]).length));
  return { steps, pass: steps.filter((x) => x.ok).length, total: steps.length };
}

export function judgeBirthday() {
  const steps: Step[] = [];
  const mk = (s: Shop, at: number) => s.join(at, { taps: 1 }).member;
  {
    const s = new Shop(mulberry32(1)); const t = cst(2026, 12, 28, 9); const m = mk(s, t);
    s.setBirthday(m, "01-03", t);
    steps.push(step("1 月 3 日生日，12 月 28 日入会：发哪一年的券", "Birthday Jan 3, joined Dec 28: coupon for which year", 2027, s.coupons[0]?.year ?? "—"));
    for (let k = 0; k < 30; k++) s.issueAllBirthdays(t + k * H);
    steps.push(step("之后 30 小时里每小时再发一次：总张数", "Re-run issuing hourly for 30 hours: total coupons", 1, s.coupons.length));
  }
  {
    const s = new Shop(mulberry32(2)); const t = cst(2027, 2, 22, 9); const m = mk(s, t);
    s.setBirthday(m, "02-29", t);
    steps.push(step("2 月 29 日生日，2027 年（平年）券有效期", "Feb 29 birthday in 2027 (not a leap year): valid", "2027-02-21 ~ 2027-03-07", s.coupons[0] ? `${dayOf(s.coupons[0].from)} ~ ${dayOf(s.coupons[0].to)}` : "—"));
  }
  {
    const s = new Shop(mulberry32(3)); const t = cst(2026, 12, 18, 9); const m = mk(s, t);
    s.setBirthday(m, "03-15", t);
    const before = s.coupons.length;
    s.issueAllBirthdays(cst(2027, 3, 8, 0, 5));
    steps.push(step("3 月 15 日生日：12 月填时 / 3 月 8 日", "Birthday Mar 15: when set in Dec / on Mar 8", "0 / 1", `${before} / ${s.coupons.length}`));
  }
  {
    const s = new Shop(mulberry32(4)); const t = cst(2026, 12, 18, 9); const m = mk(s, t);
    s.setBirthday(m, "06-01", t); s.leave(m, t + H);
    s.issueAllBirthdays(cst(2027, 5, 26));
    steps.push(step("已退会的会员到生日也不发券", "Members who left get no birthday coupon", 0, s.coupons.length));
  }
  return { steps, pass: steps.filter((x) => x.ok).length, total: steps.length };
}

export function judgeFuzz(n: number, seed: number) {
  const r = mulberry32(seed);
  const s = new Shop(r);
  const t0 = cst(2026, 1, 1, 8);
  const items = MENU.items.flatMap((i) => i.specs.map((sp) => ({ itemId: i.id, specId: sp.id })));
  let ops = 0, refusedOk = 0, wronglyAccepted = 0;
  const ms: Member[] = [];
  for (let k = 0; k < n; k++) {
    const m = s.join(t0 + Math.floor(r() * 30) * D, { taps: 1 }).member;
    if (r() < 0.7) s.setBirthday(m, `${String(1 + Math.floor(r() * 12)).padStart(2, "0")}-${String(1 + Math.floor(r() * 28)).padStart(2, "0")}`, m.joinedAt);
    ms.push(m);
    let t = m.joinedAt + H;
    const visits = 3 + Math.floor(r() * 25);
    for (let v = 0; v < visits; v++) {
      t += Math.floor((1 + r() * 30) * D);
      s.issueBirthday(m, t);
      const lines = Array.from({ length: 1 + Math.floor(r() * 3) }, () => ({ ...items[Math.floor(r() * items.length)], qty: 1 + Math.floor(r() * 3) }));
      const open = s.coupons.find((c) => c.m === m.id && c.status === "open" && c.from <= t && t <= c.to);
      const tryBad = r() < 0.2;
      const used = s.coupons.find((c) => c.status === "used");
      const other = s.coupons.find((c) => c.m !== m.id && c.status === "open");
      const bad = tryBad ? [{ blocks: 99 }, { coupon: other?.id ?? "nope" }, { coupon: used?.id ?? "nope" }][Math.floor(r() * 3)] : null;
      const res = bad ? s.placeOrder(t, { lines, m, ...bad }) : s.placeOrder(t, { lines, m, coupon: open && r() < 0.8 ? open.id : null, blocks: r() < 0.5 ? "max" : r() < 0.5 ? 1 : 0 });
      ops++;
      if (bad) { if (res.ok) wronglyAccepted++; else refusedOk++; }
      if (res.ok && r() < 0.03) s.cancelOrder(res.order, t + 60_000);
    }
  }
  const end = cst(2027, 12, 31);
  let mismatches = 0; const examples: unknown[] = [];
  for (const m of ms) {
    const a = s.balance(m.id, end), b = replayPoints(s.orders, m.id, end);
    if (a !== b.balance || b.problems.length) { mismatches++; if (examples.length < 3) examples.push({ m: m.id, engine: a, replay: b.balance, problems: b.problems.slice(0, 2) }); }
  }
  const problems = [...checkOrders(s.orders, s.coupons), ...checkBirthdayCoupons(s.coupons, ms)];
  const neg = ms.filter((m) => s.ledger.filter((e) => e.m === m.id).reduce((x, e) => x + e.pts, 0) < 0).length;
  return {
    seed, members: n, orders: s.orders.length, ops, ledger: s.ledger.length, coupons: s.coupons.length,
    couponsUsed: s.coupons.filter((c) => c.status === "used").length, redeemed: s.ledger.filter((e) => e.kind === "redeem").length, expired: s.ledger.filter((e) => e.kind === "expire").length,
    mismatches, problems: problems.length, problemExamples: problems.slice(0, 3), examples, refusedOk, wronglyAccepted, negative: neg,
  };
}

export function judgeLedgerAudit(s: Shop, now: number) {
  let mismatches = 0; const examples: unknown[] = [];
  for (const m of s.members.values()) {
    const a = s.balance(m.id, now), b = replayPoints(s.orders, m.id, now);
    if (a !== b.balance) { mismatches++; if (examples.length < 3) examples.push({ code: m.code, engine: a, replay: b.balance }); }
  }
  const problems = [...checkOrders(s.orders, s.coupons), ...checkBirthdayCoupons(s.coupons, [...s.members.values()])];
  return {
    members: s.members.size, orders: s.orders.length, memberOrders: s.orders.filter((o) => o.m).length, ledger: s.ledger.length,
    earn: s.ledger.filter((e) => e.kind === "earn").length, redeem: s.ledger.filter((e) => e.kind === "redeem").length, expire: s.ledger.filter((e) => e.kind === "expire").length,
    coupons: s.coupons.length, couponsUsed: s.coupons.filter((c) => c.status === "used").length,
    mismatches, examples, problems: problems.length, problemExamples: problems.slice(0, 5),
  };
}

export function judgeRepurchase(s: Shop, now: number) {
  const today = dayOf(now);
  const windows: { label: { zh: string; en: string }; f: Filters }[] = [
    { label: { zh: "最近 7 天", en: "Last 7 days" }, f: readFilters(new URLSearchParams({ from: dayOf(now - 6 * D), to: today }), now) },
    { label: { zh: "最近 30 天", en: "Last 30 days" }, f: readFilters(new URLSearchParams(), now) },
    { label: { zh: "最近 90 天", en: "Last 90 days" }, f: readFilters(new URLSearchParams({ from: dayOf(now - 89 * D), to: today }), now) },
    { label: { zh: "全部（6 月 1 日起）", en: "All (since Jun 1)" }, f: readFilters(new URLSearchParams({ from: "2026-06-01", to: today }), now) },
  ];
  const allow = (id: string) => !s.members.get(id)?.demo;
  const rows = windows.map((w) => {
    const a = repurchase(s, w.f, now), b = repurchaseIndependent(s.orders, w.f.from, w.f.to, allow);
    return { label: w.label, from: w.f.from, to: w.f.to, engine: a, independent: b, ok: a.num === b.num && a.den === b.den };
  });
  const months = trend(s, readFilters(new URLSearchParams(), now), now).map((r) => {
    const to = r.month === today.slice(0, 7) ? today : dayOf(cst(Number(r.month.slice(0, 4)), Number(r.month.slice(5)) + 1, 1) - D);
    const b = repurchaseIndependent(s.orders, `${r.month}-01`, to, allow);
    return { month: r.month, engine: r, independent: b, ok: r.num === b.num && r.den === b.den };
  });
  return { rows, months, planted: planted(), allOk: rows.every((x) => x.ok) && months.every((x) => x.ok) };
}

export function planted() {
  const s = new Shop(mulberry32(9));
  const J = cst(2026, 11, 1, 10);
  const mk = (nick: string) => s.join(J, { nick, nickEn: nick, taps: 1 }).member;
  const at = (mo: number, d: number, h = 12) => cst(2026, mo, d, h);
  const L = [{ itemId: "yuzi-zhajiang", specId: "s", qty: 1 }];
  const who = { A: mk("A"), B: mk("B"), C: mk("C"), D: mk("D"), E: mk("E"), F: mk("F"), G: mk("G") };
  const o = (m: Member, t: number, extra: object = {}) => s.placeOrder(t, { lines: L, m, ...extra });
  o(who.A, at(12, 3, 12)); o(who.A, at(12, 3, 18));
  o(who.B, at(12, 3)); o(who.B, at(12, 10));
  o(who.C, at(12, 5)); const c2 = o(who.C, at(12, 12)); if (c2.ok) s.cancelOrder(c2.order, at(12, 12, 13));
  o(who.D, at(11, 28)); o(who.D, at(12, 6));
  o(who.E, at(12, 2)); o(who.E, at(12, 9)); o(who.E, at(12, 20));
  o(who.F, at(11, 10));
  o(who.G, at(12, 4), { test: true }); o(who.G, at(12, 8), { test: true });
  const f: Filters = { from: "2026-12-01", to: "2026-12-30" };
  const r = repurchase(s, f, at(12, 31));
  const ind = repurchaseIndependent(s.orders, f.from, f.to, () => true);
  const cases = [
    { who: "A", zh: "同一天中午、晚上各一单 → 只算 1 天，不算复购", en: "Lunch and dinner on the same day → 1 day, not a repurchase", expect: false },
    { who: "B", zh: "12/3、12/10 各来一次 → 复购", en: "Came Dec 3 and Dec 10 → repurchase", expect: true },
    { who: "C", zh: "第二单撤销了 → 只算 1 天", en: "Second order cancelled → 1 day only", expect: false },
    { who: "D", zh: "一次在 11/28（统计期外）→ 期内只 1 天", en: "One visit on Nov 28 (outside the period) → 1 day in period", expect: false },
    { who: "E", zh: "来了 3 天 → 复购", en: "Came on 3 days → repurchase", expect: true },
    { who: "F", zh: "统计期内没来 → 不进分母", en: "Didn't come in the period → not counted at all", expect: null },
    { who: "G", zh: "两单都是自动测试单 → 不算", en: "Both orders are automated tests → not counted", expect: null },
  ];
  return { expect: { den: 5, num: 2, rate: 0.4 }, engine: { den: r.den, num: r.num, rate: r.rate }, independent: ind, cases, ok: r.den === 5 && r.num === 2 && ind.den === 5 && ind.num === 2 };
}
