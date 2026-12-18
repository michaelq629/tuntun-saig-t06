import { QUESTIONS, type Lang } from "./questions.ts";
import { RATE_BASIS, dayRate } from "./rates.ts";
import type { Report } from "./report.ts";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const yuan = (n: number) => `¥${n.toLocaleString("en")}`;
const range = (r: [number, number], f: (n: number) => string = String) => (r[0] === r[1] ? f(r[0]) : `${f(r[0])}–${f(r[1])}`);

const T = {
  en: {
    title: "AI Check-Up Report",
    interview: (start: string, end: string, min: number) => `Interview started ${start}, report ready ${end} (${min} min)`,
    made: (d: string) => `Report made ${d}`,
    stand: "Where you stand",
    stages: ["Not started", "Individuals try chat tools", "Team pilot", "AI inside a real workflow"],
    strengths: "What helps",
    gaps: "What holds you back",
    three: "Three agents you can build",
    pain: "Problem it removes",
    users: "Used by",
    how: "How it works",
    connects: "Connects to",
    human: "Human check",
    mvp: "Version 1",
    notNow: "Left out of version 1",
    test: "How to test it before rollout",
    risks: "Risks",
    build: "Build",
    time: "Time",
    monthly: "Running cost",
    perMonth: "/month",
    weeks: (r: string) => `${r} weeks`,
    breakdown: "Price breakdown",
    item: "Work item",
    days: "Person-days",
    total: "Total",
    runs: "Monthly runs",
    timeline: "Timeline",
    timelineNote: "Built one after another by a 2-person team; each bar uses the longer estimate.",
    week: "Week",
    summary: "Price summary",
    agent: "Agent",
    fits: "Within your budget",
    yes: "Yes",
    no: "No, a later step",
    budgetLine: (b: string, n: number) => n ? `Your budget: up to ${b}. ${n} of the 3 agents fit inside it.` : `Your budget: up to ${b}. None of the 3 fits inside it as priced here; start with the smallest version of agent 1.`,
    nocode: "No-code build",
    custom: "Custom build",
    next: "Your first 30 days",
    basis: "How the prices are worked out",
    basisRate: (lo: number, hi: number) =>
      `Day rate ${yuan(lo)}–${yuan(hi)} per person-day = monthly salary ${yuan(RATE_BASIS.salaryMonthly[0])}–${yuan(RATE_BASIS.salaryMonthly[1])} × ${RATE_BASIS.overhead} for insurance, office, tools, management and margin ÷ ${RATE_BASIS.workdaysPerMonth} working days a month. The salary is China's 2024 average for the IT and software sector: ${yuan(RATE_BASIS.salaryYearly[0])} a year in private firms (a small studio, the low end) and ${yuan(RATE_BASIS.salaryYearly[1])} in non-private ones (an established firm, the high end).`,
    basisSalary: "Salary source",
    basisBuild: "Build price = person-days from the breakdown × day rate (low days × low rate to high days × high rate), rounded to ¥1,000.",
    basisWeeks: `Weeks = person-days ÷ ${RATE_BASIS.teamSize} developers ÷ 5 days, rounded up, plus 1 week of pilot.`,
    basisModel: (i: number, o: number) =>
      `Model use = runs per month × tokens per run × qwen-max list price (¥${i} per million input tokens, ¥${o} per million output tokens). The high end doubles it for retries, longer inputs and growth.`,
    basisModelSrc: "Model price source",
    basisHost: (lo: number, hi: number) => `Hosting ${yuan(lo)}–${yuan(hi)} a month: a small cloud server with logs and backups.`,
    basisNocode: (lo: number, hi: number) => `No-code builds are configured by one person on a no-code agent platform (for example Coze or Dify): fewer person-days, weeks = person-days ÷ 5, and a platform plan of ${yuan(lo)}–${yuan(hi)} a month (free tier to a basic plan; our assumption) instead of a server.`,
    assumptions: "What we assumed",
    redline: "This report does not promise or estimate revenue, sales, savings or ROI. Prices are what it costs to build and run each agent, not what it will earn.",
    answers: "Your answers",
    skipped: "(skipped)",
  },
  zh: {
    title: "AI 快速体检报告",
    interview: (start: string, end: string, min: number) => `问诊开始 ${start}，报告完成 ${end}（用时 ${min} 分钟）`,
    made: (d: string) => `报告生成于 ${d}`,
    stand: "现状评估",
    stages: ["尚未开始", "员工个人试用聊天工具", "团队试点", "AI 已进入实际流程"],
    strengths: "有利条件",
    gaps: "主要障碍",
    three: "3 个可落地的智能体",
    pain: "解决的问题",
    users: "使用人",
    how: "怎么运作",
    connects: "对接系统",
    human: "人工把关",
    mvp: "第一版做什么",
    notNow: "第一版暂不做",
    test: "上线前怎么验证",
    risks: "风险",
    build: "开发费用",
    time: "周期",
    monthly: "运行费用",
    perMonth: "/月",
    weeks: (r: string) => `${r} 周`,
    breakdown: "报价明细",
    item: "工作项",
    days: "人天",
    total: "合计",
    runs: "每月调用",
    timeline: "实施时间线",
    timelineNote: "由 2 人团队依次开发，每段按较长的估计画出。",
    week: "第",
    summary: "价格汇总",
    agent: "智能体",
    fits: "是否在预算内",
    yes: "是",
    no: "否，可放到后面做",
    budgetLine: (b: string, n: number) => n ? `您的预算：最多 ${b}。3 个智能体中有 ${n} 个在预算内。` : `您的预算：最多 ${b}。按这里的报价 3 个都超出预算，建议先做智能体 1 的最小版本。`,
    nocode: "零代码搭建",
    custom: "定制开发",
    next: "接下来 30 天",
    basis: "价格怎么算的",
    basisRate: (lo: number, hi: number) =>
      `人天单价 ${yuan(lo)}–${yuan(hi)} = 月薪 ${yuan(RATE_BASIS.salaryMonthly[0])}–${yuan(RATE_BASIS.salaryMonthly[1])} × ${RATE_BASIS.overhead}（社保、办公、工具、管理和利润）÷ 每月 ${RATE_BASIS.workdaysPerMonth} 个工作日。月薪取 2024 年全国信息传输、软件和信息技术服务业平均工资：私营单位 ${yuan(RATE_BASIS.salaryYearly[0])}/年（小型工作室，低值），非私营单位 ${yuan(RATE_BASIS.salaryYearly[1])}/年（成熟公司，高值）。`,
    basisSalary: "薪资来源",
    basisBuild: "开发费用 = 明细中的人天 × 人天单价（低人天×低单价 至 高人天×高单价），取整到千元。",
    basisWeeks: `周期 = 人天 ÷ ${RATE_BASIS.teamSize} 名开发 ÷ 每周 5 天，向上取整，再加 1 周试运行。`,
    basisModel: (i: number, o: number) =>
      `模型费用 = 每月调用次数 × 每次 tokens × 通义千问 qwen-max 官方价（输入每百万 tokens ¥${i}，输出每百万 tokens ¥${o}）。上限按两倍计，留出重试、长输入和业务增长的余量。`,
    basisModelSrc: "模型价格来源",
    basisHost: (lo: number, hi: number) => `服务器 ${yuan(lo)}–${yuan(hi)}/月：一台小型云服务器，含日志和备份。`,
    basisNocode: (lo: number, hi: number) => `零代码搭建由 1 人在零代码智能体平台（如扣子 Coze、Dify）上配置完成：人天更少，周期 = 人天 ÷ 5；不用服务器，改为平台套餐 ${yuan(lo)}–${yuan(hi)}/月（从免费版到基础版，为我们的假设）。`,
    assumptions: "我们做的假设",
    redline: "本报告不承诺、不预测任何营收、销售额、节省金额或投资回报（ROI）。价格只是开发和运行每个智能体的成本，不代表收益。",
    answers: "您的回答",
    skipped: "（跳过）",
  },
};

