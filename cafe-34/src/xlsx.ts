// Focused, clean Excel export for the manager (rule 15): the manager picks what it is for; the summary sheet comes
// first and the raw clock records last; header row and name column frozen; set widths; currency, duration and date
// formats; bold headers and light banding. Values only: every total is worked out here, so no cell holds a formula.
import ExcelJS from "exceljs";
import { buildReport, dateOf, minutesOf } from "../public/report.js";
import type { Cafe, Staff } from "./scheduler.ts";

export const PURPOSES = ["pay", "hours", "issues"] as const;
export type Purpose = (typeof PURPOSES)[number];

const T = {
  zh: {
    summary: "汇总", records: "打卡记录", pay: "本周工资", hours: "按员工工时", issues: "缺卡与超时",
    item: "项目", value: "数值", period: "时间范围", people: "人数", totalH: "合计工时", totalPay: "应发工资合计（元）",
    missing: "缺卡（漏上班或漏下班）", late: "迟到次数", over: "超出每周上限的人数", gaps: "无人可排的时段", training: "培训完成率",
    name: "姓名", rate: "时薪（元/小时）", worked: "上班时间", train: "培训时间", total: "合计工时", payCol: "应发工资（元）",
    scheduled: "已排工时", shifts: "班次", lateCol: "迟到", missedIn: "漏上班", missingOut: "漏下班", overCol: "超出上限",
    date: "日期", issue: "问题", detail: "说明", minutes: "分钟", kind: "类型", in: "上班打卡", out: "下班打卡", module: "培训课程",
    kShift: "上班", kTrain: "培训", lateTxt: "迟到", noRec: "排了班但没有打卡", noOut: "上班打卡后没有下班打卡", overTxt: "超出每周上限",
    sumRow: "合计", lateDetail: (m: number, s: string) => `比排班 ${s} 晚 ${m} 分钟打卡`, noRecDetail: (s: string, e: string) => `排班 ${s} 至 ${e}，没有打卡记录`,
    noOutDetail: (s: string) => `${s} 上班打卡，之后没有下班打卡`, overDetail: (m: number, c: number) => `超出 ${m} 分钟（每周上限 ${c} 小时）`,
    note: "说明：所有数值都已算好，单元格里没有公式。工时按整分钟计；工资按时薪折算，四舍五入到分。",
    status: { all: "全部", missing: "缺卡", late: "迟到", overcap: "超出上限", training: "培训未完成" } as Record<string, string>,
    filter: "筛选", robotAll: "全部机器人",
  },
  en: {
    summary: "Summary", records: "Clock records", pay: "Pay this week", hours: "Hours by person", issues: "Missing and over cap",
    item: "Item", value: "Value", period: "Period", people: "People", totalH: "Total hours", totalPay: "Total pay (yuan)",
    missing: "Missing clock records (in or out)", late: "Late clock-ins", over: "People over their weekly limit", gaps: "Slots nobody can cover", training: "Training done",
    name: "Name", rate: "Rate (yuan/h)", worked: "Shift time", train: "Training", total: "Total time", payCol: "Pay (yuan)",
    scheduled: "Scheduled", shifts: "Shifts", lateCol: "Late", missedIn: "No clock-in", missingOut: "No clock-out", overCol: "Over limit",
    date: "Date", issue: "Issue", detail: "Details", minutes: "Minutes", kind: "Type", in: "Clock-in", out: "Clock-out", module: "Training module",
    kShift: "Shift", kTrain: "Training", lateTxt: "Late", noRec: "Scheduled but no clock record", noOut: "Clocked in, never clocked out", overTxt: "Over weekly limit",
    sumRow: "Total", lateDetail: (m: number, s: string) => `Clocked in ${m} min after the ${s} start`, noRecDetail: (s: string, e: string) => `Scheduled ${s} to ${e}, no clock record`,
    noOutDetail: (s: string) => `Clocked in at ${s}, no clock-out since`, overDetail: (m: number, c: number) => `${m} min over (weekly limit ${c} h)`,
    note: "All values are already worked out; no cell holds a formula. Time counts whole minutes; pay is time at the hourly rate, rounded to the fen.",
    status: { all: "All", missing: "Missing clock records", late: "Late", overcap: "Over limit", training: "Training not done" } as Record<string, string>,
    filter: "Filter", robotAll: "All robots",
  },
};

