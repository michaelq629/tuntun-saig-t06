import type { L10n, Menu, Order, SoldOutHit } from "./types.ts";
import { cstDayOf, cstDayStart } from "./sample.ts";
import { timing } from "./stats.ts";

const DAY_MS = 24 * 3600_000;
const CST_OFFSET_MS = 8 * 3600_000;
export const TREND_DAYS = 14;
export const WEEK_DAYS = 7;
export const WORST_COUNT = 3;
export const BEST_COUNT = 5;

type Totals = { revenue: number; orders: number; avg: number };
type ItemSales = { itemId: string; name: L10n; qty: number; revenue: number };

const counted = (o: Order) => !o.test && !o.demo && o.status !== "cancelled";
const hourOf = (ms: number) => new Date(ms + CST_OFFSET_MS).getUTCHours();

export function totalsOf(list: Order[]): Totals {
  const revenue = list.reduce((s, o) => s + o.lines.reduce((t, l) => t + l.unitPrice * l.qty, 0), 0);
  return { revenue, orders: list.length, avg: list.length ? Math.round(revenue / list.length) : 0 };
}

const between = (list: Order[], from: number, to: number) => list.filter((o) => o.placedAt >= from && o.placedAt <= to);

function itemSales(menu: Menu, list: Order[]): ItemSales[] {
  const sales = new Map<string, ItemSales>();
  for (const o of list) for (const l of o.lines) {
    const row = sales.get(l.itemId) ?? { itemId: l.itemId, name: l.name, qty: 0, revenue: 0 };
    row.qty += l.qty; row.revenue += l.unitPrice * l.qty; sales.set(l.itemId, row);
  }
  for (const it of menu.items) if (!it.hidden && !sales.has(it.id)) sales.set(it.id, { itemId: it.id, name: it.name, qty: 0, revenue: 0 });
  return [...sales.values()];
}

const isRepeat = (o: Order) => o.mode === "dine" && o.scanSource === "again";

export function ownerAnalytics(opts: { menu: Menu; orders: Order[]; hits: SoldOutHit[]; timingOrders: Order[]; now: number }) {
  const { menu, now } = opts;
  const list = opts.orders.filter(counted);
  const today = cstDayOf(now);
  const todayStart = cstDayStart(today);
  const sinceMidnight = now - todayStart;
  const sameTime = (daysAgo: number) => totalsOf(between(list, todayStart - daysAgo * DAY_MS, todayStart - daysAgo * DAY_MS + sinceMidnight));
  const todayList = between(list, todayStart, now);
  const weekStart = todayStart - WEEK_DAYS * DAY_MS;
  const week = between(list, weekStart, todayStart - 1);

  const daily = Array.from({ length: TREND_DAYS }, (_, k) => {
    const start = todayStart - (TREND_DAYS - 1 - k) * DAY_MS;
    return { day: cstDayOf(start), ...totalsOf(between(list, start, Math.min(now, start + DAY_MS - 1))) };
  });

  const hoursToday = Array.from({ length: 24 }, () => 0);
  for (const o of todayList) hoursToday[hourOf(o.placedAt)]++;
  const hoursWeekAvg = Array.from({ length: 24 }, () => 0);
  for (const o of week) hoursWeekAvg[hourOf(o.placedAt)] += 1 / WEEK_DAYS;
  const peakHour = hoursWeekAvg.reduce((best, n, h) => (n > hoursWeekAvg[best] ? h : best), 0);

  const sales = itemSales(menu, week);
  const ranked = [...sales].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue || a.itemId.localeCompare(b.itemId));
  const best = ranked.slice(0, BEST_COUNT);
  const worst = ranked.filter((s) => menu.items.some((i) => i.id === s.itemId && !i.hidden && i.cat !== "extra")).slice(-WORST_COUNT).reverse();

  const mix = (xs: Order[]) => ({ dine: xs.filter((o) => o.mode === "dine").length, take: xs.filter((o) => o.mode === "take").length });
  const sources = (xs: Order[]) => ({ tap: xs.filter((o) => o.source === "tap").length, helper: xs.filter((o) => o.source === "chat" || o.source === "mixed").length, voice: xs.filter((o) => o.source === "voice").length });

  const hits = opts.hits.filter((h) => !h.test);
  const hitsToday = hits.filter((h) => h.at >= todayStart && h.at <= now);
  const hitsWeek = hits.filter((h) => h.at >= weekStart && h.at < todayStart);
  const hitByItem = new Map<string, number>();
  for (const h of [...hitsToday, ...hitsWeek]) hitByItem.set(h.itemId, (hitByItem.get(h.itemId) ?? 0) + 1);
  const nameOf = (id: string) => menu.items.find((i) => i.id === id)?.name ?? { zh: id, en: id };

  const repeatWeek = week.filter(isRepeat).length;
  const dineWeek = week.filter((o) => o.mode === "dine").length;

  return {
    now, today,
    todaySoFar: totalsOf(todayList), yesterdaySameTime: sameTime(1), lastWeekSameTime: sameTime(7),
    daily, hoursToday, hoursWeekAvg: hoursWeekAvg.map((n) => Math.round(n * 10) / 10), peakHour,
    best, worst,
    mixToday: mix(todayList), mixWeek: mix(week), sourcesWeek: sources(week),
    soldOut: { today: hitsToday.length, week: hitsWeek.length, byItem: [...hitByItem.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([itemId, n]) => ({ itemId, name: nameOf(itemId), n })) },
    repeat: { orders: repeatWeek, dineOrders: dineWeek },
    timing: timing(opts.timingOrders.filter((o) => !o.test && !o.demo && !o.sample)),
    counts: { real: opts.orders.filter((o) => counted(o) && !o.sample).length, sample: opts.orders.filter((o) => counted(o) && o.sample).length },
  };
}
