import { addDays } from "./assist.ts";

type Named = { id: string; name: { zh: string; en: string } };
export const ACTIONS = ["reassign", "decide", "autofill", "unavailable", "export"] as const;
export const PARTS = ["morning", "noon", "afternoon", "evening"] as const;
export const REQ_KINDS = ["drop", "leave", "early", "more"] as const;
export type Part = (typeof PARTS)[number];
export type Cmd =
  | { action: "reassign"; fromId: string; toId: string; date: string; part?: Part }
  | { action: "decide"; staffId: string; approve: boolean; kind?: (typeof REQ_KINDS)[number] }
  | { action: "autofill" }
  | { action: "unavailable"; staffId: string; date: string }
  | { action: "export" };

export const ACTION_EXAMPLES = ["把周三下午王乐宁的班给刘雨桐", "批准王乐宁的提前走", "自动补满下周的空班", "Give Wang Lening's Wednesday afternoon shift to Liu Yutong", "Approve Wang Lening's leave-early request", "Auto-fill next week's gaps"];

const DAY = "一二三四五六日";
const dow = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

export function dateIn(text: string, today: string): string | undefined {
  const md = text.match(/(\d{1,2})\s*[/月]\s*(\d{1,2})/);
  if (md) return `${today.slice(0, 4)}-${md[1].padStart(2, "0")}-${md[2].padStart(2, "0")}`;
  if (/后天/.test(text)) return addDays(today, 2);
  if (/明天/.test(text)) return addDays(today, 1);
  if (/今天/.test(text)) return today;
  const en = text.match(/(next\s+)?(mon|tue|wed|thu|fri|sat|sun)[a-z]*/i);
  const m = text.match(/(下)?(?:周|星期|礼拜)([一二三四五六日天])/) ?? (en ? [en[0], en[1] ? "下" : undefined, DAY[["mon", "tue", "wed", "thu", "fri", "sat", "sun"].indexOf(en[2].toLowerCase())]] : null);
  if (!m) return undefined;
  const target = m[2] === "天" ? 6 : DAY.indexOf(m[2]);
  const monday = addDays(today, -dow(today));
  const thisWeek = addDays(monday, target);
  return m[1] ? addDays(thisWeek, 7) : thisWeek >= today ? thisWeek : addDays(thisWeek, 7);
}

export function partIn(text: string): Part | undefined {
  if (/上午|早上|早班|morning/i.test(text)) return "morning";
  if (/下午|afternoon/i.test(text)) return "afternoon";
  if (/中午|\bnoon/i.test(text)) return "noon";
  if (/晚上|晚班|evening/i.test(text)) return "evening";
  return undefined;
}

export const inPart = (start: string, part?: Part) => !part || (part === "morning" ? start < "11:00" : part === "noon" ? start >= "11:00" && start < "14:00" : part === "afternoon" ? start >= "12:00" && start < "17:00" : start >= "17:00");

function namesIn(text: string, staff: Named[]) {
  const low = text.toLowerCase();
  return staff
    .map((s) => ({ s, at: Math.min(...[text.indexOf(s.name.zh), low.indexOf(s.name.en.toLowerCase())].map((i) => (i < 0 ? Infinity : i))) }))
    .filter((x) => x.at !== Infinity)
    .sort((a, b) => a.at - b.at)
    .map((x) => x.s);
}

export function commandByRules(text: string, staff: Named[], today: string): Cmd | null {
  const q = text.trim();
  const who = namesIn(q, staff);
  if (/自动.*(补|排|填)|补满|补齐|auto.?fill/i.test(q)) return { action: "autofill" };
  if (/导出|export|下载/i.test(q) && /工资|payroll|pay/i.test(q)) return { action: "export" };
  const decide = q.match(/批准|同意|通过|拒绝|驳回|不批|approve|reject|decline/i);
  if (decide && who.length === 1) {
    const kind = /提前/.test(q) || /early/i.test(q) ? "early" : /请假|leave/i.test(q) ? "leave" : /换班|swap|drop/i.test(q) ? "drop" : /多排|加班|more/i.test(q) ? "more" : undefined;
    return { action: "decide", staffId: who[0].id, approve: !/拒绝|驳回|不批|reject|decline/i.test(q), ...(kind ? { kind } : {}) };
  }
  const date = dateIn(q, today);
  if (who.length === 1 && date && /不能来|来不了|没空|不可用|不上班|unavailable|can'?t come/i.test(q)) return { action: "unavailable", staffId: who[0].id, date };
  if (who.length === 2 && date && /给|换成|改成|交给|顶|\bto\b/i.test(q)) return { action: "reassign", fromId: who[0].id, toId: who[1].id, date, ...(partIn(q) ? { part: partIn(q) } : {}) };
  return null;
}

export function checkCommand(raw: unknown, staff: Named[], dates: string[]): Cmd | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = (v: unknown) => (typeof v === "string" ? staff.find((s) => s.name.zh === v || s.id === v || s.name.en.toLowerCase() === v.toLowerCase())?.id : undefined);
  const date = typeof o.date === "string" && dates.includes(o.date) ? o.date : undefined;
  const part = PARTS.includes(o.part as Part) ? (o.part as Part) : undefined;
  if (o.action === "autofill") return { action: "autofill" };
  if (o.action === "export") return { action: "export" };
  if (o.action === "decide") {
    const staffId = id(o.who);
    if (!staffId || typeof o.approve !== "boolean") return null;
    const kind = REQ_KINDS.includes(o.kind as never) ? (o.kind as Cmd & { kind: never }) : undefined;
    return { action: "decide", staffId, approve: o.approve, ...(kind ? { kind } : {}) };
  }
  if (o.action === "unavailable") {
    const staffId = id(o.who);
    return staffId && date ? { action: "unavailable", staffId, date } : null;
  }
  if (o.action === "reassign") {
    const fromId = id(o.from);
    const toId = id(o.to);
    return fromId && toId && fromId !== toId && date ? { action: "reassign", fromId, toId, date, ...(part ? { part } : {}) } : null;
  }
  return null;
}

export function commandPrompt(text: string, staff: Named[], today: string, dates: string[], viewSystem: string) {
  return [
    { role: "system" as const, content: `A café manager types one sentence. Decide if it asks to SEE data or to DO something. Today is ${today} (dates you may use: ${dates.join(", ")}). Staff: ${staff.map((s) => s.name.zh).join("、")}.
To do something, return {"type":"action","action":"reassign|decide|autofill|unavailable|export", ...}:
- reassign: {"from":"<name>","to":"<name>","date":"YYYY-MM-DD","part":"morning|noon|afternoon|evening" (optional)}
- decide a request: {"who":"<name>","approve":true|false,"kind":"drop|leave|early|more" (optional; 提前走=early, 请假=leave, 换班=drop, 多排班=more)}
- autofill next week's gaps: {}
- unavailable (someone cannot come on a day, re-plan their shifts): {"who":"<name>","date":"YYYY-MM-DD"}
- export payroll: {}
To see data, return {"type":"view", ...view spec as described below}.
Otherwise return {"type":"none"}. JSON only.

View spec rules:
${viewSystem}` },
    { role: "user" as const, content: text.slice(0, 200) },
  ];
}