const CURRENCY = '"¥"#,##0.00';
const DURATION = "[h]:mm"; // stored as days (minutes / 1440), shown as hours:minutes
const PCT = "0%";
const BAND = "FFF6F1E9";
const HEAD = "FFEFE7DA";
const clockTime = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
const excelDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`);

function styleTable(ws: ExcelJS.Worksheet, widths: number[], formats: (string | undefined)[], freezeName = true) {
  ws.columns = widths.map((w, i) => ({ width: w, style: formats[i] ? { numFmt: formats[i] } : {} }));
  const head = ws.getRow(1);
  head.font = { bold: true };
  head.alignment = { vertical: "middle", wrapText: true };
  head.height = 22;
  head.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD } }; c.border = { bottom: { style: "thin", color: { argb: "FFCBBDA9" } } }; });
  ws.views = [{ state: "frozen", xSplit: freezeName ? 1 : 0, ySplit: 1 }];
  ws.eachRow((row, n) => {
    if (n > 1 && n % 2 === 0) row.eachCell({ includeEmpty: true }, (c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BAND } }; });
    row.eachCell({ includeEmpty: false }, (c, col) => { if (formats[col - 1]) { c.numFmt = formats[col - 1]!; c.alignment = { horizontal: "right" }; } });
  });
}

export async function buildWorkbook(o: { purpose: Purpose; lang: "zh" | "en"; staff: Staff[]; cafe: Cafe; shifts: any[]; gaps: any[]; entries: any[]; from: string; to: string; station?: string; status?: string; now?: number }) {
  const t = T[o.lang];
  const rep = buildReport({ staff: o.staff, cafe: o.cafe, shifts: o.shifts, gaps: o.gaps, entries: o.entries, from: o.from, to: o.to, station: o.station, status: o.status, now: o.now });
  const name = (id: string) => o.staff.find((s) => s.id === id)!.name[o.lang];
  const wb = new ExcelJS.Workbook();
  wb.creator = "SPU Remote Café";
  wb.created = new Date();

  // 1. Summary first
  const sum = wb.addWorksheet(t.summary);
  const k = rep.kpis;
  const st = o.station && o.station !== "all" ? o.cafe.stations.find((x) => x.id === o.station)?.name[o.lang] ?? o.station : t.robotAll;
  sum.addRow([t.item, t.value]);
  sum.addRow([t.period, `${o.from} – ${o.to}`]);
  sum.addRow([t.filter, `${st} · ${t.status[o.status ?? "all"] ?? t.status.all}`]);
  sum.addRow([t.people, k.people]);
  sum.addRow([t.totalH, k.totalMinutes / 1440]);
  sum.addRow([t.totalPay, k.payFen / 100]);
  sum.addRow([t.missing, k.missingOut + k.missedIn]);
  sum.addRow([t.late, k.late]);
  sum.addRow([t.over, k.overPeople]);
  sum.addRow([t.gaps, k.gaps]);
  sum.addRow([t.training, k.trainingPct / 100]);
  sum.addRow([]);
  sum.addRow([t.note]);
  sum.columns = [{ width: 34 }, { width: 26 }];
  sum.getCell("B5").numFmt = DURATION;
  sum.getCell("B6").numFmt = CURRENCY;
  sum.getCell("B11").numFmt = PCT;
  styleTable(sum, [34, 26], [undefined, undefined], true);
  sum.getCell("B5").numFmt = DURATION;
  sum.getCell("B6").numFmt = CURRENCY;
  sum.getCell("B11").numFmt = PCT;
  for (const r of [4, 5, 6, 7, 8, 9, 10, 11]) sum.getCell(`B${r}`).alignment = { horizontal: "right" };
  sum.getCell("A13").font = { italic: true, color: { argb: "FF554A3F" } };
  sum.getCell("A13").fill = { type: "pattern", pattern: "none" };

  // 2. The sheet for the chosen purpose
  if (o.purpose === "pay") {
    const ws = wb.addWorksheet(t.pay);
    ws.addRow([t.name, t.rate, t.worked, t.train, t.total, t.payCol]);
    for (const r of rep.rows) ws.addRow([name(r.staffId), r.rateFen / 100, r.shiftMinutes / 1440, r.trainingMinutes / 1440, r.totalMinutes / 1440, r.payFen / 100]);
    const tot = ws.addRow([t.sumRow, null, rep.rows.reduce((n, r) => n + r.shiftMinutes, 0) / 1440, rep.rows.reduce((n, r) => n + r.trainingMinutes, 0) / 1440, k.totalMinutes / 1440, k.payFen / 100]);
    styleTable(ws, [16, 14, 12, 12, 12, 16], [undefined, CURRENCY, DURATION, DURATION, DURATION, CURRENCY]);
    tot.font = { bold: true };
  } else if (o.purpose === "hours") {
    const ws = wb.addWorksheet(t.hours);
    ws.addRow([t.name, t.scheduled, t.worked, t.train, t.total, t.shifts, t.lateCol, t.missedIn, t.missingOut, t.training]);
    for (const r of rep.rows) ws.addRow([name(r.staffId), r.scheduledMinutes / 1440, r.shiftMinutes / 1440, r.trainingMinutes / 1440, r.totalMinutes / 1440, r.shifts, r.late, r.missedIn, r.missingOut, r.trainingDone / r.trainingAll]);
    const tot = ws.addRow([t.sumRow, rep.rows.reduce((n, r) => n + r.scheduledMinutes, 0) / 1440, rep.rows.reduce((n, r) => n + r.shiftMinutes, 0) / 1440, rep.rows.reduce((n, r) => n + r.trainingMinutes, 0) / 1440, k.totalMinutes / 1440, rep.rows.reduce((n, r) => n + r.shifts, 0), k.late, k.missedIn, k.missingOut, k.trainingPct / 100]);
    styleTable(ws, [16, 12, 12, 12, 12, 8, 8, 10, 10, 12], [undefined, DURATION, DURATION, DURATION, DURATION, "0", "0", "0", "0", PCT]);
    tot.font = { bold: true };
  } else {
    const ws = wb.addWorksheet(t.issues);
    ws.addRow([t.name, t.date, t.issue, t.detail, t.minutes]);
    const issues: [string, string, string, string, number][] = [];
    for (const r of rep.rows) {
      for (const c of r.checks) {
        if (c.state === "late") issues.push([name(r.staffId), c.shift.date, t.lateTxt, t.lateDetail(c.lateMin, c.shift.start), c.lateMin]);
        if (c.state === "noRecord") issues.push([name(r.staffId), c.shift.date, t.noRec, t.noRecDetail(c.shift.start, c.shift.end), c.shift.minutes]);
      }
      for (const e of r.entries) if (e.kind === "shift" && !e.end && (o.now ?? Date.now()) - Date.parse(e.start) > ((o.cafe.maxShiftMinutes ?? 240) + 15) * 60000) issues.push([name(r.staffId), dateOf(e.start), t.noOut, t.noOutDetail(clockTime(e.start)), 0]);
      if (r.overMinutes > 0) issues.push([name(r.staffId), o.to, t.overTxt, t.overDetail(r.overMinutes, r.capMinutes / 60), r.overMinutes]);
    }
    issues.sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
    for (const i of issues) ws.addRow([i[0], excelDate(i[1]), i[2], i[3], i[4]]);
    styleTable(ws, [16, 12, 22, 40, 10], [undefined, "yyyy-mm-dd", undefined, undefined, "0"]);
  }

  // 3. Raw clock records last
  const raw = wb.addWorksheet(t.records);
  raw.addRow([t.name, t.kind, t.date, t.in, t.out, t.minutes, t.module]);
  const recs = rep.rows.flatMap((r) => r.entries.map((e: any) => ({ r, e }))).sort((a, b) => a.e.start.localeCompare(b.e.start));
  for (const { r, e } of recs) {
    raw.addRow([name(r.staffId), e.kind === "shift" ? t.kShift : t.kTrain, excelDate(dateOf(e.start)), clockTime(e.start), e.end ? clockTime(e.end) : "", e.end ? minutesOf(e) : null, e.moduleId ? o.cafe.modules.find((m) => m.id === e.moduleId)?.name[o.lang] ?? "" : ""]);
  }
  styleTable(raw, [16, 10, 12, 12, 12, 10, 26], [undefined, undefined, "yyyy-mm-dd", undefined, undefined, "0", undefined]);
  for (let i = 2; i <= raw.rowCount; i++) { raw.getCell(`D${i}`).alignment = { horizontal: "center" }; raw.getCell(`E${i}`).alignment = { horizontal: "center" }; }

  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), report: rep, sheetNames: wb.worksheets.map((w) => w.name) };
}

export async function buildViewWorkbook(view: { title: string; summary: string; columns: { id: string; type: string; label: string }[]; rows: Record<string, any>[] }) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(view.title.slice(0, 31).replace(/[\\/?*[\]:]/g, " "));
  const fmt = (type: string) => (type === "fen" ? CURRENCY : type === "min" ? DURATION : type === "pct" ? PCT : type === "date" ? "yyyy-mm-dd" : undefined);
  const val = (type: string, v: any) => (type === "fen" ? v / 100 : type === "min" ? v / 1440 : type === "pct" ? v / 100 : type === "date" ? excelDate(v) : v);
  ws.addRow(view.columns.map((c) => c.label));
  for (const r of view.rows) ws.addRow(view.columns.map((c) => val(c.type, r[c.id])));
  styleTable(ws, view.columns.map((c) => (c.type === "text" ? 16 : 14)), view.columns.map((c) => fmt(c.type)), view.columns[0]?.type === "text");
  ws.addRow([]);
  ws.addRow([view.summary]).font = { italic: true };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
