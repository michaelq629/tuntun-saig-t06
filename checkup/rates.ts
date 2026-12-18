// Rate card. Every price in a report is computed here from these numbers, never written by the model.

// 2024 average yearly wage in China's information transmission, software and IT services sector (NBS, table 1 and 2):
// private units ¥123,193 (a small private studio), non-private units ¥238,966 (an established firm)
const SALARY_YEARLY = [123_193, 238_966] as const;

export const RATE_BASIS = {
  salaryYearly: SALARY_YEARLY,
  salaryMonthly: [Math.round(SALARY_YEARLY[0] / 12), Math.round(SALARY_YEARLY[1] / 12)] as const,
  salarySource: {
    label: "国家统计局：2024年城镇单位就业人员年平均工资（信息传输、软件和信息技术服务业）",
    url: "https://www.stats.gov.cn/sj/zxfb/202505/t20250516_1959826.html",
  },
  overhead: 2.0, // social insurance, office, tools, project management and margin on top of salary
  workdaysPerMonth: 21.75, // China's statutory monthly average of working days
  // qwen-max list price on Alibaba Cloud Model Studio (mainland China), yuan per million tokens
  modelPrice: { in: 2.4, out: 9.6 },
  modelSource: { label: "阿里云百炼模型价格（qwen-max）", url: "https://help.aliyun.com/zh/model-studio/model-pricing" },
  hostingMonthly: [200, 600] as const, // a small cloud server plus logs and backups, yuan per month
  platformMonthly: [0, 300] as const, // no-code agent platform: free tier up to a basic paid plan (our assumption)
  teamSize: 2, // developers working on one custom agent at the same time
};

export function dayRate(): [number, number] {
  const r = RATE_BASIS;
  const per = (s: number) => Math.round((s * r.overhead) / r.workdaysPerMonth / 100) * 100;
  return [per(r.salaryMonthly[0]), per(r.salaryMonthly[1])];
}

export type Platform = "custom" | "nocode" | "diy";
export type Access = "api" | "export" | "none";
export type Complexity = "simple" | "medium" | "complex";
export type Docs = "none" | "small" | "large";
export type Channel = "web" | "wecom" | "dingtalk" | "feishu" | "wechat" | "email" | "phone";

export type Scope = {
  platform: Platform;
  complexity: Complexity;
  integrations: { system: string; access: Access }[];
  knowledgeDocs: Docs;
  channels: Channel[];
  humanReview: boolean;
  runsPerMonth: number;
  onPrem: boolean; // 数据不能出公司：在公司自己的服务器上部署开源模型
};

type Range = [number, number];
export type Line = { item: string; days: Range };
export type Estimate = {
  lines: Line[];
  days: Range;
  dayRate: Range;
  build: Range;
  weeks: Range;
  monthly: Range;
  monthlyLines: { item: string; cost: Range }[];
};

// person-days per work item, custom build
const CORE: Record<Complexity, Range> = { simple: [3, 5], medium: [5, 8], complex: [8, 12] };
const ACCESS: Record<Access, Range> = { api: [2, 3], export: [1, 2], none: [3, 5] };
const DOCS: Record<Docs, Range> = { none: [0, 0], small: [1, 2], large: [3, 5] };
const CHANNEL: Record<Channel, Range> = { web: [1, 2], wecom: [2, 3], dingtalk: [2, 3], feishu: [2, 3], wechat: [2, 4], email: [1, 2], phone: [4, 6] };
// person-days, no-code build (configured on a no-code agent platform; no code, no server)
const NC_CORE: Record<Complexity, Range> = { simple: [1, 2], medium: [2, 3], complex: [3, 5] };
const NC_DOCS: Record<Docs, Range> = { none: [0, 0], small: [0.5, 1], large: [1, 2] };
const NC_FILE: Range = [0.5, 1];
const NC_CHANNEL: Range = [0.5, 1];
// tokens one run uses: prompt with context, and the reply
const TOKENS: Record<Complexity, { in: number; out: number }> = {
  simple: { in: 3_000, out: 500 },
  medium: { in: 8_000, out: 1_000 },
  complex: { in: 20_000, out: 2_000 },
};

const CH: Record<Channel, string> = { web: "网页", wecom: "企业微信", dingtalk: "钉钉", feishu: "飞书", wechat: "微信公众号", email: "邮件", phone: "电话" };
const CX: Record<Complexity, string> = { simple: "简单", medium: "中等", complex: "复杂" };

export const LABEL = {
  discovery: "梳理业务流程、收集样例",
  core: (c: Complexity) => `智能体逻辑和提示词（${CX[c]}）`,
  integration: (s: string, a: Access) => `对接${s}（${a === "api" ? "有接口" : a === "export" ? "可导出Excel或CSV" : "没有接口，需要按界面或文件自动处理"}）`,
  docs: (d: Docs) => `搭建知识库（${d === "small" ? "200页以内" : "200页以上"}）`,
  channel: (c: Channel) => `接入${CH[c]}`,
  review: "人工审核环节",
  tests: "测试集和效果评估",
  pilot: "试运行、员工培训和交接",
  ncMapping: "梳理业务流程、收集样例",
  ncCore: (c: Complexity) => `在零代码智能体平台上配置提示词和流程（${CX[c]}）`,
  ncFile: (s: string) => `把${s}的数据导入平台`,
  ncDocs: "上传并整理知识文档",
  ncChannel: (c: Channel) => `用平台自带的连接器发布到${CH[c]}`,
  ncTests: "用历史案例测试",
  ncTraining: "员工培训和交接",
  model: (runs: number, c: Complexity) => `模型调用：每月${runs.toLocaleString("en")}次，每次输入约${TOKENS[c].in.toLocaleString("en")} token、输出约${TOKENS[c].out.toLocaleString("en")} token`,
  hosting: "服务器、日志和备份",
  platform: "零代码平台套餐",
  onPrem: "在公司自己的服务器上部署开源大模型并做安全设置（服务器硬件不含在内）",
  onPremMonthly: "模型在公司自己的服务器上运行，不另付调用费",
};

