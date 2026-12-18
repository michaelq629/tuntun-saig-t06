// Prints the schedule for the sample staff: node --import tsx cafe-34/scripts/run-schedule.ts [monday]
import { readFileSync } from "node:fs";
import { buildSchedule, validateSchedule, plannedHours, type Cafe, type Staff } from "../src/scheduler.ts";

const cafe: Cafe = JSON.parse(readFileSync(new URL("../data/cafe.json", import.meta.url), "utf8"));
const staff: Staff[] = JSON.parse(readFileSync(new URL("../data/staff.json", import.meta.url), "utf8")).staff;
const monday = process.argv[2] ?? "2026-12-14";
const { shifts, gaps } = buildSchedule(staff, cafe, monday);
for (const d of cafe.days) {
  console.log(`\n${d}`);
  for (const st of cafe.stations) {
    const row = shifts.filter((s) => s.day === d && s.station === st.id).map((s) => `${s.start}-${s.end} ${staff.find((x) => x.id === s.staffId)!.name.en}`);
    console.log(`  ${st.id.padEnd(9)} ${row.join(" | ")}`);
  }
}
console.log(`\nshifts: ${shifts.length}, gaps: ${gaps.length}`, gaps.map((g) => `${g.day} ${g.station} ${g.start}-${g.end}`));
console.log("violations:", validateSchedule(staff, cafe, shifts));
console.log("\nplanned hours:");
for (const p of plannedHours(staff, shifts)) {
  const s = staff.find((x) => x.id === p.staffId)!;
  console.log(`  ${s.id} ${s.name.en.padEnd(13)} ${(p.minutes / 60).toFixed(1).padStart(4)} h / cap ${Math.min(s.maxWeeklyHours, 24)} h  ${p.shifts} shifts  ¥${(p.payFen / 100).toFixed(2)}`);
}
