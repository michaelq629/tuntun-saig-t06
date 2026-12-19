// 价目表。报告里的每个价格都由这里的数字算出来，大模型不写价格。
// 规则10：每个数字都要写明是什么、怎么算的、来源是哪里。来源统一放在 SOURCES 里，报告“价格是怎么算出来的”一节逐条列出。
import type { LineInfo } from "./sop.ts";

export type Src = { label: string; url: string };

export const SOURCES = {
  // 国家统计局 2024 年信息传输、软件和信息技术服务业平均工资（表1非私营、表2私营）
  salary: { label: "国家统计局：2024年城镇单位就业人员年平均工资", url: "https://www.stats.gov.cn/sj/zxfb/202505/t20250516_1959826.html" },
  // 月计薪天数 21.75 = (365 - 104 个休息日) ÷ 12，人社部发〔2025〕2号（替代了劳社部发〔2008〕3号）
  workdays: { label: "人社部《关于职工全年月平均工作时间和工资折算问题的通知》（人社部发〔2025〕2号）", url: "https://www.gov.cn/zhengce/zhengceku/202501/content_6995777.htm" },
  pension: { label: "武汉市政府：养老保险单位缴费比例降至16%", url: "https://www.wuhan.gov.cn/zwgk/xxgk/zfwj/bgtwj/202004/t20200421_1039049.shtml" },
  medical: { label: "武汉市政府：单位按8.7%缴纳医保（含生育保险）", url: "https://www.wuhan.gov.cn/hdjl/rdhy/202412/t20241204_2493397.shtml" },
  housingFund: { label: "武汉住房公积金中心：单位缴存比例5%至12%", url: "https://gjj.wuhan.gov.cn/zwgk/zc/zcjd/202412/t20241219_2502854.html" },
  model: { label: "阿里云百炼模型价格（qwen-max）", url: "https://help.aliyun.com/zh/model-studio/model-pricing" },
  tokens: { label: "通义千问官方文档：1个token对应中文约1.5至1.8个汉字", url: "https://qwen.readthedocs.io/zh-cn/latest/getting_started/concepts.html" },
  server: { label: "阿里云云服务器ECS官方价格（ecs.u1-c1m2.large，2核4GiB）", url: "https://www.aliyun.com/price/ecs/ecs-pricing/zh" },
  platform: { label: "TRAE轻量版（原扣子）官方套餐价格", url: "https://docs-lite.trae.cn/coze_pro_premium_package" },
  dify: { label: "Dify开源许可证（允许企业内部商用，不得做多租户服务）", url: "https://github.com/langgenius/dify/blob/main/LICENSE" },
  electricity: { label: "国网湖北2026年6月代理购电价格表（工商业单一制不满1千伏）", url: "https://energydc.cn/policy/hubei/2026-06/2e647e12-5b05-11f1-8013-ce4eb8e14712" },
  tou: { label: "湖北省经信厅：工商业分时电价时段和倍率（鄂发改价管〔2024〕77号）", url: "https://jxt.hubei.gov.cn/bmdt/zngz/202404/t20240411_5156352.shtml" },
  gpu: { label: "NVIDIA RTX 4090规格：显卡功耗450瓦，整机电源需求850瓦", url: "https://www.nvidia.com/en-us/geforce/graphics-cards/40-series/rtx-4090/" },
} satisfies Record<string, Src>;

const SALARY_YEARLY = [123_193, 238_966] as const; // 私营单位（小型工作室，低值）、非私营单位（成熟公司，高值）

