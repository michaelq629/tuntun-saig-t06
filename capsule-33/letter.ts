import { chat, claudeCli, parseJson, DRAFTER, FAST, MAIN, type Msg } from "./llm.ts";

// The interview (4 questions, ~3 minutes) and the letter drafter.
// The letter has to say what the person means, in their own words: we ask the model to embed their exact phrases,
// then measure it ourselves (highlight()) and retry or fall back to a template built only from their answers.

export type Lang = "zh" | "en";
export type Turn = { role: "user" | "assistant"; content: string; nudge?: boolean };

export const QUESTIONS = 4;
export const YEARS = 10;

export function detectLang(text: string, fallback: Lang): Lang {
  const cjk = (text.match(/[一-鿿]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (cjk === 0 && latin === 0) return fallback;
  return cjk * 3 >= latin ? "zh" : "en";
}

export function openingQuestion(lang: Lang, name: string): string {
  const n = name.trim();
  return lang === "zh"
    ? `${n ? n + "，" : ""}你好！我们用 4 个小问题，3 分钟写好给十年后自己的信。\n先说说此刻的你：今天在哪儿、在忙什么？一个小细节就够。`
    : `Hi${n ? " " + n : ""}! Four quick questions, three minutes, one letter to yourself in ${new Date().getFullYear() + YEARS}.\nFirst, right now: where are you today and what are you busy with? One small detail is enough.`;
}

// Used when the model is unreachable: the interview still works, just without the echo of the last answer.
const SCRIPTED: Record<Lang, string[]> = {
  zh: [
    "",
    "现在最让你在意、或者放不下的一件事是什么？可以是一个目标、一个烦恼，或一个人。",
    "你想问十年后的自己一个什么问题？或者，希望那时的你还保留着什么？",
    "最后一个：有没有一句话，十年后打开这封信时，你最想看到？",
  ],
  en: [
    "",
    "What matters most to you right now, or what can't you let go of? A goal, a worry, or a person.",
    "What would you like to ask your future self? Or what do you hope they still have?",
    "Last one: is there one sentence you most want to read when you open this in ten years?",
  ],
};

function echoPrompt(lang: Lang): string {
  if (lang === "zh")
    return `你是「Mark印 时光胶囊」现场的引导员，正在帮一个人给十年后的自己写信。对方刚回答了一个问题。
用一句不超过 18 个字的话，像朋友一样接住TA话里的一个具体细节：可以用TA的一两个原词，但不要整句照抄TA的话。
不要提问，不要评价，不要安慰或说教，不要鸡汤，不要添加TA没说过的信息。对方用英文就用英文（不超过 12 个词）。只输出这一句话。
例：TA说“今天在公司加班，窗外下着小雨，外卖还没到。” → 加班的晚上，窗外下着小雨，外卖还在路上。
例：TA说“想问你还在跑步吗？” → 还在跑步吗，这个问题我替你记下了。`;
  return `You are the guide at the "Mark印 Time Capsule" booth, helping someone write to themselves in ten years. They just answered a question.
Reply with ONE short sentence (max 12 words) that picks up one concrete detail from their answer like a friend would: reuse a word or two of theirs, but don't repeat their sentence back.
No question, no judging, no advice, no platitudes, add nothing they did not say. If they write in Chinese, reply in Chinese (max 18 characters). Output only that sentence.
Example: they say "Working late at the office, it's drizzling and my takeout hasn't come." → A late night at the office, drizzle outside, takeout still on its way.`;
}

/** The fixed question n (1–3) in the given language, used when the model is unavailable and in tests. */
export function scriptedQuestion(lang: Lang, n: number): string {
  return SCRIPTED[lang][Math.max(1, Math.min(3, n))];
}

export function balanceQuotes(s: string): string {
  for (const [o, c] of [["“", "”"], ["「", "」"]]) if (s.split(o).length !== s.split(c).length) s = s.split(o).join("").split(c).join("");
  if ((s.split('"').length - 1) % 2) s = s.split('"').join("");
  return s;
}

// ---------- thin answers ----------
const GENERIC = {
  zh: ["还好", "还行", "不知道", "没什么", "没啥", "一般", "都行", "随便", "挺好", "不清楚", "没有", "工作", "学习", "开心", "快乐", "上班", "家人", "健康", "赚钱", "好好的", "嗯", "哈哈"],
  en: ["fine", "ok", "okay", "good", "great", "happy", "work", "working", "idk", "i don't know", "dunno", "nothing", "not sure", "school", "family", "money", "health", "yes", "no", "nah", "busy"],
};
const CONCRETE = {
  zh: /\d|[一二两三四五六七八九十百千几]+[个年月天次岁点号块元斤公里]|妈|爸|爷|奶|外婆|外公|哥|姐|弟|妹|朋友|同学|同事|老师|孩子|女儿|儿子|老婆|老公|对象|男朋友|女朋友|猫|狗|在[\u4e00-\u9fff]|和[\u4e00-\u9fff]|跟[\u4e00-\u9fff]|今天|昨天|明天|早上|晚上|中午|凌晨|那天|周末|楼|家里|公司|学校|城|市|省|路|店|车|咖啡|面|饭|书|代码|手机|电脑/,
  en: /\d|\b(mom|mum|dad|mother|father|sister|brother|wife|husband|son|daughter|kid|friend|grandma|grandpa|boss|teacher|dog|cat|today|yesterday|tonight|morning|evening|night|weekend|coffee|desk|office|home|city|street|car|train|book|phone|laptop|code)s?\b|\b(in|at|from|with) (the |my |a )?[a-z]+|[a-z] [A-Z][a-z]+/,
};
/** A thin answer: very short, generic, or with nothing concrete (person, place, object, number, moment).
 *  Question 4 asks for one sentence, so only "very short or generic" counts there. */
export function isThin(text: string, lang: Lang, question = 1): boolean {
  const t = text.trim();
  const bare = t.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, " ").trim();
  const cjk = (t.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const words = bare ? bare.split(" ").length : 0;
  const L: Lang = cjk >= words ? "zh" : "en";
  if (GENERIC.zh.concat(GENERIC.en).includes(bare.replace(/ /g, L === "zh" ? "" : " "))) return true;
  const short = L === "zh" ? cjk < (question >= QUESTIONS ? 4 : 10) : words < (question >= QUESTIONS ? 3 : 6);
  if (short) return true;
  if (question >= QUESTIONS) return false;
  const long = L === "zh" ? cjk >= 25 : words >= 14;
  return !long && !CONCRETE[L].test(t);
}

export const MAX_NUDGES = 2; // per session; at most 1 per question, so the 3-minute limit holds

/** What the interviewer does next. Pure: the same rules for the live server and the offline tests. */
export function plan(history: Turn[], skip: boolean, lang: Lang): { kind: "open" | "nudge" | "next" | "done"; q: number; answered: number } {
  const asked = history.filter((t) => t.role === "assistant" && !t.nudge).length; // the question in play (1..4)
  if (asked === 0) return { kind: "open", q: 1, answered: 0 };
  const q = Math.min(asked, QUESTIONS);
  const nudges = history.filter((t) => t.role === "assistant" && t.nudge).length;
  const last = history[history.length - 1];
  const lastAssistant = [...history].reverse().find((t) => t.role === "assistant");
  const moveOn = () => (q >= QUESTIONS ? { kind: "done" as const, q, answered: QUESTIONS } : { kind: "next" as const, q: q + 1, answered: q });
  if (skip || !last || last.role !== "user" || lastAssistant?.nudge) return moveOn(); // skipped, or answered the nudge: never nag twice
  if (nudges < MAX_NUDGES && isThin(last.content, lang, q)) return { kind: "nudge", q, answered: q - 1 };
  return moveOn();
}

const NUDGE: Record<Lang, { any: string; last: string }> = {
  zh: { any: "能说一个具体的画面吗？比如那天在哪、和谁、手边有什么？", last: "这句话能再具体一点吗？比如想提醒自己哪件事、哪个人？" },
  en: { any: "Can you give me one concrete moment? Where were you, who was there?", last: "Could that sentence be a little more specific? Which thing or person do you want to remember?" },
};

function nudgePrompt(lang: Lang): string {
  return lang === "zh"
    ? "你是时光胶囊现场的引导员。对方的回答比较笼统。用一句温暖、简短（不超过 30 个字）的话，请TA补充一个具体画面：在哪、和谁、什么东西、哪个时刻。可以带一个很小的例子。只问一个问题，不评价，不说教。只输出这句话。"
    : "You are the guide at a time-capsule booth. Their answer was vague. In one warm, short sentence (max 22 words), ask for one concrete detail: where, who, what object, which moment. You may give a tiny example. One question only, no judging. Output only that sentence.";
}

export type TurnResult = { reply: string; done: boolean; source: string; nudge: boolean; answered: number };

/** Next interviewer line: a nudge for a thin answer, or a short echo of one detail (model) + the next scripted question.
 *  The questions are fixed so the 4-step, 3-minute plan never drifts; only the echo / nudge wording is generated. */
export async function nextTurn(history: Turn[], lang: Lang, name: string, skip = false, offline = false): Promise<TurnResult> {
  const pl = plan(history, skip, lang);
  if (pl.kind === "open") return { reply: openingQuestion(lang, name), done: false, source: "fixed", nudge: false, answered: 0 };
  if (pl.kind === "done")
    return { reply: lang === "zh" ? "好，收到。我这就用你自己的话起草这封信……" : "Got it. Drafting your letter in your own words…", done: true, source: "fixed", nudge: false, answered: QUESTIONS };
  const last = [...history].reverse().find((t) => t.role === "user")?.content ?? "";
  if (pl.kind === "nudge") {
    const fixed = pl.q >= QUESTIONS ? NUDGE[lang].last : NUDGE[lang].any;
    if (offline) return { reply: fixed, done: false, source: "fixed", nudge: true, answered: pl.answered };
    try {
      const r = await chat([{ role: "system", content: nudgePrompt(lang) }, { role: "user", content: last.slice(0, 600) }], { models: [FAST, MAIN], maxTokens: 80, timeoutMs: 8_000 });
      const line = balanceQuotes(r.text.trim().split("\n")[0].trim());
      const ok = line && line.length <= 90 && /[?？]$/.test(line);
      return { reply: ok ? line : fixed, done: false, source: ok ? r.model : "fixed", nudge: true, answered: pl.answered };
    } catch {
      return { reply: fixed, done: false, source: "fixed", nudge: true, answered: pl.answered };
    }
  }
  const question = SCRIPTED[lang][pl.q - 1];
  if (offline || skip) return { reply: question, done: false, source: offline ? "offline" : "scripted", nudge: false, answered: pl.answered };
  try {
    const r = await chat(
      [
        { role: "system", content: echoPrompt(lang) },
        { role: "user", content: last.slice(0, 600) },
      ],
      { models: [FAST, MAIN], maxTokens: 60, timeoutMs: 8_000 },
    );
    let echo = balanceQuotes(r.text.trim().split("\n")[0].replace(/^["“「]|["”」]$/g, "").trim());
    if (/[?？]$/.test(echo) || echo.length > 60) echo = ""; // the echo must not be a second question or an essay
    return { reply: echo ? `${echo}\n${question}` : question, done: false, source: echo ? r.model : "scripted", nudge: false, answered: pl.answered };
  } catch {
    return { reply: question, done: false, source: "scripted", nudge: false, answered: pl.answered };
  }
}

// ---------- the letter ----------

const BANNED = [
  "被这个世界温柔以待", "温柔以待", "不忘初心", "勿忘初心", "初心不改", "岁月静好", "最好的自己", "未来可期", "星辰大海", "时光荏苒", "光阴似箭",
  "愿你出走半生", "归来仍是少年", "加油哦", "前程似锦", "一切都会好起来", "人生没有白走的路", "做自己的光",
  "不负韶华", "感恩遇见", "诗和远方", "愿你历经千帆", "历经千帆", "所有的美好", "勇敢追梦", "追逐梦想", "永远年轻", "永远热泪盈眶", "保持热爱", "奔赴山海", "山海可平", "未来的你一定", "相信自己", "你值得", "做更好的自己", "人间值得", "万事胜意", "平安喜乐",
  "best version of yourself", "follow your dreams", "the best is yet to come", "everything happens for a reason", "stay true to yourself", "reach for the stars",
  "the journey", "chase your dreams", "you've got this", "never give up", "believe in yourself", "stay strong", "the sky's the limit", "cherish every moment",
  "life is a journey", "make every day count", "be kind to yourself", "you deserve", "all the best", "keep shining", "dream big",
];

/** Greeting-card phrases in the letter, unless the person used the phrase themselves. */
export function bannedIn(text: string, userText = ""): string[] {
  const low = text.toLowerCase();
  const said = userText.toLowerCase();
  return BANNED.filter((b) => low.includes(b.toLowerCase()) && !said.includes(b.toLowerCase()));
}

// ---------- invented details ----------
const PEOPLE: string[][] = [
  ["妈", "妈妈", "母亲", "老妈", "mom", "mum", "mother"], ["爸", "爸爸", "父亲", "老爸", "dad", "father"], ["奶奶", "grandma", "grandmother"], ["爷爷", "grandpa", "grandfather"],
  ["外婆", "姥姥"], ["外公", "姥爷"], ["哥", "哥哥", "brother"], ["姐", "姐姐", "sister"], ["弟", "弟弟"], ["妹", "妹妹"], ["女儿", "daughter"], ["儿子", "son"],
  ["老婆", "妻子", "wife"], ["老公", "丈夫", "husband"], ["男朋友", "boyfriend"], ["女朋友", "girlfriend"], ["孩子", "kid", "kids", "child", "children"],
  ["同事", "colleague", "coworker"], ["老师", "teacher"], ["朋友", "friend", "friends"], ["猫", "cat"], ["狗", "dog"],
];
const PLACE_ZH = /[\u4e00-\u9fff]{2,6}?(?:市|省|县|区|路|街|大学|中学|小学|公园|机场|车站|医院|咖啡馆|餐厅|海边|山|湖|岛|村|镇)/g;

/** Concrete details in the letter that the person never gave: people, places, names, numbers. Heuristic, no NLP. */
export function inventedIn(letter: string, userText: string, lang: Lang, now = new Date()): string[] {
  const out = new Set<string>();
  const said = userText.toLowerCase();
  const body = letter.replace(/^(致|To|Dear)[^\n]*\n/, "");
  const hasWord = (s: string, w: string) => (/^[a-z]+$/.test(w) ? new RegExp(`\\b${w}\\b`, "i").test(s) : s.includes(w));
  for (const g of PEOPLE) if (g.some((w) => hasWord(body, w)) && !g.some((w) => hasWord(said, w))) out.add(g.find((w) => hasWord(body, w))!);
  const okNums = new Set([String(now.getFullYear()), String(now.getFullYear() + YEARS), String(YEARS), String(now.getMonth() + 1), String(now.getDate())]);
  for (const n of body.match(/\d+/g) ?? []) if (!okNums.has(n) && !said.includes(n)) out.add(n);
  for (const m of body.match(PLACE_ZH) ?? []) if (!said.includes(m.slice(-4)) && !said.includes(m.slice(-3)) && !said.includes(m.slice(-2))) out.add(m);
  // capitalised names / places in the middle of a sentence (Lily, Wuhan): must be in the answers
  for (const m of body.matchAll(/(?<=[a-z,] )([A-Z][a-z]{2,})/g)) if (!said.includes(m[1].toLowerCase()) && !["I", "Mark"].includes(m[1])) out.add(m[1]);
  return [...out];
}

export type Segment = { text: string; own: boolean };

const CJK = /[一-鿿]/;
const PUNCT = /^[\s\p{P}\p{S}]*$/u;

/** Mark the parts of the letter that are the person's exact words (≥4 CJK chars or ≥12 latin chars, verbatim). */
export function highlight(letter: string, userText: string): { segments: Segment[]; ownRatio: number } {
  // bounded work: input caps, a max match length, skip past rejected matches, and a 50 ms budget
  const corpus = userText.replace(/\s+/g, " ").slice(0, 12_000);
  letter = letter.slice(0, 4000);
  const deadline = Date.now() + 50;
  const MAX = 300;
  const segs: Segment[] = [];
  let i = 0;
  let plain = "";
  let own = 0;
  while (i < letter.length) {
    if (Date.now() > deadline) {
      plain += letter.slice(i);
      break;
    }
    let len = 0;
    while (len < MAX && i + len < letter.length && letter[i + len] !== "\n" && corpus.includes(letter.slice(i, i + len + 1))) len++;
    const hi = (k: number) => { const c = letter.charCodeAt(k); return c >= 0xd800 && c <= 0xdbff; };
    if (len > 0 && hi(i + len - 1)) len--; // don't end inside an emoji
    const piece = letter.slice(i, i + len);
    const cjk = (piece.match(/[一-鿿]/g) ?? []).length;
    const ok = !PUNCT.test(piece) && (CJK.test(piece) ? cjk >= 4 : piece.trim().length >= 12);
    if (ok) {
      if (plain) segs.push({ text: plain, own: false });
      plain = "";
      segs.push({ text: piece, own: true });
      own += piece.replace(/\s/g, "").length;
      i += len;
    } else {
      const step = Math.max(hi(i) ? 2 : 1, len);
      plain += letter.slice(i, i + step);
      i += step;
    }
  }
  if (plain) segs.push({ text: plain, own: false });
  const body = letter.replace(/^(致|To|Dear)[^\n]*\n/, "").replace(/\s/g, "").length || 1;
  return { segments: segs, ownRatio: Math.min(1, own / body) };
}

export type Draft = { title: string; letter: string; imagePrompt: string; source: string; ownRatio: number; banned: string[]; invented: string[]; tries: number };

export function fmtDate(d: Date): string {
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

// ---------- the person's choices (rule 13) ----------
export type Tone = "plain" | "warm" | "playful";
export type Length = "short" | "medium";
export type Style = "watercolor" | "ink" | "woodcut";
export type Choices = { picture: "ai" | "none"; tone: Tone; length: Length; style: Style };
export const DEFAULT_CHOICES: Choices = { picture: "ai", tone: "warm", length: "medium", style: "watercolor" };
export function cleanChoices(c: unknown): Choices {
  const o = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
  const one = <T extends string>(v: unknown, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d);
  return {
    picture: one(o.picture, ["ai", "none"] as const, DEFAULT_CHOICES.picture),
    tone: one(o.tone, ["plain", "warm", "playful"] as const, DEFAULT_CHOICES.tone),
    length: one(o.length, ["short", "medium"] as const, DEFAULT_CHOICES.length),
    style: one(o.style, ["watercolor", "ink", "woodcut"] as const, DEFAULT_CHOICES.style),
  };
}
const TONE_RULE: Record<Lang, Record<Tone, string>> = {
  zh: { plain: "语气平实：像日记，直说事情，不加修饰。", warm: "语气温暖：像对老朋友说话，真诚、带一点体贴。", playful: "语气俏皮：轻松、带一点自嘲和幽默，但不油腻、不玩梗。" },
  en: { plain: "Tone: plain, like a diary entry; say things straight, no flourish.", warm: "Tone: warm, like talking to an old friend; sincere, a little tender.", playful: "Tone: playful, light, a bit self-teasing and funny, never cheesy." },
};
const LENGTH_RULE: Record<Lang, Record<Length, string>> = {
  zh: { short: "正文 100～150 字，2～3 段。", medium: "正文 150～260 字，3～4 段。" },
  en: { short: "70–120 words, 2–3 short paragraphs.", medium: "110–200 words, 3–4 short paragraphs." },
};

function drafterPrompt(lang: Lang, name: string, year: number, today: string, ch: Choices = DEFAULT_CHOICES): string {
  if (lang === "zh")
    return `你替一个人写一封给「十年后的自己」的信。下面是TA在时光胶囊现场 3 分钟的对话。用第一人称“我”，写给“${year}年的我”。

硬性要求：
1. 写成一封真正的信：现在的我对十年后的我说话（称对方为“你”）。开头先用一句话说出这封信最想说的事，再展开。重新组织TA的内容，把几件事之间的联系点出来（比如“等忙完这阵”和“想去新疆看雪”的关系），说出TA真正想说的意思。
2. 引用TA的关键短语 4～6 处，一字不改，直接嵌进句子里，每处 4～15 个字（人、地方、物件、数字、TA自己的说法）。绝不整句照搬TA的回答，也不要按TA回答的顺序逐条复述。原话约占全信 40%～60%。
3. 只写TA说过的内容。不编造任何TA没提到的事实、经历、人物、情绪，也不要加环境、氛围、天气之类的描写。你自己的连接句只做串联和点题，每句不超过 20 字。
4. 禁止空话套话，例如：温柔以待、不忘初心、岁月静好、最好的自己、未来可期、星辰大海、时光荏苒、一切都会好起来。宁可朴素，也要具体。
5. 语气像TA本人在说话：口语、真诚、不煽情。${TONE_RULE.zh[ch.tone]}${LENGTH_RULE.zh[ch.length]}
6. 用TA最后那个回答（原话）收尾。不要写署名和日期（卡片会自动加）。

只输出 JSON：
{"title":"6～14字的标题，最好直接取自TA的原话","letter":"以「致${year}年的我：」开头，段落之间用\\n\\n","image_prompt":"English prompt for ONE warm watercolor illustration of a concrete scene or object from their details (a place, an object, the weather). No faces, no text, no letters, no characters, no seals, no signatures."}

（今天是 ${today}。${name ? `TA希望被称作“${name}”。` : ""}）`;
  return `Write a letter from this person to themselves in ten years, based on their 3-minute conversation at a time-capsule booth. First person ("I"), addressed to "me in ${year}".

Hard rules:
1. Make it a real letter: present-me talking to future-me ("you"). Open with one sentence that says what this letter is really about, then unfold it. Reorganise their material and point out how the things they said connect, so it says what they really mean.
2. Quote 4–6 of their key phrases word for word, woven into your sentences, each 3–12 words (people, places, objects, numbers, their own phrasings). Never copy a whole answer and never retell the answers one by one in order. Their own words should be about 40–60% of the letter.
3. Only what they said. Do not invent any fact, event, person or feeling they did not mention, and add no scenery, atmosphere or mood description. Your own connecting sentences only link and point out meaning, max 15 words each.
4. No platitudes (e.g. "best version of yourself", "follow your dreams", "the best is yet to come"). Plain and specific beats pretty.
5. Sound like them talking: casual, sincere, not sentimental. ${TONE_RULE.en[ch.tone]} ${LENGTH_RULE.en[ch.length]}
6. End with their last answer, in their own words. No signature or date (the card adds them).

Output JSON only:
{"title":"a 3–8 word title, ideally taken from their own words","letter":"starts with 'Dear me in ${year},' and uses \\n\\n between paragraphs","image_prompt":"English prompt for ONE warm watercolor illustration of a concrete scene or object from their details (a place, an object, the weather). No faces, no text, no letters, no characters, no seals, no signatures."}

(Today is ${today}.${name ? ` They want to be called "${name}".` : ""})`;
}

export function userTextOf(history: Turn[]): string {
  return history.filter((t) => t.role === "user").map((t) => t.content.trim()).join("\n");
}

/** Built only from the person's answers, so it can never say something they didn't. */
export function templateLetter(history: Turn[], lang: Lang, year: number, today: string): { title: string; letter: string; imagePrompt: string } {
  const a = history.filter((t) => t.role === "user").map((t) => t.content.trim().replace(/\s+/g, " "));
  const [a1 = "", a2 = "", a3 = "", a4 = ""] = a;
  const short = (s: string, n: number) => (s.length > n ? s.slice(0, n) + "…" : s);
  if (lang === "zh") {
    const letter = [`致${year}年的我：`, `今天是 ${today}，我在 Mark印 时光胶囊前写下这封信。此刻的我：${a1}`, a2 && `现在我最在意的是：${a2}`, a3 && `想问问你：${a3}`, a4 && `最后，我想让你记住这句话——${a4}`]
      .filter(Boolean)
      .join("\n\n");
    return { title: short(a4 || a1 || "写给十年后的我", 14).replace(/[。！？!?.]$/, ""), letter, imagePrompt: "" };
  }
  const letter = [`Dear me in ${year},`, `It's ${today} and I'm writing this at the Mark印 time capsule. Right now: ${a1}`, a2 && `What matters most to me right now: ${a2}`, a3 && `What I want to ask you: ${a3}`, a4 && `And the one thing I want you to read: ${a4}`]
    .filter(Boolean)
    .join("\n\n");
  return { title: short(a4 || a1 || "To me, ten years on", 40).replace(/[.!?]$/, ""), letter, imagePrompt: "" };
}

export async function draftLetter(history: Turn[], lang: Lang, name: string, now = new Date(), ch: Choices = DEFAULT_CHOICES): Promise<Draft> {
  const year = now.getFullYear() + YEARS;
  const today = fmtDate(now);
  const userText = userTextOf(history);
  const convo = history.map((t) => `${t.role === "user" ? (lang === "zh" ? "TA" : "Them") : lang === "zh" ? "引导员" : "Guide"}：${t.content}`).join("\n");
  const msgs: Msg[] = [
    { role: "system", content: drafterPrompt(lang, name, year, today, ch) },
    { role: "user", content: convo },
  ];
  let tries = 0;
  let best: Draft | null = null;
  const score = (x: Draft) => (x.banned.length + x.invented.length) * 10 + Math.abs(x.ownRatio - 0.55);
  const consider = (text: string, model: string): Draft => {
    const j = parseJson<{ title?: string; letter?: string; image_prompt?: string }>(text);
    const letter = (j.letter ?? "").replace(/\r/g, "").trim();
    if (letter.length < 40) throw new Error("letter too short");
    const { ownRatio } = highlight(letter, userText);
    const d: Draft = { title: (j.title ?? "").trim().slice(0, 40), letter, imagePrompt: (j.image_prompt ?? "").trim().slice(0, 600), source: model, ownRatio, banned: bannedIn(letter, userText), invented: inventedIn(letter, userText, lang, now), tries };
    if (!best || score(d) < score(best)) best = d;
    return d;
  };
  // target band for "their own words": 40–75% (below reads like a ghost-writer, above like pasted answers)
  const good = (d: Draft) => d.banned.length === 0 && d.invented.length === 0 && d.ownRatio >= 0.4 && d.ownRatio <= 0.75;
  const fix = (d: Draft) => {
    const pct = Math.round(d.ownRatio * 100);
    return lang === "zh"
      ? `\n\n你上一版信如下：\n${d.letter}\n\n不合格：程序逐字比对，原话占比 ${pct}%，要求 40%～75%。${d.banned.length ? `还出现了套话「${d.banned.join("、")}」。` : ""}${d.invented.length ? `信里出现了TA没说过的细节「${d.invented.join("、")}」，删掉或换成TA说过的。` : ""}${d.ownRatio < 0.4 ? "你改写得太多了：请把TA的关键短语一字不改地放回信里（每处 4～15 字，至少 6 处）。" : d.ownRatio > 0.75 ? "你照抄得太多了：请用你自己的短句串起来，只保留关键短语。" : ""}保持信的结构，重写，同样只输出 JSON。`
      : `\n\nYour previous letter:\n${d.letter}\n\nRejected: measured word for word, ${pct}% is their exact words; required 40–75%.${d.banned.length ? ` Platitudes: "${d.banned.join('", "')}".` : ""}${d.invented.length ? ` Details they never gave: "${d.invented.join('", "')}"; remove them or use what they said.` : ""} ${d.ownRatio < 0.4 ? "You paraphrased too much: put their key phrases back word for word (3–12 words each, at least 6)." : d.ownRatio > 0.75 ? "You copied too much: connect with your own short sentences and keep only key phrases." : ""} Keep the letter structure, rewrite, JSON only.`;
  };
  // 1) Claude Opus (local CLI) + one corrective redraft that states the measured %. 2) Grok, same. 3) the template.
  // Everything fits in 85 s: the public URL goes through a Cloudflare tunnel that cuts requests at 100 s.
  const deadline = Date.now() + Number(process.env.CAPSULE_DRAFT_TOTAL_MS ?? 85_000);
  const left = () => deadline - Date.now();
  if (DRAFTER === "claude") {
    const base = `${msgs[0].content}\n\n${lang === "zh" ? "对话：" : "Conversation:"}\n${convo}`;
    let prev: Draft | null = null;
    for (let round = 0; round < 2; round++) {
      tries++;
      try {
        if (prev && left() < 25_000) break; // no time for a redraft; Grok gets the rest
        const r = await claudeCli(prev ? base + fix(prev) : base, Math.min(Number(process.env.CAPSULE_DRAFT_MS ?? 75_000), left() - 8_000));
        const d = consider(r.text, r.model);
        console.log(`[draft] ${r.model} round ${round + 1} ${r.ms}ms own=${Math.round(d.ownRatio * 100)}%`);
        if (good(d)) return d;
        prev = d;
      } catch (err) {
        console.warn(`[draft] claude failed, falling back to Grok: ${(err as Error).message}`);
        break;
      }
    }
  }
  for (const models of [[MAIN, FAST], [FAST, MAIN]]) {
    tries++;
    try {
      if (left() < 3_000) break;
      const r = await chat(msgs, { models, maxTokens: 1200, timeoutMs: Math.min(30_000, left() - 1_000), json: true });
      const d = consider(r.text, r.model);
            if (good(d)) return d;
      // tell the second attempt exactly what was wrong
      msgs.push({ role: "assistant", content: r.text });
      msgs.push({ role: "user", content: fix(d).trim() });
    } catch (err) {
      console.warn(`[draft] attempt ${tries} failed: ${(err as Error).message}`);
    }
  }
  const b = best as Draft | null;
  if (b && b.banned.length === 0 && b.ownRatio >= 0.2) return b; // a pasted-but-honest letter beats the template
  const t = templateLetter(history, lang, year, today);
  const { ownRatio } = highlight(t.letter, userText);
  return { ...t, imagePrompt: b?.imagePrompt ?? "", source: "template", ownRatio, banned: [], invented: [], tries };
}

const STYLE_PROMPT: Record<Style, string> = {
  watercolor: "Soft watercolor illustration on warm textured paper, muted palette with a small touch of cinnabar red, calm and nostalgic, generous empty space.",
  ink: "Chinese ink-wash painting on rice paper, black and grey ink with one small touch of cinnabar red, calm, lots of empty space.",
  woodcut: "Warm woodcut print style, bold carved lines, two or three muted colours with a touch of cinnabar red, simple composition.",
};
export function imagePromptFor(p: string, style: Style = "watercolor"): string {
  const scene = p || "a quiet window sill at dusk with a paper envelope and a cup of tea";
  return `${STYLE_PROMPT[style]} Scene: ${scene}. No text, no letters, no Chinese characters, no writing, no seal, no signature, no watermark, no faces.`;
}

// ---------- built-in sample run for the guided tour (rule 12): no typing, no model calls ----------
export const SAMPLE: Record<Lang, { name: string; answers: string[]; title: string; letter: string }> = {
  zh: {
    name: "小林",
    answers: ["今天在武汉光谷的黑客松现场，写了一晚上代码，楼下的热干面已经凉了。", "最放不下的是我妈，她今年刚退休，一直说想去新疆看雪，我老说等忙完这阵。", "想问十年后的我：你带她去新疆了吗？还有，你还会为了一个想法熬夜写代码吗？", "别再说等忙完这阵了。"],
    title: "别再说等忙完这阵了",
    letter: "致${OPEN}年的我：\n\n这封信只想说一件事：带妈妈去新疆，别再拖。写信时我在武汉光谷的黑客松现场，写了一晚上代码，楼下的热干面已经凉了。\n\n我最放不下的是我妈。她今年刚退休，一直说想去新疆看雪，我老说等忙完这阵。可这阵忙完，总还有下一阵。\n\n所以先问你：你带她去新疆了吗？还有，你还会为了一个想法熬夜写代码吗？希望这两样你都没丢。\n\n别再说等忙完这阵了。",
  },
  en: {
    name: "Sam",
    answers: ["I'm in a co-working space in Wuhan, my third coffee is going cold and I'm fixing a bug at 2am.", "My little sister Lily starts university next year and I promised to teach her to code before she goes.", "Did you keep the promise to Lily? And are you still building things just because they're fun?", "Stop waiting for the perfect time."],
    title: "Stop waiting for the perfect time",
    letter: "Dear me in ${OPEN},\n\nThis letter is about one promise. Right now I'm in a co-working space in Wuhan, my third coffee is going cold and I'm fixing a bug at 2am.\n\nMy little sister Lily starts university next year and I promised to teach her to code before she goes. Writing it down makes it harder to let slide.\n\nSo, straight question: did you keep the promise to Lily? And are you still building things just because they're fun? I think that's one question.\n\nStop waiting for the perfect time.",
  },
};
export function sampleLetter(lang: Lang, now = new Date()): { title: string; letter: string } {
  const open = String(now.getFullYear() + YEARS);
  return { title: SAMPLE[lang].title, letter: SAMPLE[lang].letter.replace("${OPEN}", open) };
}
