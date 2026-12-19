// 报告里每个算出来的数字，鼠标悬停（手机上点一下）都能看到算式，代入的是真实数字。
// 算式由这里的代码用和 rates.ts 同一套常数、同一套公式生成，不用大模型写，也不手写。
// 每个算式都带 ends（低值、高值）：渲染时和报告里显示的数字逐一核对，对不上就不显示算式（不做兑现不了的承诺）。
// 算式的写法约定（测试会按这个约定重算）：算术只用 × ÷ + 和半角括号；“=”两边相等；“→”表示取整或向上取整；
// 说明文字放在全角括号里，不带数字；低值、高值各占一行。
import { WEEKS_PER_MONTH } from "./industry.ts";
import { POWER, RATE_BASIS, TOKENS, dayRate, touHours, type Estimate, type Load, type MonthlyLine, type Scope } from "./rates.ts";

export type Calc = { lines: string[]; ends: [number, number] };
type Range = readonly [number, number];

const fx = (x: number, d = 2) => x.toLocaleString("en", { maximumFractionDigits: d });
const round = (x: number, step: number) => Math.round(x / step) * step;
const TAG = ["低值", "高值"] as const;

// 人天单价 = 月薪 × 2 ÷ 21.75，取整到百元
export function dayRateCalc(): Calc {
  const r = RATE_BASIS;
  const rate = dayRate();
  const lines = ([0, 1] as const).map((i) => {
    const yearly = r.salaryYearly[i];
    const monthly = r.salaryMonthly[i];
    const raw = (monthly * r.overhead) / r.workdaysPerMonth;
    return `${TAG[i]}：年薪${fx(yearly)}元 ÷ 12个月 = ${fx(yearly / 12)}元 → 月薪${fx(monthly)}元 × ${r.overhead}倍 ÷ 每月${r.workdaysPerMonth}个计薪日 = ${fx(raw)}元 → 取整到百元 ${fx(rate[i])}元`;
  });
  return { lines, ends: [rate[0], rate[1]] };
}

// 开发费用 = 人天 × 人天单价，定制开发取整到千元，零代码取整到五百元；自己动手不付开发费，没有算式
export function buildCalc(e: Estimate, platform: Scope["platform"]): Calc | null {
  if (platform === "diy") return null;
  const step = platform === "custom" ? 1000 : 500;
  const ends: [number, number] = [0, 0];
  const lines = ([0, 1] as const).map((i) => {
    const raw = e.days[i] * e.dayRate[i];
    const v = round(raw, step);
    ends[i] = v;
    return `${TAG[i]}：${fx(e.days[i])}人天 × 每人天${fx(e.dayRate[i])}元 = ${fx(raw)}元${v !== raw ? ` → 取整到${step === 1000 ? "千元" : "五百元"} ${fx(v)}元` : ""}`;
  });
  return { lines, ends };
}

// 工期：定制开发 = 人天 ÷ 2人 ÷ 每周5天，向上取整，加1周试运行；零代码 = 人天 ÷ 1人 ÷ 每周5天，向上取整，至少1周
export function weeksCalc(e: Estimate, platform: Scope["platform"]): Calc {
  const custom = platform === "custom";
  const team = custom ? RATE_BASIS.teamSize : 1;
  const ends: [number, number] = [0, 0];
  const lines = ([0, 1] as const).map((i) => {
    const raw = e.days[i] / team / 5;
    const up = Math.max(1, Math.ceil(raw));
    const v = custom ? Math.ceil(raw) + 1 : up;
    ends[i] = v;
    const head = `${TAG[i]}：${fx(e.days[i])}人天 ÷ ${team}人 ÷ 每周5天 = ${fx(raw)}周`;
    if (custom)
      return Math.ceil(raw) !== raw
        ? `${head} → 向上取整 ${Math.ceil(raw)}周 + 1周试运行 = ${v}周`
        : `${TAG[i]}：${fx(e.days[i])}人天 ÷ ${team}人 ÷ 每周5天 + 1周试运行 = ${v}周`;
    return `${head}${up !== raw ? ` → ${raw < 1 ? "" : "向上取整 "}${up}周${raw < 1 ? "（不足一周按一周）" : ""}` : ""}`;
  });
  return { lines, ends };
}

const SHORT: Record<string, string> = { server: "云服务器", platform: "平台套餐", power: "电费" };
const shortName = (l: MonthlyLine) => (l.shared ? SHORT[l.shared]! : "调用费");

