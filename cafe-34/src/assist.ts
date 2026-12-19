import { parseCommand } from "../public/commands.js";

export const INTENTS = ["drop", "leave", "early", "more", "pay", "next", "week", "clockIn", "clockOut", "none"] as const;
export type AssistIntent = (typeof INTENTS)[number];
export type Part = "morning" | "noon" | "afternoon" | "evening";
export interface Understood { intent: AssistIntent; date?: string; part?: Part; minutes?: number; leaveAt?: string; count?: number; period?: "week" | "nextWeek" | "month" }
export interface AssistContext { today: string; myShifts: { date: string; start: string; end: string }[] }
export type ModelCall = (messages: { role: "system" | "user"; content: string }[]) => Promise<string>;

const WEEKDAYS_EN = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const WEEKDAYS_ZH = "一二三四五六日";
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const dowOf = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
const ZH_NUM: Record<string, number> = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 半: 0.5 };
const num = (s: string) => (/^\d+(\.\d+)?$/.test(s) ? Number(s) : ZH_NUM[s] ?? NaN);

function findDate(t: string, today: string): string | undefined {
  if (/今天|今日|today|tonight/.test(t)) return today;
  if (/大后天/.test(t)) return addDays(today, 3);
  if (/后天|day after tomorrow/.test(t)) return addDays(today, 2);
  if (/明天|明日|tomorrow/.test(t)) return addDays(today, 1);
  const md = t.match(/(\d{1,2})\s*(?:月|\/)\s*(\d{1,2})\s*(?:日|号)?/);
  if (md) return `${today.slice(0, 4)}-${md[1].padStart(2, "0")}-${md[2].padStart(2, "0")}`;
  const zh = t.match(/(下下|下|这|本)?(?:个)?(?:周|星期|礼拜)([一二三四五六日天])/);
  const en = t.match(/(next|this)?\s*(mon|tue|wed|thu|fri|sat|sun)[a-z]*/);
  if (!zh && !en) return undefined;
  const want = zh ? WEEKDAYS_ZH.indexOf(zh[2] === "天" ? "日" : zh[2]) : WEEKDAYS_EN.indexOf(en![2]);
  const prefix = zh ? zh[1] : en![1];
  const monday = addDays(today, -dowOf(today));
  if (prefix === "下下") return addDays(monday, 14 + want);
  if (prefix === "下" || prefix === "next") return addDays(monday, 7 + want);
  const thisWeek = addDays(monday, want);
  if (prefix === "这" || prefix === "本" || prefix === "this") return thisWeek;
  return thisWeek < today ? addDays(thisWeek, 7) : thisWeek;
}

function findPart(t: string): Part | undefined {
  if (/上午|早上|早班|清早|morning/.test(t)) return "morning";
  if (/下午|午后|afternoon/.test(t)) return "afternoon";
  if (/中午|午班|noon|lunch/.test(t)) return "noon";
  if (/晚上|傍晚|晚班|evening|night/.test(t)) return "evening";
  return undefined;
}

function findEarly(t: string): Pick<Understood, "minutes" | "leaveAt"> {
  const m = t.match(/(?:提前|早)\s*(\d+(?:\.\d+)?|[一两二三四半])\s*个?\s*(半)?\s*(小时|钟头|钟|分钟|分)/);
  if (m) {
    const n = num(m[1]) + (m[2] ? 0.5 : 0);
    return { minutes: Math.round(/分/.test(m[3]) ? n : n * 60) };
  }
  const en = t.match(/(\d+|an?|one|two|half an?)\s*(hour|hr|minute|min)/);
  if (en) {
    const n = /half/.test(en[1]) ? 0.5 : /^(an?|one)$/.test(en[1]) ? 1 : /two/.test(en[1]) ? 2 : Number(en[1]);
    return { minutes: Math.round(/min/.test(en[2]) ? n : n * 60) };
  }
  const at = t.match(/(\d{1,2}|[一两二三四五六七八九十]|十[一二])\s*(?:点|:|：)\s*(半|\d{2})?/);
  if (at) {
    let h = /^\d+$/.test(at[1]) ? Number(at[1]) : at[1].startsWith("十") ? 10 + (ZH_NUM[at[1][1]] ?? 0) : ZH_NUM[at[1]];
    if (h < 8) h += 12;
    const mm = at[2] === "半" ? 30 : at[2] ? Number(at[2]) : 0;
    return { leaveAt: `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}` };
  }
  return { minutes: 60 };
}

function findCount(t: string) {
  const m = t.match(/(\d+|[一两二三四五])\s*(?:个|次)?\s*(?:班|shift)/) ?? t.match(/(?:多排|多上|加|再排)\s*(\d+|[一两二三四五])/) ?? t.match(/(\d+|one|two|three)\s*(?:more|extra)/);
  if (!m) return 1;
  const n = { one: 1, two: 2, three: 3 }[m[1] as "one"] ?? num(m[1]);
  return Math.min(5, Math.max(1, Math.round(n || 1)));
}

