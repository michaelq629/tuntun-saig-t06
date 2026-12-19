import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildSchedule, validateSchedule, type Cafe, type Staff, type Shift } from "../src/scheduler.ts";
import { subtractWindow, staffForWeek, gapsFrom, candidatesFor, fillGaps, shiftKey, mondayOf } from "../src/roster.ts";

const cafe: Cafe = JSON.parse(readFileSync(new URL("../data/cafe.json", import.meta.url), "utf8"));
const staff: Staff[] = JSON.parse(readFileSync(new URL("../data/staff.json", import.meta.url), "utf8")).staff;
const MONDAY = "2026-12-21";
const { shifts, gaps } = buildSchedule(staff, cafe, MONDAY);

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fitsAvailability = (sh: Shift, people: Staff[]) => (people.find((p) => p.id === sh.staffId)!.availability[sh.day] ?? []).some(([a, b]) => minutes(a) <= minutes(sh.start) && minutes(sh.end) <= minutes(b));

test("cutting time out of an availability window keeps what is left on both sides", () => {
  assert.deepEqual(subtractWindow([["07:30", "15:30"]], "11:30", "13:30"), [["07:30", "11:30"], ["13:30", "15:30"]]);
  assert.deepEqual(subtractWindow([["07:30", "11:30"]], "07:00", "12:00"), []);
  assert.deepEqual(subtractWindow([["07:30", "11:30"]], "12:00", "13:00"), [["07:30", "11:30"]]);
});

test("approved leave blocks only that date: the person is not available then, other weeks are untouched", () => {
  const s = staff.find((x) => x.availability.wed)!;
  const [a, b] = s.availability.wed![0];
  const blocked = staffForWeek(staff, {}, [{ staffId: s.id, date: "2026-12-23", start: a, end: b }], MONDAY).find((x) => x.id === s.id)!;
  assert.equal(blocked.availability.wed, undefined);
  const later = staffForWeek(staff, {}, [{ staffId: s.id, date: "2026-12-23", start: a, end: b }], "2026-12-28").find((x) => x.id === s.id)!;
  assert.deepEqual(later.availability.wed, s.availability.wed);
});

test("gaps worked out from the shifts match the scheduler's own gap list", () => {
  assert.deepEqual(gapsFrom(cafe, MONDAY, shifts).map((g) => `${g.date} ${g.station} ${g.start}-${g.end}`).sort(), gaps.map((g) => `${g.date} ${g.station} ${g.start}-${g.end}`).sort());
});

test("every suggested replacement for every shift in the week is available, trained and under limits (independent check)", () => {
  let suggestions = 0;
  for (const sh of shifts) {
    for (const c of candidatesFor(staff, cafe, shifts, sh)) {
      suggestions++;
      const moved = { ...sh, staffId: c.staffId };
      assert.ok(fitsAvailability(moved, staff), `${c.staffId} ${shiftKey(sh)}`);
      const after = shifts.map((x) => (x === sh ? moved : x));
      assert.deepEqual(validateSchedule(staff, cafe, after).filter((v) => v.staffId === c.staffId), []);
    }
  }
  assert.ok(suggestions >= 10, `${suggestions} suggestions checked`);
});

test("suggestions put the person with the fewest hours this week first", () => {
  const sh = shifts.find((x) => candidatesFor(staff, cafe, shifts, x).length > 1)!;
  const list = candidatesFor(staff, cafe, shifts, sh);
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].ratio <= list[i].ratio);
});

test("auto-fill after removing shifts only adds valid shifts and never more gaps than before", () => {
  const removed = shifts.filter((_, i) => i % 7 !== 0);
  const added = fillGaps(staff, cafe, MONDAY, removed);
  const after = [...removed, ...added];
  assert.ok(added.length > 0);
  assert.deepEqual(validateSchedule(staff, cafe, after), []);
  assert.ok(added.every((x) => fitsAvailability(x, staff)));
  assert.ok(gapsFrom(cafe, MONDAY, after).length <= gapsFrom(cafe, MONDAY, removed).length);
});

test("dates map to their Monday", () => {
  assert.equal(mondayOf("2026-12-27"), "2026-12-21");
  assert.equal(mondayOf("2026-12-21"), "2026-12-21");
});
