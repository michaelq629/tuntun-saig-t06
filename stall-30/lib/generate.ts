// Three owner sentences -> a bilingual shop (JSON), checked against the red line before it is published.
import { askJson } from "./llm.ts";
import { checkShop, superlatives, type Issue, type ShopText, type Bi } from "./checker.ts";

export type ShopOptions = { cards: "simple" | "illustrated"; lang: "bi" | "zh"; tone: "brief" | "friendly" };
export const DEFAULT_OPTIONS: ShopOptions = { cards: "simple", lang: "bi", tone: "brief" };
export function readOptions(o: any): ShopOptions {
  return {
    cards: o?.cards === "illustrated" ? "illustrated" : "simple",
    lang: o?.lang === "zh" ? "zh" : "bi",
    tone: o?.tone === "friendly" ? "friendly" : "brief",
  };
}
export type Product = { name: Bi; price: number | null; unit: Bi; desc: Bi; emoji: string };
export type Shop = ShopText & {
  id: string; emoji: string; category: string; owner: Bi; location: Bi; hours: Bi; payment: Bi; contact: Bi;
  products: Product[]; notes: Bi[]; claims: Bi[];
  sentences: string[]; // the owner's three sentences, verbatim
  extraFacts: { q: string; a: string; at: string }[]; // answers the owner added later
  createdAt: string; genMs: number; liveMs: number | null; model: string;
  check: { passed: boolean; attempts: number; removed: Issue[]; firstDraft?: Issue[]; ownerBoasts?: string[] };
  ownerKey?: string; sample?: boolean;
  options?: ShopOptions; // what the owner chose before building (can be changed and rebuilt)
  test?: boolean; // built by an automated check (secret header): hidden from the organiser's numbers by default
  tour?: boolean; // built during the guided tour on the sample: grouped with the test stalls by default
};

