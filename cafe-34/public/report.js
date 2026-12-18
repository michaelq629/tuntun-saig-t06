// Manager report: one calculation shared by the dashboard (browser) and the Excel export (server), so the page and
// the sheet can never disagree. Plain ES module, no build step. All times are café time (Asia/Shanghai).

const TZ = "Asia/Shanghai";
const dateOf = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const at = (date, hhmm) => Date.parse(`${date}T${hhmm}:00+08:00`);
const minutesOf = (e) => (e.end ? Math.round((Date.parse(e.end) - Date.parse(e.start)) / 60000) : 0);
const mondayOf = (ymd) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10);
};

export const LATE_GRACE_MIN = 5; // a clock-in more than 5 min after the shift start counts as late
export const STATUSES = ["all", "missing", "late", "overcap", "training"];

/**
 * @param {{staff:any[], cafe:any, shifts:any[], gaps:any[], entries:any[], from:string, to:string, station?:string, status?:string, now?:number}} o
 */
export function buildReport(o) {
  const { staff, cafe, shifts, gaps, entries, from, to } = o;
  const station = o.station ?? "all";
  const status = o.status ?? "all";
  const now = o.now ?? Date.now();
  const inRange = (d) => d >= from && d <= to;
  const maxShift = cafe.maxShiftMinutes ?? 240;

  const rows = staff.map((s) => {
    const myShifts = shifts.filter((x) => x.staffId === s.id && inRange(x.date));
    const myEntries = entries.filter((e) => e.staffId === s.id && inRange(dateOf(e.start)));
    const work = myEntries.filter((e) => e.kind === "shift");
    const shiftMinutes = work.reduce((n, e) => n + minutesOf(e), 0);
    const trainingMinutes = myEntries.filter((e) => e.kind === "training").reduce((n, e) => n + minutesOf(e), 0);
    const totalMinutes = shiftMinutes + trainingMinutes;
    const rateFen = Math.round(s.hourlyRate * 100);
    // Scheduled shifts vs clock records: on time, late, or no record at all (only once the shift has ended).
    const checks = myShifts.map((sh) => {
      const start = at(sh.date, sh.start);
      const end = at(sh.date, sh.end);
      const rec = work.find((e) => Date.parse(e.start) >= start - 60 * 60000 && Date.parse(e.start) < end);
      if (!rec) return { shift: sh, state: end < now ? "noRecord" : "upcoming", lateMin: 0 };
      const lateMin = Math.round((Date.parse(rec.start) - start) / 60000);
      return { shift: sh, record: rec, state: lateMin > LATE_GRACE_MIN ? "late" : "ok", lateMin: Math.max(0, lateMin) };
    });
    const missingOut = work.filter((e) => !e.end && now - Date.parse(e.start) > (maxShift + 15) * 60000).length;
    const missedIn = checks.filter((c) => c.state === "noRecord").length;
    const late = checks.filter((c) => c.state === "late").length;
    // Over the weekly limit, week by week.
    const cap = Math.min(s.maxWeeklyHours * 60, cafe.legalWeeklyMaxMinutes ?? 1440);
    const perWeek = new Map();
    for (const e of myEntries) perWeek.set(mondayOf(dateOf(e.start)), (perWeek.get(mondayOf(dateOf(e.start))) ?? 0) + minutesOf(e));
    const overMinutes = [...perWeek.values()].reduce((n, m) => n + Math.max(0, m - cap), 0);
    const trainingDone = cafe.modules.filter((m) => s.training.includes(m.id)).length;
    return {
      staffId: s.id, rateFen, scheduledMinutes: myShifts.reduce((n, x) => n + x.minutes, 0), shifts: myShifts.length,
      shiftMinutes, trainingMinutes, totalMinutes, payFen: Math.round((totalMinutes * rateFen) / 60),
      late, missedIn, missingOut, overMinutes, capMinutes: cap, trainingDone, trainingAll: cafe.modules.length, checks, entries: myEntries,
    };
  });

  const qualified = (s, st) => st.requires.every((m) => s.training.includes(m));
  const byStation = station === "all" ? rows : rows.filter((r) => {
    const st = cafe.stations.find((x) => x.id === station);
    return st && qualified(staff.find((s) => s.id === r.staffId), st);
  });
  const byStatus = byStation.filter((r) =>
    status === "all" ? true
    : status === "missing" ? r.missingOut + r.missedIn > 0
    : status === "late" ? r.late > 0
    : status === "overcap" ? r.overMinutes > 0
    : status === "training" ? r.trainingDone < r.trainingAll
    : true);

  const gapList = gaps.filter((g) => inRange(g.date) && (station === "all" || g.station === station));
  const sum = (k) => byStatus.reduce((n, r) => n + r[k], 0);
  const kpis = {
    people: byStatus.length,
    totalMinutes: sum("totalMinutes"),
    payFen: sum("payFen"),
    overPeople: byStatus.filter((r) => r.overMinutes > 0).length,
    overMinutes: sum("overMinutes"),
    missingOut: sum("missingOut"),
    missedIn: sum("missedIn"),
    late: sum("late"),
    gaps: gapList.length,
    gapMinutes: gapList.reduce((n, g) => n + toMin(g.end) - toMin(g.start), 0),
    trainingPct: byStatus.length ? Math.round((sum("trainingDone") / sum("trainingAll")) * 100) : 0,
  };
  return { rows: byStatus, kpis, gaps: gapList, from, to, station, status };
}

function toMin(hhmm) { return Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)); }
export { dateOf, minutesOf };
