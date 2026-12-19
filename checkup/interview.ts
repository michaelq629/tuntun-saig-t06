import { contextOf, hoursText, industryOf, MAX_FOLLOW_UPS, parseHours, parseTeam, parseVolume, PROFILES, WEEKS_PER_MONTH, type Context, type Fact, type Origin } from "./industry.ts";
import { QUESTIONS, type Answers } from "./questions.ts";
import { parseBudget } from "./rates.ts";

export type Verdict = { ok: true } | { ok: false; reason: string; ask: string; chips: string[] };

const cjkCount = (s: string) => (s.match(/[一-鿿]/g) ?? []).length;
const EVASIVE = /^(?:不知道|不清楚|不确定|随便|随意|无所谓|看情况|都行|都可以|都有|不好说|说不准|没想过|没算过|不方便说|保密|你猜|n\/?a|none|idk|no idea|not sure|\?+|？+)[。.!！]*$/i;
const VAGUE = /很多|不少|挺多|一堆|无数|数不清|看情况|不一定|说不准|不好说|不固定|随便|不知道|不清楚|没算过|没统计|差不多吧/;
const NONSENSE = /(.)\1{4,}|^[a-z]{1,12}$|^[\d\s]+$|哈哈|呵呵|嘿嘿|啦啦|测试测试/i;
const CHANNEL = /电话|微信|企业微信|官网|网站|门店|到店|上门|平台|淘宝|天猫|京东|美团|点评|抖音|快手|小红书|亚马逊|amazon|shopify|邮件|邮箱|展会|小程序|公众号|钉钉|飞书|介绍|转介绍|老客户|线下|拜访|app|招标|销售跑|地推|直播/i;
const TOOL = /excel|表格|erp|crm|oa|sap|wps|金蝶|用友|管家婆|企业微信|微信|钉钉|飞书|纸|手写|共享盘|网盘|云盘|系统|软件|邮件|邮箱|shopify|后台|app|小程序|收银|his|数据库|石墨|腾讯文档|本子/i;
const PEOPLE = /it|技术|开发|程序员|运维|网管|没有|没人|无人|我自己|老板|经理|主管|助理|行政|外包|财务|员工|兼职|专人|销售|运营/i;
const NOT_DECIDED = /还没想好|没想好|没定|不确定|看情况|随便|不知道|再说|没预算|看效果/;

const fail = (reason: string, ask: string, chips: string[]): Verdict => ({ ok: false, reason, ask, chips });
const evasive = (t: string) => EVASIVE.test(t) || NONSENSE.test(t);

function checkBusiness(t: string): Verdict {
  const industry = industryOf(t);
  const chips = PROFILES.slice(0, 8).map((p) => p.name.replace(/（.*）/, ""));
  if (evasive(t) || cjkCount(t) < 6) {
    return fail("太笼统", "麻烦说具体一点：公司叫什么、卖什么或做什么服务、主要给谁做？比如：楚光零件，给车厂做机加工零件。行业不同，作息和工作量差别很大。", chips);
  }
  if (!industry) return fail("看不出行业", "我还判断不出贵公司属于哪个行业。可以点一个相近的，或者直接说一下行业，报告里的作息和工作量要按行业来算。", chips);
  return { ok: true };
}

function checkTeam(t: string): Verdict {
  const team = parseTeam(t);
  const hours = parseHours(t);
  if (team === null) return fail("缺人数", "公司一共大概多少人？说个大概数就行，比如“35人左右”。人数决定工作量和价格是否合理。", ["10人以下", "10到50人", "50到200人", "200人以上"]);
  if (team < 1 || team > 100_000) return fail("人数不合理", `您写的是${team}人，这个数看起来不太对。能再核对一下公司大概多少人吗？`, ["10人以下", "10到50人", "50到200人", "200人以上"]);
  if (!hours.open && !hours.allDay && hours.daysPerWeek === undefined) {
    return fail("缺作息", "平时每周上几天班、每天几点到几点，有没有倒班？比如：周一到周五，9点到6点。智能体的运行时段和电费都按这个算。", ["周一到周五，9点到6点", "单休，8点到5点半", "两班倒，8点到20点", "24小时营业"]);
  }
  return { ok: true };
}

function checkCustomers(t: string): Verdict {
  if (evasive(t) || !CHANNEL.test(t)) {
    return fail("缺渠道", "客户一般通过什么联系您？比如打电话、加微信、到店、电商平台、邮件。智能体要接在客户真正用的渠道上。", ["打电话和加微信", "到店或上门", "电商平台的消息", "官网和邮件"]);
  }
  return { ok: true };
}

function checkTimesink(t: string): Verdict {
  if (evasive(t) || cjkCount(t) < 6 || (VAGUE.test(t) && cjkCount(t) < 12) || /^(?:各种|杂事|琐事|什么都|所有|一堆|太多|效率低|都很慢|都慢|都忙)/.test(t)) {
    return fail("太笼统", "能说一件具体的事吗？谁在做、做的是什么？比如：客服每天回答“我的货到哪了”，或者财务每月录发票、对账。", QUESTIONS.find((q) => q.id === "timesink")!.chips ?? []);
  }
  return { ok: true };
}

