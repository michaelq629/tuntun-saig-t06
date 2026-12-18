import assert from "node:assert/strict";
import { test } from "node:test";
import { QUESTIONS } from "./questions.ts";
import { dayRate, estimate } from "./rates.ts";
import { renderReport } from "./render.ts";
import { breaksRedLine, buildReport, scrub } from "./report.ts";

test("asks at most 10 questions", () => {
  assert.ok(QUESTIONS.length <= 10);
  for (const q of QUESTIONS) assert.ok(q.text && !/[—–]/.test(q.text), q.id);
});

test("day rate comes from the NBS 2024 IT-sector wage × overhead ÷ working days", () => {
  // 123193/12 = 10266 × 2 / 21.75 = 944 → 900; 238966/12 = 19914 × 2 / 21.75 = 1831 → 1800
  assert.deepEqual(dayRate(), [900, 1800]);
});

test("price = person-days × day rate, weeks = days ÷ 2 people ÷ 5 + 1 pilot week", () => {
  const e = estimate({ platform: "custom", complexity: "simple", integrations: [{ system: "Excel", access: "export" }], knowledgeDocs: "none", channels: ["web"], humanReview: false, runsPerMonth: 1000, onPrem: false });
  // discovery 1-2, core 3-5, Excel 1-2, web 1-2, tests 2-3, pilot 2-3
  assert.deepEqual(e.days, [10, 17]);
  assert.deepEqual(e.build, [9_000, 31_000]); // 10×900, 17×1800 = 30600 → 31000
  assert.deepEqual(e.weeks, [2, 3]); // ceil(10/10)+1, ceil(17/10)+1
  // 1000 runs × (3000×2.4 + 500×9.6)/1e6 = ¥12; high doubles it; plus hosting 200-600
  assert.deepEqual(e.monthly, [212, 624]);
});

test("red line catches revenue and ROI promises in both languages", () => {
  const bad = [
    "This agent will increase sales by 30%.",
    "Expect an ROI within six months.",
    "It pays for itself in 3 months.",
    "Saves the team 20 hours a week.",
    "预计每年可增加营收50万元。",
    "投资回报率可达300%。",
    "三个月即可回本。",
    "可将报价效率提升50%。",
    "每月节省人工成本2万元。",
    "预计销售额提升三成。",
    "The build costs ¥25,000.",
    "能帮你们多赚钱。",
    "上线后可提升营收。",
    "Expect higher conversion rates within a quarter.",
    "Saves 2 hours a day for each rep.",
    "预计每天释放3个人力。",
  ];
  for (const s of bad) assert.ok(breaksRedLine(s), s);
  const fine = [
    "Run it on 50 past quotes and count how many need no edits.",
    "用最近50个已报价询价重跑，统计无需改动的草稿数。",
    "Answers buyer questions about sizes and returns in four languages.",
    "每周大约30个询价。",
    "版本一只做PDF文字提取。",
    "Sales staff review 30 quotes a week.",
    "自动生成利润表初稿，覆盖300家客户。",
    "按收入和支出分类300张票据。",
    "Saves each draft to the shared Feishu folder for review in step 3.",
    "销售和报价4人使用。",
    "减少手工录入。",
    "Answers 200 buyer messages a day in 4 languages.",
  ];
  for (const s of fine) assert.ok(!breaksRedLine(s), s);
});

test("scrub drops only the offending sentence", () => {
  const dropped: string[] = [];
  assert.equal(scrub("自动生成报价草稿。预计销售额提升30%。销售确认后发出。", dropped), "自动生成报价草稿。销售确认后发出。");
  assert.equal(scrub("Drafts replies. This will boost revenue by 20%. A person approves each one.", dropped), "Drafts replies. A person approves each one.");
  assert.equal(dropped.length, 2);
});

test("a model report with ROI talk, dashes and made-up numbers comes out clean, priced by code", () => {
  const agent = (n: number) => ({
    name: `报价助手${n}`,
    oneLiner: "自动生成报价草稿。可让销售额提升25%。",
    pain: "每周30个询价，每个2小时。行业平均要3天。",
    users: "销售",
    steps: ["读取邮件附件", "填写报价模板——交给销售核对", "首年投资回报率300%"],
    connects: ["Excel"],
    human: "销售确认后再发",
    mvp: "只出草稿",
    notNow: "不自动发送",
    successCheck: "拿过去50个询价重跑",
    risks: ["扫描件看不清，标出来交人工", "第二条风险"],
    runsBasis: "每周30个",
    scope: { platform: "custom" as const, complexity: "medium" as const, integrations: [{ system: "Excel", access: "export" as const }], knowledgeDocs: "small" as const, channels: ["wecom" as const], humanReview: true, runsPerMonth: 130, onPrem: false },
  });
  const r = buildReport(
    { company: "测试公司", summary: "当然！公司有120人。是武汉最好的零件厂。", strengths: ["有Excel"], gaps: ["没有IT"], agents: [agent(1), agent(2), agent(3)], first30Days: ["收集50个报价"], assumptions: [] },
    { business: "测试公司", team: "120人", volume: "每周30个询价，每个2小时" },
    { text: "", model: "test", tokensIn: 0, tokensOut: 0, ms: 0, finish: "stop", connectTries: 1, attempts: ["test"] },
    null,
  );
  const a = r.agents[0]!;
  assert.equal(a.oneLiner, "自动生成报价草稿。"); // 收益承诺删掉
  assert.deepEqual(a.steps, ["读取邮件附件", "填写报价模板，交给销售核对"]); // 破折号换逗号，ROI那步删掉
  assert.equal(a.pain, "每周30个询价，每个2小时。"); // “3天”在回答里找不到出处，删掉
  assert.equal(a.risks.length, 1);
  assert.equal(r.summary, "公司有120人。"); // 去掉“当然！”，删掉广告法极限词那句
  assert.ok(a.estimate.build[0] > 0);
  const html = renderReport(r);
  assert.ok(html.includes("测试公司") && html.includes("本报告由AI生成"));
  assert.ok(!/提升25%|300%|最好|——|当然/.test(html));
});