export function understandByRules(text: string, today: string): Understood {
  const t = String(text).normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
  if (!t) return { intent: "none" };
  const date = findDate(t, today);
  const part = findPart(t);
  if (/工资|薪|挣|赚|收入|多少钱|\bpay\b|paid|earn|salary|wage/.test(t)) {
    return { intent: "pay", period: /月|month/.test(t) ? "month" : /下周|next week/.test(t) ? "nextWeek" : "week" };
  }
  if (/提前|早点走|早走|早退|早下班|早点下班|先走|先下班|(\d{1,2}|[一二三四五六七八九十])\s*点.{0,4}(走|下班|离开)|leave early|leave .*early|head out early|go home early/.test(t)) return { intent: "early", date: date ?? today, ...findEarly(t) };
  if (/请假|休假|请一天|整天|一整天|全天|day off|take .*off|whole day|sick/.test(t)) return { intent: "leave", date };
  if (/多排|多上|多给我|加班|加个班|加几个班|再排|再给我排|多干|多做|more shifts?|extra shifts?|more hours|pick up/.test(t)) {
    return { intent: "more", count: findCount(t), period: /下周|next week/.test(t) ? "nextWeek" : "week", date };
  }
  if (/换班|换个班|换一下班|换给|调班|调个班|有课|有事|来不了|去不了|不能来|没空|没时间|上不了|顶班|代班|替我|swap|cover|can'?t make|cannot make|trade/.test(t)) return { intent: "drop", date, part };
  if (/下一班|下个班|下次上班|几点上班|什么时候上班|哪天上班|next shift|when do i work|when'?s my next/.test(t)) return { intent: "next" };
  const cmd = parseCommand(t);
  if (cmd === "clockIn" || cmd === "clockOut" || cmd === "nextShift") return { intent: cmd === "nextShift" ? "next" : cmd };
  if (/班|排班|schedule|shifts/.test(t)) return { intent: "week", period: /下周|next week/.test(t) ? "nextWeek" : "week" };
  if (cmd === "pay") return { intent: "pay", period: "week" };
  return { intent: "none" };
}

export function modelPrompt(text: string, ctx: AssistContext) {
  const monday = addDays(ctx.today, -dowOf(ctx.today));
  const calendar = Array.from({ length: 14 }, (_, i) => `${addDays(monday, i)} ${i < 7 ? "this" : "next"} ${WEEKDAYS_EN[i % 7]}`);
  const system = [
    "You read one spoken or typed sentence from a café team member and turn it into JSON for their scheduling app.",
    `intent is one of: drop (I can't come to a shift and want someone else to take it, e.g. 来不了, 去不了, 有课, 有事, 换班), leave (I ask for a whole day off, e.g. 请假, 休假, day off), early (leave earlier than my shift ends), more (I want extra shifts), pay (ask about my pay or hours), next (ask about my next shift), week (ask about my shifts this or next week), clockIn, clockOut, none.`,
    'JSON keys: intent, date ("YYYY-MM-DD" or null), part ("morning" | "noon" | "afternoon" | "evening" | null), minutes (how many minutes earlier, or null), leaveAt ("HH:MM" 24h or null), count (number of extra shifts, or null), period ("week" | "nextWeek" | "month" | null).',
    `Today is ${ctx.today} (${WEEKDAYS_EN[dowOf(ctx.today)]}), tomorrow is ${addDays(ctx.today, 1)}, the day after tomorrow is ${addDays(ctx.today, 2)}. Calendar: ${calendar.join("; ")}.`,
    "A weekday without this/next means the next one on or after today. Use only dates from the calendar.",
    "Answer with the JSON object only.",
  ].join("\n");
  return [{ role: "system" as const, content: system }, { role: "user" as const, content: JSON.stringify({ sentence: text, myShifts: ctx.myShifts }) }];
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export function checkModelAnswer(raw: string, today: string): Understood | null {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(String(raw).replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return null;
  }
  if (!j || typeof j !== "object" || !(INTENTS as readonly string[]).includes(String(j.intent))) return null;
  const out: Understood = { intent: j.intent as AssistIntent };
  const lastDay = addDays(addDays(today, -dowOf(today)), 13);
  if (typeof j.date === "string" && YMD.test(j.date) && j.date >= today && j.date <= lastDay) out.date = j.date;
  if (["morning", "noon", "afternoon", "evening"].includes(String(j.part))) out.part = j.part as Part;
  if (typeof j.minutes === "number" && j.minutes > 0 && j.minutes <= 240) out.minutes = Math.round(j.minutes);
  if (typeof j.leaveAt === "string" && HHMM.test(j.leaveAt)) out.leaveAt = j.leaveAt;
  if (typeof j.count === "number" && j.count >= 1) out.count = Math.min(5, Math.round(j.count));
  if (["week", "nextWeek", "month"].includes(String(j.period))) out.period = j.period as Understood["period"];
  if (out.intent === "early" && !out.date) out.date = today;
  if (out.intent === "early" && !out.minutes && !out.leaveAt) out.minutes = 60;
  if (out.intent === "more" && !out.count) out.count = 1;
  return out;
}

const SAME_EFFECT = new Set(["drop", "leave"]);

function settle(model: Understood, rules: Understood): Understood {
  const out = { ...model };
  if (rules.date) out.date = rules.date;
  if (SAME_EFFECT.has(model.intent) && SAME_EFFECT.has(rules.intent)) out.intent = rules.intent;
  return out;
}

export async function understand(text: string, ctx: AssistContext, call: ModelCall | null): Promise<Understood & { by: "model" | "rules" }> {
  const rules = understandByRules(text, ctx.today);
  if (!call) return { ...rules, by: "rules" };
  try {
    const got = checkModelAnswer(await call(modelPrompt(text, ctx)), ctx.today);
    if (got && got.intent !== "none") return { ...settle(got, rules), by: "model" };
  } catch {
    return { ...rules, by: "rules" };
  }
  return { ...rules, by: "rules" };
}
