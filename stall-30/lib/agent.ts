// The shop agent: answers a customer's question from the shop's facts only, in the customer's language.
// Anything not in the facts -> "I don't know, please ask the owner."
import { askJson } from "./llm.ts";
import { numbersIn, superlatives, inventedRomanNames } from "./checker.ts";
import type { Shop } from "./generate.ts";

export type Lang = "zh" | "en";
export const detectLang = (q: string): Lang => (/[㐀-鿿]/.test(q) ? "zh" : "en");

export function refusal(shop: Shop, lang: Lang): string {
  const where = lang === "zh" ? shop.location.zh : shop.location.en;
  if (lang === "zh") return `这个我不知道（摊主没说过），请当面问摊主${where ? `，摊位在${where}` : ""}。`;
  return `I don't know — the stall owner hasn't said. Please ask the owner in person${where ? ` (${where})` : ""}.`;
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
Answer (known=true) when the FACTS answer the question directly OR by plain implication:
- hours "Fri-Sun 2pm-9pm", "Open Monday?" -> known=true: "No, the stall is open Fri-Sun 2pm-9pm."
- hours "usually Sat & Sun", "Open Friday?" -> known=true: "The stall is usually open on Saturday and Sunday."
- payment "WeChat Pay only", "Alipay?" or "cash?" -> known=true: "No, WeChat Pay only."
- tagline "hand-sewn cowhide items", "What are they made of?" -> known=true: "Cowhide."
- a product note "test in person whether it works", "Do the cameras work?" -> known=true: "You can test each camera in person at the stall."
- a listed price -> quote it exactly with ¥ and its unit.
Set known=false when the FACTS do not settle it:
- payment "WeChat, Alipay" or "cash and WeChat" or "scan to pay" (the owner did NOT say "only"), asked about any other method -> known=false. Never write "only"/"只" unless the FACTS say only/只.
- delivery/shipping, discounts or bargaining, allergens or ingredients not listed, where materials come from, colours/sizes/years not listed, products not listed, opening on days not covered (e.g. Spring Festival), custom work not mentioned, other shops, weather, general knowledge -> known=false.
- A product with price null has no known price -> known=false for its price.
Never guess, never add facts, never use superlatives (最, 第一, best, No.1...).
Reply in ${lang === "zh" ? "Simplified Chinese" : "English"} only, 1-2 short sentences; use the ${lang === "zh" ? "Chinese" : "English"} names of the shop and products.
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
    const factText = JSON.stringify(facts);
    const badName = lang === "en" ? inventedRomanNames(text, factText + " " + question)[0] : undefined;
    if (badNum) guard = `number ${badNum} not in facts`;
    else if (badName) guard = `name "${badName}" not in facts`;
    else if (badSup) guard = `superlative "${badSup}"`;
    else if (wrongLang) guard = "wrong language";
    if (guard) known = false;
  }
  return { lang, known, answer: known ? text : refusal(shop, lang), guard, ms: Date.now() - t0 };
}