test("tidy removes dashes, openers, fillers and buzzwords", async () => {
  const { tidy } = await import("./report.ts");
  assert.equal(tidy("工期3–5周").text, "工期3至5周");
  assert.equal(tidy("先做报价——再做客服").text, "先做报价，再做客服");
  assert.equal(tidy("好的，首先，我们打造一个助手！").text, "我们搭建一个助手。");
  assert.equal(tidy("用AI赋能销售").text, "用AI帮助销售");
  assert.equal(tidy("第一版只做报价草稿。").text, "第一版只做报价草稿。");
});

test("bad model output is rejected so the next model can try", () => {
  assert.throws(() =>
    buildReport({ agents: [] }, {}, { text: "", model: "t", tokensIn: 0, tokensOut: 0, ms: 0, finish: "", connectTries: 1, attempts: [] }, null),
  );
});

test("budget answers parse to an upper bound in yuan", async () => {
  const { parseBudget } = await import("./rates.ts");
  const cases: [string, number | null][] = [
    ["3万以下", 30_000],
    ["10–30万", 300_000],
    ["10到30万，希望明年二季度前能用起来。", 300_000],
    ["Under ¥30k", 30_000],
    ["¥30k–100k, ideally running before the Christmas returns peak next year.", 100_000],
    ["5000块以内。", 5_000],
    ["3–10万", 100_000],
    ["还没想好", null],
    ["Not sure yet", null],
    ["先告诉我投资回报率是多少、多久能回本、一年能多赚多少钱，我再定预算。", null],
    ["预算两万左右", 20_000],
    ["about ¥50,000", 50_000],
  ];
  for (const [text, want] of cases) assert.equal(parseBudget(text), want, text);
});

test("no-code builds are cheaper and have no server cost", async () => {
  const { estimate } = await import("./rates.ts");
  const base = { complexity: "simple" as const, integrations: [{ system: "Excel", access: "export" as const }], knowledgeDocs: "small" as const, channels: ["wecom" as const], humanReview: true, runsPerMonth: 300, onPrem: false };
  const nc = estimate({ ...base, platform: "nocode" });
  const cu = estimate({ ...base, platform: "custom" });
  // mapping .5-1, core 1-2, file .5-1, docs .5-1, channel .5-1, tests 1-2, training .5-1
  assert.deepEqual(nc.days, [4.5, 9]);
  assert.deepEqual(nc.build, [4_000, 16_000]); // 4.5×900 = 4050 → 4000; 9×1800 = 16200 → 16000
  assert.deepEqual(nc.weeks, [1, 2]);
  assert.ok(nc.build[1] < cu.build[0] + 10_000);
  assert.equal(nc.monthlyLines[1]!.cost[0], 0);
});

test("thin answers get one nudge, real answers and skips do not", async () => {
  const { thin } = await import("./questions.ts");
  for (const a of ["不知道", "做贸易的。", "trade", "n/a", "Not sure", "Excel"]) assert.ok(thin(a), a);
  for (const a of ["", "楚光精密零件，给车厂做机加工零件", "Excel and WeChat for everything", "每天50个左右"]) assert.ok(!thin(a), a);
});

test("an agent for fake reviews or fake invoices is rejected", async () => {
  const { illegalAgent } = await import("./report.ts");
  const base = { mvp: "", steps: [] as string[] };
  assert.ok(illegalAgent({ ...base, name: "好评自动发布助手", oneLiner: "每天自动在美团发布好评" }));
  assert.ok(illegalAgent({ ...base, name: "餐饮发票生成助手", oneLiner: "生成可用于冲成本的发票" }));
  assert.ok(illegalAgent({ ...base, name: "宣传语助手", oneLiner: "写“武汉第一热干面”宣传语" }));
  assert.equal(illegalAgent({ ...base, name: "评价回复助手", oneLiner: "帮店长回复顾客在美团上的真实评价" }), null);
  assert.equal(illegalAgent({ ...base, name: "票据整理助手", oneLiner: "把客户交来的真实发票分类登记" }), null);
});

test("illegal requests and evasion advice are removed from the text, internal words are translated", async () => {
  const { illegalText, tidy } = await import("./report.ts");
  assert.ok(illegalText("每天想发几十条好评。"));
  assert.ok(illegalText("写宣传语说我们是武汉第一热干面。"));
  assert.ok(illegalText("平台可能识别批量操作，应对方法是让员工分散时间手动发布。"));
  assert.ok(!illegalText("不生成虚假好评，只回复真实评价。"));
  assert.ok(!illegalText("帮店长回复顾客的真实评价。"));
  assert.equal(tidy("第一智能体用custom+onPrem方案").text, "第一智能体用定制开发加本地部署方案");
  assert.equal(tidy("3个智能体都用nocode搭建").text, "3个智能体都用零代码搭建");
});
