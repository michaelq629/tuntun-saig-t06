import { DAYS, toMin, toHHMM, weekDates, validateSchedule, insideAvailability, qualifies, weeklyCapMinutes, stationWindowEnd, type Cafe, type Staff, type Shift, type Gap, type Day, type Violation } from "./scheduler.ts";

export type Window = [string, string];
export type Availability = Partial<Record<Day, Window[]>>;
export interface Block { staffId: string; date: string; start: string; end: string }
export type RequestKind = "drop" | "early" | "leave" | "more";
export interface StaffRequest {
  id: string; staffId: string; kind: RequestKind; date: string; status: "pending" | "approved" | "rejected";
  shiftKeys: string[]; newEnd?: string; count?: number; offers?: Shift[]; note: string; createdAt: string; decidedAt?: string; replacementId?: string | null;
}

export const shiftKey = (sh: Pick<Shift, "date" | "station" | "start">) => `${sh.date}|${sh.station}|${sh.start}`;
export const dayOf = (date: string): Day => DAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7];
export const mondayOf = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - DAYS.indexOf(dayOf(date)) * 86_400_000).toISOString().slice(0, 10);
export const inWeek = (monday: string) => (x: { date: string }) => mondayOf(x.date) === monday;

export function subtractWindow(windows: Window[], start: string, end: string): Window[] {
  const a = toMin(start);
  const b = toMin(end);
  return windows.flatMap(([x, y]): Window[] => {
    const p = toMin(x);
    const q = toMin(y);
    if (b <= p || q <= a) return [[x, y]];
    const left: Window[] = p < a ? [[x, toHHMM(a)]] : [];
    const right: Window[] = b < q ? [[toHHMM(b), y]] : [];
    return [...left, ...right];
  });
}

export function staffForWeek(staff: Staff[], overrides: Record<string, Availability>, blocks: Block[], monday: string): Staff[] {
  const dates = weekDates(monday);
  return staff.map((s) => {
    const base = overrides[s.id] ?? s.availability;
    const availability: Availability = {};
    for (const d of DAYS) {
      let w = base[d] ?? [];
      for (const b of blocks) if (b.staffId === s.id && b.date === dates[d]) w = subtractWindow(w, b.start, b.end);
      if (w.length) availability[d] = w;
    }
    return { ...s, availability };
  });
}

export function gapsFrom(cafe: Cafe, monday: string, shifts: Shift[]): Gap[] {
  const dates = weekDates(monday);
  const gaps: Gap[] = [];
  for (const day of cafe.days) {
    for (const st of cafe.stations) {
      for (let t = toMin(cafe.open); t < toMin(cafe.close); t += cafe.slotMinutes) {
        if (!stationWindowEnd(st, cafe, t)) continue;
        const covered = shifts.some((x) => x.date === dates[day] && x.station === st.id && toMin(x.start) <= t && t < toMin(x.end));
        if (covered) continue;
        const prev = gaps.at(-1);
        if (prev && prev.date === dates[day] && prev.station === st.id && prev.end === toHHMM(t)) prev.end = toHHMM(t + cafe.slotMinutes);
        else gaps.push({ day, date: dates[day], station: st.id, start: toHHMM(t), end: toHHMM(t + cafe.slotMinutes) });
      }
    }
  }
  return gaps;
}

export const sortShifts = (shifts: Shift[]) => shifts.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.station.localeCompare(b.station));

export function problemsFor(weekStaff: Staff[], cafe: Cafe, weekShifts: Shift[], staffId: string): Violation[] {
  return validateSchedule(weekStaff, cafe, weekShifts).filter((v) => v.staffId === staffId);
}

const ratio = (staffId: string, weekShifts: Shift[], s: Staff, cafe: Cafe) =>
  weekShifts.filter((x) => x.staffId === staffId).reduce((n, x) => n + x.minutes, 0) / weeklyCapMinutes(s, cafe);

export function candidatesFor(weekStaff: Staff[], cafe: Cafe, weekShifts: Shift[], slot: Omit<Shift, "staffId"> & { staffId?: string }, exclude: string[] = []) {
  const others = weekShifts.filter((x) => shiftKey(x) !== shiftKey(slot) || x.staffId !== slot.staffId);
  return weekStaff
    .filter((s) => s.id !== slot.staffId && !exclude.includes(s.id))
    .filter((s) => problemsFor(weekStaff, cafe, [...others, { ...slot, staffId: s.id } as Shift], s.id).length === 0)
    .map((s) => ({ staffId: s.id, ratio: ratio(s.id, others, s, cafe) }))
    .sort((a, b) => a.ratio - b.ratio || a.staffId.localeCompare(b.staffId));
}

export function fillGaps(weekStaff: Staff[], cafe: Cafe, monday: string, weekShifts: Shift[], opts: { onlyStaffId?: string; fromDate?: string; limit?: number; gap?: Gap } = {}): Shift[] {
  const added: Shift[] = [];
  const all = [...weekShifts];
  const slot = cafe.slotMinutes;
  const pool = weekStaff.filter((s) => !opts.onlyStaffId || s.id === opts.onlyStaffId);
  const gaps = opts.gap ? [opts.gap] : gapsFrom(cafe, monday, all);
  for (const g of gaps) {
    if (opts.fromDate && g.date < opts.fromDate) continue;
    const st = cafe.stations.find((x) => x.id === g.station)!;
    let t = toMin(g.start);
    while (t < toMin(g.end)) {
      if (opts.limit !== undefined && added.length >= opts.limit) return added;
      let best: { s: Staff; len: number; r: number } | null = null;
      for (const s of pool) {
        if (!qualifies(s, st)) continue;
        const mine = all.filter((x) => x.staffId === s.id);
        const dayUsed = mine.filter((x) => x.date === g.date).reduce((n, x) => n + x.minutes, 0);
        const weekUsed = mine.reduce((n, x) => n + x.minutes, 0);
        const cap = Math.min(cafe.maxShiftMinutes, cafe.maxDailyMinutes - dayUsed, weeklyCapMinutes(s, cafe) - weekUsed, toMin(g.end) - t);
        const busy = (m: number) => mine.some((x) => x.date === g.date && toMin(x.start) <= m && m < toMin(x.end));
        let len = 0;
        while (len + slot <= cap && insideAvailability(s, g.day, t, t + len + slot) && !busy(t + len)) len += slot;
        if (len < cafe.minShiftMinutes) continue;
        const r = weekUsed / weeklyCapMinutes(s, cafe);
        if (!best || r < best.r || (r === best.r && len > best.len)) best = { s, len, r };
      }
      if (!best) { t += slot; continue; }
      const sh: Shift = { staffId: best.s.id, day: g.day, date: g.date, station: g.station, start: toHHMM(t), end: toHHMM(t + best.len), minutes: best.len };
      if (problemsFor(weekStaff, cafe, [...all, sh], sh.staffId).length) { t += slot; continue; }
      all.push(sh);
      added.push(sh);
      t += best.len;
    }
  }
  return added;
}
