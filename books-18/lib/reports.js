import { saleItemById, ingredientById } from './catalog.js';
import { addDays, weekStart, weekdayIndex, dayRange } from './dates.js';
import { portionsFor } from './recipes.js';

function nameOf(entry) {
  if (entry.kind === 'sale') {
    const item = saleItemById(entry.itemId);
    const spec = item?.specs.find((s) => s.id === entry.specId);
    return { name: item?.name ?? { zh: entry.itemId, en: entry.itemId }, specName: item && item.specs.length > 1 ? spec?.name ?? null : null };
  }
  const ing = ingredientById(entry.itemId);
  return { name: ing?.name ?? { zh: entry.itemId, en: entry.itemId }, specName: null };
}

export function describeEntry(entry) {
  return { ...entry, ...nameOf(entry) };
}

function groupLines(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const key = `${entry.kind}|${entry.itemId}|${entry.specId ?? ''}|${entry.unit}`;
    const group = groups.get(key) ?? { kind: entry.kind, itemId: entry.itemId, specId: entry.specId ?? null, unit: entry.unit, qty: 0, amount: 0, lines: 0, ...nameOf(entry) };
    group.qty = Math.round((group.qty + entry.qty) * 1000) / 1000;
    group.amount += entry.amount;
    group.lines += 1;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.amount - a.amount);
}

const sumAmount = (entries, kind) => entries.filter((e) => e.kind === kind).reduce((sum, e) => sum + e.amount, 0);

export function dayTotals(entries) {
  const revenue = sumAmount(entries, 'sale');
  const cost = sumAmount(entries, 'purchase');
  const noodles = Math.round((portionsFor(entries).noodle ?? 0) * 10) / 10;
  return { revenue, cost, net: revenue - cost, noodles, entryCount: entries.length };
}

const entriesOn = (book, day) => book.entries.filter((e) => e.day === day);

const changePct = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 1000) / 10 : null);

export function dailyReport(book, day) {
  const entries = entriesOn(book, day).sort((a, b) => a.at - b.at);
  const totals = dayTotals(entries);
  const lastWeekDay = addDays(day, -7);
  const lastWeek = dayTotals(entriesOn(book, lastWeekDay));
  const lines = groupLines(entries);
  return {
    day,
    weekday: weekdayIndex(day),
    weather: book.days[day] ?? null,
    totals,
    sales: lines.filter((l) => l.kind === 'sale'),
    purchases: lines.filter((l) => l.kind === 'purchase'),
    topItem: lines.find((l) => l.kind === 'sale') ?? null,
    compare: { day: lastWeekDay, revenue: lastWeek.revenue, hasData: lastWeek.entryCount > 0, revenuePct: lastWeek.entryCount ? changePct(totals.revenue, lastWeek.revenue) : null },
    entries: entries.map(describeEntry),
  };
}

export function weeklyReport(book, day) {
  const start = weekStart(day);
  const days = dayRange(start, 7);
  const entries = book.entries.filter((e) => e.day >= start && e.day <= days[6]);
  const perDay = days.map((d) => ({ day: d, weekday: weekdayIndex(d), weather: book.days[d] ?? null, ...dayTotals(entries.filter((e) => e.day === d)) }));
  const withData = perDay.filter((d) => d.entryCount > 0);
  const totals = dayTotals(entries);
  const previousStart = addDays(start, -7);
  const previousEntries = book.entries.filter((e) => e.day >= previousStart && e.day < start);
  const previous = dayTotals(previousEntries);
  const previousDays = new Set(previousEntries.map((e) => e.day)).size;
  const best = withData.reduce((a, b) => (b.revenue > (a?.revenue ?? -1) ? b : a), null);
  const worst = withData.reduce((a, b) => (b.revenue < (a?.revenue ?? Infinity) ? b : a), null);
  const lines = groupLines(entries);
  return {
    start,
    end: days[6],
    perDay,
    totals: { ...totals, daysWithData: withData.length, avgRevenue: withData.length ? Math.round(totals.revenue / withData.length) : 0 },
    best,
    worst,
    sales: lines.filter((l) => l.kind === 'sale'),
    purchases: lines.filter((l) => l.kind === 'purchase'),
    compare: {
      start: previousStart,
      revenue: previous.revenue,
      days: previousDays,
      avgRevenuePct: previousDays && withData.length ? changePct(totals.revenue / withData.length, previous.revenue / previousDays) : null,
    },
  };
}

export function ledgerSpan(book) {
  const days = [...new Set(book.entries.map((e) => e.day))].sort();
  return { first: days[0] ?? null, last: days[days.length - 1] ?? null, days: days.length, entries: book.entries.length };
}
