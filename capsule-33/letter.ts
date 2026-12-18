import { chat, claudeCli, parseJson, DRAFTER, FAST, MAIN, type Msg } from "./llm.ts";

// The interview (4 questions, ~3 minutes) and the letter drafter.
// The letter has to say what the person means, in their own words: we ask the model to embed their exact phrases,
// then measure it ourselves (highlight()) and retry or fall back to a template built only from their answers.

export type Lang = "zh" | "en";
export type Turn = { role: "user" | "assistant"; content: string };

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

/** Next interviewer line: a short echo of one detail they just said (model) + the next scripted question.
 *  The questions are fixed so the 4-step, 3-minute plan never drifts; only the echo is generated. */
export async function nextTurn(history: Turn[], lang: Lang, name: string): Promise<{ reply: string; done: boolean; source: string }> {
  const answers = history.filter((t) => t.role === "user").length;
  if (answers === 0) return { reply: openingQuestion(lang, name), done: false, source: "fixed" };
  if (answers >= QUESTIONS)
    return { reply: lang === "zh" ? "好，收到。我这就用你自己的话起草这封信……" : "Got it. Drafting your letter in your own words…", done: true, source: "fixed" };
  const last = [...history].reverse().find((t) => t.role === "user")?.content ?? "";
  const question = SCRIPTED[lang][answers];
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
    return { reply: echo ? `${echo}\n${question}` : question, done: false, source: echo ? r.model : "scripted" };
  } catch {
    return { reply: question, done: false, source: "scripted" };
  }
}

// ---------- the letter ----------

const BANNED = [
  "被这个世界温柔以待", "温柔以待", "不忘初心", "勿忘初心", "初心不改", "岁月静好", "最好的自己", "未来可期", "星辰大海", "时光荏苒", "光阴似箭",
  "愿你出走半生", "归来仍是少年", "加油哦", "前程似锦", "一切都会好起来", "人生没有白走的路", "做自己的光",
  "best version of yourself", "follow your dreams", "the best is yet to come", "everything happens for a reason", "stay true to yourself", "reach for the stars",
];

export function bannedIn(text: string): string[] {
  const low = text.toLowerCase();
  return BANNED.filter((b) => low.includes(b.toLowerCase()));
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
      const step = Math.max(1, len);
      plain += letter.slice(i, i + step);
      i += step;
    }
  }
  if (plain) segs.push({ text: plain, own: false });
  const body = letter.replace(/^(致|To|Dear)[^\n]*\n/, "").replace(/\s/g, "").length || 1;
  return { segments: segs, ownRatio: Math.min(1, own / body) };
}

export type Draft = { title: string; letter: string; imagePrompt: string; source: string; ownRatio: number; banned: string[]; tries: number };

