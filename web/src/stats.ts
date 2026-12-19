type Score = { passed: number; questions: number; at: string; kb: string; avgCostUsd: number; p50ms: number };
type Stats = {
  since: string | null;
  answers: number;
  people: number;
  byTier: Record<string, number>;
  byLang: Record<string, number>;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  zeroTokenShare: number;
  p50ms: number;
  thumbsUp: number;
  thumbsDown: number;
  reports: number;
  caps: Record<string, number>;
  kb: string;
  quality?: Record<string, Score>;
};
type Kb = { version: string; builtAt: string; facts: number; places: number; faq: number };

const T = {
  en: {
    back: "← Tuntun",
    title: "Tuntun, in numbers",
    lede: "Live numbers from the running receptionist. Nothing here is typed by hand: it is read from the answer log, the test runs and the knowledge base.",
    answers: "answers given",
    people: "visitors",
    visitorsRow: "Visitors",
    zero: "answered with zero AI tokens",
    cost: "average AI cost per answer",
    speed: "median answer time",
    pathTitle: "How each answer was made",
    pathNote: "Every question takes the cheapest path that can answer it well. Green paths cost nothing.",
    qualityTitle: "Test scores",
    qualityNote: "Each answer is graded by a separate judge model against the checked fact sheet. A missing verdict counts as a fail.",
    langTitle: "Languages",
    fbTitle: "Visitor feedback",
    kbTitle: "Knowledge base",
    capsTitle: "Fair-use limits",
    set: "Test set",
    correct: "Correct",
    costCol: "Cost / answer",
    when: "Run",
    up: "Helpful",
    down: "Not helpful",
    reports: "Notes from visitors",
    version: "Version",
    built: "Built",
    facts: "Facts with sources",
    places: "Places with coordinates",
    faq: "Checked answers",
    capPerson: "AI answers per visitor per day",
    capVoice: "Voice minutes per visitor per day",
    capSite: "AI answers per day, whole site",
    updated: "Updated",
    none: "No data yet",
    sets: { core: "Core: the 4 scored features", real: "Real visitor questions from travel forums (hard on purpose: other cities, visa edge cases, named hotels)", grok: "Adversarial tester batches" } as Record<string, string>,
    tiers: { clarify: "Asked to clarify", faq: "Checked answer", cache: "Answer cache", guard: "Blocked trick", planner: "Trip planner", capped: "Daily cap reached", fast: "Fast model", smart: "Reasoning model", down: "Fallback (model down)" } as Record<string, string>,
    langs: { en: "English", zh: "Chinese", ja: "Japanese", ko: "Korean", ru: "Russian", ar: "Arabic", other: "Other" } as Record<string, string>,
  },
  zh: {
    back: "← 豚豚",
    title: "豚豚的实时数据",
    lede: "这些数字直接来自正在运行的接待员：回答记录、测试结果和知识库，没有一个是手填的。",
    answers: "次回答",
    people: "位访客",
    visitorsRow: "访客人数",
    zero: "零 AI token 回答占比",
    cost: "每次回答平均 AI 成本",
    speed: "回答时间中位数",
    pathTitle: "每个回答是怎么来的",
    pathNote: "每个问题都走能答好的最省的路。绿色的路不花钱。",
    qualityTitle: "测试成绩",
    qualityNote: "每个回答由另一个评审模型对照核实过的事实表打分，没有评分算不及格。",
    langTitle: "语言",
    fbTitle: "访客反馈",
    kbTitle: "知识库",
    capsTitle: "公平使用上限",
    set: "测试集",
    correct: "答对",
    costCol: "每次成本",
    when: "时间",
    up: "有帮助",
    down: "没帮助",
    reports: "访客留言",
    version: "版本",
    built: "生成时间",
    facts: "带来源的事实",
    places: "带坐标的地点",
    faq: "核实过的固定回答",
    capPerson: "每位访客每天 AI 回答次数",
    capVoice: "每位访客每天语音分钟",
    capSite: "全站每天 AI 回答次数",
    updated: "更新于",
    none: "暂无数据",
    sets: { core: "核心：4 个评分功能", real: "旅游论坛上的真实访客问题（故意选难的：外地、签证特例、指定酒店）", grok: "对抗测试题" } as Record<string, string>,
    tiers: { clarify: "请对方说清楚", faq: "核实过的固定回答", cache: "回答缓存", guard: "拦截套话", planner: "行程规划器", capped: "达到每日上限", fast: "快速模型", smart: "推理模型", down: "模型故障兜底" } as Record<string, string>,
    langs: { en: "英语", zh: "中文", ja: "日语", ko: "韩语", ru: "俄语", ar: "阿拉伯语", other: "其他" } as Record<string, string>,
  },
};

const FREE = new Set(["clarify", "faq", "cache", "guard", "planner", "capped", "down"]);
// Chinese unless the visitor picked English (?lang=en or the saved toggle); the browser language is not used.
let lang: "en" | "zh" = (new URLSearchParams(location.search).get("lang") ?? localStorage.getItem("tt-lang")) === "en" ? "en" : "zh";
let data: { s: Stats; k: Kb } | null = null;

