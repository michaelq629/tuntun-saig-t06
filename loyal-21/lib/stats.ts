import ExcelJS from "exceljs";
import { Shop } from "./engine.ts";
import { RULES, pointsToFen } from "./rules.ts";
import { dayOf, monthOf, hourOf, addDays, isDay, weekdayOf, dayStart } from "./time.ts";
import { yuan } from "./menu.ts";
import type { Member, Order, Seg, Channel } from "./types.ts";

export type Filters = { from: string; to: string; seg?: Seg; ch?: Channel | "none"; status?: "active" | "left"; demo?: boolean };
const SEGS: Seg[] = ["regular", "frequent", "occasional", "trial"];
export function readFilters(q: URLSearchParams, now: number): Filters {
  const today = dayOf(now);
  const to = isDay(q.get("to")) ? q.get("to")! : today;
  const from = isDay(q.get("from")) ? q.get("from")! : addDays(to, -(RULES.repurchaseWindowDays - 1));
  const seg = q.get("seg") as Seg, ch = q.get("ch"), st = q.get("status");
  return {
    from: from <= to ? from : to, to,
    ...(SEGS.includes(seg) ? { seg } : {}),
    ...(ch === "wechat" || ch === "sms" || ch === "none" ? { ch } : {}),
    ...(st === "active" || st === "left" ? { status: st } : {}),
    ...(q.get("demo") === "1" ? { demo: true } : {}),
  };
}
const counts = (o: Order, f: { demo?: boolean }) => o.m !== null && o.status === "done" && !o.test && (f.demo || !o.demo);

function memberMatch(shop: Shop, m: Member, f: Filters, now: number) {
  if (!f.demo && m.demo) return false;
  if (f.seg && m.seg !== f.seg) return false;
  if (f.status && m.status !== f.status) return false;
  if (f.ch) {
    const chs = shop.consents.channels(m.id, now);
    if (f.ch === "none" ? chs.length > 0 : !chs.includes(f.ch)) return false;
  }
  return true;
}

function visitMap(shop: Shop, f: Filters, now: number) {
  const ok = new Set([...shop.members.values()].filter((m) => memberMatch(shop, m, f, now)).map((m) => m.id));
  const map = new Map<string, Set<string>>();
  for (const o of shop.orders) {
    if (!counts(o, f) || !ok.has(o.m!) || o.day < f.from || o.day > f.to) continue;
    const s = map.get(o.m!) ?? new Set<string>();
    s.add(o.day); map.set(o.m!, s);
  }
  return map;
}
export function repurchase(shop: Shop, f: Filters, now: number) {
  const map = visitMap(shop, f, now);
  const den = map.size;
  const num = [...map.values()].filter((s) => s.size >= 2).length;
  return { den, num, rate: den ? num / den : 0, from: f.from, to: f.to };
}

