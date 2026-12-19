import { appendFileSync, existsSync, readFileSync } from "node:fs";
import ExcelJS from "exceljs";
import { esc, footer, langBar, page } from "./card.ts";
import { COST } from "./sop.ts";

// Organiser dashboard (rule 14) and its .xlsx export (rule 15).
// RED LINE: this module only ever reads the anonymised events log. It never opens a card file, so no letter text,
// title, picture, name or PIN can reach /admin or the export. Events carry: time, type, language, duration,
// choices, whether it was a tutorial run, and a hashed card reference (to count public/private and NFC writes).

type L = "zh" | "en";
export type EventType = "start" | "draft" | "image" | "seal" | "nfc" | "public" | "private" | "delete";
export type Ev = { t: string; type: EventType; lang?: L; ref?: string; sec?: number; ai?: boolean; tone?: string; length?: string; sample?: boolean };

export class Events {
  file: string; // (no parameter properties: Node's type stripping can't run them)
  constructor(file: string) {
    this.file = file;
  }
  log(type: EventType, e: Omit<Ev, "t" | "type"> = {}) {
    appendFileSync(this.file, JSON.stringify({ t: new Date().toISOString(), type, ...e }) + "\n", { mode: 0o600 });
  }
  all(): Ev[] {
    if (!existsSync(this.file)) return [];
    return readFileSync(this.file, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => {
        try {
          return JSON.parse(l) as Ev;
        } catch {
          return null;
        }
      })
      .filter((e): e is Ev => !!e);
  }
}

// The event runs in China: days and hours are China time (UTC+8).
const TZ = "Asia/Shanghai";
const dayOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const hourOf = (iso: string) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hour12: false }).format(new Date(iso))) % 24;
export const today = () => dayOf(new Date().toISOString());
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

export type Filter = { from: string; to: string; tutorial: boolean; day?: string };
type Bucket = { started: number; drafts: number; images: number; sealed: number; secs: number[]; ai: number; nfc: number; cost: number };
const bucket = (): Bucket => ({ started: 0, drafts: 0, images: 0, sealed: 0, secs: [], ai: 0, nfc: 0, cost: 0 });
function add(b: Bucket, e: Ev) {
  if (e.type === "start") (b.started++, (b.cost += COST.grokChat));
  if (e.type === "draft") (b.drafts++, (b.cost += COST.claude));
  if (e.type === "image") (b.images++, (b.cost += COST.image));
  if (e.type === "seal") {
    b.sealed++;
    if (typeof e.sec === "number") b.secs.push(e.sec);
    if (e.ai) b.ai++;
  }
  if (e.type === "nfc") b.nfc++;
}

export function stats(events: Ev[], f: Filter) {
  const inRange = events.filter((e) => {
    const d = dayOf(e.t);
    return d >= f.from && d <= f.to && (f.tutorial || !e.sample);
  });
  const total = bucket();
  const days = new Map<string, Bucket>();
  const hours = new Map<string, Bucket>(); // "YYYY-MM-DD HH"
  for (const e of inRange) {
    add(total, e);
    const d = dayOf(e.t);
    if (!days.has(d)) days.set(d, bucket());
    add(days.get(d)!, e);
    const k = `${d} ${String(hourOf(e.t)).padStart(2, "0")}`;
    if (!hours.has(k)) hours.set(k, bucket());
    add(hours.get(k)!, e);
  }
  // current visibility of the cards sealed in range (latest public/private event wins; deleted cards drop out)
  const sealedRefs = new Set(inRange.filter((e) => e.type === "seal" && e.ref).map((e) => e.ref!));
  const state = new Map<string, "public" | "private" | "deleted">();
  for (const r of sealedRefs) state.set(r, "private");
  for (const e of events) if (e.ref && sealedRefs.has(e.ref) && (e.type === "public" || e.type === "private" || e.type === "delete")) state.set(e.ref, e.type === "delete" ? "deleted" : e.type);
  const vis = { public: 0, private: 0, deleted: 0 };
  for (const v of state.values()) vis[v]++;
  const tutorialRuns = events.filter((e) => e.sample && e.type === "start" && dayOf(e.t) >= f.from && dayOf(e.t) <= f.to).length;
  return { total, days, hours, vis, tutorialRuns, events: inRange };
}

