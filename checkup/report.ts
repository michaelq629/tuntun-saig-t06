import { randomBytes } from "node:crypto";
import { chat, parseJson, type Reply } from "./llm.ts";
import { QUESTIONS, type Answers, type Lang } from "./questions.ts";
import { dayRate, estimate, parseBudget, type Access, type Channel, type Complexity, type Docs, type Estimate, type Platform, type Scope } from "./rates.ts";

// report ids are unguessable: anyone with the link can read the report, so the link is the secret (128 bits)
export const newId = () => randomBytes(16).toString("base64url");
export const ID_RE = /^[A-Za-z0-9_-]{22}$/;

export type Agent = {
  name: string;
  oneLiner: string;
  pain: string;
  users: string;
  steps: string[];
  connects: string[];
  human: string;
  mvp: string;
  notNow: string;
  successCheck: string;
  risks: string[];
  runsBasis: string;
  scope: Scope;
  estimate: Estimate;
};

export type Report = {
  id: string;
  lang: Lang;
  company: string;
  createdAt: string;
  startedAt: string | null;
  answers: Answers;
  stage: 0 | 1 | 2 | 3;
  budget: number | null;
  summary: string;
  strengths: string[];
  gaps: string[];
  agents: Agent[];
  first30Days: string[];
  assumptions: string[];
  meta: { model: string; tokensIn: number; tokensOut: number; ms: number; attempts: string[]; dropped: string[] };
};

const SCHEMA = `{
  "company": "company name as given",
  "stage": 0,
  "summary": "where the company stands today",
  "strengths": ["..."],
  "gaps": ["..."],
  "agents": [
    {
      "name": "...",
      "oneLiner": "...",
      "pain": "...",
      "users": "...",
      "steps": ["..."],
      "connects": ["..."],
      "human": "...",
      "mvp": "...",
      "notNow": "...",
      "successCheck": "...",
      "risks": ["..."],
      "runsBasis": "...",
      "scope": {
        "platform": "custom",
        "complexity": "medium",
        "integrations": [{ "system": "...", "access": "export" }],
        "knowledgeDocs": "small",
        "channels": ["wecom"],
        "humanReview": true,
        "runsPerMonth": 120
      }
    }
  ],
  "first30Days": ["..."],
  "assumptions": ["..."]
}`;

const fields = (lang: Lang) => `Fields:
- stage: 0 = no AI use, 1 = individuals use chat tools on their own, 2 = a team pilot, 3 = AI runs inside a real workflow.
- summary: 2-3 sentences on where the company stands today.
- strengths, gaps: 2-3 items each, from their answers.
- agents: exactly 3, the one to build first comes first.
  - name: short. oneLiner: one sentence on what it does.
  - pain: the problem from their answers it removes, in their own words.
  - users: which staff use it.
  - steps: 3-5 steps: what comes in, what the agent does, what comes out.
  - connects: the existing systems or files it reads or writes, only ones they named.
  - human: where a person checks or approves before anything goes out.
  - mvp: what version 1 does in its first weeks, kept small. notNow: what version 1 leaves out on purpose.
  - successCheck: how to test it before rollout, e.g. run it on 50 past cases and count how many need no edits.
  - risks: 1-2 real risks, each with how to handle it.
  - runsBasis: how you got runsPerMonth from their answers.
  - scope.platform: custom (developers write code and run a small server) | nocode (configured by one person on a no-code agent platform such as Coze or Dify, reading uploaded files and publishing to a chat channel; no code, no live system connections).
  - scope.complexity: simple | medium | complex.
  - scope.integrations: each system it must connect to; access is api (has an API or webhook), export (Excel/CSV export) or none (only a screen or paper).
  - scope.knowledgeDocs: none | small (under 200 pages) | large.
  - scope.channels: any of web, wecom, dingtalk, feishu, wechat, email, phone.
  - scope.humanReview: true if a person approves output. scope.runsPerMonth: a number.
- first30Days: 3-5 concrete steps for the next 30 days.
- assumptions: anything you had to assume because the answers did not say.
Keep it tight: each list item and each sentence at most ${lang === "zh" ? "50 Chinese characters" : "30 words"}.`;

