import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildSchedule, type Cafe, type Staff } from "../src/scheduler.ts";
import { validateSpec, ruleSpec, runView, EXAMPLES } from "../public/views.js";
import { dateOf } from "../public/report.js";

const cafe: Cafe = JSON.parse(readFileSync(new URL("../data/cafe.json", import.meta.url), "utf8"));
const staff: Staff[] = JSON.parse(readFileSync(new URL("../data/staff.json", import.meta.url), "utf8")).staff;
const w1 = buildSchedule(staff, cafe, "2026-12-14");
const w2 = buildSchedule(staff, cafe, "2026-12-21");
const iso = (d: string, t: string) => new Date(`${d}T${t}:00+08:00`).toISOString();
const plus = (s: string, min: number) => new Date(Date.parse(s) + min * 60000).toISOString();
const NOW = Date.parse("2026-12-19T20:00:00+08:00");
const s03 = w1.shifts.filter((x) => x.staffId === "s03");
const s10 = w1.shifts.find((x) => x.staffId === "s10" && x.date < "2026-12-19")!;
const entries = [
  ...s03.filter((x) => x.date < "2026-12-19").map((x, i) => ({ id: `e${i}`, staffId: "s03", kind: "shift", start: iso(x.date, x.start), end: iso(x.date, x.end) })),
  { id: "late", staffId: "s10", kind: "shift", start: plus(iso(s10.date, s10.start), 12), end: iso(s10.date, s10.end) },
  { id: "old", staffId: "s03", kind: "shift", start: iso("2026-12-02", "07:30"), end: iso("2026-12-02", "11:30") },
];
const weekOf = (mon: string) => ({ mon, sun: new Date(Date.parse(`${mon}T00:00:00Z`) + 6 * 86400000).toISOString().slice(0, 10) });
const data = {
  cafe, staff, entries, requests: [], shifts: [...w1.shifts, ...w2.shifts], nowMs: NOW,
  now: { date: "2026-12-19", time: "20:00" },
  weeks: [{ dates: weekOf("2026-12-14"), gaps: w1.gaps }, { dates: weekOf("2026-12-21"), gaps: w2.gaps }],
};
const run = (q: string) => {
  const raw = ruleSpec(q, staff);
  assert.ok(raw, `chip "${q}" has a rule`);
  const v = validateSpec(raw);
  assert.ok(v.ok, `chip "${q}" spec is valid`);
  return runView(v.spec, data, { lang: "zh" });
};
const mins = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 60000;
const rate = (id: string) => Math.round(staff.find((s) => s.id === id)!.hourlyRate * 100);
const inW1 = (d: string) => d >= "2026-12-14" && d <= "2026-12-20";

test("chip 本周谁有缺卡或迟到: exactly the people with a late or missed clock-in", () => {
  const expected = staff.filter((s) => {
    const ended = w1.shifts.filter((x) => x.staffId === s.id && Date.parse(iso(x.date, x.end)) < NOW);
    const recs = entries.filter((e) => e.staffId === s.id && inW1(dateOf(e.start)));
    const missed = ended.filter((x) => !recs.some((e) => Date.parse(e.start) >= Date.parse(iso(x.date, x.start)) - 3600000 && Date.parse(e.start) < Date.parse(iso(x.date, x.end)))).length;
    const late = recs.filter((e) => w1.shifts.some((x) => x.staffId === s.id && mins(iso(x.date, x.start), e.start) > 5 && Date.parse(e.start) < Date.parse(iso(x.date, x.end)))).length;
    return missed + late > 0;
  }).map((s) => s.name.zh).sort();
  const r = run("本周谁有缺卡或迟到");
  assert.deepEqual(r.rows.map((x: any) => x.name).sort(), expected);
  assert.ok(r.rows.some((x: any) => x.name === "郑浩然" && x.late === 1));
  const total = r.rows.reduce((n: number, x: any) => n + x.alerts, 0);
  assert.equal(r.summary, `${expected.length} 人有缺卡或迟到，共 ${total} 次`);
});

test("chip 谁快到工时上限: people planned at 90% of their weekly limit or more, highest first", () => {
  const pct = (s: Staff) => Math.round((w1.shifts.filter((x) => x.staffId === s.id).reduce((n, x) => n + x.minutes, 0) / Math.min(s.maxWeeklyHours * 60, cafe.legalWeeklyMaxMinutes)) * 100);
  const expected = staff.filter((s) => pct(s) >= 90).sort((a, b) => pct(b) - pct(a)).map((s) => pct(s));
  const r = run("谁快到工时上限");
  assert.deepEqual(r.rows.map((x: any) => x.capPct), expected);
});

