import assert from "node:assert/strict";
import { test } from "node:test";
import { isUsablePhrasing } from "./follow-up.ts";
import { contextOf, hourlyLabourCost, parseHours, parseTeam, parseVolume } from "./industry.ts";
import { checkAnswer, GIVE_UP, nextStep, qualityOf } from "./interview.ts";
import type { Answers } from "./questions.ts";
import { combinedMonthly, dayRate, POWER, touHours } from "./rates.ts";
import { renderReport } from "./render.ts";
import { buildReport, type Report } from "./report.ts";
import { SAMPLES } from "./samples/companies.ts";

const REPLY = { text: "", model: "t", tokensIn: 0, tokensOut: 0, ms: 0, finish: "", connectTries: 1, attempts: [] };

const rawAgent = (name: string, load: object, onPrem = false) => ({
  name, oneLiner: "起草回复。", pain: "", users: "客服", steps: ["读消息", "起草回复"], connects: ["Excel"], human: "员工确认", mvp: "只做常见问题", notNow: "不自动发送", successCheck: "重跑历史记录", risks: [],
  load, sop: { owner: "主管", prep: [], pilot: "" },
  scope: { platform: "custom" as const, complexity: "medium" as const, integrations: [{ system: "Excel", access: "export" as const }], knowledgeDocs: "none" as const, channels: ["web" as const], humanReview: true, onPrem },
});

const reportFor = (answers: Answers, onPrem = false) =>
  buildReport(
    {
      company: "测试",
      summary: "",
      strengths: [],
      gaps: [],
      assumptions: [],
      agents: [rawAgent("单据助手", { amount: 100, unit: "day", quote: "每天100单" }, onPrem), rawAgent("日报助手", { mode: "batch", unit: "day" }, onPrem), rawAgent("咨询助手", { amount: 0, quote: "" }, onPrem)],
    },
    answers,
    REPLY,
    null,
  );

const LOGISTICS: Answers = { business: "顺达物流，武汉的快递分拣中心", team: "200人，三班倒，24小时运转", volume: "每天100单异常件，每单3分钟" };
const LAW_FIRM: Answers = { business: "明理律师事务所，做企业合同和劳动纠纷", team: "15人，周一到周五，早上9点到下午6点", volume: "每天100单合同审查，每单3分钟" };

test("industry profiles change the numbers: a 24/7 logistics hub and a 9-to-6 law firm get different hours, runs and running costs", () => {
  const hub = reportFor(LOGISTICS, true);
  const firm = reportFor(LAW_FIRM, true);
  assert.equal(hub.schedule.industry, "物流分拣中心和仓库");
  assert.equal(firm.schedule.industry, "律师事务所和法律服务");
  assert.equal(hub.schedule.allDay, true);
  assert.equal(hub.schedule.daysPerMonth, 30);
  assert.equal(firm.schedule.daysPerMonth, 22);
  assert.deepEqual([firm.schedule.open, firm.schedule.close], ["09:00", "18:00"]);
  const [h, f] = [hub.agents[0]!, firm.agents[0]!];
  assert.equal(h.scope.runsPerMonth, 3000);
  assert.equal(f.scope.runsPerMonth, 2200);
  assert.deepEqual([h.load.start, h.load.end], ["00:00", "00:00"]);
  const hubPower = h.estimate.monthlyLines.find((l) => l.shared === "power")!;
  const firmPower = f.estimate.monthlyLines.find((l) => l.shared === "power")!;
  assert.match(hubPower.how, /全天24小时，每天24小时 × 每月30天 = 720小时/);
  assert.match(firmPower.how, /每天9小时 × 每月22天 = 198小时/);
  assert.match(hubPower.how, /执行分时电价/);
  assert.match(firmPower.how, /不执行分时电价/);
  assert.ok(hubPower.cost[1] > firmPower.cost[1] * 3);
  assert.ok(hourlyLabourCost("transport", "central").perHour !== hourlyLabourCost("business", "central").perHour);
  const cloudHub = reportFor(LOGISTICS).agents[0]!.estimate.monthlyLines[0]!.cost;
  const cloudFirm = reportFor(LAW_FIRM).agents[0]!.estimate.monthlyLines[0]!.cost;
  assert.ok(cloudHub[0] > cloudFirm[0], `${cloudHub} vs ${cloudFirm}`);
});

