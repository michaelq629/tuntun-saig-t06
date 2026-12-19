import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveClock, setActuals } from '../lib/events.mjs';
import { seedSignups, seedEventDay } from '../lib/sample-event.mjs';
import { computeSummary, buildSummaryPdf } from '../lib/summary.mjs';
import { buildPlanPdf } from '../lib/plan-pdf.mjs';
import { eventNow } from '../lib/events.mjs';
import { makeEvent, NOW } from './helpers.mjs';

test('the wrap-up is locked until the event ends', () => {
  const event = makeEvent();
  assert.equal(computeSummary(event, NOW).isReady, false);
});

test('rubric 15: the wrap-up fits on one A4 page in both languages, before and after deletion', async () => {
  const event = makeEvent();
  seedSignups(event, NOW);
  moveClock(event, 'end', NOW);
  seedEventDay(event, NOW);
  const summary = computeSummary(event, eventNow(event, NOW));
  assert.equal(summary.isReady, true);
  assert.equal(summary.attendancePercent, Math.round((summary.stats.checkedInSeats / summary.stats.confirmedSeats) * 100));
  assert.equal(summary.feedback.count, 9);
  for (const lang of ['zh', 'en']) assert.equal((await buildSummaryPdf(event, summary, lang)).pages, 1);
  moveClock(event, 'purge', NOW);
  const afterPurge = computeSummary(event, eventNow(event, NOW));
  assert.equal(afterPurge.stats.checkedInSeats, summary.stats.checkedInSeats);
  assert.equal((await buildSummaryPdf(event, afterPurge, 'zh')).pages, 1);
});

test('budget vs actual uses entered amounts and planned ones for blanks', () => {
  const event = makeEvent();
  setActuals(event, { refreshments: 300, materials: '', unknown: 5 });
  const budget = computeSummary(event, NOW).budget;
  const planned = event.plan.budget.lines.find((line) => line.id === 'refreshments').amount;
  assert.equal(budget.difference, 300 - planned);
  assert.equal(budget.entered, 1);
  assert.throws(() => setActuals(event, { refreshments: -5 }));
});

test('the plan PDF carries every section', async () => {
  const event = makeEvent();
  const { pages, bytes } = await buildPlanPdf(event, 'zh', NOW);
  assert.ok(pages >= 3);
  assert.ok(bytes.length > 10_000);
});

test('with no check-ins the wrap-up says so instead of showing 0% turnout', async () => {
  const event = makeEvent();
  seedSignups(event, NOW);
  moveClock(event, 'end', NOW);
  const summary = computeSummary(event, eventNow(event, NOW));
  assert.equal(summary.attendancePercent, null);
  assert.ok(summary.insights.improve.some((item) => /还没有签到数据/.test(item.zh)));
  assert.equal((await buildSummaryPdf(event, summary, 'zh')).pages, 1);
});