test("chip 按人工成本从高到低: everyone, sorted by pay from clock records, total in the summary", () => {
  const pay = (id: string) => Math.round((entries.filter((e) => e.staffId === id && inW1(dateOf(e.start))).reduce((n, e) => n + mins(e.start, e.end), 0) * rate(id)) / 60);
  const r = run("按人工成本从高到低");
  assert.equal(r.rows.length, staff.length);
  assert.equal(r.rows[0].name, "王乐宁");
  assert.equal(r.rows[0].pay, pay("s03"));
  for (let i = 1; i < r.rows.length; i++) assert.ok(r.rows[i - 1].pay >= r.rows[i].pay);
  const total = staff.reduce((n, s) => n + pay(s.id), 0);
  assert.ok(r.summary.includes(`¥${(total / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`));
});

test("chip 下周还有哪些班没人: next week's unfilled shifts in date order", () => {
  const r = run("下周还有哪些班没人");
  assert.equal(r.rows.length, w2.gaps.length);
  assert.deepEqual(r.rows.map((x: any) => x.date), w2.gaps.map((g) => g.date).sort());
  assert.ok(r.summary.startsWith(`${w2.gaps.length} 个空班`));
});

test("chip 王乐宁这个月的工资明细: one row per day she clocked in this month", () => {
  const mine = entries.filter((e) => e.staffId === "s03");
  const days = [...new Set(mine.map((e) => dateOf(e.start)))].sort();
  const r = run("王乐宁这个月的工资明细");
  assert.deepEqual(r.rows.map((x: any) => x.date), days);
  for (const row of r.rows) {
    const m = mine.filter((e) => dateOf(e.start) === row.date).reduce((n, e) => n + mins(e.start, e.end), 0);
    assert.equal(row.hours, m);
    assert.equal(row.pay, Math.round((m * rate("s03")) / 60));
  }
});

test("every example chip in both languages maps to a valid spec without the model", () => {
  for (const q of [...EXAMPLES.zh, ...EXAMPLES.en]) {
    const raw = ruleSpec(q, staff);
    assert.ok(raw && validateSpec(raw).ok, q);
  }
  assert.equal(ruleSpec("今天天气怎么样", staff), null);
});

test("invalid or malicious specs are rejected", () => {
  const ok = { source: "payroll", period: "thisWeek", columns: ["name", "pay"], title: "工资" };
  assert.ok(validateSpec(ok).ok);
  const bad: unknown[] = [
    "not json", null, [], 42,
    { ...ok, source: "users" },
    { ...ok, period: "allTime" },
    { ...ok, columns: ["name", "rateFen"] },
    { ...ok, columns: ["__proto__"] },
    { ...ok, columns: [] },
    { ...ok, columns: ["name", "pay", "hours", "late", "alerts", "planned", "capPct"] },
    { ...ok, eval: "process.exit()" },
    { ...ok, title: "<img src=x onerror=alert(1)>" },
    { ...ok, title: "工资 999 元" },
    { ...ok, summary: "共 12 人" },
    { ...ok, summary: "{sum:name}" },
    { ...ok, summary: "{sum:capPct}" },
    { ...ok, filters: [{ col: "pay", op: ">", value: "1; drop" }] },
    { ...ok, filters: [{ col: "pay", op: "~", value: 1 }] },
    { ...ok, filters: [{ col: "constructor", op: "=", value: 1 }] },
    { ...ok, filters: [{ col: "pay", op: ">", value: 1, js: "x" }] },
    { ...ok, sort: { col: "secret", dir: "desc" } },
    { ...ok, key: "late" },
    { ...ok, groupBy: "station" },
  ];
  for (const b of bad) assert.equal(validateSpec(b).ok, false, JSON.stringify(b));
});

test("numbers always come from code: the summary fills placeholders from the rows", () => {
  const v = validateSpec({ source: "payroll", period: "thisWeek", columns: ["name", "pay"], filters: [{ col: "pay", op: ">", value: 0 }], title: "有工资的人", summary: "{n} 人，合计 ¥{sum:pay}元" });
  assert.ok(v.ok);
  const r = runView(v.spec, data, { lang: "zh" });
  const total = r.rows.reduce((n: number, x: any) => n + x.pay, 0);
  assert.equal(r.summary, `${r.rows.length} 人，合计 ¥${(total / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
});