export const RATE_BASIS = {
  salaryYearly: SALARY_YEARLY,
  salaryMonthly: [Math.round(SALARY_YEARLY[0] / 12), Math.round(SALARY_YEARLY[1] / 12)] as const,
  // 工资 × 2：单位缴的社保和公积金约30.6%（养老16% + 医保含生育8.7% + 失业0.7% + 工伤0.2% + 公积金最低5%），
  // 其余约69%是办公场地、电脑软件、项目管理和利润（经验值）
  overhead: 2.0,
  social: { pension: 16, medical: 8.7, unemployment: 0.7, injury: 0.2, housingFund: 5 },
  workdaysPerMonth: 21.75,
  modelPrice: { in: 2.4, out: 9.6 }, // qwen-max，元/百万token
  charsPerToken: "1.5至1.8",
  // 阿里云 ecs.u1-c1m2.large（2核4GiB）：按年付折合85.92元/月（低值），按月付168.48元/月（高值）；不含系统盘和带宽
  serverMonthly: [86, 168] as const,
  // TRAE轻量版（原扣子）：免费版0元，团队版142元/月起；自己动手的个人进阶版49元/月
  platformMonthly: [0, 142] as const,
  diyPlatformMonthly: [0, 49] as const,
  teamSize: 2, // 一个定制智能体同时投入2名开发
};

export const socialShare = () => Math.round(Object.values(RATE_BASIS.social).reduce((a, b) => a + b, 0) * 10) / 10; // 30.6

export function dayRate(): [number, number] {
  const r = RATE_BASIS;
  const per = (s: number) => Math.round((s * r.overhead) / r.workdaysPerMonth / 100) * 100;
  return [per(r.salaryMonthly[0]), per(r.salaryMonthly[1])];
}

// 一次运行用多少token：输入 = 固定说明 + 这次要处理的内容 + 查到的资料；输出 = 一段回复或一张表
// 按1个token约1.5至1.8个汉字（通义千问文档），1,000 token 约1,500至1,800字
export const TOKENS = {
  simple: { in: 3_000, out: 500, parts: "输入约3,000 token（约4,500至5,400字）= 固定说明约1,000 + 一条消息或一张单据约1,000 + 查到的参考资料约1,000；输出约500 token（约750至900字，一段回复）" },
  medium: { in: 8_000, out: 1_000, parts: "输入约8,000 token（约1.2万至1.4万字）= 固定说明约1,500 + 几份单据或一段聊天记录约3,500 + 参考资料约3,000；输出约1,000 token（约1,500至1,800字，一张表或一份草稿）" },
  complex: { in: 20_000, out: 2_000, parts: "输入约20,000 token（约3万至3.6万字）= 固定说明约2,000 + 多份文件或几个系统的数据约12,000 + 参考资料约6,000；输出约2,000 token（约3,000至3,600字）" },
} as const;

// 本地部署的电费（规则9）：服务器功率 × 每月运行小时 × 湖北电价
export const POWER = {
  // 一台带1块RTX 4090的推理服务器：低值按显卡功耗450瓦，高值按NVIDIA要求的整机电源850瓦
  busyKw: [0.45, 0.85] as const,
  flatPrice: 0.71661, // 不满1千伏工商业非分时电价，元/千瓦时（2026年6月）
  // 执行分时电价的用户（用电容量100千伏安以上）：平常月份的时段和电价（2026年6月表）
  tou: [
    { from: 0, to: 6, price: 0.515041, label: "低谷" },
    { from: 6, to: 12, price: 0.71661, label: "平段" },
    { from: 12, to: 14, price: 0.515041, label: "低谷" },
    { from: 14, to: 16, price: 0.71661, label: "平段" },
    { from: 16, to: 18, price: 0.90655, label: "高峰" },
    { from: 18, to: 20, price: 1.026716, label: "尖峰" },
    { from: 20, to: 24, price: 0.90655, label: "高峰" },
  ],
};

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
  onPrem: boolean; // 数据不能出公司：模型或平台装在公司自己的服务器上
  reuse?: boolean; // 前面的智能体已经装好本地服务器，这里直接复用，不再算安装人天
};

type Range = [number, number];
export type Line = { item: string; days: Range; info: LineInfo };
// shared：几个智能体可以共用的（服务器、电费、平台套餐），一起上线时只付一次
export type MonthlyLine = { item: string; cost: Range; how: string; source?: Src; shared?: "server" | "power" | "platform" };
export type Estimate = {
  lines: Line[];
  days: Range;
  dayRate: Range;
  build: Range;
  weeks: Range;
  monthly: Range;
  monthlyLines: MonthlyLine[];
  workload?: { hours: number; cost: number; how: string };
};