function checkVolume(t: string, answers: Answers): Verdict {
  const ctx = contextOf(answers);
  const v = parseVolume(t);
  const typical = ctx.profile.volume;
  const chips = [0.5, 1, 2].map((k) => `每天约${Math.max(1, Math.round(ctx.defaultPerDay * k))}次，每次约${typical.minutes}分钟`);
  if (!v.amount || !v.unit) {
    return fail(
      VAGUE.test(t) ? "数量太笼统" : "缺数量",
      `“很多”没法算运行量。估个数就行：每天、每周或每月大约多少次，每次多长时间？${ctx.profile.name}同等规模一般每天${ctx.defaultPerDay}件左右，可以参考。`,
      chips,
    );
  }
  if (v.minutes === undefined) return fail("缺用时", "每次大概要花多长时间？说个大概就行，比如5分钟、半小时。", ["每次2分钟左右", "每次10分钟左右", "每次半小时左右", "每次1到2小时"]);
  const perDay = v.unit === "day" ? v.amount : v.unit === "week" ? v.amount / ctx.daysPerWeek : v.amount / (ctx.daysPerWeek * WEEKS_PER_MONTH);
  const team = ctx.team ?? 30;
  const cap = typical.maxPerDay * Math.max(1, team / 30);
  if (perDay > cap) {
    return fail("数量不合理", `每天约${Math.round(perDay)}次，对${team}人左右的${ctx.profile.name}来说明显偏高。是全公司加起来的数吗？能再核对一下吗？`, chips);
  }
  const workHours = (perDay * v.minutes) / 60;
  const dayLength = ctx.allDay ? 24 : 10;
  if (workHours > team * dayLength) {
    return fail(
      "工时超过人手",
      `按每天${Math.round(perDay)}次、每次${v.minutes}分钟，一天要${Math.round(workHours)}个工时，比全公司${team}人一天的工时还多。能再核对一下次数和每次用时吗？`,
      chips,
    );
  }
  return { ok: true };
}

function checkTools(t: string): Verdict {
  if (evasive(t) || !TOOL.test(t)) {
    return fail("缺软件", "订单、客户和文件现在存在哪里？比如Excel、微信、金蝶，就算只有Excel加微信也有用，智能体要从这些地方读数据。", ["Excel和微信", "ERP（金蝶、用友）", "钉钉或飞书", "纸质单据为主"]);
  }
  return { ok: true };
}

function checkTried(t: string): Verdict {
  if (evasive(t) && !/^(?:没有|无|没)/.test(t)) return fail("太笼统", "公司里有人用过AI吗？比如员工自己用豆包、DeepSeek写东西，或者买过某个AI工具。没用过也可以直接说。", QUESTIONS.find((q) => q.id === "tried")!.chips ?? []);
  return { ok: true };
}

function checkLimits(t: string): Verdict {
  if (evasive(t) && !/^(?:没有|无|没)/.test(t)) {
    return fail("太笼统", "有没有不能给外部AI看的资料？比如客户手机号、病历、合同、财务报表、图纸。这决定要不要本地部署，价格差别很大。", QUESTIONS.find((q) => q.id === "limits")!.chips ?? []);
  }
  return { ok: true };
}

function checkBudget(t: string): Verdict {
  const budget = parseBudget(t);
  if (budget !== null && budget > 100_000_000) return fail("预算不合理", "这个预算数字看起来不太对。第一个AI项目大概准备投入多少？给个区间就行。", ["3万以内", "3万到10万", "10万到30万"]);
  if (budget === null) {
    return fail(
      NOT_DECIDED.test(t) ? "预算未定" : "缺金额",
      "给个大概区间就行，比如3万以内、3万到10万。没有区间的话，报告没法判断先做零代码还是定制开发。",
      ["3万以内", "3万到10万", "10万到30万", "30万以上"],
    );
  }
  return { ok: true };
}

function checkPeople(t: string): Verdict {
  if (evasive(t) || !PEOPLE.test(t)) return fail("缺人员", "上线以后谁来日常管？比如：有一个IT，或者没有技术人员、由运营主管兼管。", QUESTIONS.find((q) => q.id === "people")!.chips ?? []);
  return { ok: true };
}

export function checkAnswer(questionId: string, answer: string, answers: Answers = {}): Verdict {
  const t = answer.trim();
  if (!t) return fail("跳过", "", []);
  const all = { ...answers, [questionId]: t };
  switch (questionId) {
    case "business": return checkBusiness(t);
    case "team": return checkTeam(t);
    case "customers": return checkCustomers(t);
    case "timesink": return checkTimesink(t);
    case "volume": return checkVolume(t, all);
    case "tools": return checkTools(t);
    case "tried": return checkTried(t);
    case "limits": return checkLimits(t);
    case "budget": return checkBudget(t);
    case "people": return checkPeople(t);
    default: return { ok: true };
  }
}