export function fmtDate(d: Date): string {
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

function drafterPrompt(lang: Lang, name: string, year: number, today: string): string {
  if (lang === "zh")
    return `你替一个人写一封给「十年后的自己」的信。下面是TA在时光胶囊现场 3 分钟的对话。用第一人称“我”，写给“${year}年的我”。

硬性要求：
1. 写成一封真正的信：现在的我对十年后的我说话（称对方为“你”）。开头先用一句话说出这封信最想说的事，再展开。重新组织TA的内容，把几件事之间的联系点出来（比如“等忙完这阵”和“想去新疆看雪”的关系），说出TA真正想说的意思。
2. 引用TA的关键短语 4～6 处，一字不改，直接嵌进句子里，每处 4～15 个字（人、地方、物件、数字、TA自己的说法）。绝不整句照搬TA的回答，也不要按TA回答的顺序逐条复述。原话约占全信 40%～60%。
3. 只写TA说过的内容。不编造任何TA没提到的事实、经历、人物、情绪，也不要加环境、氛围、天气之类的描写。你自己的连接句只做串联和点题，每句不超过 20 字。
4. 禁止空话套话，例如：温柔以待、不忘初心、岁月静好、最好的自己、未来可期、星辰大海、时光荏苒、一切都会好起来。宁可朴素，也要具体。
5. 语气像TA本人在说话：口语、真诚、不煽情。正文 150～260 字，3～4 段。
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
5. Sound like them talking: casual, sincere, not sentimental. 110–200 words, 3–4 short paragraphs.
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

export async function draftLetter(history: Turn[], lang: Lang, name: string, now = new Date()): Promise<Draft> {
  const year = now.getFullYear() + YEARS;
  const today = fmtDate(now);
  const userText = userTextOf(history);
  const convo = history.map((t) => `${t.role === "user" ? (lang === "zh" ? "TA" : "Them") : lang === "zh" ? "引导员" : "Guide"}：${t.content}`).join("\n");
  const msgs: Msg[] = [
    { role: "system", content: drafterPrompt(lang, name, year, today) },
    { role: "user", content: convo },
  ];
  let tries = 0;
  let best: Draft | null = null;
  const score = (x: Draft) => x.banned.length * 10 + Math.abs(x.ownRatio - 0.55);
  const consider = (text: string, model: string): Draft => {
    const j = parseJson<{ title?: string; letter?: string; image_prompt?: string }>(text);
    const letter = (j.letter ?? "").replace(/\r/g, "").trim();
    if (letter.length < 40) throw new Error("letter too short");
    const { ownRatio } = highlight(letter, userText);
    const d: Draft = { title: (j.title ?? "").trim().slice(0, 40), letter, imagePrompt: (j.image_prompt ?? "").trim().slice(0, 600), source: model, ownRatio, banned: bannedIn(letter), tries };
    if (!best || score(d) < score(best)) best = d;
    return d;
  };
  const good = (d: Draft) => d.banned.length === 0 && d.ownRatio >= 0.35 && d.ownRatio <= 0.85;
  // 1) Claude Opus (local CLI), 45 s. 2) Grok, with one feedback round. 3) the template.
  if (DRAFTER === "claude") {
    tries++;
    try {
      const r = await claudeCli(`${msgs[0].content}\n\n${lang === "zh" ? "对话：" : "Conversation:"}\n${convo}`, Number(process.env.CAPSULE_DRAFT_MS ?? 75_000));
      const d = consider(r.text, r.model);
      console.log(`[draft] ${r.model} ${r.ms}ms own=${Math.round(d.ownRatio * 100)}%`);
      if (good(d)) return d;
    } catch (err) {
      console.warn(`[draft] claude failed, falling back to Grok: ${(err as Error).message}`);
    }
  }
  for (const models of [[MAIN, FAST], [FAST, MAIN]]) {
    tries++;
    try {
      const r = await chat(msgs, { models, maxTokens: 1200, timeoutMs: 30_000, json: true });
      const d = consider(r.text, r.model);
      const { ownRatio, banned } = d;
      if (good(d)) return d;
      // tell the second attempt exactly what was wrong
      msgs.push({ role: "assistant", content: r.text });
      msgs.push({
        role: "user",
        content:
          lang === "zh"
            ? `不合格：${banned.length ? `出现了套话「${banned.join("、")}」；` : ""}原话占比 ${Math.round(ownRatio * 100)}%（要在 40%～75%）。${ownRatio > 0.85 ? "你只是把回答堆在一起了，请写成一封对“你”说话的信，用自己的短句串起来。" : "请更多地一字不改地用TA的原话。"}重写，同样只输出 JSON。`
            : `Not good enough: ${banned.length ? `platitudes "${banned.join('", "')}"; ` : ""}${Math.round(ownRatio * 100)}% is their exact words (need 40–75%). ${ownRatio > 0.85 ? "You just pasted their answers; write a letter that talks to \"you\" and connects them with your own short sentences." : "Use more of their exact words."} Rewrite. JSON only.`,
      });
    } catch (err) {
      console.warn(`[draft] attempt ${tries} failed: ${(err as Error).message}`);
    }
  }
  const b = best as Draft | null;
  if (b && b.banned.length === 0 && b.ownRatio >= 0.2) return b; // a pasted-but-honest letter beats the template
  const t = templateLetter(history, lang, year, today);
  const { ownRatio } = highlight(t.letter, userText);
  return { ...t, imagePrompt: b?.imagePrompt ?? "", source: "template", ownRatio, banned: [], tries };
}

export function imagePromptFor(p: string): string {
  const scene = p || "a quiet window sill at dusk with a paper envelope and a cup of tea";
  return `Soft watercolor and ink illustration on warm textured paper, muted palette with a small touch of cinnabar red, calm and nostalgic, generous empty space. Scene: ${scene}. No text, no letters, no Chinese characters, no writing, no seal, no signature, no watermark, no faces.`;
}