const CORE: Record<Complexity, Range> = { simple: [3, 5], medium: [5, 8], complex: [8, 12] };
const ACCESS: Record<Access, Range> = { api: [2, 3], export: [1, 2], none: [3, 5] };
const DOCS: Record<Docs, Range> = { none: [0, 0], small: [1, 2], large: [3, 5] };
const CHANNEL: Record<Channel, Range> = { web: [1, 2], wecom: [2, 3], dingtalk: [2, 3], feishu: [2, 3], wechat: [2, 4], email: [1, 2], phone: [4, 6] };
const NC_CORE: Record<Complexity, Range> = { simple: [1, 2], medium: [2, 3], complex: [3, 5] };
const NC_DOCS: Record<Docs, Range> = { none: [0, 0], small: [0.5, 1], large: [1, 2] };

const CH: Record<Channel, string> = { web: "网页", wecom: "企业微信", dingtalk: "钉钉", feishu: "飞书", wechat: "微信公众号", email: "邮件", phone: "电话" };
const CX: Record<Complexity, string> = { simple: "简单", medium: "中等", complex: "复杂" };

function buildLines(scope: Scope): Line[] {
  const channels = [...new Set(scope.channels)].slice(0, 3);
  const systems = scope.integrations.slice(0, 4);
  if (scope.platform !== "custom") {
    const lines: Line[] = [
      { item: "梳理业务流程、收集样例", days: [0.5, 1], info: { kind: "discovery" } },
      ...(scope.onPrem && scope.reuse ? [{ item: "复用前面已装好的平台和本地模型", days: [0, 0] as Range, info: { kind: "reuse" as const } }] : []),
      ...(scope.onPrem && !scope.reuse
        ? [
            { item: "在贵方服务器上安装零代码平台（Dify社区版）", days: [1, 2] as Range, info: { kind: "selfHost" as const } },
            { item: "在同一台服务器上装开源大模型（用Ollama运行通义千问开源版）", days: [1, 2] as Range, info: { kind: "onPrem" as const } },
          ]
        : []),
      { item: `在零代码平台上配置提示词和流程（${CX[scope.complexity]}）`, days: NC_CORE[scope.complexity], info: { kind: "ncCore", complexity: scope.complexity } },
      ...systems.map((i): Line => ({ item: `把${i.system}的数据导入平台`, days: [0.5, 1], info: { kind: "ncFile", system: i.system, access: i.access } })),
      ...(scope.knowledgeDocs !== "none" ? [{ item: "上传并整理知识文档", days: NC_DOCS[scope.knowledgeDocs], info: { kind: "ncDocs" as const, docs: scope.knowledgeDocs } }] : []),
      ...channels.map((c): Line => ({ item: `发布到${CH[c]}`, days: [0.5, 1], info: { kind: "ncChannel", channel: c } })),
      { item: "用历史案例测试", days: [1, 2], info: { kind: "ncTests" } },
      { item: "员工培训和交接", days: [0.5, 1], info: { kind: "ncTraining" } },
    ];
    return lines;
  }
  return [
    { item: "梳理业务流程、收集样例", days: [1, 2], info: { kind: "discovery" } },
    { item: `智能体逻辑和提示词（${CX[scope.complexity]}）`, days: CORE[scope.complexity], info: { kind: "core", complexity: scope.complexity } },
    ...systems.map((i): Line => ({
      item: `对接${i.system}（${i.access === "api" ? "有接口" : i.access === "export" ? "导出Excel或CSV" : "没有接口"}）`,
      days: ACCESS[i.access],
      info: { kind: "integration", system: i.system, access: i.access },
    })),
    ...(scope.knowledgeDocs !== "none" ? [{ item: `搭建知识库（${scope.knowledgeDocs === "small" ? "200页以内" : "200页以上"}）`, days: DOCS[scope.knowledgeDocs], info: { kind: "docs" as const, docs: scope.knowledgeDocs } }] : []),
    ...channels.map((c): Line => ({ item: `接入${CH[c]}`, days: CHANNEL[c], info: { kind: "channel", channel: c } })),
    ...(scope.humanReview ? [{ item: "人工审核环节", days: [1, 2] as Range, info: { kind: "review" as const } }] : []),
    ...(scope.onPrem && scope.reuse ? [{ item: "复用前面已部署的本地大模型", days: [0, 0] as Range, info: { kind: "reuse" as const } }] : []),
    ...(scope.onPrem && !scope.reuse ? [{ item: "在贵方服务器上部署开源大模型", days: [5, 8] as Range, info: { kind: "onPrem" as const } }] : []),
    { item: "测试集和效果评估", days: [2, 3], info: { kind: "tests" } },
    { item: "试运行、员工培训和交接", days: [2, 3], info: { kind: "pilot" } },
  ];
}