export const GIVE_UP = "好的，这一项先记为“未知”，报告里按行业常见情况估计，并标明是假设。";

export function nextStep(questionId: string, answer: string, answers: Answers, followUps: number): Verdict & { giveUp?: boolean } {
  const v = checkAnswer(questionId, answer, answers);
  if (v.ok) return v;
  if (followUps >= MAX_FOLLOW_UPS) return { ...v, ask: GIVE_UP, chips: [], giveUp: true };
  return v;
}

export type Quality = { percent: number; known: number; total: number; defaulted: string[]; facts: Fact[] };

export function qualityOf(answers: Answers, ctx: Context = contextOf(answers)): Quality {
  const ok = (id: string) => checkAnswer(id, answers[id] ?? "", answers).ok;
  const p = ctx.profile;
  const v = ctx.volume;
  const lab = ctx.labour;
  const items: { label: string; known: boolean }[] = [
    { label: "行业", known: ctx.industryFromAnswers },
    { label: "公司人数", known: ctx.team !== null },
    { label: "每天营业时间", known: ctx.hoursFromAnswers },
    { label: "每周工作天数", known: ctx.daysFromAnswers || (ctx.allDay && ctx.hoursFromAnswers) },
    { label: "客户联系渠道", known: ok("customers") },
    { label: "费时的重复工作", known: ok("timesink") },
    { label: "这件事的次数", known: Boolean(v.amount && v.unit) },
    { label: "每次用时", known: v.minutes !== undefined },
    { label: "现有软件", known: ok("tools") },
    { label: "用过的AI工具", known: ok("tried") },
    { label: "数据限制", known: ok("limits") },
    { label: "预算", known: ok("budget") },
    { label: "日常维护人员", known: ok("people") },
  ];
  const known = items.filter((i) => i.known).length;
  const o = (b: boolean): Origin => (b ? "answer" : "default");
  const facts: Fact[] = [
    { key: "industry", label: "行业", value: p.name, origin: o(ctx.industryFromAnswers), basis: ctx.industryFromAnswers ? "按您对业务的描述归类" : "回答里看不出行业，按一般办公室估计" },
    { key: "team", label: "公司人数", value: ctx.team ? `约${ctx.team}人` : "未知", origin: o(ctx.team !== null), basis: ctx.team ? "来自第2题" : "回答里没说人数，默认工作量按30人规模" },
    { key: "days", label: "每周工作天数", value: `${ctx.daysPerWeek}天`, origin: o(ctx.daysFromAnswers), basis: ctx.daysFromAnswers ? "来自第2题" : p.basis },
    { key: "daysPerMonth", label: "每月工作天数", value: `${ctx.daysPerMonth}天`, origin: o(ctx.daysFromAnswers), basis: `每周${ctx.daysPerWeek}天 × 每月${WEEKS_PER_MONTH}周（52周 ÷ 12个月），四舍五入` },
    { key: "hours", label: "每天运行时段", value: hoursText(ctx), origin: o(ctx.hoursFromAnswers), basis: ctx.hoursFromAnswers ? "来自第2题" : p.basis },
    { key: "shifts", label: "班次", value: p.shifts, origin: "default", basis: "行业常见排班（属于假设）" },
    { key: "peak", label: "每天忙时", value: p.peak, origin: "default", basis: "行业常见情况（属于假设），可在签约前调整" },
    { key: "season", label: "旺季", value: p.season, origin: "default", basis: "行业常见情况（属于假设），旺季的量按平时估算，旺季前要复核" },
    { key: "volume", label: "行业默认业务量", value: `每天约${ctx.defaultPerDay}件${p.volume.what}，每件约${p.volume.minutes}分钟`, origin: "default", basis: `${ctx.defaultPerDayHow}（典型做法，属于假设）。只在回答里没有数量时使用` },
    { key: "labour", label: "人工成本", value: `每小时约${lab.perHour}元`, origin: "public", basis: `${lab.how}。${ctx.cityFromAnswers ? `城市按回答里的${ctx.city}` : "回答里没说城市，按武汉"}，省会的实际工资可能更高` },
    { key: "power", label: "电价", value: p.touTariff ? "分时电价（低谷0.515至尖峰1.027元/千瓦时）" : "非分时0.71661元/千瓦时", origin: "public", basis: p.touTariff ? "国网湖北2026年6月代理购电价格；该行业用电容量一般在100千伏安以上，执行分时电价（属于假设）" : "国网湖北2026年6月代理购电价格，工商业不满1千伏；小商户用电容量一般不到100千伏安，不执行分时电价（属于假设）" },
    { key: "allDay", label: "是否24小时运行", value: ctx.allDay ? "是" : "否", origin: o(ctx.hoursFromAnswers), basis: ctx.allDay ? "24小时运行时，本地服务器按每天24小时算电费" : "非营业时间服务器关机或待机，不计电费" },
  ];
  return { percent: Math.round((known / items.length) * 100), known, total: items.length, defaulted: items.filter((i) => !i.known).map((i) => i.label), facts };
}
