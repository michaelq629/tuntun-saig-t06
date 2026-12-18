// Scoring item 2 (25 pts): hours and pay totals are correct. Expected numbers were worked out by hand
// (shown next to each case) and are typed in as constants, not computed by the code under test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { paySheet, clockIn, clockOut, startTraining, finishTraining, yuan, hoursText, type Entry } from "../src/pay.ts";
import type { Staff } from "../src/scheduler.ts";

const person = (id: string, hourlyRate: number): Staff => ({
  id, hourlyRate, name: { zh: id, en: id }, maxWeeklyHours: 20, training: [], prefs: { language: "zh", uses: [] }, availability: {},
});
const A = person("A", 30); //    30.00 yuan/h
const B = person("B", 27.5); //  27.50 yuan/h
const C = person("C", 32); //    32.00 yuan/h
const D = person("D", 26); //    26.00 yuan/h
const t = (hhmmss: string, day = "15") => `2026-12-${day}T${hhmmss}+08:00`;

const entries: Entry[] = [
  // A: 09:00-13:00 = 240 min, 14:00-15:30 = 90 min -> 330 min = 5.5 h x 30 = 165.00
  { id: "1", staffId: "A", kind: "shift", start: t("09:00:00"), end: t("13:00:00") },
  { id: "2", staffId: "A", kind: "shift", start: t("14:00:00"), end: t("15:30:00") },
  // B: 09:02-12:47 = 225 min = 3.75 h x 27.5 = 103.125 -> 103.13 (rounded once, half up)
  { id: "3", staffId: "B", kind: "shift", start: t("09:02:00"), end: t("12:47:00") },
  // C: shift 15:00-19:00 = 240 min, paid training 30 min -> 270 min = 4.5 h x 32 = 144.00
  { id: "4", staffId: "C", kind: "shift", start: t("15:00:00"), end: t("19:00:00") },
  { id: "5", staffId: "C", kind: "training", moduleId: "safety", start: t("10:00:20", "16"), end: t("10:30:10", "16") }, // 29m50s -> 30 min
  // D: clocked in, never clocked out -> not paid yet, flagged as 1 open entry
  { id: "6", staffId: "D", kind: "shift", start: t("09:00:00") },
];

test("pay sheet matches hand-checked numbers", () => {
  const { rows, totals } = paySheet([A, B, C, D], entries);
  const r = Object.fromEntries(rows.map((x) => [x.staffId, x]));
  assert.deepEqual([r.A.shiftMinutes, r.A.trainingMinutes, r.A.totalMinutes, r.A.payFen], [330, 0, 330, 16500]);
  assert.deepEqual([r.B.shiftMinutes, r.B.totalMinutes, r.B.payFen], [225, 225, 10313]);
  assert.deepEqual([r.C.shiftMinutes, r.C.trainingMinutes, r.C.totalMinutes, r.C.payFen], [240, 30, 270, 14400]);
  assert.deepEqual([r.D.totalMinutes, r.D.payFen, r.D.openEntries], [0, 0, 1]);
  // Totals: 330 + 225 + 270 = 825 min = 13 h 45 min; 165.00 + 103.13 + 144.00 = 412.13
  assert.equal(totals.totalMinutes, 825);
  assert.equal(hoursText(totals.totalMinutes), "13:45");
  assert.equal(yuan(totals.payFen), "412.13");
  assert.equal(totals.openEntries, 1);
});

test("rate with fen: 3 h 20 min at 31.00 = 103.33; 1 h at 27.50 = 27.50", () => {
  const E = person("E", 31);
  const F = person("F", 27.5);
  const { rows } = paySheet([E, F], [
    { id: "a", staffId: "E", kind: "shift", start: t("09:00:00"), end: t("12:20:00") }, // 200 min x 3100 / 60 = 10333.3 -> 10333
    { id: "b", staffId: "F", kind: "shift", start: t("17:00:00"), end: t("18:00:00") }, // 60 min -> 2750
  ]);
  assert.equal(yuan(rows[0].payFen), "103.33");
  assert.equal(yuan(rows[1].payFen), "27.50");
});

test("clock in, clock out, then pay: 1 h 30 min at 30 = 45.00", () => {
  const list: Entry[] = [];
  assert.equal(clockIn(list, "A", new Date(t("09:00:00"))).ok, true);
  const twice = clockIn(list, "A", new Date(t("09:05:00")));
  assert.deepEqual(twice, { ok: false, code: "already_in" }); // no double clock-in
  assert.equal(clockOut(list, "A", new Date(t("10:30:00"))).ok, true);
  assert.deepEqual(clockOut(list, "A", new Date(t("10:31:00"))), { ok: false, code: "not_in" });
  const { rows } = paySheet([A], list);
  assert.equal(rows[0].totalMinutes, 90);
  assert.equal(yuan(rows[0].payFen), "45.00");
});

test("training check-in records paid minutes and blocks a shift clock-in meanwhile", () => {
  const list: Entry[] = [];
  assert.equal(startTraining(list, "D", "safety", new Date(t("14:00:00"))).ok, true);
  assert.deepEqual(clockIn(list, "D", new Date(t("14:10:00"))), { ok: false, code: "busy_training" });
  assert.deepEqual(finishTraining(list, "D", "greeter", new Date(t("14:20:00"))), { ok: false, code: "not_training" });
  assert.equal(finishTraining(list, "D", "safety", new Date(t("14:30:00"))).ok, true);
  const { rows } = paySheet([D], list);
  assert.deepEqual([rows[0].trainingMinutes, rows[0].payFen], [30, 1300]); // 0.5 h x 26 = 13.00
});
