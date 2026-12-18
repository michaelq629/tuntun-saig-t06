import { tokenize, type FaqEntry } from "./kb.ts";
import type { Answer } from "./types.ts";

export function normalize(q: string): string {
  return q
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, " ")
    .trim();
}

const INTENT = /\b(what|when|where|who|why|how)\b/g;

export type QueryToks = { content: Set<string>; intent: Set<string> };

const FAQ_STOP = new Set("a an the is are was were be to of in on at for and or with i you me my it this that there your our we please what when where who why how s do does did".split(" "));

export function intentTokens(q: string): QueryToks {
  return {
    content: new Set(tokenize(q, FAQ_STOP)),
    intent: new Set(q.toLowerCase().match(INTENT) ?? []),
  };
}

const SPECIFIC = new Set(["when", "where", "who", "why"]);

function specific(intents: Set<string>): Set<string> {
  return new Set([...intents].filter((i) => SPECIFIC.has(i)));
}

function overlap(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const t of a) if (b.has(t)) n++;
  return n;
}

export function similarity(q: QueryToks, faq: QueryToks, union: Set<string>): number {
  if (!q.content.size || !faq.content.size) return 0;
  if (specific(q.intent).size && faq.intent.size && overlap(q.intent, faq.intent) === 0) return 0;
  const inter = overlap(q.content, faq.content);
  const f1 = (2 * inter) / (q.content.size + faq.content.size);
  const covered = overlap(q.content, union) / q.content.size;
  return covered < 0.75 ? 0 : f1;
}

type FaqKey = { entry: FaqEntry; norm: string; toks: QueryToks; union: Set<string>; intents: Set<string> };

export class AnswerCache {
  private faq: FaqKey[] = [];
  private dyn = new Map<string, Answer>();

  constructor(
    faq: FaqEntry[],
    private readonly max = 5000,
    private readonly threshold = 0.75,
  ) {
    for (const entry of faq) {
      const union = new Set(entry.questions.flatMap((q) => [...intentTokens(q).content]));
      const intents = new Set(entry.questions.flatMap((q) => [...intentTokens(q).intent]));
      for (const q of entry.questions) {
        this.faq.push({ entry, norm: normalize(q), toks: intentTokens(q), union, intents });
      }
    }
  }

  matchFaq(q: string, lang: string): { entry: FaqEntry; similarity: number } | null {
    const norm = normalize(q);
    const toks = intentTokens(q);
    let best: { entry: FaqEntry; similarity: number } | null = null;
    for (const k of this.faq) {
      if (k.entry.lang !== lang) continue;
      if (k.entry.avoid && new RegExp(k.entry.avoid, "i").test(q)) continue;
      if (k.entry.need && !new RegExp(k.entry.need, "i").test(q)) continue;
      const clash = [...specific(toks.intent)].some((i) => !k.intents.has(i));
      const sim = k.norm === norm ? 1 : clash ? 0 : similarity(toks, k.toks, k.union);
      if (!best || sim > best.similarity) best = { entry: k.entry, similarity: sim };
    }
    return best && best.similarity >= this.threshold ? best : null;
  }

  key(version: string, lang: string, q: string): string {
    return `${version}|${lang}|${normalize(q)}`;
  }

  get(key: string): Answer | undefined {
    const hit = this.dyn.get(key);
    if (hit) {
      this.dyn.delete(key);
      this.dyn.set(key, hit);
    }
    return hit;
  }

  set(key: string, value: Answer): void {
    this.dyn.set(key, value);
    if (this.dyn.size > this.max) {
      const oldest = this.dyn.keys().next().value;
      if (oldest !== undefined) this.dyn.delete(oldest);
    }
  }
}
