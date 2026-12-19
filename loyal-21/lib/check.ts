import type { Order, Coupon, Member } from "./types.ts";
import { MENU } from "./menu.ts";

const D = 86_400_000;
const LIFE = 180 * D;
const CST = 8 * 3600_000;
const day = (t: number) => new Date(t + CST).toISOString().slice(0, 10);

export function replayPoints(orders: Order[], memberId: string, now: number) {
  type Ev = { t: number; k: number; f: () => void };
  const lots: { t: number; key: string; left: number }[] = [];
  let expired = 0, problems: string[] = [];
  const expireUpTo = (t: number) => { for (const l of lots) if (l.left > 0 && l.t + LIFE <= t) { expired += l.left; l.left = 0; } };
  const evs: Ev[] = [];
  let k = 0;
  for (const o of orders) {
    if (o.m !== memberId) continue;
    if (o.pointsUsed > 0) evs.push({ t: o.at, k: k++, f: () => {
      expireUpTo(o.at);
      let need = o.pointsUsed;
      for (const l of [...lots].sort((a, b) => a.t - b.t)) { if (!need) break; if (l.left <= 0 || l.t + LIFE <= o.at) continue; const x = Math.min(need, l.left); l.left -= x; need -= x; }
      if (need > 0) problems.push(`${o.no}: 用了 ${o.pointsUsed} 分，但当时余额不够`);
    } });
    if (o.earned > 0 && o.earnedAt !== null) evs.push({ t: o.earnedAt, k: k++, f: () => { expireUpTo(o.earnedAt!); lots.push({ t: o.earnedAt!, key: o.id, left: o.earned }); } });
    if (o.status === "cancelled" && o.cancelledAt !== null) evs.push({ t: o.cancelledAt, k: k++, f: () => {
      expireUpTo(o.cancelledAt!);
      const l = lots.find((x) => x.key === o.id);
      if (l) l.left -= o.earned;
      if (o.pointsUsed) lots.push({ t: o.cancelledAt!, key: `${o.id}-refund`, left: o.pointsUsed });
    } });
  }
  evs.sort((a, b) => a.t - b.t || a.k - b.k);
  for (const e of evs) e.f();
  expireUpTo(now);
  return { balance: lots.reduce((s, l) => s + Math.max(0, l.left), 0), expired, problems };
}

export function checkOrders(orders: Order[], coupons: Coupon[]) {
  const problems: string[] = [];
  const used = new Map<string, number>();
  for (const o of orders) {
    if (o.lines.length) {
      let sum = 0;
      for (const l of o.lines) {
        const price = MENU.items.find((i) => i.id === l.itemId)?.specs.find((s) => s.id === l.specId)?.price;
        if (price !== l.unitPrice) problems.push(`${o.no}: ${l.itemId} 单价和菜单不一致`);
        sum += (price ?? 0) * l.qty;
      }
      if (sum !== o.subtotal) problems.push(`${o.no}: 原价合计不对`);
    }
    if (o.couponId) {
      const c = coupons.find((x) => x.id === o.couponId);
      if (!c) problems.push(`${o.no}: 用了不存在的券`);
      else {
        if (c.m !== o.m) problems.push(`${o.no}: 用了别人的券`);
        if (o.at < c.from || o.at > c.to) problems.push(`${o.no}: 券不在有效期内`);
        if (o.subtotal < c.min) problems.push(`${o.no}: 没满额就用了券`);
        if (o.couponOff !== Math.min(c.value, o.subtotal)) problems.push(`${o.no}: 券抵扣金额不对`);
        if (o.status === "done") used.set(c.id, (used.get(c.id) ?? 0) + 1);
      }
    } else if (o.couponOff) problems.push(`${o.no}: 没有券却有券抵扣`);
    if (o.pointsUsed % 100 !== 0) problems.push(`${o.no}: 积分不是整百`);
    if (o.pointsOff !== (o.pointsUsed / 100) * 500) problems.push(`${o.no}: 积分抵扣金额不对`);
    if (o.pointsOff * 2 > o.subtotal - o.couponOff) problems.push(`${o.no}: 积分抵扣超过一半`);
    if (o.paid !== o.subtotal - o.couponOff - o.pointsOff) problems.push(`${o.no}: 实付不对`);
    if (o.m && o.earned !== Math.floor(o.paid / 100)) problems.push(`${o.no}: 本单积分不对`);
    if (!o.m && (o.earned || o.pointsUsed || o.couponId)) problems.push(`${o.no}: 非会员单不该有积分或券`);
  }
  for (const [id, n] of used) if (n > 1) problems.push(`${id}: 一张券用了 ${n} 次`);
  for (const c of coupons) if (c.status === "used" && !used.has(c.id)) problems.push(`${c.id}: 标成已用，但找不到用它的订单`);
  return problems;
}

export function checkBirthdayCoupons(coupons: Coupon[], members: Member[]) {
  const problems: string[] = [];
  const by = new Map<string, Coupon[]>();
  for (const c of coupons) { const a = by.get(c.m) ?? []; a.push(c); by.set(c.m, a); }
  for (const [m, list] of by) {
    const mem = members.find((x) => x.id === m);
    const years = list.map((c) => c.year);
    if (new Set(years).size !== years.length) problems.push(`${m}: 同一年发了两张生日券`);
    const sorted = [...list].sort((a, b) => a.issuedAt - b.issuedAt);
    for (let i = 1; i < sorted.length; i++) if (sorted[i].issuedAt - sorted[i - 1].issuedAt < 300 * D) problems.push(`${m}: 两张生日券间隔不到 300 天`);
    for (const c of list) {
      if (!mem?.birthday) { problems.push(`${m}: 没填生日却有生日券`); continue; }
      let [mo, d] = mem.birthday.split("-").map(Number);
      const leap = (c.year % 4 === 0 && c.year % 100 !== 0) || c.year % 400 === 0;
      if (mo === 2 && d === 29 && !leap) d = 28;
      const b = Date.UTC(c.year, mo - 1, d) - CST;
      if (c.from !== b - 7 * D || c.to !== b + 8 * D - 1) problems.push(`${c.id}: 有效期不是生日前后 7 天`);
      if (c.issuedAt < c.from || c.issuedAt > c.to) problems.push(`${c.id}: 发券时间不在窗口内`);
      if (c.value !== 1000 || c.min !== 2000) problems.push(`${c.id}: 面额或门槛不对`);
    }
  }
  return problems;
}

export function repurchaseIndependent(orders: Order[], from: string, to: string, allow: (m: string) => boolean) {
  const keys = new Set<string>();
  for (const o of orders) {
    if (o.m === null || o.status !== "done" || o.test || o.demo) continue;
    const d = day(o.at);
    if (d < from || d > to || !allow(o.m)) continue;
    keys.add(`${o.m}|${d}`);
  }
  const per: Record<string, number> = {};
  for (const k of keys) { const m = k.split("|")[0]; per[m] = (per[m] ?? 0) + 1; }
  const den = Object.keys(per).length;
  const num = Object.values(per).filter((n) => n >= 2).length;
  return { den, num, rate: den ? num / den : 0 };
}