const T = {
  zh: {
    title: "活动后台", login: "主办方登录", pin: "主办方 PIN", enter: "进入", wrong: "PIN 不对。", locked: "错误次数太多，请 15 分钟后再试。", logout: "退出",
    from: "从", to: "到", tutorial: "包含教程演示", apply: "筛选", export: "导出 Excel（.xlsx）", tz: "时间按北京时间。",
    privacy: "这里只有数量和用时，永远看不到任何一封信的内容、标题、图片、名字或 PIN。",
    h: { sealed: "封存的信", avg: "平均用时", ai: "选了 AI 配图", nfc: "在页面上写入的 NFC 卡", vis: "公开 / 仅自己可见", cost: "估算成本" },
    how: {
      sealed: (n: number) => `所选日期内盖印封存的信，共 ${n} 次开始写信。`,
      avg: "从点「开始写信」到盖印，所有封存的信取平均。",
      ai: "封存的信里，选了 AI 配图的比例。",
      nfc: "用安卓 Chrome 一键写入成功的次数；用其他 App 写入的我们看不到。",
      vis: (d: number) => `所选日期内封存的信现在的状态${d ? `，另有 ${d} 封已被主人删除` : ""}。`,
      cost: "开始写信次数乘对话费用，加上写信次数乘写信费用，再加上 AI 配图张数乘单张价格。单价见 /sop。",
    },
    days: "按天", hours: "按小时", day: "日期", hour: "时段", started: "开始", sealedC: "封存", avgC: "平均用时", aiC: "AI 配图", nfcC: "写卡", costC: "成本（元）",
    drill: "点日期看当天每小时", none: "这段时间还没有数据。", tutorialNote: (n: number) => `教程演示 ${n} 次（默认不计入上面的数字）。`,
  },
  en: {
    title: "Organiser dashboard", login: "Organiser sign-in", pin: "Organiser PIN", enter: "Enter", wrong: "Wrong PIN.", locked: "Too many tries. Try again in 15 minutes.", logout: "Sign out",
    from: "From", to: "To", tutorial: "Include tutorial runs", apply: "Filter", export: "Export to Excel (.xlsx)", tz: "Times are China time.",
    privacy: "Counts and timings only. No letter text, title, picture, name or PIN ever appears here.",
    h: { sealed: "Letters sealed", avg: "Average time to seal", ai: "Chose an AI picture", nfc: "NFC cards written on the page", vis: "Public / private", cost: "Estimated cost" },
    how: {
      sealed: (n: number) => `Letters stamped and sealed in the chosen dates, out of ${n} letters started.`,
      avg: "From tapping Start to sealing, averaged over the sealed letters.",
      ai: "Share of sealed letters that chose an AI picture.",
      nfc: "Successful one-tap writes on Android Chrome; writes made with other apps are invisible to us.",
      vis: (d: number) => `Current state of the letters sealed in the chosen dates${d ? `; ${d} more were deleted by their owners` : ""}.`,
      cost: "Letters started times the chat cost, plus letters drafted times the letter cost, plus AI pictures times the price per picture. Prices are on /sop.",
    },
    days: "By day", hours: "By hour", day: "Date", hour: "Hour", started: "Started", sealedC: "Sealed", avgC: "Avg time", aiC: "AI picture", nfcC: "Cards", costC: "Cost (¥)",
    drill: "Click a date to see its hours", none: "No data for these dates yet.", tutorialNote: (n: number) => `${n} tutorial runs (left out of the numbers above unless included).`,
  },
};

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const usd = (n: number) => `¥${(n * COST.usdCny).toFixed(2)}`; // costs are kept in USD (API price lists); shown in ¥