export function trend(shop: Shop, f: Filters, now: number) {
  const out: { month: string; den: number; num: number; rate: number }[] = [];
  const first = shop.orders.length ? shop.orders[0].day.slice(0, 7) : monthOf(now);
  for (let m = first; m <= monthOf(now); m = nextMonth(m)) {
    const from = `${m}-01`, to = lastDay(m);
    const r = repurchase(shop, { ...f, from, to: to > dayOf(now) ? dayOf(now) : to }, now);
    out.push({ month: m, den: r.den, num: r.num, rate: r.rate });
  }
  return out;
}
const nextMonth = (m: string) => { const [y, mo] = m.split("-").map(Number); return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`; };
const lastDay = (m: string) => addDays(`${nextMonth(m)}-01`, -1);
const WEEK_MS = 7 * 86_400_000;
const mondayOf = (day: string) => {
  const wd = weekdayOf(dayStart(day));
  return addDays(day, wd === 0 ? -6 : 1 - wd);
};
const avgPaid = (orders: Order[]) => orders.length ? Math.round(orders.reduce((s, o) => s + o.paid, 0) / orders.length) : 0;

export function cohorts(shop: Shop, f: Filters, now: number) {
  const rows: { month: string; n: number; cells: ({ k: number; num: number; rate: number } | null)[] }[] = [];
  const nowM = monthOf(now);
  const allF = { ...f, from: "2000-01-01", to: dayOf(now) };
  const map = visitMap(shop, allF, now);
  const mem = [...shop.members.values()].filter((m) => memberMatch(shop, m, f, now));
  const months = [...new Set(mem.map((m) => monthOf(m.joinedAt)))].sort();
  for (const jm of months) {
    const group = mem.filter((m) => monthOf(m.joinedAt) === jm);
    const cells: ({ k: number; num: number; rate: number } | null)[] = [];
    let mm = jm;
    for (let k = 0; k <= 6; k++, mm = nextMonth(mm)) {
      if (mm > nowM) { cells.push(null); continue; }
      const num = group.filter((m) => [...(map.get(m.id) ?? [])].some((d) => d.slice(0, 7) === mm && (k > 0 || d > dayOf(m.joinedAt)))).length;
      cells.push({ k, num, rate: group.length ? num / group.length : 0 });
    }
    rows.push({ month: jm, n: group.length, cells });
  }
  return rows;
}

export function hours(shop: Shop, f: Filters, now: number) {
  const ok = new Set([...shop.members.values()].filter((m) => memberMatch(shop, m, f, now)).map((m) => m.id));
  const h = Array.from({ length: 24 }, () => 0);
  for (const o of shop.orders) if (counts(o, f) && ok.has(o.m!) && o.day >= f.from && o.day <= f.to) h[hourOf(o.at)]++;
  return h;
}

export function memberRow(shop: Shop, m: Member, f: Filters, now: number, visits?: Set<string>) {
  const all = [...shop.visitDays(m.id, undefined, undefined, f.demo)].sort();
  const bal = shop.balance(m.id, now);
  const soon = shop.expiringSoon(m.id, now);
  const open = shop.coupons.filter((c) => c.m === m.id && c.status === "open" && c.to >= now);
  const spent = shop.orders.filter((o) => o.m === m.id && counts(o, f)).reduce((s, o) => s + o.paid, 0);
  return {
    id: m.id, code: m.code, nick: m.nick, nickEn: m.nickEn, seg: m.seg, status: m.status, demo: !!m.demo,
    joined: dayOf(m.joinedAt), visitsIn: visits?.size ?? 0, visitsAll: all.length, last: all.at(-1) ?? null,
    points: bal, pointsYuan: pointsToFen(bal) / 100, expiring: soon.pts, coupons: open.length, spent,
    channels: shop.consents.channels(m.id, now), birthday: m.birthday,
    phone: m.phone ? `${m.phone.slice(0, 3)}****${m.phone.slice(-4)}` : null,
  };
}
export function members(shop: Shop, f: Filters, now: number) {
  const map = visitMap(shop, f, now);
  return [...shop.members.values()].filter((m) => memberMatch(shop, m, f, now)).map((m) => memberRow(shop, m, f, now, map.get(m.id)));
}

export function dashboard(shop: Shop, f: Filters, now: number) {
  const rep = repurchase(shop, f, now);
  const ms = [...shop.members.values()].filter((m) => memberMatch(shop, m, f, now));
  const active = ms.filter((m) => m.status === "active");
  const inRange = (t: number) => dayOf(t) >= f.from && dayOf(t) <= f.to;
  const ids = new Set(ms.map((m) => m.id));
  const msgs = shop.gate.messages().filter((x) => ids.has(x.m) && inRange(x.at) && (f.demo || !x.demo));
  const blocked = shop.gate.blocked().filter((b) => ids.has(b.m) && inRange(b.at) && (f.demo || !b.demo));
  const byCh = { wechat: 0, sms: 0, none: 0 };
  for (const m of active) { const c = shop.consents.channels(m.id, now); if (c.includes("wechat")) byCh.wechat++; if (c.includes("sms")) byCh.sms++; if (!c.length) byCh.none++; }
  let liability = 0; for (const m of active) liability += pointsToFen(shop.balance(m.id, now));
  const orders = shop.orders.filter((o) => counts(o, f) && ids.has(o.m!) && o.day >= f.from && o.day <= f.to);
  const usedCoupons = shop.coupons.filter((c) => ids.has(c.m) && c.status === "used" && c.usedAt && inRange(c.usedAt) && (f.demo || !c.demo));
  const issued = shop.coupons.filter((c) => ids.has(c.m) && inRange(c.issuedAt) && (f.demo || !c.demo));
  const backHits = msgs.filter((x) => shop.orders.some((o) => o.m === x.m && counts(o, f) && o.at > x.at && o.at - x.at <= WEEK_MS));
  const back = backHits.length;
  const remindedIds = new Set(msgs.map((x) => x.m));
  const backMembers = new Set(backHits.map((x) => x.m));
  const today = dayOf(now);
  const thisFrom = mondayOf(today);
  const lastFrom = addDays(thisFrom, -7);
  const lastTo = addDays(thisFrom, -1);
  const joinedBetween = (a: string, b: string) => ms.filter((m) => { const d = dayOf(m.joinedAt); return d >= a && d <= b; }).length;
  const revokes = shop.consents.all().filter((c) => c.act === "revoke" && ids.has(c.m) && inRange(c.at) && (f.demo || !c.demo));
  const doneInPeriod = shop.orders.filter((o) => o.status === "done" && !o.test && (f.demo || !o.demo) && o.day >= f.from && o.day <= f.to);
  const memberOrders = doneInPeriod.filter((o) => o.m !== null && ids.has(o.m));
  const guestOrders = doneInPeriod.filter((o) => o.m === null);
  const reasons: Record<string, number> = {};
  for (const b of blocked) reasons[b.reason] = (reasons[b.reason] ?? 0) + 1;
  return {
    filters: f, now, today: dayOf(now),
    repurchase: rep,
    members: { total: ms.length, active: active.length, left: ms.length - active.length, newIn: ms.filter((m) => inRange(m.joinedAt)).length, visited: rep.den },
    orders: { n: orders.length, paid: orders.reduce((s, o) => s + o.paid, 0), avg: orders.length ? Math.round(orders.reduce((s, o) => s + o.paid, 0) / orders.length) : 0, pointsOff: orders.reduce((s, o) => s + o.pointsOff, 0), couponOff: orders.reduce((s, o) => s + o.couponOff, 0) },
    consent: byCh,
    messages: { sent: msgs.length, wechat: msgs.filter((x) => x.ch === "wechat").length, sms: msgs.filter((x) => x.ch === "sms").length, blocked: blocked.length, reasons, back },
    coupons: { issued: issued.length, used: usedCoupons.length },
    analytics: {
      sample: true,
      repurchase: rep,
      newMembers: { thisWeek: joinedBetween(thisFrom, today), lastWeek: joinedBetween(lastFrom, lastTo), thisFrom, thisTo: today, lastFrom, lastTo },
      coupons: { issued: issued.length, redeemed: usedCoupons.length },
      remindedBack: { customers: backMembers.size, reminded: remindedIds.size },
      unsubscribes: { events: revokes.length, people: new Set(revokes.map((c) => c.m)).size },
      spend: { memberAvg: avgPaid(memberOrders), memberOrders: memberOrders.length, guestAvg: avgPaid(guestOrders), guestOrders: guestOrders.length },
    },
    liability,
    audit: shop.gate.audit(),
  };
}

export async function exportXlsx(shop: Shop, f: Filters, now: number, lang: "zh" | "en") {
  const L = (zh: string, en: string) => (lang === "en" ? en : zh);
  const wb = new ExcelJS.Workbook();
  wb.creator = "陶仙居 · 老顾客复购助手";
  const head = (ws: ExcelJS.Worksheet, cols: { h: string; w: number; fmt?: string; right?: boolean }[]) => {
    ws.columns = cols.map((c) => ({ header: c.h, width: c.w, style: c.fmt ? { numFmt: c.fmt } : {} }));
    const r = ws.getRow(1); r.font = { bold: true }; r.height = 22;
    r.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F4" } };
    cols.forEach((c, i) => { if (c.right) ws.getColumn(i + 1).alignment = { horizontal: "right" }; });
    ws.views = [{ state: "frozen", xSplit: 1, ySplit: 1 }];
  };
  const band = (ws: ExcelJS.Worksheet) => ws.eachRow((row, i) => { if (i > 1 && i % 2 === 0) row.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFAFAFB" } }; }); });
  const d = dashboard(shop, f, now);
  const s = wb.addWorksheet(L("概览", "Summary"));
  head(s, [{ h: L("指标", "Metric"), w: 34 }, { h: L("数值", "Value"), w: 18, right: true }, { h: L("怎么算的", "How it is worked out"), w: 80 }]);
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const rows: [string, string | number, string][] = [
    [L("统计期", "Period"), `${f.from} ~ ${f.to}`, L("北京时间，含首尾两天", "Beijing time, both days included")],
    [L("复购率", "Repurchase rate"), pct(d.repurchase.rate), L(`统计期内到店 ≥2 天的会员 ${d.repurchase.num} 人 ÷ 到店 ≥1 天的会员 ${d.repurchase.den} 人；同一天多单算一天，撤销单不算`, `${d.repurchase.num} members who came on 2+ days ÷ ${d.repurchase.den} who came at least once; several orders on one day count as one day; cancelled orders excluded`)],
    [L("本周新入会", "New members this week"), d.analytics.newMembers.thisWeek, L(`北京时间 ${d.analytics.newMembers.thisFrom} 至 ${d.analytics.newMembers.thisTo}；上周（${d.analytics.newMembers.lastFrom} 至 ${d.analytics.newMembers.lastTo}）${d.analytics.newMembers.lastWeek} 人。不跟统计期走`, `Beijing time ${d.analytics.newMembers.thisFrom} to ${d.analytics.newMembers.thisTo}; last week (${d.analytics.newMembers.lastFrom} to ${d.analytics.newMembers.lastTo}) ${d.analytics.newMembers.lastWeek}. Not tied to the selected period`)],
    [L("生日券发出 / 用掉", "Coupons issued / redeemed"), `${d.analytics.coupons.issued} / ${d.analytics.coupons.redeemed}`, L("统计期内发出的张数 / 统计期内核销的张数", "Issued in the period / redeemed in the period")],
    [L("提醒后 7 天内回来的人", "Back within 7 days of a reminder"), d.analytics.remindedBack.customers, L(`统计期内收到提醒的 ${d.analytics.remindedBack.reminded} 人里，提醒之后 7 天内有完成订单的人数，每人只算一次`, `Of ${d.analytics.remindedBack.reminded} people reminded in the period, how many had a completed order within 7 days; each person once`)],
    [L("退订笔数", "Unsubscribes"), d.analytics.unsubscribes.events, L(`涉及 ${d.analytics.unsubscribes.people} 人。关掉开关、点退订、回短信退订、退会都算`, `${d.analytics.unsubscribes.people} people. Switching off, tapping unsubscribe, replying to a text, or leaving all count`)],
    [L("会员客单价（元）", "Member average spend (yuan)"), Number(yuan(d.analytics.spend.memberAvg)), L(`会员 ${d.analytics.spend.memberOrders} 笔；非会员 ${d.analytics.spend.guestOrders} 笔，客单价 ${yuan(d.analytics.spend.guestAvg)} 元。撤销单不算`, `${d.analytics.spend.memberOrders} member orders; ${d.analytics.spend.guestOrders} non-member orders averaging ${yuan(d.analytics.spend.guestAvg)} yuan. Cancelled orders excluded`)],
    [L("会员总数", "Members"), d.members.total, L(`其中在册 ${d.members.active}、已退会 ${d.members.left}`, `${d.members.active} active, ${d.members.left} left`)],
    [L("统计期新入会", "New members in period"), d.members.newIn, L("入会时间在统计期内", "Joined during the period")],
    [L("会员订单数", "Member orders"), d.orders.n, L("统计期内会员下的单，不含撤销单", "Member orders in the period, cancelled excluded")],
    [L("会员实付合计（元）", "Members paid (yuan)"), Number(yuan(d.orders.paid)), L("扣掉券和积分抵扣以后", "After coupons and points")],
    [L("积分抵扣（元）", "Points discounts (yuan)"), Number(yuan(d.orders.pointsOff)), L("100 分抵 5 元", "100 points = 5 yuan")],
    [L("生日券抵扣（元）", "Birthday coupons (yuan)"), Number(yuan(d.orders.couponOff)), L("每张 10 元，满 20 元可用", "10 yuan each, on orders of 20+")],
    [L("同意微信提醒（人）", "Agreed to WeChat reminders"), d.consent.wechat, L("在册会员里，最后一条记录是“同意”", "Active members whose latest record is 'agree'")],
    [L("同意短信提醒（人）", "Agreed to SMS reminders"), d.consent.sms, ""],
    [L("没同意任何提醒（人）", "Agreed to none"), d.consent.none, L("这些会员一条消息也不会收到", "These members receive no messages at all")],
    [L("已发提醒（条）", "Reminders sent"), d.messages.sent, L("每条都对得上发送那一刻的同意记录", "Each matches a consent record valid at the moment of sending")],
    [L("被拦下没发（次）", "Blocked (not sent)"), d.messages.blocked, Object.entries(d.messages.reasons).map(([k, v]) => `${k}: ${v}`).join("，")],
    [L("未用积分折合（元）", "Unused points worth (yuan)"), Number(yuan(d.liability)), L("在册会员积分余额按 100 分 = 5 元折算（不足 100 分不折）", "Active members' balances at 100 points = 5 yuan (remainders under 100 not counted)")],
  ];
  rows.forEach((r) => s.addRow(r));
  band(s);
  const t = wb.addWorksheet(L("复购率按月", "Monthly repurchase"));
  head(t, [{ h: L("月份", "Month"), w: 12 }, { h: L("来过的会员", "Members who came"), w: 18, right: true }, { h: L("来了 ≥2 天", "Came on 2+ days"), w: 16, right: true }, { h: L("复购率", "Rate"), w: 12, fmt: "0.0%", right: true }]);
  for (const r of trend(shop, f, now)) t.addRow([r.month, r.den, r.num, r.rate]);
  band(t);
  const c = wb.addWorksheet(L("入会月份留存", "Cohorts"));
  head(c, [{ h: L("入会月份", "Joined"), w: 12 }, { h: L("人数", "Members"), w: 10, right: true }, ...[0, 1, 2, 3, 4, 5, 6].map((k) => ({ h: k === 0 ? L("当月再来", "Back same month") : L(`第${k}个月`, `Month ${k}`), w: 14, fmt: "0.0%", right: true }))]);
  for (const r of cohorts(shop, f, now)) c.addRow([r.month, r.n, ...r.cells.map((x) => (x ? x.rate : ""))]);
  band(c);
  const mm = wb.addWorksheet(L("会员", "Members"));
  head(mm, [{ h: L("会员码", "Code"), w: 10 }, { h: L("称呼", "Name"), w: 12 }, { h: L("入会日期", "Joined"), w: 12 }, { h: L("状态", "Status"), w: 8 }, { h: L("期内到店天数", "Days in period"), w: 14, right: true }, { h: L("累计到店天数", "Days in total"), w: 14, right: true }, { h: L("最近到店", "Last visit"), w: 12 }, { h: L("积分", "Points"), w: 8, right: true }, { h: L("30天内到期", "Expiring 30d"), w: 12, right: true }, { h: L("可用券", "Coupons"), w: 8, right: true }, { h: L("提醒方式", "Reminders"), w: 14 }]);
  for (const r of members(shop, f, now)) mm.addRow([r.code, lang === "en" ? r.nickEn : r.nick, r.joined, r.status === "active" ? L("在册", "Active") : L("已退会", "Left"), r.visitsIn, r.visitsAll, r.last ?? "", r.points, r.expiring, r.coupons, r.channels.length ? r.channels.map((x) => (x === "wechat" ? L("微信", "WeChat") : L("短信", "SMS"))).join("+") : L("不提醒", "None")]);
  band(mm);
  const cs = wb.addWorksheet(L("同意记录", "Consent log"));
  head(cs, [{ h: L("时间", "Time"), w: 18 }, { h: L("会员码", "Code"), w: 10 }, { h: L("渠道", "Channel"), w: 10 }, { h: L("动作", "Action"), w: 10 }, { h: L("来源", "Source"), w: 14 }]);
  for (const x of shop.consents.all()) { if (!f.demo && x.demo) continue; cs.addRow([fmt(x.at), shop.members.get(x.m)?.code ?? x.m, x.ch, x.act === "grant" ? L("同意", "Agree") : L("退订", "Unsubscribe"), x.src]); }
  const ms = wb.addWorksheet(L("消息记录", "Messages"));
  head(ms, [{ h: L("时间", "Time"), w: 18 }, { h: L("会员码", "Code"), w: 10 }, { h: L("渠道", "Channel"), w: 10 }, { h: L("类型", "Type"), w: 12 }, { h: L("凭哪条同意", "Consent record"), w: 14 }, { h: L("内容", "Text"), w: 80 }]);
  for (const x of shop.gate.messages()) { if (!f.demo && x.demo) continue; ms.addRow([fmt(x.at), shop.members.get(x.m)?.code ?? x.m, x.ch, x.kind, x.consentId, lang === "en" ? x.text.en : x.text.zh]); }
  const os = wb.addWorksheet(L("原始订单", "Raw orders"));
  head(os, [{ h: L("单号", "No."), w: 10 }, { h: L("时间", "Time"), w: 18 }, { h: L("会员码", "Code"), w: 10 }, { h: L("状态", "Status"), w: 10 }, { h: L("原价（元）", "Subtotal"), w: 12, fmt: "0.00", right: true }, { h: L("券（元）", "Coupon"), w: 10, fmt: "0.00", right: true }, { h: L("积分用掉", "Points used"), w: 10, right: true }, { h: L("积分抵（元）", "Points off"), w: 12, fmt: "0.00", right: true }, { h: L("实付（元）", "Paid"), w: 12, fmt: "0.00", right: true }, { h: L("本单积分", "Earned"), w: 10, right: true }]);
  for (const o of shop.orders) { if (!o.m || o.test || (!f.demo && o.demo)) continue; os.addRow([o.no, fmt(o.at), shop.members.get(o.m)?.code ?? "", o.status === "done" ? L("完成", "Done") : L("已撤销", "Cancelled"), o.subtotal / 100, o.couponOff / 100, o.pointsUsed, o.pointsOff / 100, o.paid / 100, o.earned]); }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const fmt = (ms: number) => `${dayOf(ms)} ${new Date(ms + 8 * 3600_000).toISOString().slice(11, 16)}`;