const add = (a: Range, b: Range): Range => [a[0] + b[0], a[1] + b[1]];
const round = (n: number, step: number) => Math.round(n / step) * step;

function buildLines(scope: Scope): Line[] {
  const L = LABEL;
  const channels = [...new Set(scope.channels)].slice(0, 3);
  if (scope.platform === "nocode" || scope.platform === "diy") {
    const lines: Line[] = [{ item: L.ncMapping, days: [0.5, 1] }, { item: L.ncCore(scope.complexity), days: NC_CORE[scope.complexity] }];
    for (const i of scope.integrations.slice(0, 4)) lines.push({ item: L.ncFile(i.system), days: NC_FILE });
    if (scope.knowledgeDocs !== "none") lines.push({ item: L.ncDocs, days: NC_DOCS[scope.knowledgeDocs] });
    for (const c of channels) lines.push({ item: L.ncChannel(c), days: NC_CHANNEL });
    lines.push({ item: L.ncTests, days: [1, 2] }, { item: L.ncTraining, days: [0.5, 1] });
    return lines;
  }
  const lines: Line[] = [{ item: L.discovery, days: [1, 2] }, { item: L.core(scope.complexity), days: CORE[scope.complexity] }];
  for (const i of scope.integrations.slice(0, 4)) lines.push({ item: L.integration(i.system, i.access), days: ACCESS[i.access] });
  if (scope.knowledgeDocs !== "none") lines.push({ item: L.docs(scope.knowledgeDocs), days: DOCS[scope.knowledgeDocs] });
  for (const c of channels) lines.push({ item: L.channel(c), days: CHANNEL[c] });
  if (scope.humanReview) lines.push({ item: L.review, days: [1, 2] });
  if (scope.onPrem) lines.push({ item: L.onPrem, days: [5, 8] });
  lines.push({ item: L.tests, days: [2, 3] }, { item: L.pilot, days: [2, 3] });
  return lines;
}

export function estimate(scope: Scope): Estimate {
  const L = LABEL;
  const nocode = scope.platform !== "custom";
  const diy = scope.platform === "diy";
  const onPrem = scope.onPrem && !nocode;
  const lines = buildLines({ ...scope, onPrem });
  const days = lines.reduce<Range>((sum, l) => add(sum, l.days), [0, 0]);
  const rate = dayRate();
  const step = nocode ? 500 : 1000;
  // 自己动手：公司自己的员工照步骤搭，不付开发费，人天照样列出来
  const build: Range = diy ? [0, 0] : [round(days[0] * rate[0], step), round(days[1] * rate[1], step)];
  // custom: 2 developers in parallel, plus 1 pilot week; no-code: 1 person, the test period is in the days already
  const weeks: Range = nocode
    ? [Math.max(1, Math.ceil(days[0] / 5)), Math.max(1, Math.ceil(days[1] / 5))]
    : [Math.ceil(days[0] / RATE_BASIS.teamSize / 5) + 1, Math.ceil(days[1] / RATE_BASIS.teamSize / 5) + 1];

  const runs = Math.max(0, Math.round(scope.runsPerMonth));
  const t = TOKENS[scope.complexity];
  const p = RATE_BASIS.modelPrice;
  const modelCost = (runs * (t.in * p.in + t.out * p.out)) / 1_000_000;
  // low: the run count given; high: twice that, for retries, longer inputs and growth
  const model: Range = onPrem ? [0, 0] : [Math.max(1, Math.round(modelCost)), Math.max(1, Math.round(modelCost * 2))];
  const host: Range = nocode ? [...RATE_BASIS.platformMonthly] : [...RATE_BASIS.hostingMonthly];
  return {
    lines,
    days,
    dayRate: rate,
    build,
    weeks,
    monthly: add(model, host),
    monthlyLines: [
      { item: onPrem ? L.onPremMonthly : L.model(runs, scope.complexity), cost: model },
      { item: nocode ? L.platform : L.hosting, cost: host },
    ],
  };
}

// 预算回答里的上限（元）："3万以内" → 30000，"10万到30万" → 300000，"5000块以内" → 5000，"还没想好" → null
export function parseBudget(text: string | undefined): number | null {
  if (!text) return null;
  const t = text.replace(/,/g, "").replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0));
  const zh: Record<string, number> = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  const re = /(\d+(?:\.\d+)?|[一两二三四五六七八九十])\s*(?:[-–~～到至]\s*(\d+(?:\.\d+)?|[一两二三四五六七八九十])\s*)?(万|w|k|千|块|元|yuan|rmb)?/gi;
  let best: number | null = null;
  for (const m of t.matchAll(re)) {
    const unit = (m[3] ?? "").toLowerCase();
    const num = (s: string) => zh[s] ?? Number(s);
    const n = num(m[2] ?? m[1]!);
    const prefixed = /[¥￥]\s*$/.test(t.slice(0, m.index));
    if (!unit && !prefixed) continue; // a bare number is not money ("2 people", "Q2")
    const mult = unit === "万" || unit === "w" ? 10_000 : unit === "k" || unit === "千" ? 1_000 : 1;
    const yuan = n * mult;
    if (yuan >= 500 && (best === null || yuan > best)) best = yuan;
  }
  return best;
}
