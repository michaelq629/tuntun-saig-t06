import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateDays } from '../lib/simulate.js';
import { dailyReport, weeklyReport } from '../lib/reports.js';
import { prepSuggestions, ASSUMED_WEATHER_FACTOR, TREND_RANGE } from '../lib/prep.js';
import { addDays, weekStart } from '../lib/dates.js';
import { emptyBook } from '../lib/store.js';

const LAST_DAY = '2026-12-18';
const sim = simulateDays(LAST_DAY);
const book = { ...emptyBook(), entries: sim.entries, days: sim.days };
const days = Object.keys(sim.days);

function independentSum(entries) {
  let revenue = 0;
  let cost = 0;
  for (const e of entries) {
    if (e.kind === 'sale') revenue += e.qty * e.unitPrice;
    else cost += e.amount;
  }
  return { revenue, cost };
}

test('the simulation covers 30 days with sales and purchases every day', () => {
  assert.equal(days.length, 30);
  assert.equal(days[29], LAST_DAY);
  for (const day of days) {
    assert.ok(sim.entries.some((e) => e.day === day && e.kind === 'sale'), day);
    assert.ok(sim.entries.some((e) => e.day === day && e.kind === 'purchase'), day);
    assert.equal(sim.days[day].simulated, true);
  }
});

test('every daily report equals an independent line-by-line sum', () => {
  for (const day of days) {
    const report = dailyReport(book, day);
    const sum = independentSum(sim.entries.filter((e) => e.day === day));
    assert.equal(report.totals.revenue, sum.revenue, day);
    assert.equal(report.totals.cost, sum.cost, day);
    assert.equal(report.totals.net, sum.revenue - sum.cost, day);
    assert.equal(report.sales.reduce((s, l) => s + l.amount, 0), sum.revenue, day);
  }
});

test('every weekly report equals the sum of its days and of its raw lines', () => {
  const starts = [...new Set(days.map(weekStart))];
  for (const start of starts) {
    const report = weeklyReport(book, start);
    const inWeek = sim.entries.filter((e) => e.day >= start && e.day <= addDays(start, 6));
    const sum = independentSum(inWeek);
    assert.equal(report.totals.revenue, sum.revenue, start);
    assert.equal(report.totals.cost, sum.cost, start);
    assert.equal(report.perDay.reduce((s, d) => s + d.revenue, 0), sum.revenue, start);
    const dataDays = new Set(inWeek.map((e) => e.day)).size;
    assert.equal(report.totals.daysWithData, dataDays, start);
    assert.equal(report.totals.avgRevenue, Math.round(sum.revenue / dataDays), start);
  }
});

test('a day with no records reports zeros, not errors', () => {
  const report = dailyReport(book, '2027-01-01');
  assert.deepEqual([report.totals.revenue, report.totals.cost, report.entries.length], [0, 0, 0]);
  assert.equal(report.compare.revenuePct, null);
});

test('prep suggestions follow the published formula and give a reason', () => {
  const prep = prepSuggestions(book, { targetDay: addDays(LAST_DAY, 1) });
  assert.equal(prep.items.length, 13);
  for (const item of prep.items) {
    assert.equal(item.baseDays.length, 4);
    const base = Math.round((item.baseDays.reduce((s, d) => s + d.value, 0) / 4) * 10) / 10;
    assert.equal(item.base, base);
    const f = item.factors;
    assert.equal(item.suggestion, Math.ceil(Math.round(base * f.weather * f.trend * f.temp * f.buffer * 100) / 100));
    assert.match(item.reason.zh, new RegExp(`近 4 个周六平均 ${base}`));
    assert.match(item.reason.zh, new RegExp(`建议备${item.name.zh} ${item.suggestion}`));
    assert.ok(item.reason.en.length > 40);
  }
  assert.ok(prep.trend.value >= TREND_RANGE[0] && prep.trend.value <= TREND_RANGE[1]);
});

test('worse weather lowers the suggestion and the weather source is stated', () => {
  const sunny = prepSuggestions(book, { targetDay: addDays(LAST_DAY, 1), weatherId: 'sunny', tempC: 10 });
  const storm = prepSuggestions(book, { targetDay: addDays(LAST_DAY, 1), weatherId: 'heavy-rain', tempC: 10 });
  const noodles = (p) => p.items.find((i) => i.id === 'noodle').suggestion;
  assert.ok(noodles(storm) < noodles(sunny));
  for (const p of [sunny, storm]) {
    assert.ok(['measured', 'assumed'].includes(p.weatherFactor.source));
    if (p.weatherFactor.source === 'assumed') assert.equal(p.weatherFactor.value, ASSUMED_WEATHER_FACTOR[p.weather.id]);
  }
});

test('cold days raise hot drinks only', () => {
  const mild = prepSuggestions(book, { targetDay: addDays(LAST_DAY, 1), weatherId: 'sunny', tempC: 10 });
  const cold = prepSuggestions(book, { targetDay: addDays(LAST_DAY, 1), weatherId: 'sunny', tempC: 1 });
  const get = (p, id) => p.items.find((i) => i.id === id);
  assert.ok(get(cold, 'eggWine').suggestion > get(mild, 'eggWine').suggestion);
  assert.ok(get(cold, 'mungBean').suggestion < get(mild, 'mungBean').suggestion);
  assert.equal(get(cold, 'noodle').suggestion, get(mild, 'noodle').suggestion);
});

test('a brand-new ledger gets no prep suggestions instead of made-up numbers', () => {
  const prep = prepSuggestions(emptyBook(), { targetDay: '2026-12-19' });
  assert.equal(prep.items.length, 0);
});