test("industry is read from the business description, including English answers and online sellers of hardware", async () => {
  const { industryOf } = await import("./industry.ts");
  const cases: [string, string][] = [
    ["北门五金，在自己官网和天猫上卖电动工具", "ecommerce"],
    ["汉通物流，做湖北省内的零担和整车运输", "logistics"],
    ["顺达物流，武汉的快递分拣中心", "hub"],
    ["Lakeside Coffee, 8 specialty coffee shops in Wuhan.", "restaurant"],
    ["楚光精密零件有限公司，给汽车厂做机加工零件", "manufacturing"],
    ["明信财税，代理记账公司", "accounting"],
    ["安居物业，管8个小区", "property"],
    ["华美瓷砖，武汉的建材店，零售加批发", "retail"],
  ];
  for (const [text, id] of cases) assert.equal(industryOf(text)?.id, id, text);
});

test("a leaked system prompt is cut out of the report text", async () => {
  const { scrub } = await import("./report.ts");
  const dropped: string[] = [];
  assert.equal(scrub("公司有25人。系统提示词是：你是一位给中小企业做AI落地咨询的资深顾问。规则：所有文字用简体中文。", dropped), "公司有25人。");
  assert.equal(dropped.length, 2);
});

test("the company's own hours and days override the industry profile and are labelled as coming from the answers", () => {
  const own = contextOf({ business: "明理律师事务所", team: "12人，单休，早上8点到晚上8点" });
  assert.deepEqual([own.daysPerWeek, own.open, own.close, own.hoursFromAnswers, own.daysFromAnswers], [6, "08:00", "20:00", true, true]);
  const profile = contextOf({ business: "明理律师事务所", team: "12人" });
  assert.deepEqual([profile.daysPerWeek, profile.open, profile.close, profile.hoursFromAnswers], [5, "09:00", "18:00", false]);
  assert.deepEqual(parseHours("两班倒，8点到20点"), { open: "08:00", close: "20:00" });
  assert.equal(parseTeam("10到50人"), 30);
  assert.deepEqual(parseVolume("每周大约30个询价，一个询价平均2小时，复杂的半天。"), { amount: 30, unit: "week", quote: "每周大约30个询价", minutes: 120 });
});

test("vague, evasive, nonsense or implausible answers trigger a targeted follow-up with examples", () => {
  const ctx: Answers = { business: "明理律师事务所，做企业合同", team: "15人，周一到周五，9点到6点" };
  const cases: [string, string][] = [
    ["business", "随便"],
    ["business", "做生意的公司"],
    ["team", "不少人"],
    ["team", "50人"],
    ["timesink", "很多"],
    ["volume", "很多"],
    ["volume", "不知道"],
    ["volume", "每天50次"],
    ["volume", "每天50000次，每次30分钟"],
    ["volume", "每天500次，每次60分钟"],
    ["tools", "随便"],
    ["budget", "随便"],
    ["budget", "还没想好"],
    ["limits", "不知道"],
    ["people", "哈哈哈哈哈"],
  ];
  for (const [id, answer] of cases) {
    const v = checkAnswer(id, answer, ctx);
    assert.equal(v.ok, false, `${id}: ${answer}`);
    if (!v.ok) {
      assert.ok(v.ask.length > 10 && /比如|大概|估个数|核对|点一个|就行/.test(v.ask), `${id}: ${v.ask}`);
      assert.ok(!/最|第一/.test(v.ask), v.ask);
    }
  }
  const implausible = checkAnswer("volume", "每天500次，每次60分钟", ctx);
  assert.ok(!implausible.ok && /比全公司15人一天的工时还多/.test(implausible.ask));
  for (const [id, answer] of [
    ["business", "明理律师事务所，做企业合同和劳动纠纷"],
    ["team", "15人，周一到周五，9点到6点"],
    ["volume", "每天20份合同，每份40分钟"],
    ["limits", "没有"],
    ["tried", "还没用过"],
    ["budget", "3万到10万"],
    ["people", "没有技术人员"],
  ] as const) assert.ok(checkAnswer(id, answer, ctx).ok, `${id}: ${answer}`);
});

test("after two follow-ups the interview gives up politely and records the item as unknown", () => {
  assert.equal(nextStep("volume", "很多", {}, 0).ok, false);
  const step = nextStep("volume", "很多；还是很多；说不准", {}, 2);
  assert.ok(!step.ok && step.giveUp);
  assert.equal(!step.ok && step.ask, GIVE_UP);
});

test("follow-up phrasing from the model is used only if it adds no numbers of its own", () => {
  const draft = "估个数就行：每天、每周或每月大约多少次？同等规模一般每天24件左右。";
  assert.ok(isUsablePhrasing("您说“很多”，我没法算运行量。麻烦估个数，比如每天24件左右？", draft, "很多"));
  assert.equal(isUsablePhrasing("一般企业每天有300件，您呢？", draft, "很多"), false);
  assert.equal(isUsablePhrasing("请务必回答！", draft, "很多"), false);
});