const $ = (s: string) => document.querySelector(s) as HTMLElement;
function el(tag: string, cls?: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;
const usd = (x: number) => (x === 0 ? "$0" : x < 0.001 ? `$${x.toFixed(5)}` : `$${x.toFixed(4)}`);
const when = (iso: string) => new Date(iso).toLocaleString(lang === "zh" ? "zh-CN" : "en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

function bars(target: HTMLElement, rows: [string, number, boolean][], total: number) {
  target.replaceChildren();
  if (!total) {
    target.append(el("p", "note", T[lang].none));
    return;
  }
  for (const [label, n, free] of rows.sort((a, b) => b[1] - a[1])) {
    const row = el("div", "row");
    const bar = el("div", "bar");
    const fill = el("i", free ? "free" : undefined);
    fill.style.width = `${Math.max(2, (n / total) * 100)}%`;
    bar.append(fill);
    row.append(el("span", undefined, label), bar, el("em", undefined, `${n} · ${pct(n / total)}`));
    target.append(row);
  }
}

function render() {
  const t = T[lang];
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  for (const e of document.querySelectorAll<HTMLElement>("[data-t]")) e.textContent = (t as unknown as Record<string, string>)[e.dataset.t ?? ""] ?? "";
  for (const b of document.querySelectorAll<HTMLElement>("[data-l]")) b.classList.toggle("on", b.dataset.l === lang);
  if (!data) return;
  const { s, k } = data;
  const kpis = $("#kpis");
  kpis.replaceChildren();
  for (const [v, label, hi] of [
    [String(s.answers), t.answers, false],
    [pct(s.zeroTokenShare), t.zero, true],
    [usd(s.answers ? s.costUsd / s.answers : 0), t.cost, false],
    [s.p50ms < 1000 ? `${s.p50ms} ms` : `${(s.p50ms / 1000).toFixed(1)} s`, t.speed, false],
  ] as const) {
    const box = el("div", `kpi${hi ? " hi" : ""}`);
    box.append(el("b", undefined, v), el("span", undefined, label));
    kpis.append(box);
  }
  bars($("#path"), Object.entries(s.byTier).map(([k2, n]) => [t.tiers[k2] ?? k2, n, FREE.has(k2)]), s.answers);
  bars($("#langs"), Object.entries(s.byLang).map(([k2, n]) => [t.langs[k2] ?? k2, n, false]), s.answers);

  const q = $("#quality");
  q.replaceChildren();
  const sets = Object.entries(s.quality ?? {});
  if (!sets.length) q.append(el("p", "note", t.none));
  else {
    const table = el("table");
    const head = el("tr");
    for (const h of [t.set, t.correct, t.costCol, t.when]) head.append(el("th", undefined, h));
    table.append(head);
    const groups = new Map<string, Score>();
    for (const [name, sc] of sets) {
      const key = name.startsWith("grok-batch") ? "grok" : name;
      const g = groups.get(key);
      groups.set(key, g ? { ...g, passed: g.passed + sc.passed, questions: g.questions + sc.questions, avgCostUsd: (g.avgCostUsd * g.questions + sc.avgCostUsd * sc.questions) / (g.questions + sc.questions), at: g.at > sc.at ? g.at : sc.at } : { ...sc });
    }
    for (const key of ["core", "real", "grok", ...[...groups.keys()].filter((x) => !["core", "real", "grok"].includes(x))]) {
      const sc = groups.get(key);
      if (!sc) continue;
      const tr = el("tr");
      tr.append(el("td", undefined, t.sets[key] ?? key), el("td", "n", `${sc.passed}/${sc.questions}`), el("td", "n", usd(sc.avgCostUsd)), el("td", "n", when(sc.at)));
      table.append(tr);
    }
    q.append(table);
  }

  const kv = (target: HTMLElement, pairs: [string, string][]) => {
    target.replaceChildren();
    const box = el("div", "kv");
    for (const [a, b] of pairs) box.append(el("span", undefined, a), el("span", undefined, b));
    target.append(box);
  };
  kv($("#fb"), [
    [t.up, String(s.thumbsUp)],
    [t.down, String(s.thumbsDown)],
    [t.reports, String(s.reports)],
    [t.visitorsRow, String(s.people)],
  ]);
  kv($("#kb"), [
    [t.version, k.version],
    [t.built, when(k.builtAt)],
    [t.facts, String(k.facts)],
    [t.places, String(k.places)],
    [t.faq, String(k.faq)],
  ]);
  kv($("#caps"), [
    [t.capPerson, String(s.caps.perPersonDay ?? "")],
    [t.capVoice, String(Math.round((s.caps.voiceSecondsPerPersonDay ?? 0) / 60))],
    [t.capSite, String(s.caps.siteDay ?? "")],
  ]);
  $("#updated").textContent = `${t.updated} ${when(new Date().toISOString())}`;
}

async function load() {
  const [s, k] = await Promise.all([fetch("/api/stats").then((r) => r.json() as Promise<Stats>), fetch("/api/kb").then((r) => r.json() as Promise<Kb>)]);
  data = { s, k };
  render();
}

for (const b of document.querySelectorAll<HTMLElement>("[data-l]"))
  b.onclick = () => {
    lang = b.dataset.l === "zh" ? "zh" : "en";
    localStorage.setItem("tt-lang", lang);
    render();
  };
render();
void load();
setInterval(() => void load(), 30_000);
