import { buildReport, dateOf, minutesOf } from "./report.js";

export const SOURCES = {
  payroll: {
    person: { name: "text", planned: "min", hours: "min", pay: "fen", late: "int", missedIn: "int", missingOut: "int", alerts: "int", capPct: "pct" },
    day: { date: "date", name: "text", hours: "min", pay: "fen", late: "int" },
  },
  shifts: { date: "date", time: "text", station: "text", name: "text", minutes: "min" },
  requests: { date: "date", name: "text", kind: "text", status: "text" },
  gaps: { date: "date", time: "text", station: "text", minutes: "min" },
};
export const PERIODS = ["thisWeek", "nextWeek", "month"];
export const OPS = ["=", "!=", ">", ">=", "<", "<="];
const KEYS = ["source", "period", "groupBy", "filters", "sort", "columns", "key", "title", "summary"];

export const COL_LABELS = {
  zh: { name: "姓名", planned: "排班", hours: "实际工时", pay: "工资", late: "迟到", missedIn: "缺卡", missingOut: "未打下班卡", alerts: "异常合计", capPct: "占工时上限", date: "日期", time: "时间", station: "岗位", minutes: "时长", kind: "类型", status: "状态" },
  en: { name: "Name", planned: "Planned", hours: "Worked", pay: "Pay", late: "Late", missedIn: "Missed", missingOut: "No clock-out", alerts: "Alerts", capPct: "Of weekly limit", date: "Date", time: "Time", station: "Station", minutes: "Length", kind: "Type", status: "Status" },
};

const colsOf = (spec) => (spec.source === "payroll" ? SOURCES.payroll[spec.groupBy ?? "person"] : SOURCES[spec.source]);
const safeText = (s, max) => typeof s === "string" && s.length <= max && !/[<>{}\d０-９]/.test(s.replace(/\{n\}|\{sum:[a-zA-Z]+\}/g, ""));

export function validateSpec(raw) {
  let spec = raw;
  if (typeof raw === "string") {
    try { spec = JSON.parse(raw); } catch { return { ok: false, reason: "not_json" }; }
  }
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) return { ok: false, reason: "not_object" };
  if (Object.keys(spec).some((k) => !KEYS.includes(k))) return { ok: false, reason: "unknown_key" };
  if (!Object.hasOwn(SOURCES, spec.source)) return { ok: false, reason: "source" };
  if (!PERIODS.includes(spec.period)) return { ok: false, reason: "period" };
  if (spec.source !== "payroll") spec = { ...spec, groupBy: undefined };
  if (spec.groupBy !== undefined && !["person", "day"].includes(spec.groupBy)) return { ok: false, reason: "groupBy" };
  if (typeof spec.summary === "string") spec = { ...spec, summary: spec.summary.replace(/[¥￥]\s*(\{sum:)/g, "$1").replace(/(\{sum:[a-zA-Z]+\})\s*(元|分钟|小时|块)/g, "$1") };
  const cols = colsOf(spec);
  const has = (c) => typeof c === "string" && Object.hasOwn(cols, c);
  if (!Array.isArray(spec.columns) || !spec.columns.length || spec.columns.length > 6 || !spec.columns.every(has) || new Set(spec.columns).size !== spec.columns.length) return { ok: false, reason: "columns" };
  const filters = spec.filters ?? [];
  if (!Array.isArray(filters) || filters.length > 4) return { ok: false, reason: "filters" };
  for (const f of filters) {
    if (!f || typeof f !== "object" || Object.keys(f).some((k) => !["col", "op", "value"].includes(k))) return { ok: false, reason: "filter" };
    if (!has(f.col) || !OPS.includes(f.op)) return { ok: false, reason: "filter" };
    const text = ["text", "date"].includes(cols[f.col]);
    if (text ? !(typeof f.value === "string" && f.value.length <= 20 && !/[<>]/.test(f.value)) : !(typeof f.value === "number" && Number.isFinite(f.value))) return { ok: false, reason: "filter_value" };
    if (text && !["=", "!="].includes(f.op) && cols[f.col] !== "date") return { ok: false, reason: "filter_op" };
  }
  if (spec.sort !== undefined && !(spec.sort && has(spec.sort.col) && ["asc", "desc"].includes(spec.sort.dir) && Object.keys(spec.sort).length === 2)) return { ok: false, reason: "sort" };
  if (spec.key !== undefined && !spec.columns.includes(spec.key)) return { ok: false, reason: "key" };
  if (!safeText(spec.title, 30) || !spec.title.trim()) return { ok: false, reason: "title" };
  if (spec.summary !== undefined) {
    if (!safeText(spec.summary, 60)) return { ok: false, reason: "summary" };
    for (const m of spec.summary.matchAll(/\{sum:([a-zA-Z]+)\}/g)) if (!has(m[1]) || ["text", "date", "pct"].includes(cols[m[1]])) return { ok: false, reason: "summary" };
  }
  return { ok: true, spec: { source: spec.source, period: spec.period, groupBy: spec.source === "payroll" ? spec.groupBy ?? "person" : undefined, filters, sort: spec.sort, columns: spec.columns, key: spec.key ?? spec.sort?.col ?? spec.columns[spec.columns.length - 1], title: spec.title.trim(), summary: spec.summary } };
}