// 每月运行费用里能算的两项：大模型调用费、本地服务器电费。云服务器和平台套餐是官方价目表上的价格，不是算出来的，不配算式
export function monthlyLineCalc(l: MonthlyLine, scope: Scope, load: Load): Calc | null {
  if (!l.shared && !scope.onPrem) {
    const t = TOKENS[scope.complexity];
    const p = RATE_BASIS.modelPrice;
    const runs = Math.max(0, Math.round(scope.runsPerMonth));
    const cost = (runs * (t.in * p.in + t.out * p.out)) / 1_000_000;
    const lo = Math.max(1, Math.round(cost));
    const hi = Math.max(1, Math.round(cost * 2));
    const arrow = (raw: number, v: number) => (fx(raw) === fx(v) ? "" : ` → ${fx(v)}元${raw < 1 ? "（不足一元按一元）" : ""}`);
    return {
      lines: [
        `低值：每月${fx(runs)}次 × (输入${fx(t.in)}个token × ${p.in}元 + 输出${fx(t.out)}个token × ${p.out}元) ÷ 1,000,000（按每百万token计价）= ${fx(cost)}元${arrow(cost, lo)}`,
        `高值：${fx(cost)}元 × 2（给重试和业务量增长留余量）= ${fx(cost * 2)}元${arrow(cost * 2, hi)}`,
      ],
      ends: [lo, hi],
    };
  }
  if (l.shared === "power" && scope.onPrem) {
    const periods = touHours(load.start, load.end);
    const perDay = periods.reduce((s, x) => s + x.hours, 0);
    const touAvg = perDay ? periods.reduce((s, x) => s + x.hours * x.price, 0) / perDay : POWER.flatPrice;
    const price = load.touTariff ? touAvg : POWER.flatPrice;
    const ends: [number, number] = [0, 0];
    const lines = ([0, 1] as const).map((i) => {
      const raw = POWER.busyKw[i] * perDay * load.days * price;
      const v = Math.max(1, Math.round(raw));
      ends[i] = v;
      return `${TAG[i]}：${i ? "整机" : "显卡"}${POWER.busyKw[i]}千瓦 × 每天${fx(perDay)}小时 × 每月${load.days}天 × 电价${fx(price, 5)}元（${load.touTariff ? "分时平均价" : "非分时电价"}）= ${fx(raw)}元${fx(raw) === fx(v) ? "" : ` → ${fx(v)}元`}`;
    });
    return { lines, ends };
  }
  return null;
}

// 每月运行费用合计 = 各项相加
export function monthlyTotalCalc(e: Estimate): Calc | null {
  if (e.monthlyLines.length < 2) return null;
  const ends: [number, number] = [0, 0];
  const lines = ([0, 1] as const).map((i) => {
    ends[i] = e.monthlyLines.reduce((s, l) => s + l.cost[i], 0);
    return `${TAG[i]}：${e.monthlyLines.map((l) => `${shortName(l)}${fx(l.cost[i])}元`).join(" + ")} = ${fx(ends[i])}元`;
  });
  return { lines, ends };
}

// 3个开发费用相加
export function buildTotalCalc(builds: Range[]): Calc {
  const ends: [number, number] = [0, 0];
  const lines = ([0, 1] as const).map((i) => {
    ends[i] = builds.reduce((s, b) => s + b[i], 0);
    return `${TAG[i]}：${builds.map((b) => `${fx(b[i])}元`).join(" + ")} = ${fx(ends[i])}元`;
  });
  return { lines, ends };
}

// 3个一起上线的每月合计：调用费各算各的，共用的服务器、电费、平台套餐取3个里最高的一份（和 rates.ts 的 combinedMonthly 同一算法）
export function combinedCalc(all: Estimate[]): Calc {
  const ends: [number, number] = [0, 0];
  const lines = ([0, 1] as const).map((i) => {
    const own: number[] = [];
    const shared = new Map<string, number>();
    for (const e of all)
      for (const l of e.monthlyLines) {
        if (!l.shared) own.push(l.cost[i]);
        else shared.set(l.shared, Math.max(shared.get(l.shared) ?? 0, l.cost[i]));
      }
    ends[i] = own.reduce((s, x) => s + x, 0) + [...shared.values()].reduce((s, x) => s + x, 0);
    const terms = [
      ...(own.length ? [`调用费${own.map((x) => `${fx(x)}元`).join(" + ")}`] : []),
      ...[...shared.entries()].map(([k, v]) => `${SHORT[k]}${fx(v)}元（共用，取最高的一份）`),
    ];
    return `${TAG[i]}：${terms.join(" + ")} = ${fx(ends[i])}元`;
  });
  return { lines, ends };
}

// 每月运行天数 = 每周几天 × 4.33周，取整（rates 以外的作息，来自 industry.ts）
export function monthDaysCalc(daysPerWeek: number, days: number): Calc | null {
  const raw = daysPerWeek * WEEKS_PER_MONTH;
  if (Math.min(31, Math.round(raw)) !== days || raw > 31) return null;
  const line = `每周${fx(daysPerWeek)}天 × 每月约${WEEKS_PER_MONTH}周 = ${fx(raw)}天 → ${days}天`;
  return { lines: [line], ends: [days, days] };
}

// 每月运行次数 = 每天几次 × 每月几天（只有乘出来正好等于报告里的次数时才显示）
export function runsCalc(perDay: number, days: number, runs: number): Calc | null {
  const raw = perDay * days;
  if (Math.round(raw) !== runs) return null;
  return { lines: [`每天${fx(perDay)}次 × 每月${days}天 = ${fx(raw)}次${fx(raw) === fx(runs) ? "" : ` → ${fx(runs)}次`}`], ends: [runs, runs] };
}