export function renderLogin(lang: L, err?: "wrong" | "locked", demoPin?: string): string {
  const t = T[lang];
  return page(
    lang,
    `Mark印 · ${t.title}`,
    `<main class="wrap stack">${langBar(lang, "/admin")}
<section class="paper stack" style="text-align:center"><h1 style="font-family:var(--serif);font-size:22px;margin:0">${t.login}</h1>
<p class="hint" style="margin:0">${t.privacy}</p>
<form method="post" action="/admin/login" class="stack" style="text-align:left"><input type="hidden" name="lang" value="${lang}">
<label class="hint" for="apin">${t.pin}${demoPin ? (lang === "zh" ? `（演示版 PIN：<b>${demoPin}</b>）` : ` (demo PIN: <b>${demoPin}</b>)`) : ""}</label><input class="field" id="apin" name="pin" type="password" inputmode="numeric" autocomplete="off" required style="letter-spacing:.3em;text-align:center;font-size:20px">
${err ? `<div id="adminErr" role="alert" style="color:var(--cinnabar-dk);font-size:14px">${err === "wrong" ? t.wrong : t.locked}</div>` : ""}
<button class="btn block" id="adminEnter">${t.enter}</button></form></section>${footer(lang)}</main>`,
  );
}

export function renderAdmin(lang: L, events: Ev[], f: Filter): string {
  const t = T[lang];
  const s = stats(events, f);
  const tt = s.total;
  const q = (extra: Record<string, string> = {}) => {
    const p = new URLSearchParams({ lang, from: f.from, to: f.to, ...(f.tutorial ? { tutorial: "1" } : {}), ...extra });
    return p.toString();
  };
  const tile = (id: string, label: string, value: string, how: string) =>
    `<div class="panel tile" id="${id}"><div class="hint">${label}</div><div class="big">${esc(value)}</div><div class="hint how">${esc(how)}</div></div>`;
  const tiles = [
    tile("kSealed", t.h.sealed, String(tt.sealed), t.how.sealed(tt.started)),
    tile("kAvg", t.h.avg, tt.secs.length ? mmss(avg(tt.secs)) : "—", t.how.avg),
    tile("kAi", t.h.ai, pct(tt.ai, tt.sealed), t.how.ai),
    tile("kNfc", t.h.nfc, String(tt.nfc), t.how.nfc),
    tile("kVis", t.h.vis, `${s.vis.public} / ${s.vis.private}`, t.how.vis(s.vis.deleted)),
    tile("kCost", t.h.cost, usd(tt.cost), t.how.cost),
  ].join("");
  const row = (label: string, b: Bucket, link?: string) =>
    `<tr>${link ? `<td><a href="${link}" class="drill">${esc(label)}</a></td>` : `<td>${esc(label)}</td>`}<td>${b.started}</td><td>${b.sealed}</td><td>${b.secs.length ? mmss(avg(b.secs)) : "—"}</td><td>${pct(b.ai, b.sealed)}</td><td>${b.nfc}</td><td>${usd(b.cost)}</td></tr>`;
  const head = (first: string) => `<tr><th>${first}</th><th>${t.started}</th><th>${t.sealedC}</th><th>${t.avgC}</th><th>${t.aiC}</th><th>${t.nfcC}</th><th>${t.costC}</th></tr>`;
  const dayRows = [...s.days.entries()].sort().map(([d, b]) => row(d, b, `/admin?${q({ day: d })}#hours`)).join("");
  const day = f.day ?? [...s.days.keys()].sort().pop();
  const hourRows = [...s.hours.entries()]
    .filter(([k]) => k.startsWith(day ?? "~"))
    .sort()
    .map(([k, b]) => {
      const h = Number(k.slice(11));
      return row(`${String(h).padStart(2, "0")}:00–${String(h + 1).padStart(2, "0")}:00`, b);
    })
    .join("");
  const body = `<main class="wrap wide stack">
${langBar(lang, "/admin")}
<div class="row" style="justify-content:space-between"><h1 style="font-family:var(--serif);font-size:24px;margin:0">${t.title}</h1>
<div class="row"><a class="btn ghost small" id="adminTour" href="/?lang=${lang}&tour=1">${lang === "zh" ? "演示教程" : "Show me how"}</a><form method="post" action="/admin/logout"><input type="hidden" name="lang" value="${lang}"><button class="btn ghost small" id="adminLogout">${t.logout}</button></form></div></div>
<p class="hint" style="margin:0" id="privacyNote">${t.privacy} ${t.tz}</p>
<form method="get" action="/admin" class="row panel" id="filters"><input type="hidden" name="lang" value="${lang}">
<label class="hint">${t.from} <input class="field" type="date" name="from" id="fFrom" value="${f.from}" style="width:auto;min-height:40px"></label>
<label class="hint">${t.to} <input class="field" type="date" name="to" id="fTo" value="${f.to}" style="width:auto;min-height:40px"></label>
<label class="check" style="font-size:14px"><input type="checkbox" name="tutorial" value="1" id="fTutorial" ${f.tutorial ? "checked" : ""}><span>${t.tutorial}</span></label>
<button class="btn small" id="fApply">${t.apply}</button>
<a class="btn red small" id="export" href="/admin/export.xlsx?${q()}">${t.export}</a></form>
<section class="tiles">${tiles}</section>
<p class="hint" id="tutorialNote" style="margin:0">${t.tutorialNote(s.tutorialRuns)}</p>
<section class="panel"><h2 style="font-size:17px;margin:0 0 4px">${t.days}</h2><p class="hint" style="margin:0 0 8px">${t.drill}</p>
${dayRows ? `<div class="scrollx"><table class="grid" id="dayTable">${head(t.day)}${dayRows}</table></div>` : `<p class="hint" id="noData">${t.none}</p>`}</section>
<section class="panel" id="hours"><h2 style="font-size:17px;margin:0 0 8px">${t.hours}${day ? ` · ${day}` : ""}</h2>
${hourRows ? `<div class="scrollx"><table class="grid" id="hourTable">${head(t.hour)}${hourRows}</table></div>` : `<p class="hint">${t.none}</p>`}</section>
${footer(lang)}
</main>`;
  return page(lang, `Mark印 · ${t.title}`, body);
}

