// The market organiser's dashboard data and its .xlsx export. Owner keys never leave this module.
import ExcelJS from "exceljs";
import { allShops, questionsOf } from "./store.ts";
import type { Shop } from "./generate.ts";

export type Filters = { from?: string; to?: string; category?: string; status?: string; includeTest?: boolean };
type Q = { at: string; q: string; lang: string; known: boolean; answer: string; guard?: string; vouch?: boolean };

// Dates are market days in China time (UTC+8).
export const cnDate = (iso: string) => new Date(new Date(iso).getTime() + 8 * 3600_000).toISOString().slice(0, 10);
export const todayCn = () => cnDate(new Date().toISOString());

const CATEGORY_NAMES: Record<string, [string, string]> = {
  handmade: ["手作", "Handmade"], snack: ["小吃", "Snacks"], vintage: ["旧货", "Vintage"], print: ["版画印刷", "Prints"], artisan: ["手艺", "Artisan"], other: ["其他", "Other"],
};
export const categoryName = (c: string) => CATEGORY_NAMES[c] ?? CATEGORY_NAMES.other;

export function stallRow(s: Shop, f: Filters) {
  const answered = new Set((s.extraFacts ?? []).map((x) => x.q));
  // Questions from automated tests (and all traffic before launch) are flagged "test" and left out by default.
  const all: Q[] = questionsOf(s.id).filter((q: any) => f.includeTest || !q.test);
  const inRange = all.filter((q) => { const d = cnDate(q.at); return (!f.from || d >= f.from) && (!f.to || d <= f.to); });
  const known = inRange.filter((q) => q.known).length;
  const waiting = [...new Map(all.filter((q) => !q.known && !q.vouch && !answered.has(q.q)).map((q) => [q.q, q])).values()];
  // Red line: hype or invented content removed when the page was built, plus answers that refused to confirm a
  // boast or claim ("I can't vouch for that"), plus answers the checker stopped.
  const builtBlocks = (s.check?.removed?.length ?? 0) + (s.check?.firstDraft?.length ?? 0) + (s.check?.ownerBoasts?.length ?? 0);
  const answerBlocks = inRange.filter((q) => q.vouch || /tripped|superlative|claim/.test(q.guard ?? "")).length;
  const status = waiting.length ? "needs-owner" : inRange.length ? "ok" : "quiet";
  return {
    id: s.id, name: s.name, category: CATEGORY_NAMES[s.category] ? s.category : "other", categoryName: categoryName(s.category || "other"), sample: !!s.sample, test: !!((s as any).test || (s as any).tour),
    createdAt: s.createdAt, products: s.products.length, questions: inRange.length, answered: known, askOwner: inRange.length - known,
    answeredPct: inRange.length ? known / inRange.length : null, waiting: waiting.length, waitingList: waiting.slice(-20).map((q) => ({ at: q.at, q: q.q })),
    redLine: builtBlocks + answerBlocks, builtBlocks, answerBlocks, status,
    raw: inRange,
  };
}

export function dashboard(f: Filters) {
  const shops = allShops().filter((s) => f.includeTest || !((s as any).test || (s as any).tour));
  let rows = shops.map((s) => stallRow(s, f));
  if (f.category) rows = rows.filter((r) => r.category === f.category);
  if (f.status) rows = rows.filter((r) => r.status === f.status);
  if (f.from || f.to) rows = rows.filter((r) => !f.to || cnDate(r.createdAt || new Date().toISOString()) <= f.to);
  const today = todayCn();
  const qToday = rows.reduce((n, r) => n + questionsOf(r.id).filter((q: any) => (f.includeTest || !q.test) && cnDate(q.at) === today).length, 0);
  const qs = rows.reduce((n, r) => n + r.questions, 0), ans = rows.reduce((n, r) => n + r.answered, 0);
  const head = {
    shops: rows.length, products: rows.reduce((n, r) => n + r.products, 0), questionsToday: qToday, questions: qs,
    answeredPct: qs ? ans / qs : null, askOwnerPct: qs ? (qs - ans) / qs : null,
    waiting: rows.reduce((n, r) => n + r.waiting, 0), redLine: rows.reduce((n, r) => n + r.redLine, 0), today,
  };
  const categories = [...new Set(shops.map((s) => s.category || "other"))].map((c) => ({ id: c, name: categoryName(c) }));
  return { head, rows: rows.map(({ raw, ...r }) => r), categories, filters: f };
}