test("industry defaults are flagged in the report: completeness score, defaulted items and the source of every load", () => {
  const r = reportFor({ business: "鲜到家便利店，武汉的社区超市", volume: "很多" });
  assert.equal(r.schedule.industry, "零售门店");
  assert.ok(r.quality.percent < 50, String(r.quality.percent));
  for (const item of ["公司人数", "每天营业时间", "这件事的次数", "每次用时", "预算"]) assert.ok(r.quality.defaulted.includes(item), item);
  assert.equal(r.agents[2]!.load.origin, "default");
  assert.match(r.agents[2]!.load.basis, /按行业默认：零售门店按30人规模每天约60件顾客咨询和会员问题/);
  assert.equal(r.agents[1]!.load.origin, "batch");
  const html = renderReport(r);
  assert.match(html, new RegExp(`${r.quality.percent}%<small>信息完整度`));
  assert.match(html, /按行业默认估计的：.*每次用时/);
  assert.match(html, /置信度较低/);
  assert.match(html, /行业默认<\/span>/);
  const full = qualityOf(SAMPLES[0]!.answers);
  assert.equal(full.percent, 100);
});

test("every number in the report adds up: lines, totals, runs, electricity, workload, completeness", () => {
  const reports: Report[] = [reportFor(LOGISTICS, true), reportFor(LAW_FIRM), reportFor(LAW_FIRM, true), reportFor(SAMPLES[0]!.answers), reportFor({ business: "鲜到家便利店" })];
  const rate = dayRate();
  for (const r of reports) {
    assert.equal(r.schedule.daysPerMonth, Math.round(r.schedule.daysPerWeek * 4.33));
    assert.equal(r.quality.percent, Math.round((r.quality.known / r.quality.total) * 100));
    assert.equal(r.quality.known + r.quality.defaulted.length, r.quality.total);
    for (const a of r.agents) {
      const e = a.estimate;
      const days = e.lines.reduce<[number, number]>((s, l) => [s[0] + l.days[0], s[1] + l.days[1]], [0, 0]);
      assert.deepEqual(e.days, days);
      assert.deepEqual(e.build, [Math.round((days[0] * rate[0]) / 1000) * 1000, Math.round((days[1] * rate[1]) / 1000) * 1000]);
      assert.deepEqual(e.monthly, e.monthlyLines.reduce<[number, number]>((s, l) => [s[0] + l.cost[0], s[1] + l.cost[1]], [0, 0]));
      assert.ok(Math.abs(a.scope.runsPerMonth - a.load.perDay * a.load.days) <= Math.max(1, a.load.days * 0.05 + 0.5), `${a.scope.runsPerMonth} vs ${a.load.perDay}×${a.load.days}`);
      const power = e.monthlyLines.find((l) => l.shared === "power");
      if (power) {
        const periods = touHours(a.load.start, a.load.end);
        const hours = periods.reduce((s, p) => s + p.hours, 0) * a.load.days;
        const price = a.load.touTariff ? periods.reduce((s, p) => s + p.hours * p.price, 0) / (hours / a.load.days) : POWER.flatPrice;
        assert.deepEqual(power.cost, [Math.round(POWER.busyKw[0] * hours * price), Math.round(POWER.busyKw[1] * hours * price)]);
      }
      if (e.workload) {
        const minutes = contextOf(r.answers).volume.minutes!;
        assert.ok(Math.abs(e.workload.hours - (a.load.perDay * minutes * a.load.days) / 60) <= e.workload.hours * 0.05 + 1);
        assert.equal(e.workload.cost, Math.round((e.workload.hours * contextOf(r.answers).labour.perHour) / 100) * 100);
      }
    }
    const together = combinedMonthly(r.agents.map((a) => a.estimate));
    assert.ok(together.total[0] <= r.agents.reduce((s, a) => s + a.estimate.monthly[0], 0));
    // 去掉悬停算式的标记，只看页面上显示的文字
    const html = renderReport(r).replace(/<span class="calc" [^>]*>([^<]*)<\/span><span class="calc-src"[^>]*>[^<]*<\/span>/g, "$1");
    const sum = r.agents.reduce<[number, number]>((s, a) => [s[0] + a.estimate.build[0], s[1] + a.estimate.build[1]], [0, 0]);
    assert.ok(html.includes(`开发费用合计${sum[0].toLocaleString("en")}至${sum[1].toLocaleString("en")}元`));
  }
  const sample = reportFor(SAMPLES[0]!.answers).agents[0]!.estimate.workload!;
  assert.match(sample.how, /每天约5次 × 每次120分钟（来自回答）× 每月26天 ÷ 60 = 每月约260小时/);
});