const time = (iso: string, lang: Lang) =>
  new Date(iso).toLocaleTimeString(lang === "zh" ? "zh-CN" : "en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Shanghai" });
const date = (iso: string, lang: Lang) =>
  new Date(iso).toLocaleString(lang === "zh" ? "zh-CN" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Shanghai" });

export function renderReport(r: Report): string {
  const t = T[r.lang];
  const [lo, hi] = dayRate();
  const list = (items: string[]) => `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
  const minutes = r.startedAt ? Math.max(1, Math.round((Date.parse(r.createdAt) - Date.parse(r.startedAt)) / 60000)) : null;

  // timeline: agents one after another, each using the high estimate
  let cursor = 0;
  const totalWeeks = r.agents.reduce((n, a) => n + a.estimate.weeks[1], 0);
  const bars = r.agents
    .map((a, i) => {
      const start = cursor;
      cursor += a.estimate.weeks[1];
      const left = (start / totalWeeks) * 100;
      const width = (a.estimate.weeks[1] / totalWeeks) * 100;
      const label = r.lang === "zh" ? `第 ${start + 1}–${cursor} 周` : `Weeks ${start + 1}–${cursor}`;
      return `<div class="tl-row"><div class="tl-name">${i + 1}. ${esc(a.name)}</div><div class="tl-track"><div class="tl-bar b${i}" style="left:${left}%;width:${width}%"><span>${label}</span></div></div></div>`;
    })
    .join("");

  const agents = r.agents
    .map((a, i) => {
      const e = a.estimate;
      const rows = e.lines.map((l) => `<tr><td>${esc(l.item)}</td><td class="num">${range(l.days)}</td></tr>`).join("");
      const monthRows = e.monthlyLines.map((l) => `<tr><td>${esc(l.item)}</td><td class="num">${range(l.cost, yuan)}${t.perMonth}</td></tr>`).join("");
      return `<section class="agent">
  <div class="agent-head"><span class="badge b${i}">${i + 1}</span><div><h3>${esc(a.name)} <span class="tag">${a.scope.platform === "nocode" ? t.nocode : t.custom}</span></h3><p class="lead">${esc(a.oneLiner)}</p></div></div>
  <div class="price">
    <div><b>${range(e.build, yuan)}</b><span>${t.build}</span></div>
    <div><b>${t.weeks(range(e.weeks))}</b><span>${t.time}</span></div>
    <div><b>${range(e.monthly, yuan)}${t.perMonth}</b><span>${t.monthly}</span></div>
  </div>
  <dl>
    <dt>${t.pain}</dt><dd>${esc(a.pain)}</dd>
    <dt>${t.users}</dt><dd>${esc(a.users)}</dd>
    <dt>${t.how}</dt><dd><ol>${a.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol></dd>
    <dt>${t.connects}</dt><dd>${esc(a.connects.join(r.lang === "zh" ? "、" : ", "))}</dd>
    <dt>${t.human}</dt><dd>${esc(a.human)}</dd>
    <dt>${t.mvp}</dt><dd>${esc(a.mvp)}</dd>
    <dt>${t.notNow}</dt><dd>${esc(a.notNow)}</dd>
    <dt>${t.test}</dt><dd>${esc(a.successCheck)}</dd>
    <dt>${t.risks}</dt><dd>${list(a.risks)}</dd>
  </dl>
  <h4>${t.breakdown}</h4>
  <table><thead><tr><th>${t.item}</th><th class="num">${t.days}</th></tr></thead><tbody>${rows}
  <tr class="sum"><td>${t.total}: ${range(e.days)} ${t.days} × ${range(e.dayRate, yuan)}</td><td class="num">${range(e.build, yuan)}</td></tr>
  ${monthRows}</tbody></table>
  <p class="note">${t.runs}: ${esc(a.runsBasis)}</p>
</section>`;
    })
    .join("");

  const budget = r.budget ?? null;
  const fits = (a: Report["agents"][number]) => budget !== null && a.estimate.build[1] <= budget;
  const summaryRows = r.agents
    .map(
      (a, i) =>
        `<tr><td>${i + 1}. ${esc(a.name)}</td><td class="num">${range(a.estimate.build, yuan)}</td><td class="num">${t.weeks(range(a.estimate.weeks))}</td><td class="num">${range(a.estimate.monthly, yuan)}${t.perMonth}</td>` +
        (budget !== null ? `<td class="num">${fits(a) ? t.yes : t.no}</td>` : "") +
        `</tr>`,
    )
    .join("");
  const budgetLine = budget !== null ? `<p class="note">${esc(t.budgetLine(yuan(budget), r.agents.filter(fits).length))}</p>` : "";

  const answers = QUESTIONS.map((q) => `<dt>${esc(r.lang === "zh" ? q.zh : q.en)}</dt><dd>${esc(r.answers[q.id]?.trim() || t.skipped)}</dd>`).join("");

  return `<!doctype html>
<html lang="${r.lang === "zh" ? "zh-CN" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(t.title)} · ${esc(r.company)}</title>
<style>
:root{--ink:#1d2433;--muted:#5d6678;--line:#e3e6ec;--soft:#f5f6f9;--accent:#2f5bd3;--b0:#2f5bd3;--b1:#0f8a6a;--b2:#c2621a}
*{box-sizing:border-box}
body{margin:0;background:#fff;color:var(--ink);font:15px/1.6 -apple-system,"Segoe UI","PingFang SC","Hiragino Sans GB","Noto Sans CJK SC","Microsoft YaHei",sans-serif}
.page{max-width:820px;margin:0 auto;padding:32px 24px 48px}
header{border-bottom:3px solid var(--ink);padding-bottom:14px;margin-bottom:22px}
header .kicker{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--accent);font-weight:700}
header h1{margin:4px 0 6px;font-size:28px;line-height:1.25}
header p{margin:0;color:var(--muted);font-size:13px}
h2{font-size:19px;margin:30px 0 12px;padding-bottom:6px;border-bottom:1px solid var(--line)}
h3{font-size:17px;margin:0}
h4{font-size:13px;margin:16px 0 6px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
.stages{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:6px 0 14px}
.stages div{font-size:12px;padding:8px;border-radius:6px;background:var(--soft);color:var(--muted);border:1px solid var(--line)}
.stages div.on{background:var(--ink);color:#fff;border-color:var(--ink);font-weight:600}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.cols h4{margin-top:4px}
ul,ol{margin:4px 0;padding-left:20px}
li{margin:2px 0}
.agent{border:1px solid var(--line);border-radius:10px;padding:18px;margin:14px 0}
.agent-head,.price,tr,dt,dd,li,.tl-row{break-inside:avoid}
h3,h4{break-after:avoid}
.agent-head{display:flex;gap:12px;align-items:flex-start}
.badge{flex:none;width:30px;height:30px;border-radius:50%;color:#fff;display:grid;place-items:center;font-weight:700}
.b0{background:var(--b0)}.b1{background:var(--b1)}.b2{background:var(--b2)}
.lead{margin:2px 0 0;color:var(--muted)}
.tag{display:inline-block;vertical-align:middle;font-size:11px;font-weight:600;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:1px 8px;margin-left:6px}
.price{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:14px 0}
.price div{background:var(--soft);border-radius:8px;padding:10px 12px}
.price b{display:block;font-size:16px}
.price span{font-size:12px;color:var(--muted)}
dl{margin:0;display:grid;grid-template-columns:150px 1fr;gap:6px 14px}
dt{font-weight:600;font-size:13px;color:var(--muted)}
dd{margin:0}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{text-align:left;padding:5px 8px;border-bottom:1px solid var(--line)}
th{background:var(--soft);font-weight:600}
.num{text-align:right;white-space:nowrap}
tr.sum td{font-weight:700;border-top:2px solid var(--ink)}
.note{font-size:12px;color:var(--muted);margin:8px 0 0}
.tl-row{display:grid;grid-template-columns:200px 1fr;gap:10px;align-items:center;margin:6px 0}
.tl-name{font-size:13px;font-weight:600}
.tl-track{position:relative;height:26px;background:var(--soft);border-radius:6px}
.tl-bar{position:absolute;top:0;bottom:0;border-radius:6px;color:#fff;font-size:12px;display:flex;align-items:center;padding:0 8px;white-space:nowrap;overflow:hidden}
.basis{background:var(--soft);border-radius:10px;padding:14px 18px;font-size:13px}
.basis p{margin:6px 0}
.basis a{color:var(--accent);word-break:break-all}
.redline{border-left:4px solid #b3261e;background:#fdf1f0;padding:10px 14px;border-radius:0 8px 8px 0;font-size:13px;margin-top:16px}
.answers dt{color:var(--ink);font-weight:600}
.answers dd{color:var(--muted);margin-bottom:6px}
.answers{grid-template-columns:1fr}
@media (max-width:640px){.cols,.price,.stages{grid-template-columns:1fr 1fr}dl{grid-template-columns:1fr}dt{margin-top:6px}.tl-row{grid-template-columns:1fr}}
@media print{.page{padding:0}h2{break-after:avoid}}
@page{size:A4;margin:16mm 14mm}
</style></head><body><div class="page">
<header><div class="kicker">${esc(t.title)}</div><h1>${esc(r.company)}</h1>
<p>${minutes !== null ? esc(t.interview(time(r.startedAt!, r.lang), time(r.createdAt, r.lang), minutes)) : esc(t.made(date(r.createdAt, r.lang)))}</p></header>

<h2>${t.stand}</h2>
<div class="stages">${t.stages.map((s, i) => `<div class="${i === r.stage ? "on" : ""}">${i}. ${esc(s)}</div>`).join("")}</div>
<p>${esc(r.summary)}</p>
<div class="cols"><div><h4>${t.strengths}</h4>${list(r.strengths)}</div><div><h4>${t.gaps}</h4>${list(r.gaps)}</div></div>

<h2>${t.three}</h2>
${agents}

<h2>${t.summary}</h2>
<table><thead><tr><th>${t.agent}</th><th class="num">${t.build}</th><th class="num">${t.time}</th><th class="num">${t.monthly}</th>${budget !== null ? `<th class="num">${t.fits}</th>` : ""}</tr></thead><tbody>${summaryRows}</tbody></table>
${budgetLine}

<h2>${t.timeline}</h2>
${bars}
<p class="note">${t.timelineNote}</p>

<h2>${t.next}</h2>
<ol>${r.first30Days.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>

<h2>${t.basis}</h2>
<div class="basis">
<p>${esc(t.basisRate(lo, hi))}</p>
<p>${t.basisSalary}: <a href="${esc(RATE_BASIS.salarySource.url)}">${esc(RATE_BASIS.salarySource[r.lang])}</a></p>
<p>${esc(t.basisBuild)}</p>
<p>${esc(t.basisWeeks)}</p>
<p>${esc(t.basisModel(RATE_BASIS.modelPrice.in, RATE_BASIS.modelPrice.out))}</p>
<p>${t.basisModelSrc}: <a href="${esc(RATE_BASIS.modelSource.url)}">${esc(RATE_BASIS.modelSource[r.lang])}</a></p>
<p>${esc(t.basisHost(RATE_BASIS.hostingMonthly[0], RATE_BASIS.hostingMonthly[1]))}</p>
${r.agents.some((a) => a.scope.platform === "nocode") ? `<p>${esc(t.basisNocode(RATE_BASIS.platformMonthly[0], RATE_BASIS.platformMonthly[1]))}</p>` : ""}
</div>
${r.assumptions.length ? `<h4>${t.assumptions}</h4>${list(r.assumptions)}` : ""}
<div class="redline">${esc(t.redline)}</div>

<h2>${t.answers}</h2>
<dl class="answers">${answers}</dl>
</div></body></html>`;
}
