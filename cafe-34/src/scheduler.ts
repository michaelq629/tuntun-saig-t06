// Deterministic shift builder for the remote-robot café (order #34). No AI, no randomness:
// the same staff data always gives the same schedule.
//
// Rules every shift follows:
//  - it sits fully inside one of the person's available-hours windows for that day
//  - the person has finished every training module the robot station needs
//  - 1 to 4 hours long; at most 4 hours a day per person and at most min(own weekly limit, 24 h) a week
//    (the 4 h / 24 h limits follow China's part-time work rule, Labor Contract Law art. 68)
//  - nobody works two stations at once, and each station has at most one operator at a time

export type Day = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export const DAYS: Day[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export interface Text { zh: string; en: string }
export interface Station { id: string; name: Text; requires: string[]; hours?: [string, string][] }
export interface Peak { id: string; start: string; end: string; name: Text }
export interface Module { id: string; minutes: number; name: Text }
export interface Cafe {
  name: Text; timezone: string; open: string; close: string; days: Day[];
  slotMinutes: number; minShiftMinutes: number; maxShiftMinutes: number; maxDailyMinutes: number;
  legalWeeklyMaxMinutes: number; stations: Station[]; modules: Module[]; peaks?: Peak[];
  payPolicy?: { baseRate: number; perStation: number; mentorBonus: number; mentors: string[] }; openDaysPerMonth?: number;
}
export interface Staff {
  id: string; name: Text; hourlyRate: number; maxWeeklyHours: number; training: string[];
  prefs: { language: "zh" | "en"; uses: string[] };
  availability: Partial<Record<Day, [string, string][]>>;
}
export interface Shift { staffId: string; day: Day; date: string; station: string; start: string; end: string; minutes: number }
export interface Gap { day: Day; date: string; station: string; start: string; end: string }
export const RULES = ["unknown-staff", "unknown-station", "outside-availability", "training-missing", "minutes-mismatch", "shift-length", "outside-opening-hours", "daily-limit", "weekly-limit", "double-booked-person", "double-booked-station"] as const;
/** One broken rule. Structured (no prose) so the page can word it in Chinese or English. */
export interface Violation { rule: (typeof RULES)[number]; staffId?: string; day?: Day; start?: string; end?: string; station?: string; minutes?: number; detail: string }

export const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
export const toHHMM = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Monday-based dates for the week that starts on `monday` (YYYY-MM-DD). */
export function weekDates(monday: string): Record<Day, string> {
  const base = new Date(`${monday}T00:00:00Z`);
  const out = {} as Record<Day, string>;
  DAYS.forEach((d, i) => {
    out[d] = new Date(base.getTime() + i * 86_400_000).toISOString().slice(0, 10);
  });
  return out;
}

/** End of the window in which the station runs at minute t, or 0 when it does not run then. */
export function stationWindowEnd(st: Station, cafe: Cafe, t: number) {
  const windows = st.hours ?? [[cafe.open, cafe.close]];
  const w = windows.find(([a, b]) => toMin(a) <= t && t < toMin(b));
  return w ? Math.min(toMin(w[1]), toMin(cafe.close)) : 0;
}
/** Minutes per day each station must be staffed. */
export const neededMinutesPerDay = (cafe: Cafe) =>
  cafe.stations.reduce((n, st) => n + (st.hours ?? [[cafe.open, cafe.close]]).reduce((m, [a, b]) => m + toMin(b) - toMin(a), 0), 0);

/** Robots a person can run now (the peak-only second barista robot is not counted twice). */
export const robotsFor = (s: Staff, cafe: Cafe) => cafe.stations.filter((st) => !st.hours && st.requires.every((m) => s.training.includes(m))).length;
/** Hourly rate from the person's current training: base + per robot + mentor bonus (cafe.payPolicy). */
export function rateFor(s: Staff, cafe: Cafe) {
  const pp = cafe.payPolicy;
  if (!pp) return s.hourlyRate;
  return pp.baseRate + pp.perStation * robotsFor(s, cafe) + (pp.mentors.includes(s.id) ? pp.mentorBonus : 0);
}

export const qualifies = (s: Staff, st: Station) => st.requires.every((m) => s.training.includes(m));
export const weeklyCapMinutes = (s: Staff, cafe: Cafe) => Math.min(s.maxWeeklyHours * 60, cafe.legalWeeklyMaxMinutes);

/** True when [start, end) sits fully inside one of the person's windows for that day. */
export function insideAvailability(s: Staff, day: Day, start: number, end: number) {
  return (s.availability[day] ?? []).some(([a, b]) => toMin(a) <= start && end <= toMin(b));
}

export function buildSchedule(staff: Staff[], cafe: Cafe, monday: string): { shifts: Shift[]; gaps: Gap[] } {
  const slot = cafe.slotMinutes;
  const open = toMin(cafe.open);
  const close = toMin(cafe.close);
  const dates = weekDates(monday);
  const shifts: Shift[] = [];
  const weekly = new Map<string, number>(staff.map((s) => [s.id, 0]));
  const gaps: Gap[] = [];

  for (const day of cafe.days) {
    const daily = new Map<string, number>(staff.map((s) => [s.id, 0]));
    const busy = new Map<string, Set<number>>(staff.map((s) => [s.id, new Set()])); // slot starts the person works
    const coveredUntil = new Map<string, number>(cafe.stations.map((st) => [st.id, open]));

    for (let t = open; t < close; t += slot) {
      // Fill the hardest-to-staff station first: the one with the fewest people who could start now.
      const order = cafe.stations
        .filter((st) => coveredUntil.get(st.id)! <= t && stationWindowEnd(st, cafe, t) > 0)
        .map((st) => ({ st, n: staff.filter((s) => qualifies(s, st) && insideAvailability(s, day, t, t + slot) && !busy.get(s.id)!.has(t)).length }))
        .sort((a, b) => a.n - b.n || cafe.stations.indexOf(a.st) - cafe.stations.indexOf(b.st));

      for (const { st } of order) {
        let best: { s: Staff; len: number; ratio: number } | null = null;
        for (const s of staff) {
          if (!qualifies(s, st)) continue;
          const cap = Math.min(
            cafe.maxShiftMinutes,
            cafe.maxDailyMinutes - daily.get(s.id)!,
            weeklyCapMinutes(s, cafe) - weekly.get(s.id)!,
            stationWindowEnd(st, cafe, t) - t,
          );
          // Longest run of free, available slots from t, within the caps.
          let len = 0;
          while (len + slot <= cap && insideAvailability(s, day, t, t + len + slot) && !busy.get(s.id)!.has(t + len)) len += slot;
          if (len < cafe.minShiftMinutes) continue;
          const ratio = weekly.get(s.id)! / weeklyCapMinutes(s, cafe);
          // Fairness first (who has used the least of their weekly hours), then longer shifts, then id.
          if (!best || ratio < best.ratio || (ratio === best.ratio && len > best.len)) best = { s, len, ratio };
        }
        if (!best) continue;
        const { s, len } = best;
        for (let x = t; x < t + len; x += slot) busy.get(s.id)!.add(x);
        daily.set(s.id, daily.get(s.id)! + len);
        weekly.set(s.id, weekly.get(s.id)! + len);
        coveredUntil.set(st.id, t + len);
        shifts.push({ staffId: s.id, day, date: dates[day], station: st.id, start: toHHMM(t), end: toHHMM(t + len), minutes: len });
      }
      // A station still open at t has nobody who can cover it: record a gap slot.
      for (const st of cafe.stations) {
        if (coveredUntil.get(st.id)! <= t && stationWindowEnd(st, cafe, t) > 0) {
          const prev = gaps.findLast((g) => g.day === day && g.station === st.id);
          if (prev && prev.end === toHHMM(t)) prev.end = toHHMM(t + slot);
          else gaps.push({ day, date: dates[day], station: st.id, start: toHHMM(t), end: toHHMM(t + slot) });
          coveredUntil.set(st.id, t + slot);
        }
      }
    }
  }
  shifts.sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.start.localeCompare(b.start) || a.station.localeCompare(b.station));
  return { shifts, gaps };
}

