// Scoring item 1 (30 pts): every shift fits the person's available hours. Zero violations across all 20 staff.
// The availability check below is written separately from the scheduler on purpose, so the test does not
// trust the code it is testing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildSchedule, validateSchedule, plannedHours, neededMinutesPerDay, type Cafe, type Staff, type Shift } from "../src/scheduler.ts";

const cafe: Cafe = JSON.parse(readFileSync(new URL("../data/cafe.json", import.meta.url), "utf8"));
const staff: Staff[] = JSON.parse(readFileSync(new URL("../data/staff.json", import.meta.url), "utf8")).staff;
const MONDAY = "2026-12-14";

// Independent check: "HH:MM" strings compared as minutes, window must contain the whole shift.
function minutes(t: string) { return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)); }
function outsideAvailability(shifts: Shift[], people: Staff[]) {
  const bad: string[] = [];
  for (const sh of shifts) {
    const p = people.find((x) => x.id === sh.staffId)!;
    const windows = p.availability[sh.day] ?? [];
    const fits = windows.some(([a, b]) => minutes(a) <= minutes(sh.start) && minutes(sh.end) <= minutes(b));
    if (!fits) bad.push(`${p.id} ${sh.day} ${sh.start}-${sh.end}`);
  }
  return bad;
}

const { shifts, gaps } = buildSchedule(staff, cafe, MONDAY);

test("sample data has 20 fictional staff, each with hours, a rate and a training status", () => {
  assert.equal(staff.length, 20);
  for (const s of staff) {
    assert.ok(Object.keys(s.availability).length > 0, `${s.id} has available hours`);
    assert.ok(s.hourlyRate > 0, `${s.id} has an hourly rate`);
    assert.ok(Array.isArray(s.training), `${s.id} has a training status`);
  }
});

test("every shift fits the person's available hours: 0 violations across all 20 staff", () => {
  const bad = outsideAvailability(shifts, staff);
  const perPerson = staff.map((s) => ({ id: s.id, shifts: shifts.filter((x) => x.staffId === s.id).length, violations: bad.filter((b) => b.startsWith(s.id + " ")).length }));
  console.log(`  checked ${shifts.length} shifts for ${staff.length} staff:`, perPerson.map((p) => `${p.id}:${p.shifts}/${p.violations}`).join(" "));
  assert.deepEqual(bad, []);
  assert.ok(shifts.length > 50, "the week is actually staffed");
});

test("the availability check is not a rubber stamp: it catches a planted bad shift", () => {
  const planted: Shift = { staffId: "s01", day: "sat", date: "2026-12-19", station: "greeter", start: "09:00", end: "11:00", minutes: 120 };
  assert.deepEqual(outsideAvailability([planted], staff), ["s01 sat 09:00-11:00"]); // s01 has no Saturday hours
  const late: Shift = { ...planted, day: "mon", start: "12:00", end: "14:00" }; // s01 Monday is 09:00-13:00
  assert.equal(outsideAvailability([late], staff).length, 1);
  assert.ok(validateSchedule(staff, cafe, [planted]).some((v) => v.rule === "outside-availability"));
});

test("full rule check passes: training, 1-4 h shifts, 4 h/day, weekly limits, no double booking", () => {
  assert.deepEqual(validateSchedule(staff, cafe, shifts), []);
});

test("nobody is scheduled on a robot they have not finished training for", () => {
  for (const sh of shifts) {
    const p = staff.find((x) => x.id === sh.staffId)!;
    const st = cafe.stations.find((x) => x.id === sh.station)!;
    for (const m of st.requires) assert.ok(p.training.includes(m), `${p.id} on ${st.id} has ${m}`);
  }
  assert.equal(shifts.filter((x) => x.staffId === "s20").length, 0, "s20 has not started training yet");
});

test("every opening hour is either covered once or listed as a gap", () => {
  const coveredMinutes = shifts.reduce((n, x) => n + x.minutes, 0);
  const gapMinutes = gaps.reduce((n, g) => n + minutes(g.end) - minutes(g.start), 0);
  const needed = cafe.days.length * neededMinutesPerDay(cafe);
  assert.equal(coveredMinutes + gapMinutes, needed);
});

test("planned hours add up to the shifts", () => {
  const plan = plannedHours(staff, shifts);
  assert.equal(plan.reduce((n, p) => n + p.minutes, 0), shifts.reduce((n, x) => n + x.minutes, 0));
});

test("same input gives the same schedule (deterministic)", () => {
  assert.deepEqual(buildSchedule(staff, cafe, MONDAY), { shifts, gaps });
});

test("after a person finishes training they can be scheduled", () => {
  const trained = staff.map((s) => (s.id === "s20" ? { ...s, training: ["safety", "greeter"] } : s));
  const again = buildSchedule(trained, cafe, MONDAY);
  assert.deepEqual(validateSchedule(trained, cafe, again.shifts), []);
  assert.deepEqual(outsideAvailability(again.shifts, trained), []);
});

test("pay rates follow the stated formula: base + per-robot premium (+ mentor bonus)", () => {
  const pp = cafe.payPolicy!;
  for (const s of staff) {
    const robots = cafe.stations.filter((st) => !st.hours && st.requires.every((m) => s.training.includes(m))).length;
    assert.equal(s.hourlyRate, pp.baseRate + pp.perStation * robots + (pp.mentors.includes(s.id) ? pp.mentorBonus : 0), s.id);
  }
});

test("the rate follows current training: s20 finishes safety + greeter, so 1 robot and ¥26 -> ¥28", async () => {
  const { rateFor, robotsFor } = await import("../src/scheduler.ts");
  const s20 = staff.find((s) => s.id === "s20")!;
  assert.equal(rateFor(s20, cafe), 26);
  const trained = { ...s20, training: ["safety", "greeter"] };
  assert.equal(robotsFor(trained, cafe), 1);
  assert.equal(rateFor(trained, cafe), 28);
  assert.equal(rateFor({ ...s20, training: ["safety", "hygiene", "barista", "delivery", "greeter"] }, cafe), 32);
});

test("the peak-only robot is staffed only inside the three peak windows", () => {
  for (const sh of shifts.filter((x) => x.station === "barista2")) {
    assert.ok([["07:30", "09:30"], ["11:30", "13:30"], ["14:30", "16:30"]].some(([a, b]) => a <= sh.start && sh.end <= b), `${sh.start}-${sh.end}`);
  }
  assert.ok(shifts.some((x) => x.station === "barista2"), "peaks get a second barista robot");
});
