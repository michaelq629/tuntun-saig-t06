// Rule 15: the Excel export opens, is built for its purpose, and is clean: summary first, raw records last, frozen
// header row and name column, set widths, currency/duration formats, bold headers, values only (no formulas anywhere).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ExcelJS from "exceljs";
import { buildWorkbook, PURPOSES } from "../src/xlsx.ts";
import { buildSchedule, type Cafe, type Staff } from "../src/scheduler.ts";
import { buildReport } from "../public/report.js";

const cafe: Cafe = JSON.parse(readFileSync(new URL("../data/cafe.json", import.meta.url), "utf8"));
const staff: Staff[] = JSON.parse(readFileSync(new URL("../data/staff.json", import.meta.url), "utf8")).staff;
const { shifts, gaps } = buildSchedule(staff, cafe, "2026-12-14");
const iso = (d: string, t: string) => new Date(`${d}T${t}:00+08:00`).toISOString();
// Hand-made records: s01 on time Mon 07:30-11:30 (240 min), s10 12 min late, s07 never clocked out.
const s01 = shifts.find((x) => x.staffId === "s01")!;
const s10 = shifts.find((x) => x.staffId === "s10")!;
const s07 = shifts.find((x) => x.staffId === "s07")!;
const entries = [
  { id: "a", staffId: "s01", kind: "shift", start: iso(s01.date, s01.start), end: iso(s01.date, s01.end) },
  { id: "b", staffId: "s10", kind: "shift", start: new Date(Date.parse(iso(s10.date, s10.start)) + 12 * 60000).toISOString(), end: iso(s10.date, s10.end) },
  { id: "c", staffId: "s07", kind: "shift", start: iso(s07.date, s07.start) },
];
const NOW = Date.parse("2026-12-21T00:00:00+08:00"); // after the whole week

test("report: late, missing clock-out, no-record shifts and pay are counted", () => {
  const r = buildReport({ staff, cafe, shifts, gaps, entries, from: "2026-12-14", to: "2026-12-20", now: NOW });
  const row = (id: string) => r.rows.find((x) => x.staffId === id)!;
  assert.equal(row("s10").late, 1);
  assert.equal(row("s07").missingOut, 1);
  assert.equal(row("s01").payFen, Math.round((s01.minutes * 3200) / 60));
  assert.equal(r.kpis.payFen, r.rows.reduce((n, x) => n + x.payFen, 0));
  assert.ok(r.kpis.missedIn > 0, "shifts with no record are counted once the week is over");
  const lateOnly = buildReport({ staff, cafe, shifts, gaps, entries, from: "2026-12-14", to: "2026-12-20", status: "late", now: NOW });
  assert.deepEqual(lateOnly.rows.map((x) => x.staffId), ["s10"]);
});

for (const purpose of PURPOSES) for (const lang of ["zh", "en"] as const) {
  test(`xlsx ${purpose} (${lang}) opens and is clean`, async () => {
    const { buffer, report } = await buildWorkbook({ purpose, lang, staff, cafe, shifts, gaps, entries, from: "2026-12-14", to: "2026-12-20", now: NOW });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const names = wb.worksheets.map((w) => w.name);
    assert.equal(names.length, 3);
    assert.equal(names[0], lang === "zh" ? "汇总" : "Summary");
    assert.equal(names[2], lang === "zh" ? "打卡记录" : "Clock records");
    for (const ws of wb.worksheets) {
      const v = ws.views[0] as { state: string; ySplit: number; xSplit: number };
      assert.equal(v.state, "frozen", `${ws.name} frozen`);
      assert.equal(v.ySplit, 1, `${ws.name} header row frozen`);
      assert.equal(v.xSplit, 1, `${ws.name} name column frozen`);
      assert.ok(ws.getRow(1).font?.bold, `${ws.name} bold header`);
      assert.ok((ws.getColumn(1).width ?? 0) >= 10, `${ws.name} column width set`);
      ws.eachRow((row) => row.eachCell((c) => {
        assert.notEqual(c.type, ExcelJS.ValueType.Formula, `${ws.name}!${c.address} is a formula`);
        assert.ok(!(typeof c.value === "string" && /^\s*=/.test(c.value)), `${ws.name}!${c.address} looks like formula text`);
        assert.ok(!(typeof c.value === "string" && /[×÷]/.test(c.value)), `${ws.name}!${c.address} has formula symbols`);
      }));
    }
    const sum = wb.worksheets[0];
    assert.equal(sum.getCell("B6").numFmt, '"¥"#,##0.00');
    assert.equal(sum.getCell("B6").value, report.kpis.payFen / 100);
    assert.equal(sum.getCell("B5").numFmt, "[h]:mm");
    if (purpose === "pay") {
      const ws = wb.worksheets[1];
      assert.equal(ws.getCell("F2").numFmt, '"¥"#,##0.00');
      assert.equal(ws.getCell("C2").numFmt, "[h]:mm");
      const last = ws.getRow(ws.rowCount);
      const rowsSum = Array.from({ length: ws.rowCount - 2 }, (_, i) => Math.round(Number(ws.getCell(`F${i + 2}`).value) * 100)).reduce((a, b) => a + b, 0);
      assert.equal(Math.round(Number(last.getCell(6).value) * 100), rowsSum, "total row is the sum of the rows");
    }
    if (purpose === "issues") {
      const kinds = new Set<string>();
      wb.worksheets[1].eachRow((r, n) => { if (n > 1) kinds.add(String(r.getCell(3).value)); });
      assert.ok(kinds.size >= 3, `issue kinds: ${[...kinds].join(", ")}`);
    }
  });
}
