// Time tracking and pay. Money is kept in fen (1 yuan = 100 fen) as whole numbers, so sums never drift.
//
// Pay rule (written out so it can be checked by hand):
//  1. Each finished entry counts its length rounded to the nearest whole minute. No rounding down to
//     15-minute blocks, so nobody loses paid time.
//  2. Shift time and online-training time are both paid at the person's hourly rate.
//  3. Per person: pay = round(total minutes x hourly rate in fen / 60), rounded once at the end.
//  4. An entry with a clock-in but no clock-out is not paid yet; it is listed so a manager can fix it.

import type { Staff } from "./scheduler.ts";

export interface Entry {
  id: string;
  staffId: string;
  kind: "shift" | "training";
  moduleId?: string;
  start: string; // ISO time
  end?: string; // ISO time, missing while the person is still clocked in
}

export interface PayRow {
  staffId: string;
  hourlyRateFen: number;
  shiftMinutes: number;
  trainingMinutes: number;
  totalMinutes: number;
  payFen: number;
  openEntries: number;
}

export const entryMinutes = (e: Entry) => (e.end ? Math.round((Date.parse(e.end) - Date.parse(e.start)) / 60_000) : 0);

export function paySheet(staff: Staff[], entries: Entry[]): { rows: PayRow[]; totals: { totalMinutes: number; payFen: number; openEntries: number } } {
  const rows = staff.map((s) => {
    const mine = entries.filter((e) => e.staffId === s.id);
    const done = mine.filter((e) => e.end);
    const shiftMinutes = done.filter((e) => e.kind === "shift").reduce((n, e) => n + entryMinutes(e), 0);
    const trainingMinutes = done.filter((e) => e.kind === "training").reduce((n, e) => n + entryMinutes(e), 0);
    const totalMinutes = shiftMinutes + trainingMinutes;
    const hourlyRateFen = Math.round(s.hourlyRate * 100);
    return {
      staffId: s.id,
      hourlyRateFen,
      shiftMinutes,
      trainingMinutes,
      totalMinutes,
      payFen: Math.round((totalMinutes * hourlyRateFen) / 60),
      openEntries: mine.length - done.length,
    };
  });
  const totals = rows.reduce(
    (t, r) => ({ totalMinutes: t.totalMinutes + r.totalMinutes, payFen: t.payFen + r.payFen, openEntries: t.openEntries + r.openEntries }),
    { totalMinutes: 0, payFen: 0, openEntries: 0 },
  );
  return { rows, totals };
}

export const yuan = (fen: number) => (fen / 100).toFixed(2);
export const hoursText = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;

// ---- clock in / out and training check-in on a plain list of entries ----

export type ClockResult = { ok: true; entry: Entry } | { ok: false; code: "already_in" | "not_in" | "unknown_staff" | "unknown_module" | "busy_training" | "busy_shift" | "not_training" };

const openEntry = (entries: Entry[], staffId: string) => entries.find((e) => e.staffId === staffId && !e.end);
let seq = 0;
const newId = (now: Date) => `e${now.getTime().toString(36)}${(seq++).toString(36)}`;

export function clockIn(entries: Entry[], staffId: string, now: Date): ClockResult {
  const open = openEntry(entries, staffId);
  if (open) return { ok: false, code: open.kind === "shift" ? "already_in" : "busy_training" };
  const entry: Entry = { id: newId(now), staffId, kind: "shift", start: now.toISOString() };
  entries.push(entry);
  return { ok: true, entry };
}

export function clockOut(entries: Entry[], staffId: string, now: Date): ClockResult {
  const open = openEntry(entries, staffId);
  if (!open || open.kind !== "shift") return { ok: false, code: open ? "busy_training" : "not_in" };
  open.end = now.toISOString();
  return { ok: true, entry: open };
}

export function startTraining(entries: Entry[], staffId: string, moduleId: string, now: Date): ClockResult {
  const open = openEntry(entries, staffId);
  if (open) return { ok: false, code: open.kind === "shift" ? "busy_shift" : "busy_training" };
  const entry: Entry = { id: newId(now), staffId, kind: "training", moduleId, start: now.toISOString() };
  entries.push(entry);
  return { ok: true, entry };
}

export function finishTraining(entries: Entry[], staffId: string, moduleId: string, now: Date): ClockResult {
  const open = openEntry(entries, staffId);
  if (!open || open.kind !== "training" || open.moduleId !== moduleId) return { ok: false, code: "not_training" };
  open.end = now.toISOString();
  return { ok: true, entry: open };
}
