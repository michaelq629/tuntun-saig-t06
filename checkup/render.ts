import { QUESTIONS } from "./questions.ts";
import { RATE_BASIS, dayRate } from "./rates.ts";
import type { Report } from "./report.ts";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const num = (n: number) => n.toLocaleString("en");
const yuan = (n: number) => `${num(n)}元`;
// 区间写成“3至5周”“9,000至31,000元”，不用破折号
const range = (r: readonly [number, number], unit = "") => (r[0] === r[1] ? `${num(r[0])}${unit}` : `${num(r[0])}至${num(r[1])}${unit}`);

export const AI_LABEL = "本报告由AI生成，内容仅供参考。";

const time = (iso: string) => new Date(iso).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Shanghai" });
const date = (iso: string) => new Date(iso).toLocaleString("zh-CN", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Shanghai" });

export function renderReport(r: Report): string {
  const [lo, hi] = dayRate();
  const list = (items: string[]) => `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
  const minutes = r.startedAt ? Math.max(1, Math.round((Date.parse(r.createdAt) - Date.parse(r.startedAt)) / 60000)) : null;
  const when = minutes !== null ? `诊断开始于${time(r.startedAt!)}，报告完成于${time(r.createdAt)}，共用时${minutes}分钟` : `报告生成时间：${date(r.createdAt)}`;

  // 工期：3个智能体依次开发，每段按工期上限画
  let cursor = 0;
  const totalWeeks = r.agents.reduce((n, a) => n + a.estimate.weeks[1], 0);
  const bars = r.agents
    .map((a, i) => {
      const start = cursor;
      cursor += a.estimate.weeks[1];
      return `<div class="tl-row"><div class="tl-name">${i + 1}. ${esc(a.name)}</div><div class="tl-track"><div class="tl-bar b${i}" style="left:${(start / totalWeeks) * 100}%;width:${(a.estimate.weeks[1] / totalWeeks) * 100}%"><span>第${start + 1}至${cursor}周</span></div></div></div>`;
    })
    .join("");

  const agents = r.agents
    .map((a, i) => {
      const e = a.estimate;
      const rows = e.lines.map((l) => `<tr><td>${esc(l.item)}</td><td class="num">${range(l.days)}</td></tr>`).join("");
      const monthRows = e.monthlyLines.map((l) => `<tr><td>${esc(l.item)}</td><td class="num">${range(l.cost, "元")}/月</td></tr>`).join("");
      return `<section class="agent">
  <div class="agent-head"><span class="badge b${i}">${i + 1}</span><div><h3>${esc(a.name)} <span class="tag">${{ nocode: "零代码搭建", diy: "自己动手", custom: "定制开发" }[a.scope.platform]}${a.scope.onPrem && a.scope.platform === "custom" ? "，本地部署" : ""}</span></h3><p class="lead">${esc(a.oneLiner)}</p></div></div>
  <div class="price">
    <div><b>${a.scope.platform === "diy" ? "不付开发费" : range(e.build, "元")}</b><span>${a.scope.platform === "diy" ? `自己的员工约${range(e.days)}人天` : "开发费用"}</span></div>
    <div><b>${range(e.weeks, "周")}</b><span>工期</span></div>
    <div><b>${range(e.monthly, "元")}/月</b><span>每月运行费用</span></div>
  </div>
  <dl>
    ${a.pain ? `<dt>要解决的问题</dt><dd>${esc(a.pain)}</dd>` : ""}
    <dt>谁来用</dt><dd>${esc(a.users)}</dd>
    <dt>怎么运作</dt><dd><ol>${a.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol></dd>
    <dt>对接的系统</dt><dd>${esc(a.connects.join("、"))}</dd>
    <dt>人工把关</dt><dd>${esc(a.human)}</dd>
    <dt>第一版做什么</dt><dd>${esc(a.mvp)}</dd>
    <dt>第一版先不做</dt><dd>${esc(a.notNow)}</dd>
    <dt>上线前怎么验证</dt><dd>${esc(a.successCheck)}</dd>
    ${a.risks.length ? `<dt>主要风险</dt><dd>${esc(a.risks[0])}</dd>` : ""}
  </dl>
  <h4>价格明细</h4>
  <table><thead><tr><th>工作内容</th><th class="num">人天</th></tr></thead><tbody>${rows}
  <tr class="sum">${a.scope.platform === "diy" ? `<td>合计：${range(e.days)}人天，由您自己的员工完成</td><td class="num">不付开发费</td>` : `<td>合计：${range(e.days)}人天 × 每人天${range(e.dayRate, "元")}</td><td class="num">${range(e.build, "元")}</td>`}</tr>
  ${monthRows}</tbody></table>
  ${a.runsBasis ? `<p class="note">每月调用次数的估算：${esc(a.runsBasis)}</p>` : ""}
</section>`;
    })
    .join("");

  const budget = r.budget ?? null;
  const fits = (a: Report["agents"][number]) => budget !== null && a.estimate.build[1] <= budget;
  const summaryRows = r.agents
    .map(
      (a, i) =>
        `<tr><td>${i + 1}. ${esc(a.name)}</td><td class="num">${a.scope.platform === "diy" ? "不付开发费" : range(a.estimate.build, "元")}</td><td class="num">${range(a.estimate.weeks, "周")}</td><td class="num">${range(a.estimate.monthly, "元")}/月</td>` +
        (budget !== null ? `<td class="num">${fits(a) ? "在预算内" : "超出预算，可以放到后面做"}</td>` : "") +
        `</tr>`,
    )
    .join("");
  const nFit = r.agents.filter(fits).length;
  const budgetLine =
    budget === null
      ? ""
      : `<p class="note">${nFit ? `您的预算上限是${yuan(budget)}，3个智能体中有${nFit}个在预算内。` : `您的预算上限是${yuan(budget)}，按这里的价格3个都超出预算，建议先做第1个智能体的最小版本。`}</p>`;

  const answers = QUESTIONS.map((q) => `<dt>${esc(q.text)}</dt><dd>${esc(r.answers[q.id]?.trim() || "（跳过）")}</dd>`).join("");
  const nocodeUsed = r.agents.some((a) => a.scope.platform !== "custom");

  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>企业AI转型快速诊断报告 · ${esc(r.company)}</title>
<style>
:root{--ink:#1d2433;--muted:#5d6678;--line:#e3e6ec;--soft:#f5f6f9;--accent:#2f5bd3;--b0:#2f5bd3;--b1:#0f8a6a;--b2:#c2621a}
*{box-sizing:border-box}
body{margin:0;background:#fff;color:var(--ink);font:15px/1.7 -apple-system,"PingFang SC","Hiragino Sans GB","Noto Sans CJK SC","Microsoft YaHei",sans-serif}
.page{max-width:820px;margin:0 auto;padding:32px 24px 48px}
header{border-bottom:3px solid var(--ink);padding-bottom:14px;margin-bottom:22px}
header .kicker{font-size:13px;letter-spacing:.08em;color:var(--accent);font-weight:700}
header h1{margin:4px 0 6px;font-size:28px;line-height:1.3}
header p{margin:0;color:var(--muted);font-size:13px}
.ailabel{display:inline-block;margin-top:8px;font-size:12px;color:var(--muted);border:1px solid var(--line);border-radius:4px;padding:1px 8px}
h2{font-size:19px;margin:30px 0 12px;padding-bottom:6px;border-bottom:1px solid var(--line)}
h3{font-size:17px;margin:0}
h4{font-size:13px;margin:16px 0 6px;color:var(--muted)}
.stages{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:6px 0 14px}
.stages div{font-size:12px;padding:8px;border-radius:6px;background:var(--soft);color:var(--muted);border:1px solid var(--line)}
.stages div.on{background:var(--ink);color:#fff;border-color:var(--ink);font-weight:600}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.cols h4{margin-top:4px}
ul,ol{margin:4px 0;padding-left:20px}
li{margin:2px 0}
.agent{border:1px solid var(--line);border-radius:10px;padding:18px;margin:14px 0}
.agent-head,.price,tr,dt,dd,li,.tl-row{break-inside:avoid}
h2,h3,h4{break-after:avoid}
.agent-head{display:flex;gap:12px;align-items:flex-start}
.badge{flex:none;width:30px;height:30px;border-radius:50%;color:#fff;display:grid;place-items:center;font-weight:700}
.b0{background:var(--b0)}.b1{background:var(--b1)}.b2{background:var(--b2)}
.lead{margin:2px 0 0;color:var(--muted)}
.tag{display:inline-block;vertical-align:middle;font-size:11px;font-weight:600;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:1px 8px;margin-left:6px}
.price{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:14px 0}
.price div{background:var(--soft);border-radius:8px;padding:10px 12px}
.price b{display:block;font-size:16px}
.price span{font-size:12px;color:var(--muted)}
dl{margin:0;display:grid;grid-template-columns:120px 1fr;gap:6px 14px}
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
.answers{grid-template-columns:1fr}
.answers dt{color:var(--ink);font-weight:600}
.answers dd{color:var(--muted);margin-bottom:6px}
footer{margin-top:28px;padding-top:10px;border-top:1px solid var(--line);font-size:12px;color:var(--muted)}
@media (max-width:640px){.cols,.price,.stages{grid-template-columns:1fr 1fr}dl{grid-template-columns:1fr}dt{margin-top:6px}.tl-row{grid-template-columns:1fr}}
@media print{.page{padding:0}}
@page{size:A4;margin:16mm 14mm}
</style></head><body><div class="page">
<header><div class="kicker">企业AI转型快速诊断报告</div><h1>${esc(r.company)}</h1>
<p>${esc(when)}</p><span class="ailabel">${AI_LABEL}</span></header>

<h2>一、现状</h2>
<p>${esc(r.summary)}</p>
<div class="cols"><div><h4>有利条件</h4>${list(r.strengths)}</div><div><h4>主要障碍</h4>${list(r.gaps)}</div></div>

<h2>二、3个可落地的智能体建议</h2>
${agents}

<h2>三、价格和工期汇总</h2>
<table><thead><tr><th>智能体</th><th class="num">开发费用</th><th class="num">工期</th><th class="num">每月运行费用</th>${budget !== null ? `<th class="num">是否在预算内</th>` : ""}</tr></thead><tbody>${summaryRows}</tbody></table>
${budgetLine}

<h4>工期安排</h4>
${bars}
<p class="note">按2人团队依次开发，每段按工期上限画出。</p>

<h2>四、接下来30天</h2>
<ol>${r.first30Days.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>

<h2>五、价格是怎么算出来的</h2>
<div class="basis">
<p>人天单价${range([lo, hi], "元")}，算法是：月薪 × ${RATE_BASIS.overhead}（社保、办公、工具、管理和利润）÷ 每月${RATE_BASIS.workdaysPerMonth}个工作日。月薪取国家统计局公布的2024年信息传输、软件和信息技术服务业平均工资：私营单位每年${yuan(RATE_BASIS.salaryYearly[0])}，按小型工作室算，取低值；非私营单位每年${yuan(RATE_BASIS.salaryYearly[1])}，按成熟公司算，取高值。</p>
<p>工资数据来源：<a href="${esc(RATE_BASIS.salarySource.url)}">${esc(RATE_BASIS.salarySource.label)}</a></p>
<p>开发费用 = 价格明细里的人天 × 人天单价。低值用最少人天乘低单价，高值用最多人天乘高单价，取整到千元。</p>
<p>工期 = 人天 ÷ ${RATE_BASIS.teamSize}名开发 ÷ 每周5天，向上取整，再加1周试运行。${nocodeUsed ? "零代码搭建由1人完成，工期 = 人天 ÷ 5。" : ""}</p>
<p>模型费用 = 每月调用次数 × 每次用的token数 × 通义千问qwen-max官方价（输入每百万token ${RATE_BASIS.modelPrice.in}元，输出每百万token ${RATE_BASIS.modelPrice.out}元）。上限按两倍算，给重试、较长的输入和业务增长留出余量。</p>
<p>模型价格来源：<a href="${esc(RATE_BASIS.modelSource.url)}">${esc(RATE_BASIS.modelSource.label)}</a></p>
<p>服务器每月${range(RATE_BASIS.hostingMonthly, "元")}：一台小型云服务器，含日志和备份。</p>
${nocodeUsed ? `<p>零代码搭建指在扣子（Coze）、Dify这类零代码智能体平台上配置，不写代码、不用服务器，改为平台套餐，每月${range(RATE_BASIS.platformMonthly, "元")}（从免费版到基础版，这是我们的估计）。“自己动手”和零代码搭建的工作量一样，但由您自己的员工照步骤完成，所以不付开发费。</p>` : ""}
${r.agents.some((a) => a.scope.onPrem && a.scope.platform === "custom") ? `<p>本地部署指把开源大模型装在公司自己的服务器上，数据不出公司，不付模型调用费；服务器硬件需要公司自备，费用不含在这份报价里。</p>` : ""}
</div>
${r.assumptions.length ? `<h4>我们做的假设</h4>${list(r.assumptions)}` : ""}
<div class="redline">本报告不承诺、也不预测任何营收、利润、节省金额或投资回报。这里的价格只是开发和运行每个智能体的成本，不代表收益。</div>

<h2>六、您的回答（报告的依据）</h2>
<dl class="answers">${answers}</dl>
<footer>${AI_LABEL}</footer>
</div></body></html>`;
}
