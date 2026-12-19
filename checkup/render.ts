import { QUESTIONS } from "./questions.ts";
import { POWER, RATE_BASIS, SOURCES, TOKENS, combinedMonthly, dayRate, socialShare, type Src } from "./rates.ts";
import { WAGE_SOURCE } from "./industry.ts";
import { TEST_DAYS, TEST_MAX, TEST_MIN, type Report } from "./report.ts";
import { includes, sopStep } from "./sop.ts";
import { buildCalc, buildTotalCalc, combinedCalc, dayRateCalc, monthDaysCalc, monthlyLineCalc, monthlyTotalCalc, runsCalc, weeksCalc, type Calc } from "./calc.ts";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const num = (n: number) => n.toLocaleString("en");
const yuan = (n: number) => `${num(n)}元`;
// 区间写成“3至5周”“9,000至31,000元”，不用破折号
const range = (r: readonly [number, number], unit = "") => (r[0] === r[1] ? `${num(r[0])}${unit}` : `${num(r[0])}至${num(r[1])}${unit}`);

export const AI_LABEL = "本报告由AI生成，内容仅供参考。";
const link = (s: Src) => `<a href="${esc(s.url)}">${esc(s.label)}</a>`;

const time = (iso: string) => new Date(iso).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Shanghai" });
const date = (iso: string) => new Date(iso).toLocaleString("zh-CN", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Shanghai" });

function profileBlock(r: Report): string {
  const q = r.quality;
  const low = q.percent < 70;
  const rows = q.facts
    .map((f) => `<tr><td>${esc(f.label)}</td><td>${esc(f.value)}</td><td><span class="src ${f.origin === "answer" ? "ans" : f.origin === "public" ? "pub" : "def"}">${{ answer: "您的回答", public: "公开数据", default: "行业默认" }[f.origin]}</span></td><td class="how">${esc(f.basis)}</td></tr>`)
    .join("");
  return `<div class="quality${low ? " low" : ""}"><div class="pct">${q.percent}%<small>信息完整度</small></div><div class="bar"><i style="width:${q.percent}%"></i></div>
<p>${q.total}项关键信息里${q.known}项来自您的回答${q.defaulted.length ? `；按行业默认估计的：${esc(q.defaulted.join("、"))}` : ""}。${low ? "默认项较多，下面的运行量和费用置信度较低，补充后可重新诊断。" : ""}</p></div>
<h4>行业参数：运行量、运行时段、电费和人工成本都按这张表算</h4>
<div class="tw"><table class="facts"><thead><tr><th>参数</th><th>取值</th><th>来源</th><th>依据和算法</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

// 带算式的数字：虚线下划线，悬停、键盘聚焦或点一下显示算式。算式的低值、高值必须等于显示的数字，否则不加算式
export function tipper() {
  let n = 0;
  return (text: string, c: Calc | null | undefined, shown: readonly [number, number]) => {
    if (!c || c.ends[0] !== shown[0] || c.ends[1] !== shown[1]) return text;
    const id = `calc${++n}`;
    return `<span class="calc" tabindex="0" aria-describedby="${id}">${text}</span><span class="calc-src" id="${id}" hidden>${esc(c.lines.join("\n"))}</span>`;
  };
}

export function renderReport(r: Report): string {
  const tip = tipper();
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
      const rows = e.lines.map((l) => `<tr><td>${esc(l.item)}</td><td class="how">${esc(includes(l.info, a.scope.platform === "diy"))}</td><td class="num">${range(l.days)}</td></tr>`).join("");
      const monthRows = e.monthlyLines
        .map((l) => `<tr><td>${esc(l.item)}</td><td class="how">${esc(l.how)}${l.source ? `<br>来源：${link(l.source)}` : ""}</td><td class="num">${tip(range(l.cost, "元"), monthlyLineCalc(l, a.scope, a.load), l.cost)}/月</td></tr>`)
        .join("");
      return `<section class="agent">
  <div class="agent-head"><span class="badge b${i}">${i + 1}</span><div><h3>${esc(a.name)} <span class="tag">${{ nocode: "零代码搭建", diy: "自己动手", custom: "定制开发" }[a.scope.platform]}${a.scope.onPrem && a.scope.platform === "custom" ? "，本地部署" : ""}</span></h3><p class="lead">${esc(a.oneLiner)}</p></div></div>
  <div class="price">
    <div><b>${a.scope.platform === "diy" ? "不付开发费" : tip(range(e.build, "元"), buildCalc(e, a.scope.platform), e.build)}</b><span>${a.scope.platform === "diy" ? `贵方员工约${range(e.days)}人天` : `开发费用 = ${range(e.days)}人天 × 每人天${range(e.dayRate, "元")}`}</span></div>
    <div><b>${tip(range(e.weeks, "周"), weeksCalc(e, a.scope.platform), e.weeks)}</b><span>${a.scope.platform === "custom" ? `工期 = ${range(e.days)}人天 ÷ ${RATE_BASIS.teamSize}人 ÷ 每周5天，加1周试运行` : `工期 = ${range(e.days)}人天 ÷ 1人 ÷ 每周5天`}</span></div>
    <div><b>${tip(range(e.monthly, "元"), monthlyTotalCalc(e) ?? (e.monthlyLines.length === 1 ? monthlyLineCalc(e.monthlyLines[0]!, a.scope, a.load) : null), e.monthly)}/月</b><span>每月运行费用，算法见下表</span></div>
  </div>
  <dl>
    ${a.pain ? `<dt>要解决的问题</dt><dd>${esc(a.pain)}</dd>` : ""}
    <dt>谁来用</dt><dd>${esc(a.users)}</dd>
    <dt>怎么运作</dt><dd><ol>${a.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol></dd>
    <dt>对接的系统</dt><dd>${esc(a.connects.join("、"))}</dd>
    <dt>人工把关</dt><dd>${esc(a.human)}</dd>
    <dt>第一版做什么</dt><dd>${esc(a.mvp)}</dd>
    <dt>第一版先不做</dt><dd>${esc(a.notNow)}</dd>
    <dt>上线前怎么验证</dt><dd>${esc(a.successCheck)}<br><span class="sub">测试样本：最近约${a.testSize}个。算法：每个工作日约${num(a.load.perDay)}次 × ${TEST_DAYS}个工作日（约两周的量）${a.testSize === TEST_MIN ? `，不足${TEST_MIN}个按${TEST_MIN}个，太少看不出问题` : a.testSize === TEST_MAX ? `，超过${TEST_MAX}个按${TEST_MAX}个，人工打分太费时` : ""}；上下限是我们的经验值。</span></dd>
    ${a.risks.length ? `<dt>主要风险</dt><dd>${esc(a.risks[0])}</dd>` : ""}
    <dt>运行量</dt><dd>${a.load.origin ? `<span class="src ${a.load.origin === "default" ? "def" : "ans"}">${{ answer: "来自回答", default: "行业默认", batch: "定时汇总" }[a.load.origin]}</span>` : ""}每天约${num(a.load.perDay)}次 × 每月${tip(`${a.load.days}天`, monthDaysCalc(r.schedule.daysPerWeek, a.load.days), [a.load.days, a.load.days])} = 每月${tip(`${num(a.scope.runsPerMonth)}次`, runsCalc(a.load.perDay, a.load.days, a.scope.runsPerMonth), [a.scope.runsPerMonth, a.scope.runsPerMonth])}，运行时段${a.load.start === a.load.end ? "全天24小时" : `${a.load.start}至${a.load.end}`}。${esc(a.load.basis)}</dd>
    ${e.workload ? `<dt>现在的人工投入</dt><dd>每月约${num(e.workload.hours)}小时，约${yuan(e.workload.cost)}<br><span class="sub">${esc(e.workload.how)}</span></dd>` : ""}
  </dl>
  <h4>开发明细（人天是同类小项目的常见工作量，属于我们的经验估计，签约前按贵方样例复核）</h4>
  <div class="tw"><table><thead><tr><th>工作内容</th><th>包括什么</th><th class="num">人天</th></tr></thead><tbody>${rows}
  <tr class="sum">${a.scope.platform === "diy" ? `<td colspan="2">合计：${range(e.days)}人天，由贵方员工完成</td><td class="num">不付开发费</td>` : `<td colspan="2">合计：${range(e.days)}人天 × 每人天${range(e.dayRate, "元")}（取整到${a.scope.platform === "custom" ? "千" : "五百"}元）</td><td class="num">${tip(range(e.build, "元"), buildCalc(e, a.scope.platform), e.build)}</td>`}</tr>
  </tbody></table></div>
  <h4>每月运行费用</h4>
  <div class="tw"><table><thead><tr><th>项目</th><th>怎么算的</th><th class="num">每月</th></tr></thead><tbody>${monthRows}
  <tr class="sum"><td colspan="2">合计</td><td class="num">${tip(range(e.monthly, "元"), monthlyTotalCalc(e) ?? (e.monthlyLines.length === 1 ? monthlyLineCalc(e.monthlyLines[0]!, a.scope, a.load) : null), e.monthly)}/月</td></tr></tbody></table></div>
</section>`;
    })
    .join("");

  const budget = r.budget ?? null;
  const fits = (a: Report["agents"][number]) => budget !== null && a.estimate.build[1] <= budget;
  const summaryRows = r.agents
    .map(
      (a, i) =>
        `<tr><td>${i + 1}. ${esc(a.name)}</td><td class="num">${a.scope.platform === "diy" ? "不付开发费" : tip(range(a.estimate.build, "元"), buildCalc(a.estimate, a.scope.platform), a.estimate.build)}</td><td class="num">${tip(range(a.estimate.weeks, "周"), weeksCalc(a.estimate, a.scope.platform), a.estimate.weeks)}</td><td class="num">${tip(range(a.estimate.monthly, "元"), monthlyTotalCalc(a.estimate) ?? (a.estimate.monthlyLines.length === 1 ? monthlyLineCalc(a.estimate.monthlyLines[0]!, a.scope, a.load) : null), a.estimate.monthly)}/月</td>` +
        (budget !== null ? `<td class="num">${fits(a) ? "在预算内" : "超出预算，可以放到后面做"}</td>` : "") +
        `</tr>`,
    )
    .join("");
  const nFit = r.agents.filter(fits).length;
  const together = combinedMonthly(r.agents.map((a) => a.estimate));
  const buildTotal: [number, number] = [r.agents.reduce((x, a) => x + a.estimate.build[0], 0), r.agents.reduce((x, a) => x + a.estimate.build[1], 0)];
  const totalLine = `<p class="note">3个全做，开发费用合计${tip(range(buildTotal, "元"), buildTotalCalc(r.agents.map((a) => a.estimate.build)), buildTotal)}（3个开发费用相加）${budget !== null ? (buildTotal[1] <= budget ? "，在您的预算内" : buildTotal[0] <= budget ? "，低值在预算内、高值超出预算，建议先做第1个，看效果再定后两个" : "，超出您的预算，建议先做第1个，后两个放到下一期") : ""}。</p>`;
  const togetherLine = together.sharedKinds.length
    ? `<p class="note">3个智能体都上线后，每月运行费用合计${tip(range(together.total, "元"), combinedCalc(r.agents.map((a) => a.estimate)), together.total)}：调用费各算各的，${together.sharedKinds.join("、")}可以共用，只算一次（取3个里最高的一份）。</p>`
    : "";
  const budgetLine =
    budget === null
      ? ""
      : `<p class="note">${nFit ? `您的预算上限是${yuan(budget)}，3个智能体中有${nFit}个在预算内。` : `您的预算上限是${yuan(budget)}，按这里的价格3个都超出预算，建议先做第1个智能体的最小版本。`}</p>`;

  // 实施SOP：每个智能体一张表，步骤来自开发明细
  const sop = r.agents
    .map((a, i) => {
      const diy = a.scope.platform === "diy";
      const ctx = { owner: a.sop.owner, human: a.human, successCheck: a.successCheck, pilot: a.sop.pilot, diy, testSize: a.testSize };
      const rows = a.estimate.lines
        .map((l, k) => {
          const st = sopStep(l.info, ctx);
          return `<tr><td class="num">${k + 1}</td><td>${esc(st.work)}</td><td>${esc(st.who)}</td><td>${esc(st.deliverable)}</td><td>${esc(st.accept)}</td><td class="num">${range(l.days)}</td></tr>`;
        })
        .join("");
      const prep = a.sop.prep.length ? `<p class="note">贵方要提前准备：${esc(a.sop.prep.join("；"))}</p>` : "";
      return `<h4>智能体${i + 1}：${esc(a.name)}（${range(a.estimate.days)}人天，${range(a.estimate.weeks, "周")}）</h4>${prep}
<div class="tw"><table class="sop"><thead><tr><th class="num">步</th><th>做什么</th><th>谁负责</th><th>交付物</th><th>验收标准</th><th class="num">人天</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    })
    .join("");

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
header .kicker{font-size:13px;letter-spacing:0;color:var(--accent);font-weight:600}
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
.tag{display:inline-block;vertical-align:middle;font-size:12px;font-weight:600;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:1px 8px;margin-left:6px}
.price{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:14px 0}
.price div{background:var(--soft);border-radius:8px;padding:10px 12px}
.price b{display:block;font-size:16px}
.price span{font-size:12px;color:var(--muted)}
dl{margin:0;display:grid;grid-template-columns:120px 1fr;gap:6px 14px}
dt{font-weight:600;font-size:13px;color:var(--muted)}
dd{margin:0}
.tw{overflow-x:auto;-webkit-overflow-scrolling:touch}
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
td.how{color:var(--muted);font-size:12px}
.sub{color:var(--muted);font-size:12px}
.schedule{font-size:14px;background:var(--soft);border-radius:8px;padding:8px 12px}
.quality{display:grid;grid-template-columns:auto 1fr;gap:4px 16px;align-items:center;border:1px solid var(--line);border-radius:10px;padding:12px 16px;margin:14px 0 10px}
.quality .pct{font-size:28px;font-weight:700;line-height:1;grid-row:span 2}
.quality .pct small{display:block;font-size:12px;font-weight:600;color:var(--muted);margin-top:4px}
.quality .bar{height:8px;background:var(--soft);border-radius:4px;overflow:hidden}
.quality .bar i{display:block;height:100%;background:var(--b1)}
.quality.low .bar i{background:var(--b2)}
.quality p{margin:0;font-size:13px;color:var(--muted)}
.src{display:inline-block;font-size:11px;font-weight:600;border-radius:4px;padding:0 6px;margin-right:6px;white-space:nowrap;vertical-align:1px}
.src.ans{background:#e3f4ee;color:#0b6b52}
.src.def{background:#fbeee2;color:#9a4c12}
.src.pub{background:var(--soft);color:var(--accent)}
table.facts td:first-child{white-space:nowrap;font-weight:600}
table.facts td:nth-child(3){white-space:nowrap}
table.sop td{vertical-align:top;font-size:12px}
.answers dt{color:var(--ink);font-weight:600}
.answers dd{color:var(--muted);margin-bottom:6px}
footer{margin-top:28px;padding-top:10px;border-top:1px solid var(--line);font-size:12px;color:var(--muted)}
@media (max-width:640px){.page{padding:24px 16px 40px}.cols,.price,.stages{grid-template-columns:1fr 1fr}dl{grid-template-columns:1fr}dt{margin-top:6px}.tl-row{grid-template-columns:1fr}.agent{padding:14px}.agent-head{flex-wrap:wrap}table.sop th,table.sop td{min-width:6em}.tw th:first-child:not(.num),.tw td:first-child:not(.num){min-width:5.5em}th.num,td.num{min-width:0;width:1%}tr.sum td.num{white-space:normal;min-width:6em}table.sop td,td.how{font-size:13px}}
.calc{border-bottom:1px dotted currentColor;cursor:help;outline-offset:2px}
.calc:focus-visible{outline:2px solid var(--accent);border-radius:2px}
.calc-pop{position:fixed;z-index:50;display:none;max-width:min(420px,calc(100vw - 16px));background:#1d2433;color:#fff;font-size:12px;line-height:1.6;font-weight:400;text-align:left;white-space:pre-line;padding:7px 10px;border-radius:6px;box-shadow:0 4px 14px rgba(0,0,0,.18);pointer-events:none}
@media print{.page{padding:0}.tw{overflow:visible}.calc{border-bottom:0}.calc-pop{display:none!important}}
@page{size:A4;margin:16mm 14mm}
</style></head><body><div class="page">
<header><div class="kicker">企业AI转型快速诊断报告</div><h1>${esc(r.company)}</h1>
<p>${esc(when)}</p><span class="ailabel">${AI_LABEL}</span></header>

<h2>一、现状</h2>
${r.answered < 5 ? `<div class="redline">您只回答了${r.answered}个问题（共${QUESTIONS.length}个）。下面的建议很多是按这个行业的常见情况假设的，假设都列在第五节，请先补充信息、确认假设，再决定做不做。</div>` : ""}
<p>${esc(r.summary)}</p>
${r.quality ? profileBlock(r) : `<p class="schedule"><b>营业作息：</b>${esc(r.schedule.industry)}，每月约${r.schedule.daysPerMonth}天，每天${r.schedule.open}至${r.schedule.close}${r.schedule.peak ? `；最忙：${esc(r.schedule.peak)}` : ""}。${r.schedule.fromAnswers ? "来自您的回答。" : "您没有说明，这里按该行业的常见作息假设，请确认。"}${esc(r.schedule.basis)}</p>`}
<div class="cols"><div><h4>有利条件</h4>${list(r.strengths)}</div><div><h4>主要障碍</h4>${list(r.gaps)}</div></div>

<h2>二、3个可落地的智能体建议</h2>
${agents}

<h2>三、价格和工期汇总</h2>
<div class="tw"><table><thead><tr><th>智能体</th><th class="num">开发费用</th><th class="num">工期</th><th class="num">每月运行费用</th>${budget !== null ? `<th class="num">是否在预算内</th>` : ""}</tr></thead><tbody>${summaryRows}</tbody></table></div>
${budgetLine}
${totalLine}
${togetherLine}

<h4>工期安排</h4>
${bars}
<p class="note">按2人团队依次开发，每段按工期上限画出。</p>

<h2>四、实施SOP（标准作业流程）</h2>
<p class="note">每一步的人天和上面的开发明细一一对应，价格和计划不会对不上。我方指实施团队，贵方指您的公司。</p>
<h4>第0步：签约前</h4>
<div class="tw"><table><thead><tr><th>做什么</th><th>谁负责</th><th>交付物</th><th>验收标准</th></tr></thead><tbody>
<tr><td>双方确认第一版做什么、不做什么，约定每个智能体的通过标准，签保密协议，确定贵方的配合人</td><td>双方负责人</td><td>合同、范围说明、保密协议</td><td>双方签字</td></tr>
<tr><td>贵方开通需要的系统账号（先给只读权限），准备样例资料</td><td>贵方IT或系统管理员</td><td>账号和资料清单</td><td>我方能登录并读到样例数据</td></tr>
</tbody></table></div>
${sop}
<h4>上线以后</h4>
<div class="tw"><table><thead><tr><th>做什么</th><th>谁负责</th><th>交付物</th><th>验收标准</th></tr></thead><tbody>
<tr><td>每月看一次运行记录：调用次数和费用是否和报告的估算一致，员工改动最多的是哪类内容</td><td>我方；贵方配合人</td><td>月度运行小结</td><td>费用超出估算上限时，双方商量调整</td></tr>
<tr><td>业务规则、价格表或资料变了，及时更新知识库和提示词</td><td>贵方提出；我方或贵方管理员更新</td><td>更新记录</td><td>更新后重跑测试集通过</td></tr>
</tbody></table></div>

<h2>五、价格是怎么算出来的</h2>
<div class="basis">
<p><b>人天单价${tip(range([lo, hi], "元"), dayRateCalc(), [lo, hi])}</b> = 月薪 × ${RATE_BASIS.overhead} ÷ 每月${RATE_BASIS.workdaysPerMonth}个计薪日，取整到百元。</p>
<p>月薪：国家统计局公布的2024年信息传输、软件和信息技术服务业平均工资，私营单位每年${yuan(RATE_BASIS.salaryYearly[0])}（÷12 = 每月${yuan(RATE_BASIS.salaryMonthly[0])}，按小型工作室算，取低值），非私营单位每年${yuan(RATE_BASIS.salaryYearly[1])}（÷12 = 每月${yuan(RATE_BASIS.salaryMonthly[1])}，按成熟公司算，取高值）。来源：${link(SOURCES.salary)}</p>
<p>× ${RATE_BASIS.overhead}：工资之外，单位要缴社保和公积金，按武汉现行单位缴费比例合计${socialShare()}%：养老${RATE_BASIS.social.pension}%（${link(SOURCES.pension)}）、医保含生育${RATE_BASIS.social.medical}%（${link(SOURCES.medical)}）、失业${RATE_BASIS.social.unemployment}%（2025年底前的降费比例，2026年是否延续未查到，按此假设）、工伤${RATE_BASIS.social.injury}%（软件和办公类最低档）、住房公积金按最低${RATE_BASIS.social.housingFund}%（${link(SOURCES.housingFund)}）。其余约${Math.round((RATE_BASIS.overhead - 1) * 100 - socialShare())}%是办公场地、电脑和软件、项目管理和利润，这部分是我们的经验值。</p>
<p>${RATE_BASIS.workdaysPerMonth}天：(365天 − 104个休息日) ÷ 12个月。来源：${link(SOURCES.workdays)}</p>
${r.quality ? `<p><b>贵方的人工成本</b>（只用来说明现在的人工投入，不进报价）：按国家统计局2024年城镇私营单位分行业年平均工资，乘地区系数（地区平均工资 ÷ 全国平均）和单位社保公积金，再除以每月${RATE_BASIS.workdaysPerMonth}个计薪日和每天8小时。来源：${link(WAGE_SOURCE)}</p>` : ""}
<p><b>开发费用</b> = 开发明细里的人天 × 人天单价。低值用最少人天乘低单价，高值用最多人天乘高单价。</p>
<p><b>工期</b> = 人天 ÷ ${RATE_BASIS.teamSize}名开发 ÷ 每周5天，向上取整，再加1周让贵方员工在真实工作里试用。${nocodeUsed ? "零代码搭建由1人完成，工期 = 人天 ÷ 5。" : ""}</p>
<p><b>大模型调用费</b>按通义千问qwen-max官方价：输入每百万token ${RATE_BASIS.modelPrice.in}元，输出每百万token ${RATE_BASIS.modelPrice.out}元（${link(SOURCES.model)}）。1个token约等于${RATE_BASIS.charsPerToken}个汉字（${link(SOURCES.tokens)}）。每次用多少token按任务复杂度估计，是我们的经验值：简单任务${TOKENS.simple.parts}；中等任务${TOKENS.medium.parts}；复杂任务${TOKENS.complex.parts}。</p>
<p><b>运行量</b>按贵方的营业作息算：每个工作日几次 × 每月几天，每个智能体下面都写了依据。</p>
${r.agents.some((a) => a.scope.platform === "custom" && !a.scope.onPrem) ? `<p><b>云服务器</b>按阿里云官方价格，ecs.u1-c1m2.large（2核4GiB）按年付折合${RATE_BASIS.serverMonthly[0]}元/月，按月付${RATE_BASIS.serverMonthly[1]}元/月，不含系统盘和公网带宽（${link(SOURCES.server)}）。</p>` : ""}
${r.agents.some((a) => a.scope.platform !== "custom" && !a.scope.onPrem) ? `<p><b>零代码平台</b>按TRAE轻量版（原扣子）官方套餐：免费版0元，个人进阶版${RATE_BASIS.diyPlatformMonthly[1]}元/月，团队版${RATE_BASIS.platformMonthly[1]}元/月起（${link(SOURCES.platform)}）。</p>` : ""}
${r.agents.some((a) => a.scope.onPrem) ? `<p><b>本地部署</b>：数据不出公司，模型和平台装在贵方自己的服务器上。零代码平台用开源的Dify社区版（${link(SOURCES.dify)}）。电费 = 服务器功率 × 运行小时 × 电价：功率按一台带1块RTX 4090显卡的服务器，显卡${POWER.busyKw[0] * 1000}瓦、整机电源${POWER.busyKw[1] * 1000}瓦（${link(SOURCES.gpu)}）；电价按国网湖北2026年6月工商业不满1千伏的价格（${link(SOURCES.electricity)}）：一般商户按非分时${POWER.flatPrice}元/千瓦时；用电容量100千伏安以上、执行分时电价的行业（工厂、物流仓储、酒店）按运行时段的分时平均价。分时电价的时段和倍率（${link(SOURCES.tou)}）：低谷0至6点和12至14点，平段6至12点和14至16点，高峰16至18点和20至24点，尖峰18至20点。7、8、12、1月尖峰和低谷倍率不同，电费会略有出入。</p>` : ""}
</div>
${r.assumptions.length ? `<h4>我们做的假设</h4>${list(r.assumptions)}` : ""}
<div class="redline">本报告不承诺、也不预测任何营收、利润、节省金额或投资回报。这里的价格只是开发和运行每个智能体的成本，不代表收益。</div>

<h2>六、您的回答（报告的依据）</h2>
<dl class="answers">${answers}</dl>
<footer>${AI_LABEL}</footer>
</div>${TIP_JS}</body></html>`;
}

// 算式浮层：桌面悬停或键盘聚焦显示，手机点一下显示、再点或点别处关闭；按 Esc 关闭。不用任何库
const TIP_JS = `<script>(function(){
var pop=document.createElement("div");pop.className="calc-pop";pop.setAttribute("aria-hidden","true");document.body.appendChild(pop);
var cur=null,touch=false;
function show(el){var src=document.getElementById(el.getAttribute("aria-describedby"));if(!src)return;cur=el;pop.textContent=src.textContent;pop.style.display="block";
var r=el.getBoundingClientRect(),w=pop.offsetWidth,h=pop.offsetHeight,x=Math.min(Math.max(8,r.left+r.width/2-w/2),window.innerWidth-w-8),y=r.top-h-8;if(y<8)y=r.bottom+8;
pop.style.left=x+"px";pop.style.top=y+"px";}
function hide(){cur=null;pop.style.display="none";}
function at(e){return e.target&&e.target.closest?e.target.closest(".calc"):null;}
document.addEventListener("pointerdown",function(e){touch=e.pointerType!=="mouse";});
document.addEventListener("pointerover",function(e){if(e.pointerType!=="mouse")return;var el=at(e);if(el)show(el);});
document.addEventListener("pointerout",function(e){if(e.pointerType!=="mouse")return;var el=at(e);if(el&&!el.contains(e.relatedTarget)&&document.activeElement!==el)hide();});
document.addEventListener("focusin",function(e){var el=at(e);if(el&&!touch)show(el);});
document.addEventListener("focusout",function(e){if(at(e)===cur&&!touch)hide();});
document.addEventListener("click",function(e){var el=at(e);if(!el){if(touch)hide();return;}if(touch){if(cur===el)hide();else show(el);}});
document.addEventListener("keydown",function(e){if(e.key==="Escape")hide();});
function again(){if(cur)show(cur);}window.addEventListener("scroll",again,true);window.addEventListener("resize",again);
})();</script>`;
