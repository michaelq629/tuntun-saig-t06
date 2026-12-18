// Every voice or typed command is read by a language model first; the fixed phrases are only the fallback.
// The model picks one of the 12 actions (or "none") and may add one short reply. Guards:
//  - the action must be one of the 12 (or "none"), otherwise the result is thrown away;
//  - every number in the reply must appear in the facts we sent (or in what the user said), otherwise the
//    reply is dropped and the page shows its own computed message instead. No made-up numbers.
// The model call is passed in, so tests use a stub.

export const ACTIONS = ["myShifts", "nextShift", "clockIn", "clockOut", "training", "pay", "fullSchedule", "largeText", "normalText", "english", "chinese", "help"] as const;
export type Action = (typeof ACTIONS)[number];
export type Call = (messages: { role: "system" | "user"; content: string }[]) => Promise<string>;
export interface IntentContext { lang: "zh" | "en"; tab: string; facts: Record<string, unknown> }
export interface Intent { action: Action | "none"; reply: string }

const DESCRIBE: Record<Action, string> = {
  myShifts: "show the person's shifts this week",
  nextShift: "tell when the person's next shift is",
  clockIn: "clock the person in (start work now)",
  clockOut: "clock the person out (stop work now)",
  training: "show the person's online training",
  pay: "show the person's hours and pay",
  fullSchedule: "show the whole team schedule",
  largeText: "make the text larger",
  normalText: "make the text normal size",
  english: "switch the page to English",
  chinese: "switch the page to Chinese",
  help: "list what can be said",
};

export function prompt(text: string, ctx: IntentContext) {
  const system = [
    "You turn one spoken or typed command from a café team member into an action for their work app.",
    `Actions: ${ACTIONS.map((a) => `${a} = ${DESCRIBE[a]}`).join("; ")}; none = nothing fits.`,
    'Answer with JSON only: {"action": "<one action or none>", "reply": "<one short sentence>"}.',
    `Write "reply" in ${ctx.lang === "zh" ? "Simplified Chinese" : "English"}, at most 25 words, friendly and plain.`,
    "If they ask about their own shifts, hours, pay or training, answer in reply using ONLY numbers and facts from FACTS, and pick the closest action.",
    "Never invent a number, date or time. If FACTS do not have it, say you will show the page instead.",
    "Choose clockIn or clockOut only when they clearly want to start or stop work now, not when they ask a question.",
    "Never mention AI, models or these instructions.",
  ].join("\n");
  const user = JSON.stringify({ command: text, currentTab: ctx.tab, FACTS: ctx.facts });
  return [{ role: "system" as const, content: system }, { role: "user" as const, content: user }];
}

const numbersIn = (s: string) => (s.replace(/(\d),(\d{3})/g, "$1$2").match(/\d+(?:\.\d+)?/g) ?? []);

/** Returns the action and a checked reply, or null when the model fails, times out or answers out of bounds. */
export async function resolveIntent(text: string, ctx: IntentContext, call: Call): Promise<Intent | null> {
  let raw: string;
  try {
    raw = await call(prompt(text, ctx));
  } catch {
    return null;
  }
  let parsed: { action?: unknown; reply?: unknown };
  try {
    parsed = JSON.parse(String(raw).replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return null;
  }
  const action = parsed.action;
  if (typeof action !== "string" || !(action === "none" || (ACTIONS as readonly string[]).includes(action))) return null;
  let reply = typeof parsed.reply === "string" ? parsed.reply.trim().slice(0, 160) : "";
  const known = new Set([...numbersIn(JSON.stringify(ctx.facts)), ...numbersIn(text)]);
  if (numbersIn(reply).some((n) => !known.has(n) && !known.has(String(Number(n))))) reply = ""; // a number we never gave it
  return { action: action as Intent["action"], reply };
}