const add = (a: Range, b: Range): Range => [a[0] + b[0], a[1] + b[1]];
const round = (n: number, step: number) => Math.round(n / step) * step;
const n = (x: number) => x.toLocaleString("en");

// 一天里 start 到 end 的运行时段落在各电价时段的小时数（end 小于 start 表示跨夜）
export function touHours(start: string, end: string): { label: string; hours: number; price: number }[] {
  const toH = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3, 5)) / 60;
  let a = toH(start);
  let b = toH(end);
  if (b <= a) b += 24;
  const out = POWER.tou.map((p) => ({ label: p.label, price: p.price, hours: 0 }));
  for (const [i, p] of POWER.tou.entries()) {
    for (const shift of [0, 24]) {
      const lo = Math.max(a, p.from + shift);
      const hi = Math.min(b, p.to + shift);
      if (hi > lo) out[i]!.hours += hi - lo;
    }
  }
  const merged = new Map<string, { label: string; hours: number; price: number }>();
  for (const x of out.filter((y) => y.hours > 0)) {
    const m = merged.get(x.label);
    if (m) m.hours += x.hours;
    else merged.set(x.label, { ...x });
  }
  return [...merged.values()];
}

export type Load = { perDay: number; days: number; start: string; end: string; touTariff?: boolean };