// The spreadsheet: summary first, one row per stall, raw questions last. Values only, no formulas.
export async function exportXlsx(f: Filters): Promise<Buffer> {
  const d = dashboard(f);
  const wb = new ExcelJS.Workbook();
  wb.creator = "Stall shops";
  const head = (ws: ExcelJS.Worksheet, freezeCol = 1) => {
    const r = ws.getRow(1);
    r.font = { bold: true }; r.alignment = { vertical: "middle", wrapText: true }; r.height = 30;
    r.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1E4D3" } };
    ws.views = [{ state: "frozen", xSplit: freezeCol, ySplit: 1 }];
  };
  const band = (ws: ExcelJS.Worksheet) => ws.eachRow((row, i) => { if (i > 1 && i % 2 === 0) row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFAF6EF" } }; });
  const range = `${f.from || "开始 start"} – ${f.to || "今天 today"}`;

  const s1 = wb.addWorksheet("摘要 Summary");
  s1.columns = [{ header: "指标 Measure", key: "k", width: 34 }, { header: "数值 Value", key: "v", width: 14 }, { header: "怎么算的 How it is worked out", key: "how", width: 70 }];
  const pct = (x: number | null) => (x == null ? "—" : x);
  const rows1: [string, any, string, string?][] = [
    ["在线摊位 Stalls live", d.head.shops, "按筛选条件，现在能打开的摊位页数量 / Stall pages that open now, after the filters"],
    ["商品 Products", d.head.products, "这些摊位商品卡的总数 / Product cards on those stalls"],
    ["今天游客提问 Visitor questions today", d.head.questionsToday, `北京时间 ${d.head.today} 收到的提问 / Questions received on ${d.head.today}, China time`],
    ["范围内提问 Questions in range", d.head.questions, `日期范围 ${range} 内的提问 / Questions in the date range`],
    ["直接答上 Answered", pct(d.head.answeredPct), "答上的提问占全部提问的比例 / Share of questions answered from the owner's facts", "0%"],
    ["请游客问摊主 'Ask the owner'", pct(d.head.askOwnerPct), "回答“请当面问摊主”的比例（摊主没说过或不能确认的） / Share answered with “please ask the owner”", "0%"],
    ["等摊主回答 Waiting for owners", d.head.waiting, "游客问过、摊主还没在摊主页面补答的问题（同一问题只算一次） / Distinct questions owners have not answered yet"],
    ["红线拦截 Red-line blocks", d.head.redLine, "开店时删掉的夸大或编造内容，加上拒绝替摊主确认夸大说法的回答 / Hype removed at build time plus answers that refused to confirm a boast"],
  ];
  for (const [k, v, how, fmt] of rows1) { const r = s1.addRow({ k, v, how }); if (fmt && typeof v === "number") r.getCell(2).numFmt = fmt; r.getCell(3).alignment = { wrapText: true }; }
  s1.addRow({});
  s1.addRow({ k: "筛选 Filters", v: "", how: `日期 Dates: ${range}; 类别 Category: ${f.category || "全部 all"}; 状态 Status: ${f.status || "全部 all"}` });
  head(s1, 1); band(s1);

  const s2 = wb.addWorksheet("摊位 Stalls");
  s2.columns = [
    { header: "摊位 Stall", key: "name", width: 30 }, { header: "类别 Category", key: "cat", width: 14 }, { header: "状态 Status", key: "status", width: 18 },
    { header: "商品 Products", key: "products", width: 10 }, { header: "提问 Questions", key: "questions", width: 11 }, { header: "直接答上 Answered", key: "pct", width: 12 },
    { header: "等摊主回答 Waiting", key: "waiting", width: 12 }, { header: "红线拦截 Red-line blocks", key: "red", width: 14 }, { header: "上线时间 Live since", key: "created", width: 18 },
    { header: "店铺页 Page", key: "id", width: 22 },
  ];
  const STATUS: Record<string, string> = { "needs-owner": "等摊主回答 Needs owner", ok: "正常 OK", quiet: "暂无提问 No questions" };
  for (const r of d.rows) {
    const row = s2.addRow({ name: `${r.name.zh} / ${r.name.en}`, cat: `${r.categoryName[0]} ${r.categoryName[1]}`, status: STATUS[r.status], products: r.products, questions: r.questions, pct: r.answeredPct ?? "—", waiting: r.waiting, red: r.redLine, created: r.createdAt ? new Date(r.createdAt) : "", id: `/s/${r.id}` });
    row.getCell("pct").numFmt = "0%"; row.getCell("created").numFmt = "yyyy-mm-dd hh:mm";
    for (const c of ["products", "questions", "pct", "waiting", "red"]) row.getCell(c).alignment = { horizontal: "right" };
  }
  head(s2, 1); band(s2);
  s2.autoFilter = { from: "A1", to: "J1" };

  const s3 = wb.addWorksheet("提问原始数据 Raw questions");
  s3.columns = [{ header: "摊位 Stall", key: "stall", width: 28 }, { header: "时间 Time", key: "at", width: 18 }, { header: "语言 Lang", key: "lang", width: 8 }, { header: "问题 Question", key: "q", width: 44 }, { header: "答上了 Answered", key: "known", width: 12 }, { header: "回答 Reply", key: "a", width: 70 }];
  const shops = new Map(allShops().map((s) => [s.id, s]));
  for (const r of d.rows) for (const q of stallRow(shops.get(r.id)!, f).raw) {
    const row = s3.addRow({ stall: `${r.name.zh} / ${r.name.en}`, at: new Date(q.at), lang: q.lang, q: q.q, known: q.known ? "是 yes" : "否 no", a: q.answer });
    row.getCell("at").numFmt = "yyyy-mm-dd hh:mm"; row.getCell("a").alignment = { wrapText: true, vertical: "top" }; row.getCell("q").alignment = { wrapText: true, vertical: "top" };
  }
  head(s3, 1); band(s3);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