function system(lang: Lang): string {
  const language = lang === "zh" ? "Simplified Chinese (简体中文)" : "English";
  return `You are a senior AI solutions consultant for small and mid-sized companies in China. A company has answered a short check-up interview. Write their AI check-up report as JSON.

Rules:
- Write every text field in ${language}. Plain, specific sentences. No hype words.
- Use only what the answers say. Never invent numbers, systems, staff or customers they did not mention. If you must assume something, put it in "assumptions".
- Each of the 3 agents removes a specific problem named in the answers. Name the actual documents, messages, systems and staff roles involved.
- Each agent must be buildable by a 2-person team in 2 to 8 weeks with today's large language models and the company's existing software. No model training, no hardware, no robots, no replacing their ERP.
- Respect their data limits: if data must stay in-house, say how the agent keeps it in (masking, in-house hosting, read-only access).
- Respect their budget and in-house skills: with no tech staff, prefer simple agents that run on tools they already use.
- RED LINE: never promise or estimate revenue, sales, profit, ROI, payback, cost savings or percentage improvements. Do not forecast money or hours saved. Describe what the agent takes off people's plates and how to test it, not what it will earn.
- Do not write any prices, budgets or costs in text fields. Prices are computed separately from "scope" by this rate card, at ¥${dayRate()[0].toLocaleString("en")}–${dayRate()[1].toLocaleString("en")} per person-day:
  custom build: mapping 1-2 days, agent logic 3-5 (simple) / 5-8 (medium) / 8-12 (complex), each system 1-2 (export) / 2-3 (api) / 3-5 (none), knowledge base 1-2 (small) / 3-5 (large), each channel 1-6, human approval step 1-2, testing 2-3, pilot 2-3. So even a simple custom agent is about 10-17 person-days.
  nocode build: about 3-8 person-days in total.
- Fit the budget. If they gave one, size agent 1 so its cost fits inside it; with a budget under ¥30,000 or no tech staff, make agent 1 a nocode build. Agents 2 and 3 may cost more, as later steps.
- "scope" prices version 1 (the mvp) only, so it must match it exactly: list only the systems and channels version 1 really uses, nothing from notNow. "phone" means the agent itself answers or places phone calls; if staff make the calls, leave it out.
- "scope" must be realistic: list each system the agent must connect to with its access type (api = it has an API or webhook; export = they can export Excel/CSV; none = only a screen or paper). runsPerMonth = how many times a month the agent runs, worked out from their volume answer.

${fields(lang)}

Return only one JSON object, no comments, no markdown, in this shape:
${SCHEMA}`;
}

function interview(answers: Answers, lang: Lang): string {
  return QUESTIONS.map((q, i) => `Q${i + 1}. ${lang === "zh" ? q.zh : q.en}\nA: ${answers[q.id]?.trim() || "(skipped)"}`).join("\n\n");
}

// ---------- red line: no revenue or ROI promises ----------

const ALWAYS = [
  /\bROI\b/i,
  /return on investment/i,
  /pay(?:s|ing)? (?:for )?itself|payback|pay back|break[- ]?even/i,
  /投资回报|回报率|回本|收回成本|盈亏平衡|收益率|增收|创收|多赚|赚钱|赚更多/,
];
// a money word next to a gain word, in either order ("increase sales", "营收提升"); bookkeeping words alone are fine ("利润表")
const GAIN_EN = "increase|increases|boost|boosts|grow|grows|raise|raises|lift|lifts|double|doubles|higher|more|improve|improves";
const MONEY_EN = "revenue|sales|profits?|income|margins?|earnings|turnover|conversions?|conversion rate";
const MONEY_GAIN = new RegExp(
  `\\b(?:${GAIN_EN})\\s+(?:\\w+\\s+){0,3}(?:${MONEY_EN})\\b|\\b(?:${MONEY_EN})\\s+(?:\\w+\\s+){0,2}(?:${GAIN_EN}|growth|uplift|gains?|by\\s+\\d)\\b|` +
    `(?:提升|提高|增长|增加|带来|拉动|翻倍)[^，。,；;]{0,8}?(?:营收|收入|销售额|销量|利润|业绩|毛利|转化率|成交)|(?:营收|收入|销售额|销量|利润|业绩|毛利|转化率|成交)[^，。,；;]{0,6}?(?:提升|提高|增长|增加|翻倍|上涨)`,
  "i",
);
// a savings figure: hours, days, money or people saved
const SAVED =
  /\bsav(?:e|es|ed|ing)\s+(?:\w+\s+){0,3}(?:\d|[¥￥])|\bsavings?\b|cost (?:reduction|savings?)|\d+(?:\.\d+)?\s*(?:hours?|days?|minutes?|yuan|people)\s+(?:saved|freed|less)|(?:节省|节约|省下|省去|减少|降低|释放)[^，。,；;]{0,10}?(?:\d|[一二三四五六七八九十两半])+\s*(?:个)?(?:小时|天|分钟|元|万|%|％|成|人|倍)/i;
const PERCENT_GAIN = /(?:increase|boost|grow|improve|raise|reduce|cut|lower|shorten|speed)[^.。]{0,40}?\d+(?:\.\d+)?\s*(?:%|percent|x\b|times)|(?:提升|提高|增长|增加|减少|降低|缩短|加快)[^。，,]{0,20}?(?:\d+(?:\.\d+)?\s*(?:%|％|倍)|[一二三四五六七八九十]+成)/i;
// prices belong to the rate card; a price the model writes would contradict the computed one
const PRICE = /[¥￥]\s*\d|\d[\d,.]*\s*(?:元|万元|块钱|RMB|yuan)\b|\bRMB\s*\d/i;

export function breaksRedLine(sentence: string): boolean {
  return ALWAYS.some((r) => r.test(sentence)) || MONEY_GAIN.test(sentence) || SAVED.test(sentence) || PERCENT_GAIN.test(sentence) || PRICE.test(sentence);
}