/** The .xlsx: summary first, the per-hour table, anonymised events last. Values only, no formulas. */
export async function exportXlsx(lang: L, events: Ev[], f: Filter): Promise<Buffer> {
  const t = T[lang];
  const s = stats(events, f);
  const tt = s.total;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Mark印";
  const headStyle = (ws: ExcelJS.Worksheet, freezeCols = 1) => {
    const h = ws.getRow(1);
    h.font = { bold: true, color: { argb: "FFFFFFFF" } };
    h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D1A16" } };
    h.alignment = { vertical: "middle" };
    h.height = 20;
    ws.views = [{ state: "frozen", xSplit: freezeCols, ySplit: 1 }];
    ws.eachRow((r, i) => {
      if (i > 1 && i % 2 === 1) r.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF6F0E5" } };
    });
  };
  // 1. Summary
  const sum = wb.addWorksheet(lang === "zh" ? "概览" : "Summary");
  sum.columns = [
    { header: lang === "zh" ? "指标" : "Measure", key: "k", width: 30 },
    { header: lang === "zh" ? "数值" : "Value", key: "v", width: 16 },
    { header: lang === "zh" ? "怎么算的" : "How it is worked out", key: "how", width: 90 },
  ];
  sum.addRow({ k: lang === "zh" ? "日期范围（北京时间）" : "Dates (China time)", v: `${f.from} – ${f.to}`, how: f.tutorial ? t.tutorial : "" });
  sum.addRow({ k: t.h.sealed, v: tt.sealed, how: t.how.sealed(tt.started) });
  const avgRow = sum.addRow({ k: t.h.avg, v: tt.secs.length ? Math.round(avg(tt.secs)) / 86400 : null, how: t.how.avg });
  avgRow.getCell("v").numFmt = "[m]:ss";
  const aiRow = sum.addRow({ k: t.h.ai, v: tt.sealed ? tt.ai / tt.sealed : null, how: t.how.ai });
  aiRow.getCell("v").numFmt = "0%";
  sum.addRow({ k: t.h.nfc, v: tt.nfc, how: t.how.nfc });
  sum.addRow({ k: lang === "zh" ? "公开" : "Public", v: s.vis.public, how: t.how.vis(s.vis.deleted) });
  sum.addRow({ k: lang === "zh" ? "仅自己可见" : "Private", v: s.vis.private, how: "" });
  const costRow = sum.addRow({ k: t.h.cost, v: Math.round(tt.cost * COST.usdCny * 100) / 100, how: t.how.cost });
  costRow.getCell("v").numFmt = '"¥"#,##0.00';
  sum.addRow({ k: lang === "zh" ? "隐私" : "Privacy", v: "", how: t.privacy });
  sum.getColumn("v").alignment = { horizontal: "right" };
  sum.getColumn("how").alignment = { wrapText: true, vertical: "top" };
  headStyle(sum);
  // 2. Per hour
  const ph = wb.addWorksheet(lang === "zh" ? "按小时" : "Per hour");
  ph.columns = [
    { header: t.day, key: "d", width: 12 },
    { header: t.hour, key: "h", width: 14 },
    { header: t.started, key: "s", width: 10 },
    { header: t.sealedC, key: "z", width: 10 },
    { header: t.avgC, key: "a", width: 12 },
    { header: t.aiC, key: "ai", width: 12 },
    { header: t.nfcC, key: "n", width: 10 },
    { header: t.costC, key: "c", width: 12 },
  ];
  for (const [k, b] of [...s.hours.entries()].sort()) {
    const h = Number(k.slice(11));
    const r = ph.addRow({ d: k.slice(0, 10), h: `${String(h).padStart(2, "0")}:00–${String(h + 1).padStart(2, "0")}:00`, s: b.started, z: b.sealed, a: b.secs.length ? Math.round(avg(b.secs)) / 86400 : null, ai: b.sealed ? b.ai / b.sealed : null, n: b.nfc, c: Math.round(b.cost * COST.usdCny * 100) / 100 });
    r.getCell("a").numFmt = "[m]:ss";
    r.getCell("ai").numFmt = "0%";
    r.getCell("c").numFmt = '"¥"#,##0.00';
  }
  for (const k of ["s", "z", "a", "ai", "n", "c"]) ph.getColumn(k).alignment = { horizontal: "right" };
  headStyle(ph, 2);
  // 3. Raw anonymised events
  const ev = wb.addWorksheet(lang === "zh" ? "事件（匿名）" : "Events (anonymised)");
  ev.columns = [
    { header: lang === "zh" ? "时间（北京时间）" : "Time (China)", key: "t", width: 20 },
    { header: lang === "zh" ? "事件" : "Event", key: "type", width: 10 },
    { header: lang === "zh" ? "语言" : "Language", key: "lang", width: 10 },
    { header: lang === "zh" ? "用时（秒）" : "Time (s)", key: "sec", width: 10 },
    { header: lang === "zh" ? "AI 配图" : "AI picture", key: "ai", width: 10 },
    { header: lang === "zh" ? "语气" : "Tone", key: "tone", width: 10 },
    { header: lang === "zh" ? "长度" : "Length", key: "length", width: 10 },
    { header: lang === "zh" ? "教程" : "Tutorial", key: "sample", width: 10 },
  ];
  for (const e of s.events) {
    const local = new Date(new Date(e.t).getTime() + 8 * 3600_000); // shown as China time, stored as a date value
    const r = ev.addRow({ t: local, type: e.type, lang: e.lang ?? "", sec: e.sec ?? null, ai: e.ai === undefined ? "" : e.ai ? "✓" : "", tone: e.tone ?? "", length: e.length ?? "", sample: e.sample ? "✓" : "" });
    r.getCell("t").numFmt = "yyyy-mm-dd hh:mm:ss";
  }
  headStyle(ev);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
