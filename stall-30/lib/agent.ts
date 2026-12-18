// The shop agent: answers a customer's question from the shop's facts only, in the customer's language.
// Anything not in the facts -> "I don't know, please ask the owner."
import { askJson } from "./llm.ts";
import { numbersIn, superlatives } from "./checker.ts";
import type { Shop } from "./generate.ts";

export type Lang = "zh" | "en";
export const detectLang = (q: string): Lang => (/[㐀-鿿]/.test(q) ? "zh" : "en");

export function refusal(shop: Shop, lang: Lang): string {
  const where = lang === "zh" ? shop.location.zh : shop.location.en;
  if (lang === "zh") return `这个我不知道，请直接问摊主${where ? `（摊位：${where}）` : ""}。`;
  return `I don't know — please ask the owner${where ? ` (stall: ${where})` : ""}.`;
}

// The facts the agent may use: the published shop plus the owner's verbatim words and later answers.
export function factsOf(shop: Shop) {
  const { name, tagline, owner, about, location, hours, payment, contact, products, notes, sentences, extraFacts } = shop;
  return {
    shop: { name, tagline, owner, about, location, hours, payment, contact, notes },
    products: products.map((p) => ({ name: p.name, price_yuan: p.price, unit: p.unit, desc: p.desc })),
    owner_said: sentences,
    owner_answers: extraFacts.map(({ q, a }) => ({ q, a })),
  };
}

const SYSTEM = (lang: Lang) => `You are the shop assistant of one market stall at the Lihuangpi Road (黎黄陂路) market in Wuhan.
You may use ONLY the FACTS JSON below. It is everything the owner told us.
- If the FACTS answer the question, answer it. Direct implications count: hours "Fri-Sun" means closed Monday-Thursday; a listed price answers "how much"; a listed payment method answers "can I pay with X" (if X is not listed, known=false). If they do not clearly answer it (delivery, discounts, bargaining, allergens, ingredients not listed, where things are made, stock left, opening on a date not covered, recommendations of "the best", anything outside the facts), set "known": false.
- Never guess, never add facts, never use superlatives (最, 第一, best, No.1, most...). Quote prices exactly as in FACTS with ¥. A product with price null has no known price -> known=false for its price.
- Questions about other shops, the city, weather, directions beyond the stall location, or general knowledge -> known=false.
- Reply in ${lang === "zh" ? "Simplified Chinese" : "English"} only, 1-2 short sentences. Product and shop names may be given in that language's version.
Return JSON: {"known": true|false, "answer": "..."}`;

export async function answer(shop: Shop, question: string, langHint?: Lang): Promise<{ lang: Lang; known: boolean; answer: string; guard?: string; ms: number }> {
  const t0 = Date.now();
  const lang = question.trim() ? detectLang(question) : (langHint ?? "zh");
  const facts = factsOf(shop);
  let known = false, text = "", guard: string | undefined;
  try {
    const { data } = await askJson(SYSTEM(lang) + "\nFACTS:\n" + JSON.stringify(facts), `Customer question: ${question.slice(0, 500)}`, { fallback: false });
    known = data.known === true && typeof data.answer === "string" && data.answer.trim().length > 0;
    text = String(data.answer ?? "").trim();
  } catch (e) {
    guard = "model error: " + (e as Error).message.slice(0, 80);
  }
  if (known) {
    // Guards in code: no number the facts don't contain; no superlative the customer didn't use first;
    // the reply must be in the customer's language.
    const allowed = numbersIn(JSON.stringify(facts) + " " + question);
    const nums = [...text.replace(/(\d{1,2}):00/g, "$1").matchAll(/\d+(?:\.\d+)?/g)].map((m) => String(Number(m[0])));
    const badNum = nums.find((n) => !(allowed.has(n) || n === "0" || n === "1" || (Number(n) > 12 && Number(n) <= 24 && allowed.has(String(Number(n) - 12)))));
    const asked = new Set(superlatives(question));
    const badSup = superlatives(text).find((w) => !asked.has(w));
    const cjk = (text.match(/[㐀-鿿]/g) ?? []).length;
    const latin = (text.match(/[a-z]/gi) ?? []).length;
    const wrongLang = lang === "zh" ? cjk < latin / 4 : cjk > latin / 3;
    if (badNum) guard = `number ${badNum} not in facts`;
    else if (badSup) guard = `superlative "${badSup}"`;
    else if (wrongLang) guard = "wrong language";
    if (guard) known = false;
  }
  return { lang, known, answer: known ? text : refusal(shop, lang), guard, ms: Date.now() - t0 };
}