const SYSTEM = `You turn a market-stall owner's three sentences into a small bilingual shop page for tourists at the Lihuangpi Road (黎黄陂路) market in Hankou, Wuhan.
STRICT RULES (breaking any rule makes the page illegal to publish):
- Use ONLY facts in the owner's sentences. Never invent products, prices, materials, origins, ages, awards, certifications, health effects, "handmade", "fresh", "authentic", or anything else the owner did not say.
- NO superlatives or hype in either language: never write 最, 第一, 唯一, 独家, 顶级, 极品, 绝对, 完美, 必吃, 天花板, best, finest, No.1, #1, most, perfect, ultimate, must-try, premium, exclusive, amazing, guaranteed, 100%. If the owner boasts ("最好吃的"), drop the boast and keep only the plain fact.
- price: a number in yuan ONLY if the owner said that product's price; otherwise null. Never guess.
- Every field has "zh" (Simplified Chinese) and "en" (plain English); translate faithfully, no additions. Use "" when the owner said nothing about it.
- Descriptions are short and plain: zh ≤ 30 characters, en ≤ 18 words, and contain only the owner's facts.
- Do not add numbers the owner did not say (no years, sizes, counts, times).
- UNVERIFIABLE CLAIMS the owner made (natural, organic, no additives, secret/family recipe, heritage titles such as 非遗传承人, awards, how old something is or which dynasty it is from, authenticity, guarantees such as 保真/假一赔十, certifications, health effects, "one of a kind") go ONLY into "claims", each as one short neutral phrase without any superlative (e.g. {"zh":"纯天然无添加","en":"All natural, no additives"}). They must NOT appear in name, tagline, about, products or notes. Boasts with superlatives (最好吃, 第一个, No.1, freshest, rarest, 网红爆款, 最火) are dropped completely, not even in claims.
- "zh" fields are fully Simplified Chinese: translate English words (handmade candles -> 手工蜡烛, gift box -> 礼盒, WeChat -> 微信); keep only people's names and model codes like A5 in Latin letters. "en" fields are fully English.
- Prices said as "X块钱Y个" / "X for Y" mean price X with unit "Y个" / "for Y" (e.g. 三块钱两个 -> price 3, unit {"zh":"两个","en":"for 2"}); 五毛 = 0.5; 两百八 = 280; 一百二 = 120; 二十五一斤 = 25 per 斤.
- Write tagline/about/notes in the third person, never "I". If the owner gave a name, use it; if not, say "摊主" / "the owner" or "这个摊位" / "this stall". Never use he/she/his/her or 他/她: gender is unknown.
Return ONE JSON object:
{"name":{"zh":"","en":""},"tagline":{"zh":"","en":""},"owner":{"zh":"","en":""},"category":"handmade|snack|vintage|print|artisan|other","emoji":"one emoji for the stall",
 "location":{"zh":"","en":""},"hours":{"zh":"","en":""},"payment":{"zh":"","en":""},"contact":{"zh":"","en":""},"about":{"zh":"","en":""},
 "products":[{"name":{"zh":"","en":""},"price":null,"unit":{"zh":"","en":""},"desc":{"zh":"","en":""},"emoji":"one emoji"}],
 "notes":[{"zh":"","en":""}],
 "claims":[{"zh":"","en":""}]}
"name" = the stall's name. If the owner gave a stall name, use it. Otherwise build a plain name ONLY from facts the owner gave: the owner's name if they said it + what they sell (pattern {"zh":"<名字>的<卖什么>摊","en":"<Name>'s <What> Stall"}); with no name, where + what (e.g. {"zh":"黎黄陂路手工竹编","en":"Lihuangpi Road Handmade Bamboo Weaving"}). Each language goes in its own field: "zh" holds only Chinese, "en" only English. "owner" = the owner's name or how they call themselves, exactly as said (e.g. "老陈" / "Lao Chen"); if they gave no name, "owner" is {"zh":"","en":""} and no text may mention a person's name. NEVER invent or guess a name, nickname, title (e.g. 师傅/Master) or brand. Romanise Chinese names with pinyin. "tagline" = one plain sentence saying what the stall sells. "about" = 1-2 plain sentences from the owner's words. "notes" = other facts the owner said (custom orders, lettering, how long it takes, etc.). Product "desc" = one short factual line built ONLY from what the owner said that applies to that product; if the owner said something true of everything they sell (e.g. "手工竹编", "自己缝的牛皮"), put it in every product's desc (e.g. if the owner said everything is hand-woven bamboo, "手工竹编" / "Handmade bamboo weaving"; a count like "两个15元" -> "两个一份" / "Sold as a pair"); "" if nothing applies.`;

// "zh" holds Chinese only: a model that writes "中文名 / English name" into zh gets the English part cut off.
const bi = (v: any): Bi => {
  let zh = String(v?.zh ?? "").trim();
  const en = String(v?.en ?? "").trim();
  const m = zh.match(/^(.*[\u3400-\u9fff].*?)\s+\/\s+[A-Za-z].*$/);
  if (m && en && zh.endsWith(en)) zh = m[1].trim();
  return { zh, en };
};

function normalize(d: any): Omit<Shop, "id" | "sentences" | "extraFacts" | "createdAt" | "genMs" | "liveMs" | "model" | "check"> {
  return {
    name: bi(d.name), tagline: bi(d.tagline), owner: bi(d.owner), about: bi(d.about),
    category: ["handmade", "snack", "vintage", "print", "artisan", "other"].includes(d.category) ? d.category : "other", emoji: String(d.emoji ?? "🛍️").slice(0, 8),
    location: bi(d.location), hours: bi(d.hours), payment: bi(d.payment), contact: bi(d.contact),
    products: (Array.isArray(d.products) ? d.products : []).slice(0, 12).map((p: any) => ({
      name: bi(p.name), price: p.price == null || p.price === "" || Number.isNaN(Number(p.price)) ? null : Number(p.price),
      unit: bi(p.unit), desc: bi(p.desc), emoji: String(p.emoji ?? "").slice(0, 8),
    })).filter((p: Product) => p.name.zh || p.name.en),
    // A note or claim that exists in only one language is dropped: a Chinese page never falls back to English.
    notes: (Array.isArray(d.notes) ? d.notes : []).map(bi).filter((n: Bi) => n.zh && n.en),
    claims: (Array.isArray(d.claims) ? d.claims : []).map(bi).filter((n: Bi) => n.zh && n.en).slice(0, 4),
  };
}

