import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Report } from "./report.ts";
import { buildXlsx } from "./xlsx.ts";

const REPORT_FILE = /^[A-Za-z0-9_-]{22}\.json$/;
const DOWNLOAD_LOG = "pdf-downloads.jsonl";
const BEIJING_MS = 8 * 3600_000;
const TEST_RUN_MINUTES = 1;

export const AGENT_KINDS: { kind: string; en: string; words: RegExp }[] = [
  { kind: "报价询价", en: "Quoting", words: /报价|询价/ },
  { kind: "合同文书审核", en: "Document review", words: /合同|合规|审核|初审|证据/ },
  { kind: "客服答疑", en: "Customer Q&A", words: /答疑|客服|问答|回复|咨询|投诉|买家|问题/ },
  { kind: "财务票据", en: "Bookkeeping", words: /票据|税|记账|对账|核对|报销|发票/ },
  { kind: "跟单调度", en: "Follow-up & dispatch", words: /催货|跟单|跟进|改单|下单|提醒|派单|排车|货态|进度|回访/ },
  { kind: "文案内容", en: "Content writing", words: /文案|宣传|评价|详情页|营销|反馈|备课/ },
  { kind: "资料整理", en: "Records & search", words: /整理|归档|查询|资料|知识/ },
];
export const OTHER_KIND = { kind: "其他", en: "Other" };

export type Lead = {
  id: string;
  createdAt: string;
  company: string;
  industry: string;
  size: string;
  budget: number | null;
  agents: string[];
  build: [number, number];
  minutes: number | null;
};

export type Stats = {
  today: number;
  total: number;
  medianMinutes: number | null;
  timedReports: number;
  pdfDownloads: number;
  topKind: { kind: string; en: string; count: number; of: number } | null;
};