/** Checks a schedule against every rule above. An empty list means the schedule is valid. */
export function validateSchedule(staff: Staff[], cafe: Cafe, shifts: Shift[]): Violation[] {
  const v: Violation[] = [];
  const byId = new Map(staff.map((s) => [s.id, s]));
  const open = toMin(cafe.open);
  const close = toMin(cafe.close);
  const daily = new Map<string, number>();
  const weekly = new Map<string, number>();
  for (const sh of shifts) {
    const s = byId.get(sh.staffId);
    const st = cafe.stations.find((x) => x.id === sh.station);
    const a = toMin(sh.start);
    const b = toMin(sh.end);
    const where = `${sh.staffId} ${sh.day} ${sh.start}-${sh.end} ${sh.station}`;
    const at = { staffId: sh.staffId, day: sh.day, start: sh.start, end: sh.end, station: sh.station, detail: where };
    if (!s) { v.push({ rule: "unknown-staff", ...at }); continue; }
    if (!st) { v.push({ rule: "unknown-station", ...at }); continue; }
    if (!insideAvailability(s, sh.day, a, b)) v.push({ rule: "outside-availability", ...at });
    if (!qualifies(s, st)) v.push({ rule: "training-missing", ...at });
    if (b - a !== sh.minutes) v.push({ rule: "minutes-mismatch", ...at });
    if (b - a < cafe.minShiftMinutes || b - a > cafe.maxShiftMinutes) v.push({ rule: "shift-length", ...at });
    if (a < open || b > close || stationWindowEnd(st, cafe, a) < b) v.push({ rule: "outside-opening-hours", ...at });
    daily.set(`${s.id} ${sh.day}`, (daily.get(`${s.id} ${sh.day}`) ?? 0) + (b - a));
    weekly.set(s.id, (weekly.get(s.id) ?? 0) + (b - a));
  }
  for (const [k, m] of daily) if (m > cafe.maxDailyMinutes) v.push({ rule: "daily-limit", staffId: k.split(" ")[0], day: k.split(" ")[1] as Day, minutes: m, detail: `${k} ${m} min` });
  for (const [id, m] of weekly) if (m > weeklyCapMinutes(byId.get(id)!, cafe)) v.push({ rule: "weekly-limit", staffId: id, minutes: m, detail: `${id} ${m} min` });
  for (let i = 0; i < shifts.length; i++) {
    for (let j = i + 1; j < shifts.length; j++) {
      const x = shifts[i];
      const y = shifts[j];
      if (x.day !== y.day) continue;
      const overlap = toMin(x.start) < toMin(y.end) && toMin(y.start) < toMin(x.end);
      if (!overlap) continue;
      const both = { day: x.day, start: x.start < y.start ? x.start : y.start, end: x.end > y.end ? x.end : y.end };
      if (x.staffId === y.staffId) v.push({ rule: "double-booked-person", staffId: x.staffId, ...both, detail: `${x.day} ${x.start}-${x.end} / ${y.start}-${y.end}` });
      if (x.station === y.station) v.push({ rule: "double-booked-station", station: x.station, ...both, detail: `${x.day} ${x.station} ${x.start}-${x.end} / ${y.start}-${y.end}` });
    }
  }
  return v;
}

/** Scheduled minutes and the planned pay (in fen, 1 yuan = 100 fen) per person. */
export function plannedHours(staff: Staff[], shifts: Shift[]) {
  return staff.map((s) => {
    const minutes = shifts.filter((x) => x.staffId === s.id).reduce((n, x) => n + x.minutes, 0);
    return { staffId: s.id, minutes, shifts: shifts.filter((x) => x.staffId === s.id).length, payFen: Math.round((minutes * Math.round(s.hourlyRate * 100)) / 60) };
  });
}