export function scrub(text: string, dropped: string[]): string {
  const parts = text.split(/(?<=[。！？!?；;])|(?<=\.)\s+(?=[A-Z0-9"“(])/);
  const kept = parts.filter((s) => {
    if (!s.trim()) return false;
    if (breaksRedLine(s)) {
      dropped.push(s.trim());
      return false;
    }
    return true;
  });
  return kept.join(text.includes("。") ? "" : " ").trim();
}

const scrubList = (list: unknown, dropped: string[]): string[] =>
  (Array.isArray(list) ? list : []).map((s) => scrub(String(s ?? ""), dropped)).filter(Boolean);

// ---------- validation ----------

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);

function cleanScope(raw: Partial<Scope> | undefined): Scope {
  const platform = pick<Platform>(raw?.platform, ["custom", "nocode"], "custom");
  const integrations = (Array.isArray(raw?.integrations) ? raw.integrations : [])
    .filter((i) => i && typeof i.system === "string" && i.system.trim())
    .map((i) => ({ system: i.system.trim().slice(0, 40), access: pick<Access>(i.access, ["api", "export", "none"], "export") }));
  const channels = (Array.isArray(raw?.channels) ? raw.channels : []).map((c) =>
    pick<Channel>(c, ["web", "wecom", "dingtalk", "feishu", "wechat", "email", "phone"], "web"),
  );
  const runs = Number(raw?.runsPerMonth);
  return {
    platform,
    complexity: pick<Complexity>(raw?.complexity, ["simple", "medium", "complex"], "medium"),
    integrations,
    knowledgeDocs: pick<Docs>(raw?.knowledgeDocs, ["none", "small", "large"], "none"),
    channels: channels.length ? channels : ["web"],
    humanReview: raw?.humanReview !== false,
    runsPerMonth: Number.isFinite(runs) && runs > 0 ? Math.min(runs, 1_000_000) : 300,
  };
}

type Raw = {
  company?: string;
  stage?: number;
  summary?: string;
  strengths?: string[];
  gaps?: string[];
  agents?: (Partial<Omit<Agent, "scope" | "estimate">> & { scope?: Partial<Scope> })[];
  first30Days?: string[];
  assumptions?: string[];
};

export function buildReport(raw: Raw, answers: Answers, lang: Lang, reply: Reply, startedAt: string | null): Report {
  const dropped: string[] = [];
  const s = (v: unknown) => scrub(String(v ?? ""), dropped);
  const agents = (raw.agents ?? []).slice(0, 3).map((a): Agent => {
    const scope = cleanScope(a.scope);
    return {
      name: s(a.name),
      oneLiner: s(a.oneLiner),
      pain: s(a.pain),
      users: s(a.users),
      steps: scrubList(a.steps, dropped),
      connects: scrubList(a.connects, dropped),
      human: s(a.human),
      mvp: s(a.mvp),
      notNow: s(a.notNow),
      successCheck: s(a.successCheck),
      risks: scrubList(a.risks, dropped),
      runsBasis: s(a.runsBasis),
      scope,
      estimate: estimate(scope, lang),
    };
  });
  if (agents.length !== 3) throw new Error(`expected 3 agents, got ${agents.length}`);
  const stage = Math.max(0, Math.min(3, Math.round(Number(raw.stage) || 0))) as Report["stage"];
  return {
    id: newId(),
    lang,
    company: String(raw.company ?? answers.business ?? "").slice(0, 80),
    createdAt: new Date().toISOString(),
    startedAt,
    answers,
    stage,
    budget: parseBudget(answers.budget),
    summary: s(raw.summary),
    strengths: scrubList(raw.strengths, dropped),
    gaps: scrubList(raw.gaps, dropped),
    agents,
    first30Days: scrubList(raw.first30Days, dropped),
    assumptions: scrubList(raw.assumptions, dropped),
    meta: { model: reply.model, tokensIn: reply.tokensIn, tokensOut: reply.tokensOut, ms: reply.ms, attempts: reply.attempts, dropped },
  };
}

export const promptFor = (answers: Answers, lang: Lang) => [
  { role: "system" as const, content: system(lang) },
  { role: "user" as const, content: interview(answers, lang) },
];

const NO_REPLY: Reply = { text: "", model: "", tokensIn: 0, tokensOut: 0, ms: 0, finish: "", connectTries: 0, attempts: [] };

export async function checkUp(
  answers: Answers,
  lang: Lang,
  startedAt: string | null = null,
  opts: { models?: string[] } = {},
): Promise<Report> {
  const messages = promptFor(answers, lang);
  // a reply only counts if it parses into a full report; otherwise the next model tries
  const accept = (text: string) => void buildReport(parseJson<Raw>(text), answers, lang, NO_REPLY, startedAt);
  const reply = await chat(messages, { ...opts, accept });
  return buildReport(parseJson<Raw>(reply.text), answers, lang, reply, startedAt);
}