export function readReports(store: string): Report[] {
  if (!existsSync(store)) return [];
  return readdirSync(store)
    .filter((f) => REPORT_FILE.test(f))
    .map((f) => JSON.parse(readFileSync(resolve(store, f), "utf8")) as Report)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function logPdfDownload(store: string, id: string) {
  appendFileSync(resolve(store, DOWNLOAD_LOG), JSON.stringify({ id, at: new Date().toISOString() }) + "\n");
}

export function countPdfDownloads(store: string): number {
  const file = resolve(store, DOWNLOAD_LOG);
  if (!existsSync(file)) return 0;
  return readFileSync(file, "utf8").split("\n").filter((line) => line.trim()).length;
}

export function teamSize(answer: string | undefined): string {
  const text = (answer ?? "").trim();
  if (/^\d+$/.test(text)) return `${text}人`;
  const found = text.match(/(\d+)\s*(多|来)?\s*个?人(以下|以上|左右)?/);
  return found ? `${found[1]}${found[2] ?? ""}人${found[3] ?? ""}` : "";
}

export function agentKind(name: string) {
  return AGENT_KINDS.find((k) => k.words.test(name)) ?? OTHER_KIND;
}

const minutesTaken = (r: Report) => {
  if (!r.startedAt) return null;
  const ms = Date.parse(r.createdAt) - Date.parse(r.startedAt);
  return Number.isFinite(ms) && ms >= 0 ? ms / 60_000 : null;
};

export function toLead(r: Report): Lead {
  return {
    id: r.id,
    createdAt: r.createdAt,
    company: r.company,
    industry: r.schedule?.industry ?? "",
    size: teamSize(r.answers?.team),
    budget: r.budget ?? null,
    agents: r.agents.map((a) => a.name),
    build: [r.agents.reduce((sum, a) => sum + a.estimate.build[0], 0), r.agents.reduce((sum, a) => sum + a.estimate.build[1], 0)],
    minutes: minutesTaken(r),
  };
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const beijingDay = (iso: string | number) => new Date(new Date(iso).getTime() + BEIJING_MS).toISOString().slice(0, 10);

export function computeStats(leads: Lead[], pdfDownloads: number, now = Date.now()): Stats {
  const today = beijingDay(now);
  const minutes = leads.map((l) => l.minutes).filter((m): m is number => m !== null);
  const counts = new Map<string, number>();
  for (const l of leads) for (const name of l.agents) counts.set(agentKind(name).kind, (counts.get(agentKind(name).kind) ?? 0) + 1);
  const ranked = [...counts.entries()].filter(([kind]) => kind !== OTHER_KIND.kind).sort((a, b) => b[1] - a[1]);
  const top = ranked[0];
  const of = [...counts.values()].reduce((a, b) => a + b, 0);
  return {
    today: leads.filter((l) => beijingDay(l.createdAt) === today).length,
    total: leads.length,
    medianMinutes: median(minutes) === null ? null : Math.round(median(minutes)! * 10) / 10,
    timedReports: minutes.length,
    pdfDownloads,
    topKind: top ? { kind: top[0], en: AGENT_KINDS.find((k) => k.kind === top[0])!.en, count: top[1], of } : null,
  };
}

export const RANGES = { all: Infinity, today: 0, week: 7 } as const;
export type Range = keyof typeof RANGES;

export function inRange(lead: Lead, range: Range, now = Date.now()) {
  if (range === "all") return true;
  if (range === "today") return beijingDay(lead.createdAt) === beijingDay(now);
  return now - Date.parse(lead.createdAt) < RANGES[range] * 86400_000;
}

export const isTestRun = (lead: Lead) => lead.minutes !== null && lead.minutes < TEST_RUN_MINUTES;

export function adminData(store: string, range: Range = "all", now = Date.now()) {
  const all = readReports(store).map(toLead);
  const leads = all.filter((l) => !isTestRun(l) && inRange(l, range, now));
  return { stats: computeStats(leads, countPdfDownloads(store), now), leads, testRuns: all.filter(isTestRun).length };
}

const XLSX_HEAD = {
  zh: { sheet: "线索", summary: "汇总", title: "AI转型诊断线索", cols: ["生成时间", "公司", "行业", "规模", "预算上限（元）", "智能体1", "智能体2", "智能体3", "开发费用低值（元）", "开发费用高值（元）", "用时（分钟）", "报告链接"], stat: ["指标", "数值"], rows: ["今天的报告", "报告总数", "完成用时中位数（分钟）", "PDF下载次数", "主推智能体类型"] },
  en: { sheet: "Leads", summary: "Summary", title: "AI check-up leads", cols: ["Created", "Company", "Industry", "Size", "Budget cap (CNY)", "Agent 1", "Agent 2", "Agent 3", "Build low (CNY)", "Build high (CNY)", "Minutes", "Report link"], stat: ["Metric", "Value"], rows: ["Reports today", "Reports in total", "Median minutes to finish", "PDF downloads", "Top agent type"] },
};

export function leadsWorkbook(data: { stats: Stats; leads: Lead[] }, origin: string, lang: "zh" | "en" = "zh"): Buffer {
  const h = XLSX_HEAD[lang];
  const { stats } = data;
  const kind = stats.topKind ? `${lang === "en" ? stats.topKind.en : stats.topKind.kind} (${stats.topKind.count}/${stats.topKind.of})` : "";
  return buildXlsx([
    {
      name: h.summary,
      columns: [
        { h: h.stat[0]!, w: 28 },
        { h: h.stat[1]!, w: 24 },
      ],
      rows: [
        [h.rows[0]!, stats.today],
        [h.rows[1]!, stats.total],
        [h.rows[2]!, stats.medianMinutes],
        [h.rows[3]!, stats.pdfDownloads],
        [h.rows[4]!, kind],
      ],
    },
    {
      name: h.sheet,
      title: h.title,
      freezeCol: true,
      columns: [
        { h: h.cols[0]!, w: 17, fmt: "datetime" },
        { h: h.cols[1]!, w: 24 },
        { h: h.cols[2]!, w: 14 },
        { h: h.cols[3]!, w: 10 },
        { h: h.cols[4]!, w: 14, fmt: "int" },
        { h: h.cols[5]!, w: 18 },
        { h: h.cols[6]!, w: 18 },
        { h: h.cols[7]!, w: 18 },
        { h: h.cols[8]!, w: 16, fmt: "int" },
        { h: h.cols[9]!, w: 16, fmt: "int" },
        { h: h.cols[10]!, w: 10, fmt: "dec1" },
        { h: h.cols[11]!, w: 48 },
      ],
      rows: data.leads.map((l) => [
        l.createdAt,
        l.company,
        l.industry,
        l.size,
        l.budget,
        l.agents[0] ?? "",
        l.agents[1] ?? "",
        l.agents[2] ?? "",
        l.build[0],
        l.build[1],
        l.minutes === null ? null : Math.round(l.minutes * 10) / 10,
        `${origin}/r/${l.id}`,
      ]),
    },
  ]);
}