function range(data, period) {
  if (period === "thisWeek") return [data.weeks[0].dates.mon, data.weeks[0].dates.sun];
  if (period === "nextWeek") return [data.weeks[1].dates.mon, data.weeks[1].dates.sun];
  const m = data.now.date.slice(0, 7);
  const last = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
  return [`${m}-01`, `${m}-${String(last).padStart(2, "0")}`];
}

function rowsFor(spec, data, label, lang) {
  const [from, to] = range(data, spec.period);
  const inR = (d) => d >= from && d <= to;
  const nameOf = (id) => data.staff.find((s) => s.id === id)?.name[lang] ?? id;
  if (spec.source === "payroll") {
    const gaps = data.weeks.flatMap((w) => w.gaps);
    const report = buildReport({ staff: data.staff, cafe: data.cafe, shifts: data.shifts, gaps, entries: data.entries, from, to, now: data.nowMs });
    if (spec.groupBy === "day") {
      return report.rows.flatMap((r) => {
        const byDate = new Map();
        for (const e of r.entries) {
          const d = dateOf(e.start);
          byDate.set(d, (byDate.get(d) ?? 0) + minutesOf(e));
        }
        return [...byDate].map(([date, min]) => ({ staffId: r.staffId, date, name: nameOf(r.staffId), hours: min, pay: Math.round((min * r.rateFen) / 60), late: r.checks.filter((c) => c.state === "late" && c.shift.date === date).length }));
      });
    }
    return report.rows.map((r) => ({ staffId: r.staffId, name: nameOf(r.staffId), planned: r.scheduledMinutes, hours: r.totalMinutes, pay: r.payFen, late: r.late, missedIn: r.missedIn, missingOut: r.missingOut, alerts: r.late + r.missedIn + r.missingOut, capPct: spec.period === "month" ? 0 : Math.round((r.scheduledMinutes / r.capMinutes) * 100) }));
  }
  if (spec.source === "shifts") return data.shifts.filter((x) => inR(x.date)).map((x) => ({ staffId: x.staffId, date: x.date, time: `${x.start}–${x.end}`, station: label(`station_${x.station}`), name: nameOf(x.staffId), minutes: x.minutes }));
  if (spec.source === "requests") return data.requests.filter((r) => inR(r.date)).map((r) => ({ staffId: r.staffId, date: r.date, name: nameOf(r.staffId), kind: label(`k${cap(r.kind)}`), status: label(`s${cap(r.status)}`) }));
  const seen = new Set();
  return data.weeks.flatMap((w) => w.gaps).filter((g) => inR(g.date) && !seen.has(`${g.date}|${g.station}|${g.start}`) && seen.add(`${g.date}|${g.station}|${g.start}`)).map((g) => ({ date: g.date, time: `${g.start}–${g.end}`, station: label(`station_${g.station}`), minutes: toMin(g.end) - toMin(g.start) }));
}

const cap = (x) => x[0].toUpperCase() + x.slice(1);
function toMin(hhmm) { return Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)); }

function matches(row, f, data) {
  let v = row[f.col];
  if (f.col === "name") {
    const s = data.staff.find((x) => x.id === row.staffId);
    const hit = s ? s.name.zh === f.value || s.name.en.toLowerCase() === f.value.toLowerCase() : v === f.value;
    return f.op === "=" ? hit : !hit;
  }
  const w = f.value;
  return f.op === "=" ? v === w : f.op === "!=" ? v !== w : f.op === ">" ? v > w : f.op === ">=" ? v >= w : f.op === "<" ? v < w : v <= w;
}