// Last line of defence: blank any field that still breaks the rule (price -> null, text -> "").
// For a product name, keep the owner's wording only if it is clean; otherwise drop the product.
export function sanitize(shop: any, issues: Issue[]) {
  // An invented name taints both languages of that field.
  const extra: Issue[] = [];
  for (const is of issues) if (is.kind === "name") extra.push({ ...is, field: is.field.replace(/\.(zh|en)$/, (_m, l) => (l === "zh" ? ".en" : ".zh")) });
  issues = [...issues, ...extra];
  for (const is of issues) {
    const path = is.field.replace(/\[(\d+)\]/g, ".$1").split(".");
    let o: any = shop;
    for (const k of path.slice(0, -1)) o = o?.[k];
    const last = path.at(-1)!;
    if (o == null) continue;
    if (is.kind === "price") o[last] = null;
    else if (/^products\.\d+\.name/.test(path.join("."))) o[last] = "";
    else if (path[0] === "name") o[last] = last === "zh" ? "黎黄陂路市集摊位" : "Lihuangpi Road Market Stall";
    else o[last] = "";
  }
  shop.products = shop.products.filter((p: Product) => p.name.zh || p.name.en);
  shop.notes = (shop.notes ?? []).filter((n: Bi) => n.zh && n.en);
  shop.claims = (shop.claims ?? []).filter((n: Bi) => n.zh && n.en);
}

export async function generateShop(sentences: string[]): Promise<Omit<Shop, "id" | "createdAt" | "liveMs" | "extraFacts">> {
  const t0 = Date.now();
  const source = sentences.join("\n");
  const user = `The owner's three sentences:\n1. ${sentences[0]}\n2. ${sentences[1]}\n3. ${sentences[2]}`;
  let { data, via } = await askJson(SYSTEM, user);
  // The model id is logged on the server only; it never reaches a page or an API response.
  let shop = normalize(data);
  let issues = checkShop(shop, source);
  let attempts = 1;
  const firstDraft = issues.map(({ kind, term, field }) => ({ kind, term, field, text: "" }));
  if (issues.length) {
    // One retry with the exact violations fed back.
    attempts++;
    const fix = `${user}\n\nYour previous JSON broke the rules:\n${issues.map((i) => `- ${i.field}: "${i.term}" (${i.kind}${i.kind === "claim" || i.kind === "name" ? ": the owner never said this" : ""})`).join("\n")}\nPrevious JSON:\n${JSON.stringify(data)}\nReturn the corrected JSON.`;
    try {
      const r = await askJson(SYSTEM, fix);
      const s2 = normalize(r.data);
      const i2 = checkShop(s2, source);
      if (i2.length <= issues.length) { shop = s2; issues = i2; via = r.via; }
    } catch (e) {
      console.error("retry failed:", (e as Error).message);
    }
  }
  const removed = issues;
  if (issues.length) sanitize(shop, issues);
  const after = checkShop(shop, source);
  if (after.length) throw new Error("checker still failing after sanitize: " + JSON.stringify(after));
  console.log(`generated shop in ${Date.now() - t0} ms via ${via}, attempts ${attempts}, first-draft issues ${firstDraft.length}, removed ${removed.length}`);
  return { ...shop, sentences, genMs: Date.now() - t0, model: via, check: { passed: true, attempts, removed, firstDraft, ownerBoasts: superlatives(source) } };
}

export { superlatives };