export function estimate(scope: Scope, load: Load): Estimate {
  const nocode = scope.platform !== "custom";
  const diy = scope.platform === "diy";
  const lines = buildLines(scope);
  const days = lines.reduce<Range>((sum, l) => add(sum, l.days), [0, 0]);
  const rate = dayRate();
  const step = nocode ? 500 : 1000;
  // 自己动手：贵方员工照步骤做，不付开发费，人天照样列出
  const build: Range = diy ? [0, 0] : [round(days[0] * rate[0], step), round(days[1] * rate[1], step)];
  // 定制开发：2人并行，人天 ÷ 2 ÷ 每周5天，再加1周给贵方员工在真实工作里试用；零代码：1人完成，人天 ÷ 5
  const weeks: Range = nocode
    ? [Math.max(1, Math.ceil(days[0] / 5)), Math.max(1, Math.ceil(days[1] / 5))]
    : [Math.ceil(days[0] / RATE_BASIS.teamSize / 5) + 1, Math.ceil(days[1] / RATE_BASIS.teamSize / 5) + 1];

  const monthlyLines: MonthlyLine[] = [];
  const runs = Math.max(0, Math.round(scope.runsPerMonth));
  if (scope.onPrem) {
    // 模型装在贵方自己的服务器上：不付调用费、不租服务器，付电费；服务器硬件另行采购
    const periods = touHours(load.start, load.end);
    const hoursPerDay = periods.reduce((s, x) => s + x.hours, 0);
    const hours = hoursPerDay * load.days;
    const touAvg = hoursPerDay ? periods.reduce((s, x) => s + x.hours * x.price, 0) / hoursPerDay : POWER.flatPrice;
    const price = load.touTariff ? touAvg : POWER.flatPrice;
    const lo = POWER.busyKw[0] * hours * price;
    const hi = POWER.busyKw[1] * hours * price;
    const span = load.start === load.end ? "全天24小时" : `运行时段${load.start}至${load.end}`;
    monthlyLines.push({
      shared: "power",
      item: "本地服务器电费（模型装在贵方服务器上，不付调用费）",
      cost: [Math.max(1, Math.round(lo)), Math.max(1, Math.round(hi))],
      how:
        `${span}，每天${n(Math.round(hoursPerDay * 10) / 10)}小时 × 每月${load.days}天 = ${n(Math.round(hours))}小时。` +
        (load.touTariff
          ? `该行业执行分时电价：${periods.map((x) => `${x.label}${n(Math.round(x.hours * 10) / 10)}小时×${x.price}元`).join("、")}，平均${touAvg.toFixed(3)}元/千瓦时。`
          : `该行业一般不执行分时电价，按非分时${POWER.flatPrice}元/千瓦时。`) +
        `低值只算显卡${POWER.busyKw[0] * 1000}瓦，高值按整机${POWER.busyKw[1] * 1000}瓦。` +
        `非运行时段关机或待机未计入。服务器和显卡要贵方另行采购，不含在报价里。`,
      source: SOURCES.electricity,
    });
  } else {
    const t = TOKENS[scope.complexity];
    const p = RATE_BASIS.modelPrice;
    const modelCost = (runs * (t.in * p.in + t.out * p.out)) / 1_000_000;
    monthlyLines.push({
      item: "大模型调用费（云端，电费已含在调用价里）",
      cost: [Math.max(1, Math.round(modelCost)), Math.max(1, Math.round(modelCost * 2))],
      how:
        `每月${n(runs)}次 ×（输入${n(t.in)} token × ${p.in}元/百万 + 输出${n(t.out)} token × ${p.out}元/百万）= ${n(Math.round(modelCost * 100) / 100)}元。` +
        `每次的token：${t.parts}。上限按2倍，给重试、较长的输入和业务量增长留余量，这个倍数是我们的估计。`,
      source: SOURCES.model,
    });
    if (nocode) {
      const plan = diy ? RATE_BASIS.diyPlatformMonthly : RATE_BASIS.platformMonthly;
      monthlyLines.push({
        shared: "platform",
        item: "零代码平台套餐",
        cost: [...plan],
        how: diy
          ? `TRAE轻量版（原扣子）免费版0元起步，不够用再升级个人进阶版${plan[1]}元/月。`
          : `TRAE轻量版（原扣子）免费版0元起步，几位员工一起用时升级团队版，${plan[1]}元/月起。`,
        source: SOURCES.platform,
      });
    } else {
      monthlyLines.push({
        shared: "server",
        item: "运行智能体的云服务器",
        cost: [...RATE_BASIS.serverMonthly],
        how: `阿里云ecs.u1-c1m2.large（2核4GiB）：按年付折合${RATE_BASIS.serverMonthly[0]}元/月（低值），按月付${RATE_BASIS.serverMonthly[1]}元/月（高值，官方价168.48元），不含系统盘和公网带宽。`,
        source: SOURCES.server,
      });
    }
  }
  const monthly = monthlyLines.reduce<Range>((s, l) => add(s, l.cost), [0, 0]);
  return { lines, days, dayRate: rate, build, weeks, monthly, monthlyLines };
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
    const v = num(m[2] ?? m[1]!);
    const prefixed = /[¥￥]\s*$/.test(t.slice(0, m.index));
    if (!unit && !prefixed) continue; // 光秃秃的数字不是钱（“2个人”“二季度”）
    const mult = unit === "万" || unit === "w" ? 10_000 : unit === "k" || unit === "千" ? 1_000 : 1;
    const yuan = v * mult;
    if (yuan >= 500 && (best === null || yuan > best)) best = yuan;
  }
  return best;
}

// 几个智能体一起上线时的每月合计：调用费各算各的，共用的服务器、电费、平台套餐取最高的一份
export function combinedMonthly(all: Estimate[]): { total: Range; sharedKinds: string[] } {
  let total: Range = [0, 0];
  const shared = new Map<string, Range>();
  for (const e of all)
    for (const l of e.monthlyLines) {
      if (!l.shared) total = add(total, l.cost);
      else {
        const prev = shared.get(l.shared) ?? [0, 0];
        shared.set(l.shared, [Math.max(prev[0], l.cost[0]), Math.max(prev[1], l.cost[1])]);
      }
    }
  for (const v of shared.values()) total = add(total, v);
  const names: Record<string, string> = { server: "云服务器", power: "本地服务器电费", platform: "零代码平台套餐" };
  return { total, sharedKinds: [...shared.keys()].map((k) => names[k]!) };
}