export function formatValue(type, v, lang) {
  if (type === "fen") return `¥${(v / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (type === "min") {
    const h = Math.floor(v / 60);
    const m = v % 60;
    return lang === "en" ? (m ? `${h}h ${m}m` : `${h}h`) : m ? `${h} 小时 ${m} 分` : `${h} 小时`;
  }
  if (type === "pct") return `${v}%`;
  if (type === "date") return `${Number(v.slice(5, 7))}/${Number(v.slice(8, 10))}`;
  return String(v);
}

const DEFAULT_SUMMARY = { zh: "共 {n} 行", en: "{n} rows" };

export function runView(spec, data, { label = (k) => k, lang = "zh" } = {}) {
  const types = colsOf(spec);
  let rows = rowsFor(spec, data, label, lang).filter((r) => spec.filters.every((f) => matches(r, f, data)));
  if (spec.sort) {
    const { col, dir } = spec.sort;
    const k = dir === "desc" ? -1 : 1;
    rows = [...rows].sort((a, b) => (a[col] > b[col] ? k : a[col] < b[col] ? -k : 0));
  }
  const summary = (spec.summary ?? DEFAULT_SUMMARY[lang]).replace(/\{n\}/g, String(rows.length)).replace(/\{sum:([a-zA-Z]+)\}/g, (_, c) => formatValue(types[c], rows.reduce((n, r) => n + r[c], 0), lang));
  return { title: spec.title, key: spec.key, columns: spec.columns.map((c) => ({ id: c, type: types[c], label: COL_LABELS[lang][c] })), rows, summary };
}

const has = (q, re) => re.test(q);

export const EXAMPLES = {
  zh: ["本周谁有缺卡或迟到", "谁快到工时上限", "按人工成本从高到低", "下周还有哪些班没人", "王乐宁这个月的工资明细"],
  en: ["Who missed a clock-in or was late this week", "Who is close to the hours limit", "Labour cost, highest first", "Unfilled shifts next week", "Wang Lening's pay this month"],
};
export const isExample = (q) => [...EXAMPLES.zh, ...EXAMPLES.en].includes(String(q ?? "").trim());

export function ruleSpec(question, staff) {
  const q = String(question ?? "").trim();
  const who = staff.find((s) => q.includes(s.name.zh) || q.toLowerCase().includes(s.name.en.toLowerCase()));
  const period = has(q, /下周|next week/i) ? "nextWeek" : has(q, /本月|这个月|this month|month/i) ? "month" : "thisWeek";
  if (who && has(q, /工资|明细|pay|wage/i)) return { source: "payroll", period: has(q, /周|week/i) && !has(q, /月|month/i) ? period : "month", groupBy: "day", filters: [{ col: "name", op: "=", value: who.name.zh }], sort: { col: "date", dir: "asc" }, columns: ["date", "hours", "pay", "late"], key: "pay", title: `${who.name.zh} · 工资明细`, summary: "{n} 天有打卡，合计 {sum:pay}" };
  if (has(q, /缺卡|迟到|漏打|missed|late/i)) return { source: "payroll", period, filters: [{ col: "alerts", op: ">", value: 0 }], sort: { col: "alerts", dir: "desc" }, columns: ["name", "late", "missedIn", "missingOut", "alerts"], key: "alerts", title: "缺卡或迟到", summary: "{n} 人有缺卡或迟到，共 {sum:alerts} 次" };
  if (has(q, /上限|超时|工时.*(快|满)|limit|cap/i)) return { source: "payroll", period: period === "month" ? "thisWeek" : period, filters: [{ col: "capPct", op: ">=", value: 90 }], sort: { col: "capPct", dir: "desc" }, columns: ["name", "planned", "capPct"], key: "capPct", title: "快到工时上限", summary: "{n} 人排班已到上限的九成以上" };
  if (has(q, /人工成本|成本|cost/i)) return { source: "payroll", period, sort: { col: "pay", dir: "desc" }, columns: ["name", "hours", "pay"], key: "pay", title: "人工成本从高到低", summary: "{n} 人，合计 {sum:pay}" };
  if (has(q, /没人|空班|缺人|空缺|gap|unfilled|empty/i)) return { source: "gaps", period: has(q, /本周|this week/i) ? "thisWeek" : "nextWeek", sort: { col: "date", dir: "asc" }, columns: ["date", "time", "station", "minutes"], key: "minutes", title: "还没人的班", summary: "{n} 个空班，共 {sum:minutes}" };
  return null;
}

export function viewPrompt(question, staff, today) {
  const cols = Object.fromEntries(Object.entries(SOURCES).flatMap(([k, v]) => (k === "payroll" ? [["payroll(groupBy person)", Object.keys(v.person)], ["payroll(groupBy day)", Object.keys(v.day)]] : [[k, Object.keys(v)]])));
  return [
    { role: "system", content: `You turn a café manager's question into a JSON view spec. Never compute or write numbers about the data; code computes everything. Today is ${today}. Staff names: ${staff.map((s) => s.name.zh).join("、")}.
Return JSON only: {"source":"payroll|shifts|requests|gaps","period":"thisWeek|nextWeek|month","groupBy":"person|day" (payroll only),"filters":[{"col","op":"= != > >= < <=","value"}],"sort":{"col","dir":"asc|desc"},"columns":[up to 6],"key":"column to highlight","title":"short Chinese title, no digits","summary":"short Chinese line using only {n} and {sum:col} placeholders, no digits"}
Use source payroll for questions about people (hours, pay, alerts, limits); shifts lists individual shifts. Columns per source: ${JSON.stringify(cols)}. Units: hours/planned/minutes are minutes, pay is fen, capPct is percent of the weekly limit, alerts = late+missedIn+missingOut. Filter by person with {"col":"name","op":"=","value":"<name>"}. When the question asks who or which rows match a condition, add filters so only matching rows remain (e.g. alerts > 0, capPct >= 90).
If the question is not about this café's shifts, pay, requests or gaps, return {"source":"none"}.` },
    { role: "user", content: String(question).slice(0, 200) },
  ];
}
