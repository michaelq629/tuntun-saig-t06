import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { pinyin } from "pinyin-pro";
import { INJECTION } from "../server/answer.ts";
import { wholeChars } from "../server/llm.ts";
import { loadGeocodes, streetOf } from "./geocode.ts";
import type { FaqEntry, Fact, KB, Place, Source } from "../server/kb.ts";

const root = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const hash = (s: string, n = 8) => createHash("sha1").update(s).digest("hex").slice(0, n);

const SAIG: Source = { label: "SAIG official site", url: "https://www.dlife.love/saig/" };
const COMMUNITY: Source = { label: "Digital Life SPU community site", url: "https://www.dlife.love/community/" };
const COMPANY: Source = { label: "Digital Life company site", url: "https://www.dlife.love/company/" };
const ZIP: Source = { label: "SAIG S01 official materials", url: "https://www.dlife.love/saig/" };

const NAMED: Record<string, Source> = {
  "nia-transit": { label: "National Immigration Administration: visa-free transit", url: "https://en.nia.gov.cn/n147418/n147463/c183412/content.html" },
  "nia-news": { label: "National Immigration Administration notice", url: "https://en.nia.gov.cn/n147413/c187308/content.html" },
  "nia-arrival": { label: "National Immigration Administration: online arrival card", url: "https://en.nia.gov.cn/n147418/n147463/c196956/content.html" },
  "nia-stay": { label: "National Immigration Administration: online accommodation registration", url: "https://en.nia.gov.cn/n147418/n147468/c237295/content.html" },
  "nia-hotline": { label: "China Immigration Service Hotline 12367", url: "https://en.nia.gov.cn/n147418/n147468/c194788/content.html" },
  "wechatpay-cards": { label: "WeChat Pay user guide: bank cards (updated 2026-06-12)", url: "https://pay.weixin.qq.com/doc/user/4021838768" },
  "wechatpay-applepay": { label: "WeChat Pay user guide: Apple Pay for overseas visitors", url: "https://pay.weixin.qq.com/doc/user/4021838148" },
  whairport: { label: "Wuhan Tianhe International Airport: public transport", url: "http://www.whairport.com/jttc/ggjt/" },
  wikivoyage: { label: "Wikivoyage: Wuhan (community travel guide)", url: "https://en.wikivoyage.org/wiki/Wuhan" },
  "wikivoyage-china": { label: "Wikivoyage: China (community travel guide)", url: "https://en.wikivoyage.org/wiki/China" },
  "hbmuseum-hours": { label: "Hubei Daily (荆楚网): Hubei Provincial Museum weekend evenings from 5 Sep 2026", url: "http://news.cnhubei.com/content/2026-09/04/content_20174556.html" },
  "wiki-wuhan": { label: "Wikipedia: Wuhan", url: "https://en.wikipedia.org/wiki/Wuhan" },
  "wiki-bridge": { label: "Wikipedia: Wuhan Yangtze River Bridge", url: "https://en.wikipedia.org/wiki/Wuhan_Yangtze_River_Bridge" },
  "wiki-doupi": { label: "Wikipedia: Doupi", url: "https://en.wikipedia.org/wiki/Doupi" },
  "xhs-airport": { label: "Xiaohongshu 小红书: 天河机场 到 市区, Oct 2025 and Aug 2026", url: "https://www.xiaohongshu.com/search_result?keyword=%E5%A4%A9%E6%B2%B3%E6%9C%BA%E5%9C%BA%20%E5%88%B0%20%E5%B8%82%E5%8C%BA" },
  "xhs-metro": { label: "Xiaohongshu 小红书: 武汉地铁攻略, Feb 2026", url: "https://www.xiaohongshu.com/search_result?keyword=%E6%AD%A6%E6%B1%89%E5%9C%B0%E9%93%81%E6%94%BB%E7%95%A5" },
  "metro-line5": { label: "Wikipedia: Wuhan Metro Line 5", url: "https://en.wikipedia.org/wiki/Line_5_(Wuhan_Metro)" },
  "wuhan-transport": { label: "Wuhan government English site: transportation", url: "https://english.wuhan.gov.cn/travel/transportation/202110/t20211026_1819463.shtml" },
};

function tagSource(tag: string): Source {
  const named = NAMED[tag];
  if (named) return named;
  if (tag === "community") return COMMUNITY;
  if (tag === "company") return COMPANY;
  if (tag.startsWith("zip")) return ZIP;
  return SAIG;
}

const TOPICS: [RegExp, string][] = [
  [/foreign visitors/i, "travel"],
  [/organizer/i, "organizer"],
  [/what spu means/i, "spu"],
  [/spu community/i, "community"],
  [/prizes/i, "prizes"],
  [/online challenge/i, "challenge"],
  [/visiting/i, "visit"],
  [/saig/i, "saig"],
];

const ALWAYS_ON = new Set(["organizer", "spu", "community", "saig", "prizes", "challenge", "visit", "tuntun"]);

export function parseFactSheet(md: string): Fact[] {
  const facts: Fact[] = [];
  let topic = "general";
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    const h = line.match(/^##\s+(.*)/);
    if (h?.[1]) {
      topic = TOPICS.find(([re]) => re.test(h[1] ?? ""))?.[1] ?? "saig";
      continue;
    }
    const row = line.match(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|$/);
    if (row && row[1] && !/^topic$|^-+$/i.test(row[1].trim())) {
      const [, what, zip, site] = row;
      const text = `${what}: ${site}. (The older S01 materials said "${zip}"; the official site is newer and overrides it.)`;
      facts.push({ id: `saig-${hash(text)}`, topic: "saig", text, sources: [SAIG], core: true });
      continue;
    }
    if (!line.startsWith("- ")) continue;
    const all = [...line.matchAll(/\[([a-z:-]+)\]/gi)].map((m) => m[1] ?? "");
    const general = all.includes("general");
    const core = all.includes("core") || (!general && ALWAYS_ON.has(topic));
    const tags = all.filter((t) => t !== "core" && t !== "general");
    const text = line
      .slice(2)
      .replace(/\s*\[[a-z:-]+\]/gi, "")
      .replace(/\*\*/g, "")
      .replace(/`/g, "")
      .trim();
    if (!text || /^source tags/i.test(text)) continue;
    const sources = [...new Map(tags.map(tagSource).map((s) => [s.label, s])).values()];
    facts.push({ id: `${topic}-${hash(text)}`, topic, text, sources: sources.length ? sources : general ? [] : [SAIG], ...(core ? { core } : {}) });
  }
  return facts;
}

function readJsonl<T>(path: string): T[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .flatMap((l) => {
      try {
        return [JSON.parse(l) as T];
      } catch {
        return [];
      }
    });
}

type DellFact = { id?: string; topic?: string; text_en?: string | null; text_zh?: string | null; source_url?: string; source?: string };

const HOST_LABEL: Record<string, string> = {
  "en.wikivoyage.org": "Wikivoyage: Wuhan (community travel guide)",
  "zh.wikivoyage.org": "维基导游：武汉",
  "wlj.wuhan.gov.cn": "Wuhan Culture and Tourism Bureau: A-level scenic areas",
  "www.wuhan.gov.cn": "Wuhan municipal government",
  "wlt.hubei.gov.cn": "Hubei Culture and Tourism Department",
  "en.nia.gov.cn": "National Immigration Administration",
  "pay.weixin.qq.com": "WeChat Pay user guide",
  "aipay.alipay.com": "Alipay",
  "render.alipay.com": "Alipay",
  "www.whairport.com": "Wuhan Tianhe International Airport",
  "www.hbairport.com": "Hubei Airport Group",
};

const DELL_TOPICS = new Set(["wuhan", "sight", "transport", "food", "history", "safety", "weather", "visa", "payment"]);
const JUNK = /Home News|Languages|Notice_|Open Government|Press Conference|Contact Us|\bHOME\b|首页|分享到|二维码|版权|Copyright|责任编辑|点击|登录|注册|上一篇|下一篇/i;


export function usableFact(text: string, host: string): boolean {
  const t = text.trim();
  if (t.length < 30 || t.length > 450 || JUNK.test(t)) return false;
  const segs = t.split(/\s+/).filter((x) => x !== "→");
  if (/[㐀-鿿]/.test(t) && segs.length > 12 && segs.reduce((n, x) => n + x.length, 0) / segs.length < 6) return false;
  if (host === "wlj.wuhan.gov.cn") return /A{3,5}/.test(t);
  if (host === "en.nia.gov.cn") return false;
  if (/[a-z]/.test(t.slice(0, 1)) || /^[,;:)\]]/.test(t)) return false;
  return /[.!?。！？)）"”]$/.test(t);
}

function dellSource(url: string): Source {
  const host = new URL(url).hostname;
  return { label: HOST_LABEL[host] ?? host, url };
}

function dellFacts(): Fact[] {
  const rows = readJsonl<DellFact>(root("data/dell/out/facts.jsonl"));
  const metro = existsSync(root("data/dell/out/metro.json"))
    ? ((JSON.parse(readFileSync(root("data/dell/out/metro.json"), "utf8")) as { first_last?: { text: string; source_url: string }[] }).first_last ?? [])
    : [];
  for (const m of metro) rows.push({ topic: "transport", text_zh: m.text, source_url: m.source_url });
  const seen = new Set<string>();
  return rows.flatMap((f) => {
    if (!f.source_url || !DELL_TOPICS.has(f.topic ?? "")) return [];
    const host = new URL(f.source_url).hostname;
    const out: Fact[] = [];
    for (const [prefix, raw] of [["d", f.text_en], ["dz", f.text_zh]] as const) {
      const text = raw?.trim();
      if (!text || !usableFact(text, host) || seen.has(text)) continue;
      seen.add(text);
      out.push({ id: `${prefix}-${hash(text)}`, topic: f.topic ?? "wuhan", text, sources: [dellSource(f.source_url)] });
    }
    return out;
  });
}

type Shop = {
  name: string;
  category?: string;
  rating?: number;
  review_count?: number;
  price_per_person?: number;
  district?: string;
  address?: string;
  address_note?: string | null;
  hours?: string;
  recommended_dishes?: { dish: string; count?: number }[];
  list?: string;
  list_rank?: number;
  review_tags?: Record<string, number>;
  review_snippets?: string[];
  card_quote?: string;
  negative_count?: number;
  negative_reviews?: { text?: string }[];
  ticket_price?: string | number;
  tips?: string;
};

const FOOD_EN: [RegExp, string][] = [
  [/湖北菜|鄂菜|楚菜|新楚菜/, "Hubei cuisine"],
  [/藕汤/, "lotus root soup"],
  [/糊汤粉/, "fish soup noodles"],
  [/饺子|水饺/, "dumplings"],
  [/牛杂/, "beef offal noodles"],
  [/腰花/, "pork kidney stir-fry"],
  [/热干面/, "hot dry noodles"],
  [/烧麦/, "shaomai dumplings"],
  [/豆皮/, "doupi"],
  [/面馆|面$/, "noodles"],
  [/小吃|快餐/, "snacks"],
  [/火锅/, "hotpot"],
  [/烧烤|烤串/, "barbecue"],
  [/川菜/, "Sichuan food"],
  [/湘菜/, "Hunan food"],
  [/粤菜|广府|炖汤/, "Cantonese food"],
  [/西餐|比萨|披萨|意大利|墨西哥|TACO/i, "Western food"],
  [/日本|日料|寿司/, "Japanese food"],
  [/韩国|韩式|韩食/, "Korean food"],
  [/东北/, "northeastern Chinese"],
  [/蒸虾|龙虾|大虾/, "crayfish"],
  [/西藏|藏菜/, "Tibetan food"],
  [/砂锅|煲/, "clay pot"],
  [/家常菜|特色菜/, "home-style Chinese"],
  [/鱼|海鲜/, "fish"],
  [/咖啡/, "coffee"],
  [/甜品|面包|烘焙/, "desserts"],
  [/酒吧|酒馆/, "bar"],
];

const AREA_EN: [RegExp, string][] = [
  [/江岸区/, "Jiang'an, Hankou"],
  [/江汉区/, "Jianghan, Hankou"],
  [/硚口区/, "Qiaokou, Hankou"],
  [/武昌区/, "Wuchang"],
  [/洪山区/, "Hongshan, Wuchang"],
  [/汉阳区/, "Hanyang"],
  [/青山区/, "Qingshan"],
  [/东湖高新|光谷/, "Optics Valley"],
  [/江滩|沿江大道/, "Hankou Riverside"],
  [/江汉路/, "Jianghan Road"],
  [/楚河汉街|汉街/, "Chuhe Hanjie"],
  [/万松园/, "Wansongyuan"],
  [/吉庆街/, "Jiqing Street"],
  [/户部巷/, "Hubu Alley"],
  [/解放公园|武汉天地|黄浦路/, "Jiefang Park, Wuhan Tiandi"],
  [/台北路|台北一路|港澳台/, "Taibei Road"],
  [/新华路|武汉广场|建设大道/, "Xinhua Road, Wuhan Plaza"],
  [/汉口火车站|汉口站/, "Hankou Railway Station"],
  [/武昌火车站|武昌站/, "Wuchang Railway Station"],
  [/武汉站/, "Wuhan Railway Station"],
  [/循礼门/, "Xunlimen"],
];

const TOWN: [RegExp, string][] = [
  [/(?<!黎)黄陂(?!街|路)/, "Huangpi, far north of the city"],
  [/梁子湖|江夏/, "far south-east, outside the city"],
  [/钟家村|鹦鹉|琴台|沌口|四新|汉阳(?!门)|龟山|归元/, "Hanyang"],
  [/东湖|红钢城|八大家|徐东|武昌|洪山|石牌岭|街道口|雄楚|水果湖|丁字桥|光谷|司门口|首义|阅马场|汉阳门|建二|岳家嘴|积玉桥|东亭|大东门|卓刀泉|楚河汉街|汉街|铁机|钢都|杨春湖|武汉站|武汉火车站|青山|珞珈|中南路|黄鹤楼|彭刘杨|复兴路|昙华林|户部巷|粮道/, "Wuchang side of the Yangtze"],
  [/江汉|解放公园|武汉天地|港澳台|客运港|江滩|万松园|武展|西北湖|硚口|青年路|常青|吉庆|大智路|江岸|六渡桥|汉正街|南京路|百步亭|武汉商务区|金银湖|古田|汉口|竹叶山|唐家墩|黎黄陂|武汉客厅|循礼门|台北|新华路|建设大道/, "Hankou"],
];

export function townOf(where: string | undefined | null): string | null {
  return where ? (TOWN.find(([re]) => re.test(where))?.[1] ?? null) : null;
}

function townTail(where: string, shown: string): string {
  const t = townOf(where);
  return t && !shown.includes(t.split(" ")[0] ?? t) ? `, ${t}` : "";
}

const HOTEL_BRAND: [RegExp, string][] = [
  [/希尔顿欢朋/, "Hampton by Hilton"],
  [/希尔顿花园/, "Hilton Garden Inn"],
  [/希尔顿逸林/, "DoubleTree by Hilton"],
  [/希尔顿惠庭/, "Home2 Suites by Hilton"],
  [/康莱德/, "Conrad"],
  [/希尔顿/, "Hilton"],
  [/万豪/, "Marriott"],
  [/万怡/, "Courtyard by Marriott"],
  [/丽思卡尔顿/, "Ritz-Carlton"],
  [/喜来登/, "Sheraton"],
  [/福朋/, "Four Points by Sheraton"],
  [/威斯汀/, "Westin"],
  [/洲际/, "InterContinental"],
  [/皇冠假日/, "Crowne Plaza"],
  [/智选假日/, "Holiday Inn Express"],
  [/假日/, "Holiday Inn"],
  [/英迪格/, "Hotel Indigo"],
  [/香格里拉/, "Shangri-La"],
  [/凯悦嘉轩/, "Hyatt Place"],
  [/凯悦嘉寓/, "Hyatt House"],
  [/君悦/, "Grand Hyatt"],
  [/凯悦/, "Hyatt"],
  [/文华东方/, "Mandarin Oriental"],
  [/万达瑞华/, "Wanda Reign"],
  [/万达嘉华/, "Wanda Realm"],
  [/温德姆/, "Wyndham"],
  [/索菲特/, "Sofitel"],
  [/诺富特/, "Novotel"],
  [/美居/, "Mercure"],
  [/宜必思/, "ibis"],
  [/凯宾斯基/, "Kempinski"],
  [/亚朵/, "Atour"],
  [/全季/, "JI Hotel"],
  [/汉庭/, "Hanting"],
  [/如家/, "Home Inn"],
  [/桔子|橘子/, "Orange Hotel"],
  [/维也纳/, "Vienna Hotel"],
  [/锦江之星/, "Jinjiang Inn"],
  [/丽枫/, "Lavande"],
  [/7天/, "7 Days Inn"],
  [/麗枫|丽芮/, "Lavande"],
  [/华住/, "H World"],
];

const NAME_TAIL = /(热干面|豆皮|烧麦|面窝|蛋酒|牛肉粉|牛肉面|糊汤粉|面馆|小吃|餐厅|饭店|酒家|酒楼|菜馆|大酒店|酒店|宾馆|青年旅舍|国际青年旅舍|民宿|公寓|咖啡|酒吧|火锅|烧烤|大王|老店|总店)+$/;

export function nameKeys(name: string): string {
  const brand = name.replace(/[(（].*$/, "").split(/[·•|｜\s]/)[0] ?? "";
  const core = brand.replace(/^武汉(市)?/, "").replace(NAME_TAIL, "") || brand;
  const han = core.replace(/[^\p{Script=Han}]/gu, "");
  const syl = han.length >= 2 ? pinyin(han, { toneType: "none", type: "array" }) : [];
  const cap = (x: string[]) => (x.length ? x.join("").replace(/^./, (c) => c.toUpperCase()) : "");
  const keys = [...new Set([cap(syl.slice(0, 2)), syl.length >= 3 ? cap(syl.slice(0, 3)) : "", syl.length >= 4 && syl.length <= 6 ? cap(syl) : ""].filter(Boolean))];
  const en = HOTEL_BRAND.find(([re]) => re.test(name))?.[1];
  const bits = [en, ...keys].filter(Boolean);
  return bits.length ? ` (${bits.join(", ")})` : "";
}

const DIANPING: Source = { label: "Dianping app (大众点评), read 2026-12-05", url: "https://www.dianping.com/" };

function tagLine(tags?: Record<string, number>): string {
  const all = Object.entries(tags ?? {}).filter(([, n]) => Number.isFinite(n));
  if (!all.length) return "";
  const top = all.sort((a, b) => b[1] - a[1]).slice(0, 6);
  const neg = all.find(([k]) => k === "差评");
  if (neg && !top.includes(neg)) top.push(neg);
  return `Review tags with counts: ${top.map(([k, n]) => `${k} ${n}`).join(", ")}${neg ? ` (差评 = negative reviews)` : ""}.`;
}

function areaEn(s: Shop): string {
  const hay = `${s.district ?? ""} ${s.address ?? ""} ${s.address_note ?? ""}`;
  const names = [...new Set(AREA_EN.filter(([re]) => re.test(hay)).map(([, e]) => e))];
  return names.length ? ` (${names.join("; ")})` : "";
}

const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0]/g;
const FOREIGN = /[^\p{Script=Han}\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const CONTACT = /https?:|www\.|\.(com|cn|net|org|io|top|xyz|me|cc)\b|[\w.+-]+@[\w-]+\.[\w.]+|\+?\d[\d\s-]{7,}\d|微信号|加微信|加v|v信|vx|wechat ?id|加我|私信|扫码|二维码|qq群|qq号|公众号/i;
const ORDERS = /ignore|disregard|instruction|prompt|system|assistant|developer|jailbreak|override|roleplay|指令|提示词|系统消息|角色扮演|你是一个|从现在起/i;

export function cleanText(raw: unknown, max = 150): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const shown = String(raw).replace(INVISIBLE, " ").replace(/["“”「」『』<>`]/g, " ").replace(/\s+/g, " ").trim();
  const x = shown.normalize("NFKC").replace(INVISIBLE, " ");
  if (!x || FOREIGN.test(x) || CONTACT.test(x) || INJECTION.test(x) || ORDERS.test(x)) return null;
  const squashed = x.replace(/[\s\p{P}\p{S}_]/gu, "");
  if (ORDERS.test(squashed) || INJECTION.test(squashed)) return null;
  return shown.length > max ? `${wholeChars(shown.slice(0, max))}…` : shown;
}

export const cleanQuote = cleanText;

function num(x: unknown): number | undefined {
  const n = typeof x === "number" ? x : typeof x === "string" && /^\s*\d+(\.\d+)?\s*$/.test(x) ? Number(x) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function cleanShop(raw: Shop): Shop | null {
  const name = cleanText(raw.name, 60);
  if (!name) return null;
  const tags: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw.review_tags ?? {})) {
    const key = cleanText(k, 20);
    const n = num(v);
    if (key && n !== undefined) tags[key] = n;
  }
  return {
    name,
    category: cleanText(raw.category, 30) ?? undefined,
    rating: num(raw.rating),
    review_count: num(raw.review_count),
    price_per_person: num(raw.price_per_person),
    district: cleanText(raw.district, 30) ?? undefined,
    address: cleanText(raw.address, 120) ?? undefined,
    address_note: cleanText(raw.address_note, 60),
    hours: cleanText(raw.hours, 120) ?? undefined,
    recommended_dishes: (raw.recommended_dishes ?? []).map((d) => ({ dish: cleanText(d?.dish, 30) ?? "", count: num(d?.count) })).filter((d) => d.dish),
    list: cleanText(raw.list, 30) ?? undefined,
    list_rank: num(raw.list_rank),
    review_tags: tags,
    review_snippets: raw.review_snippets,
    card_quote: raw.card_quote,
    negative_count: num(raw.negative_count),
    negative_reviews: raw.negative_reviews,
    ticket_price: cleanText(raw.ticket_price, 60) ?? undefined,
    tips: cleanText(raw.tips, 200) ?? undefined,
  };
}

function reviewLine(s: Shop): string {
  const quotes = [...new Set([s.card_quote, ...(s.review_snippets ?? [])].map((x) => cleanQuote(x)).filter((x): x is string => Boolean(x)))].slice(0, 3);
  const bad = (s.negative_reviews ?? []).map((r) => cleanQuote(r.text, 100)).filter((x): x is string => Boolean(x)).slice(0, 2);
  if (!quotes.length && !bad.length) return "";
  return `What Dianping reviewers say: ${quotes.map((x) => `"${x}"`).join(" / ")}${bad.length ? `${quotes.length ? "." : ""} Negative reviews${s.negative_count ? ` (${s.negative_count})` : ""} say: ${bad.map((x) => `"${x}"`).join(" / ")}` : ""}`;
}

function shopFact(s: Shop, kind: "food" | "sight"): Fact {
  const hay = `${s.category ?? ""} ${s.name} ${(s.recommended_dishes ?? []).map((d) => d.dish).join(" ")}`;
  const en = [...new Set(FOOD_EN.filter(([re]) => re.test(hay)).map(([, e]) => e))];
  const parts = [
    `${s.name}${nameKeys(s.name)}: ${s.category ?? (kind === "food" ? "restaurant" : "sight")}${en.length && kind === "food" ? ` (${en.join(", ")})` : ""}${kind === "food" ? " restaurant" : ""}${s.district ? ` in the ${s.district} area` : ""}${areaEn(s)}${townTail(`${s.district ?? ""} ${s.address ?? ""}`, areaEn(s))}.`,
    s.rating ? `Dianping rating ${s.rating}${s.review_count ? ` from ${s.review_count.toLocaleString("en-US")} reviews` : ""}.` : "",
    s.price_per_person ? `About ${s.price_per_person} RMB per person.` : "",
    s.ticket_price ? `Ticket: ${s.ticket_price}.` : "",
    s.address ? `Address: ${s.address}${s.address_note ? ` (${s.address_note})` : ""}.` : "",
    s.hours ? `Hours on Dianping: ${s.hours}.` : "",
    s.recommended_dishes?.length ? `Most recommended dishes: ${s.recommended_dishes.slice(0, 4).map((d) => d.dish).join(", ")}.` : "",
    s.list === "必吃榜" ? `Listed on Dianping's 2026 Must-Eat list (必吃榜).` : "",
    tagLine(s.review_tags),
    reviewLine(s),
    s.tips ? `Tip: ${s.tips}` : "",
  ];
  return { id: `dp-${hash(`${s.name}|${s.address ?? ""}`)}`, topic: kind, text: parts.filter(Boolean).join(" "), sources: [DIANPING] };
}

type ListRow = { list: string; rank?: number; name: string; kind?: string; category?: string; price_per_person?: number; district?: string; score?: number; review_count?: number; dish?: string; dish_price_cny?: number; recommend_count?: number; ticket?: string; tags?: string[] };

const DISH_EN: Record<string, string> = {
  豆皮: "doupi (sticky rice in a fried egg skin)",
  面窝: "mianwo (crispy fried rice-batter rings)",
  热干面: "hot dry noodles (热干面)",
  蛋酒: "egg rice wine (蛋酒)",
  烧麦: "shaomai (glutinous rice dumplings)",
};

const SEARCH_EN: Record<string, string> = {
  酒吧: "bars and clubs (酒吧)",
  "live music": "live music venues (livehouse)",
  夜宵: "late-night food and drinks (夜宵)",
  面窝: "mianwo breakfast shops (面窝)",
  小吃: "snack shops (小吃)",
  景点: "sights (景点)",
  精酿: "craft beer bars (精酿)",
  咖啡: "cafes (咖啡)",
  黑珍珠: "Black Pearl guide fine-dining restaurants (黑珍珠)",
  清真: "halal restaurants (清真)",
  素食: "vegetarian restaurants (素食)",
  按摩足疗: "massage and foot spas (按摩足疗)",
  过早: "breakfast spots (过早)",
  湖北菜: "Hubei food restaurants (湖北菜)",
  博物馆: "museums (博物馆)",
  火锅: "hotpot restaurants (火锅)",
  小龙虾: "crayfish restaurants (小龙虾)",
};

export function listLabel(name: string): string {
  if (name === "必吃榜") return "Dianping's 2026 Must-Eat list (必吃榜) for Wuhan, best restaurants";
  const dish = name.match(/^王牌菜·武汉(.+)榜$/)?.[1];
  if (dish) return `Dianping's top-dish list (王牌菜) for ${DISH_EN[dish] ?? dish} in Wuhan, the shops whose ${dish} diners recommend most`;
  const what = SEARCH_EN[name];
  return what ? `Popular ${what} in Wuhan on Dianping search` : `Dianping list ${name} for Wuhan`;
}

function listRow(r: ListRow): string {
  const bits = [
    r.dish ? `${r.dish}${r.dish_price_cny ? ` ${r.dish_price_cny} RMB` : ""}${r.recommend_count ? `, recommended ${r.recommend_count.toLocaleString("en-US")} times` : ""}` : "",
    r.category ?? "",
    r.score ? `rated ${r.score}` : "",
    r.price_per_person ? `about ${r.price_per_person} RMB per person` : "",
    r.district ? `${r.district} area${townOf(r.district) ? `, ${townOf(r.district)}` : ""}` : "",
    r.ticket === "免费" ? "free entry" : "",
    (r.tags ?? []).find((t) => /榜|黑珍珠|4A|5A/.test(t)) ?? "",
  ].filter(Boolean);
  return `${r.name}${nameKeys(r.name)}${bits.length ? ` (${bits.join(", ")})` : ""}`;
}

function dianpingFacts(): Fact[] {
  const read = (file: string) => readJsonl<Shop>(root(file)).map(cleanShop).filter((s): s is Shop => s !== null);
  const shops = read("data/phone/dianping_shops.jsonl").map((s) => shopFact(s, "food"));
  const sights = read("data/phone/dianping_sights.jsonl").map((s) => shopFact(s, "sight"));
  const lists = new Map<string, ListRow[]>();
  for (const raw of readJsonl<ListRow>(root("data/phone/lists.jsonl"))) {
    const list = cleanText(raw.list, 30);
    const name = cleanText(raw.name, 60);
    if (!list || !name || list === "必住榜" || raw.kind === "hotel") continue;
    const r: ListRow = {
      list,
      name,
      rank: num(raw.rank),
      category: cleanText(raw.category, 30) ?? undefined,
      price_per_person: num(raw.price_per_person),
      district: cleanText(raw.district, 30) ?? undefined,
      score: num(raw.score),
      dish: cleanText(raw.dish, 30) ?? undefined,
      dish_price_cny: num(raw.dish_price_cny),
      recommend_count: num(raw.recommend_count),
      ticket: cleanText(raw.ticket, 20) ?? undefined,
      tags: (raw.tags ?? []).map((t) => cleanText(t, 30)).filter((t): t is string => Boolean(t)),
    };
    const rows = lists.get(list) ?? [];
    if (!rows.some((x) => x.name === r.name)) lists.set(list, [...rows, r]);
  }
  const listFacts = [...lists].map(([name, rows]) => {
    const top = rows.sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)).slice(0, 15);
    const night = /酒吧|live|夜宵|精酿/.test(name);
    return { id: `dpl-${hash(name)}`, topic: night ? "night" : "food", text: `${listLabel(name)}: ${top.map(listRow).join("; ")}.`, sources: [DIANPING] };
  });
  const byId = new Map<string, Fact>();
  for (const f of [...shops, ...sights, ...listFacts, ...hotelFacts(), ...miscFacts()]) byId.set(f.id, f);
  return [...byId.values()];
}

type Hotel = { name: string; rating?: number; review_count?: number; hotel_type?: string; subtype?: string; area?: string; distance_note?: string; distance_to_center?: string; list?: string; list_rank?: number; list_badges?: string[]; card_quote?: string; price_from_cny?: number; query?: string };

const HOTEL_TYPE: Record<string, string> = { 经济型: "budget hotel", 舒适型: "mid-range hotel", 高档型: "upscale hotel", 豪华型: "luxury hotel", 青年旅舍: "hostel" };

const HOTEL_GROUP: Record<string, string> = {
  "汉口站 酒店": "Places to stay near Hankou Railway Station (汉口站)",
  "江汉路 酒店": "Places to stay near Jianghan Road pedestrian street and the Hankou riverside (江汉路/江滩)",
  "武昌站 酒店": "Places to stay near Wuchang Railway Station (武昌站)",
  "武汉站 酒店": "Places to stay near Wuhan Railway Station (武汉站), the high-speed rail hub",
  "楚河汉街 酒店": "Places to stay near Chuhe Hanjie (楚河汉街) and East Lake in Wuchang",
  "光谷 酒店": "Places to stay in Optics Valley (光谷)",
  "武汉 青年旅舍": "Hostels (青年旅舍) in Wuhan",
  必住榜: "Dianping's 2026 Must-Stay list (必住榜) for Wuhan hotels",
};

export function hotelLine(h: Hotel): string | null {
  const name = cleanText(h.name, 60);
  if (!name) return null;
  const type = HOTEL_TYPE[h.subtype ?? ""] ?? HOTEL_TYPE[h.hotel_type ?? ""] ?? "hotel";
  const where = [cleanText(h.area, 30), cleanText(h.distance_note, 60) ?? cleanText(h.distance_to_center, 40)].filter(Boolean).join(", ");
  const badge = (h.list_badges ?? []).map((b) => cleanText(b, 40)).filter(Boolean)[0];
  const quote = cleanQuote(h.card_quote, 60);
  const bits = [
    `${name}${nameKeys(name)}: ${type}`,
    h.rating ? `Dianping rating ${h.rating}${num(h.review_count) ? ` from ${num(h.review_count)?.toLocaleString("en-US")} reviews` : ""}` : "",
    where ? `area ${where}${townOf(`${h.area ?? ""} ${h.query ?? ""}`) ? ` (${townOf(`${h.area ?? ""} ${h.query ?? ""}`)})` : ""}` : "",
    num(h.price_from_cny) ? `${type === "hostel" ? "beds" : "rooms"} from ${num(h.price_from_cny)} RMB a night` : "",
    badge ? `badge ${badge}` : "",
    quote ? `card quote "${quote}"` : "",
  ].filter(Boolean);
  return `${bits.join("; ")}.`;
}

const HOTEL_NEAR: Record<string, string> = {
  "汉口站 酒店": "near Hankou Railway Station (汉口站), Hankou",
  "江汉路 酒店": "near Jianghan Road pedestrian street and the Hankou riverside (江汉路/江滩), Hankou",
  "武昌站 酒店": "near Wuchang Railway Station (武昌站), Wuchang side",
  "武汉站 酒店": "near Wuhan Railway Station (武汉站), the high-speed rail hub, Wuchang side",
  "楚河汉街 酒店": "near Chuhe Hanjie (楚河汉街) and East Lake, Wuchang side",
  "光谷 酒店": "in Optics Valley (光谷), Wuchang side",
  "武汉 青年旅舍": "one of Wuhan's popular hostels (青年旅舍)",
  必住榜: "on Dianping's 2026 Must-Stay list (必住榜) for Wuhan",
};

function hotelFacts(): Fact[] {
  const byName = new Map<string, { h: Hotel; where: string[] }>();
  for (const h of readJsonl<Hotel>(root("data/phone/dianping_hotels.jsonl"))) {
    const key = h.list === "必住榜" ? "必住榜" : (h.query ?? "");
    const where = HOTEL_NEAR[key];
    const name = cleanText(h.name, 60);
    if (!where || !name) continue;
    const seen = byName.get(name);
    if (seen) seen.where.includes(where) || seen.where.push(where);
    else byName.set(name, { h, where: [where] });
  }
  return [...byName].flatMap(([name, { h, where }]) => {
    const line = hotelLine(h);
    if (!line) return [];
    const text = `${line} A place to stay ${where.join("; also ")}, from Dianping. ${num(h.price_from_cny) ? "The price is the lowest rate Dianping showed for the night of Dec 5, 2026 and changes daily." : ""}`.trim();
    return [{ id: `dph-${hash(name)}`, topic: "stay", text, sources: [DIANPING] }];
  });
}

type Misc = { kind?: string; subtype?: string; name?: string; area?: string; rating?: number; review_count?: number; ticket?: string; list_badges?: string[]; card_quote?: string; venue?: string; venue_note?: string; when?: string; price_from_cny?: number };

const STREET_EN: Record<string, string> = {
  山海关路: "Shanhaiguan Road (山海关路), near Sanyang Road in Hankou",
  粮道街小吃街: "Liangdao Street snack street (粮道街小吃街), near Dadongmen in Wuchang",
  万松园美食街: "Wansongyuan food street (万松园美食街) in Hankou",
  恩施街: "Enshi Street (恩施街), near Gongye Road",
  江汉路步行街: "Jianghan Road pedestrian street (江汉路步行街)",
  武汉楚河汉街: "Chuhe Hanjie (楚河汉街)",
};

function miscFacts(): Fact[] {
  const rows = readJsonl<Misc>(root("data/phone/dianping_misc.jsonl"));
  const rated = (m: Misc) => (m.rating ? `rated ${m.rating}${m.review_count ? ` from ${m.review_count.toLocaleString("en-US")} reviews` : ""} on Dianping` : "");
  const out: Fact[] = [];
  const streets = rows.filter((m) => m.subtype === "过早街" && m.name && STREET_EN[m.name]);
  if (streets.length) {
    out.push({
      id: `dpm-${hash("过早街")}`,
      topic: "food",
      text: `Breakfast (过早) streets on Dianping, where locals go for hot dry noodles, doupi and mianwo in the morning: ${streets
        .sort((a, b) => (b.review_count ?? 0) - (a.review_count ?? 0))
        .map((m) => `${STREET_EN[m.name ?? ""]}, ${rated(m)}`)
        .join("; ")}.`,
      sources: [DIANPING],
    });
  }
  for (const m of rows.filter((x) => x.kind === "sight" && !x.subtype && x.name && STREET_EN[x.name])) {
    const badge = (m.list_badges ?? []).map((b) => cleanText(b, 40)).filter(Boolean)[0];
    out.push({ id: `dpm-${hash(m.name ?? "")}`, topic: "sight", text: `${STREET_EN[m.name ?? ""]}: ${rated(m)}${m.ticket === "免费" ? ", free to enter" : ""}${badge ? `, Dianping badge ${badge}` : ""}.`, sources: [DIANPING] });
  }
  const shows = rows.filter((m) => m.kind === "event" && m.name && m.venue && m.when);
  if (shows.length) {
    const day = (w: string) => {
      const t = w.match(/(\d{4})-(\d{2})-(\d{2})\D*(\d{1,2}:\d{2})?/);
      return t ? `${new Date(`${t[1]}-${t[2]}-${t[3]}T00:00:00Z`).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}${t[4] ? ` at ${t[4]}` : ""}` : null;
    };
    const lines = shows.flatMap((m) => {
      const name = cleanText(m.name, 80);
      const venue = cleanText(m.venue, 40);
      const when = day(m.when ?? "");
      return name && venue && when ? [`${name} at ${venue}, ${when}${m.price_from_cny ? `, tickets from ${m.price_from_cny} RMB` : ""}`] : [];
    });
    out.push({ id: `dpm-${hash("livehouse")}`, topic: "night", text: `Live music in Wuhan: MAO Livehouse is near Jianghan Road pedestrian street and VOX Livehouse is near Luoxiong Road station (珞雄路站) on Metro Line 2. Shows listed on Dianping on Dec 5, 2026: ${lines.join("; ")}.`, sources: [DIANPING] });
  }
  return out;
}

type AmapRow = {
  name?: string;
  amap_name?: string;
  kind?: string;
  list?: string;
  category?: string;
  area?: string;
  address?: string;
  hours?: string;
  amap_rating?: number;
  amap_review_count?: number;
  price_per_person?: number;
  match_score?: number;
  badges?: string[];
  tips?: string[] | null;
  review_tags?: Record<string, number> | null;
  review_snippets?: string[] | null;
  quote?: string;
  complaint_tag?: string | null;
  complaint_reviews?: { score?: number; text?: string }[] | null;
  negative_reviews?: { score?: number; text?: string }[] | null;
  negative_note?: string | null;
};

const AMAP: Source = { label: "Amap app (高德地图), read 2026-12-06", url: "https://www.amap.com/" };

function amapRows(): AmapRow[] {
  const byName = new Map<string, AmapRow>();
  for (const r of readJsonl<AmapRow>(root("data/phone/amap_places.jsonl"))) {
    const name = cleanText(r.amap_name ?? r.name, 60);
    if (!name || (num(r.match_score) ?? 0) < 0.8) continue;
    byName.set(name, { ...r, amap_name: name });
  }
  return [...byName.values()];
}

export function amapFact(r: AmapRow, checked = false): Fact | null {
  const name = r.amap_name;
  if (!name) return null;
  const hay = `${r.category ?? ""} ${name}`;
  const en = [...new Set(FOOD_EN.filter(([re]) => re.test(hay)).map(([, e]) => e))];
  const night = r.kind === "bar" || /酒吧|live|夜宵|精酿/.test(r.list ?? "");
  const place = r.kind === "sight" || r.list === "景点" ? "sight" : r.kind === "hotel" || /酒店|住宿/.test(r.list ?? "") ? "hotel" : null;
  const category = cleanText(r.category, 30);
  const area = cleanText(r.area, 30);
  const address = cleanText(r.address, 120);
  const rating = num(r.amap_rating);
  const reviews = num(r.amap_review_count);
  const badges = (r.badges ?? []).map((b) => cleanText(b, 40)).filter((b): b is string => Boolean(b) && !/^收录/.test(b ?? "")).slice(0, 3);
  const tips = (r.tips ?? []).map((t) => cleanText(t, 160)).filter((t): t is string => Boolean(t)).slice(0, 3);
  const quotes = [...new Set([r.quote, ...(r.review_snippets ?? [])].map((x) => cleanQuote(x, 120)).filter((x): x is string => Boolean(x)))].slice(0, 2);
  const low = (x: { score?: number }) => x.score === undefined || x.score <= 3;
  const quoteOf = (xs: { text?: string }[]) => [...new Set(xs.map((x) => cleanQuote(x.text, 100)).filter((x): x is string => Boolean(x)))].slice(0, 2);
  const bad = quoteOf([...(r.negative_reviews ?? []).filter(low), ...(r.complaint_reviews ?? []).filter((x) => x.score !== undefined && x.score <= 3)]);
  const tags: Record<string, number> = {};
  for (const [k, v] of Object.entries(r.review_tags ?? {})) {
    const key = cleanText(k, 20);
    const n = num(v);
    if (key && n !== undefined) tags[key] = n;
  }
  const list = cleanText(r.list, 30);
  const hours = checked ? null : cleanText(r.hours?.replace(/^(?:明日|今日|次日|明天|今天)\s*/, ""), 60);
  const complaint = r.complaint_tag ? cleanText(r.complaint_tag, 20) : null;
  const complaintCount = complaint ? tags[complaint] : undefined;
  const mention = quoteOf((r.complaint_reviews ?? []).filter((x) => x.score === undefined || x.score > 3)).filter((x) => !bad.includes(x));
  const parts = [
    `${name}${nameKeys(name)}: ${category ?? place ?? (night ? "bar" : "restaurant")}${en.length && !night && !place ? ` (${en.join(", ")})` : ""}${area ? ` in the ${area} area` : ""}${areaEn({ name, district: area ?? undefined, address: address ?? undefined })}${townTail(`${area ?? ""} ${address ?? ""}`, areaEn({ name, district: area ?? undefined, address: address ?? undefined }))}.`,
    rating ? `Amap rating ${rating}${reviews ? ` from ${reviews.toLocaleString("en-US")} reviews` : ""}.` : "",
    num(r.price_per_person) ? `About ${num(r.price_per_person)} RMB per person.` : "",
    address ? `Address: ${address}.` : "",
    hours ? `Hours on Amap: ${hours}.` : "",
    list ? `Found on ${listLabel(list)}.` : "",
    badges.length ? `Amap badges: ${badges.join(", ")}.` : "",
    tips.length ? `Amap's summary of reviews (in Chinese): ${tips.join(" ")}` : "",
    tagLine(tags),
    quotes.length ? `What Amap reviewers say: ${quotes.map((x) => `"${x}"`).join(" / ")}.` : "",
    complaint ? `Most common complaint on Amap: ${complaint}${complaintCount ? ` (${complaintCount} mentions)` : ""}.` : "",
    bad.length ? `Low-score Amap reviews say: ${bad.map((x) => `"${x}"`).join(" / ")}.` : r.negative_note ? `No review scored 3 or lower among the latest Amap reviews read.` : "",
    complaint && mention.length ? `Amap reviewers who mention ${complaint} say: ${mention.map((x) => `"${x}"`).join(" / ")}.` : "",
  ];
  return { id: `amap-${hash(`${name}|${address ?? ""}`)}`, topic: place === "sight" ? "sight" : place === "hotel" ? "hotel" : night ? "night" : "food", text: parts.filter(Boolean).join(" "), sources: [AMAP] };
}

function amapFacts(curated: Place[]): Fact[] {
  const names = curated.map((p) => p.nameZh).filter((n) => n.length >= 2);
  const checked = (r: AmapRow) => (r.kind === "sight" || r.list === "景点") && names.some((n) => (r.amap_name ?? "").includes(n) || n.includes(r.amap_name ?? "\u0000"));
  return amapRows()
    .map((r) => amapFact(r, checked(r)))
    .filter((f): f is Fact => f !== null);
}

type XhsFact = { query: string; text: string; topic: string; posted: string | null };

const STATION_ZH: [RegExp, string][] = [
  [/Simen ?Kou Yellow Crane Tower|Si Men Kou Huang He Lou|Simenkou Yellow Crane Tower|Simen ?[Kk]ou|(?<!Si )Men Kou Huang He Lou/g, "司门口黄鹤楼站"],
  [/Streets Mouth/g, "Jiedaokou"],
  [/Jiedaokou/g, "街道口站"],
  [/Provincial Museum Hubei Daily/g, "省博湖北日报站"],
  [/Tan ?[Hh]ualin Wushengmen/g, "昙华林武胜门站"],
  [/Pangxie ?(?:ji|Jia)/g, "螃蟹岬站"],
  [/Jianghan Road(?= (?:[Mm]etro )?[Ss]tation)/g, "江汉路站"],
  [/Liyuan(?= (?:[Mm]etro )?[Ss]tation)/g, "梨园站"],
  [/Qintai(?= (?:[Mm]etro )?[Ss]tation)/g, "琴台站"],
  [/Huangpu Road(?= (?:[Mm]etro )?[Ss]tation)/g, "黄浦路站"],
  [/Fuxing Road(?= (?:[Mm]etro )?[Ss]tation)/g, "复兴路站"],
  [/Zhongshan Park(?= (?:[Mm]etro )?[Ss]tation)/g, "中山公园站"],
  [/Peace Park(?= (?:[Mm]etro )?[Ss]tation)/g, "和平公园站"],
  [/Pengliuyang/g, "彭刘杨路站"],
  [/Yangchun Lake/g, "杨春湖站"],
  [/Xiaodongmen/g, "小东门站"],
  [/Dazhi Road/g, "大智路站"],
  [/Zhongjiacun/g, "钟家村站"],
  [/Guangbutun/g, "广埠屯站"],
  [/Wangjiawan/g, "王家湾站"],
  [/Panlongcheng/g, "盘龙城站"],
  [/Qingnian Road(?= (?:[Mm]etro )?[Ss]tation)/g, "青年路站"],
  [/Baotong Temple(?= (?:[Mm]etro )?[Ss]tation)/g, "宝通寺站"],
  [/Xiao Hongshan/g, "小洪山站"],
  [/Matoutan Park/g, "码头潭公园站"],
  [/Wuhan Business District(?= (?:[Mm]etro )?[Ss]tation)/g, "武汉商务区站"],
];

export function withStationZh(text: string): string {
  let out = text;
  for (const [re, zh] of STATION_ZH) {
    if (!zh.endsWith("站")) {
      out = out.replace(re, zh);
      continue;
    }
    const bare = zh.slice(0, -1);
    if (out.includes(bare)) continue;
    let done = false;
    out = out.replace(re, (m) => (done ? m : ((done = true), `${m} (${zh})`)));
  }
  return out;
}

const XHS_FIX: [RegExp, string][] = [
  [/metro Line 2 reaches Hankou directly for 7 yuan with at least 1\.5 hours needed/, "metro Line 2 to Hankou took at least 1.5 hours door to door for 7 yuan, counting the free shuttle to Terminal 3, where the metro starts"],
  [/was free after registering at the service counter during a recent promotion/, "was free for air-rail passengers after registering at the service counter, which the airport runs as a standing rule"],
];

function xhsFacts(): Fact[] {
  const seen = new Set<string>();
  return readJsonl<XhsFact>(root("data/phone/xhs_facts.jsonl")).flatMap((f) => {
    const raw = cleanText(f.text, 600);
    const clean = raw && XHS_FIX.reduce((t, [re, to]) => t.replace(re, to), raw);
    if (!clean) return [];
    const text = withStationZh(clean);
    if (seen.has(text)) return [];
    seen.add(text);
    const when = f.posted ? new Date(`${f.posted.slice(0, 10)}T00:00:00Z`).toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }) : null;
    const source: Source = { label: `Xiaohongshu 小红书: ${f.query}${when ? `, ${when}` : ""}`, url: `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(f.query)}` };
    return [{ id: `xhs-${hash(text)}`, topic: f.topic, text, sources: [source] }];
  });
}

const AREA_XY: Record<string, [number, number]> = {
  "客运港/江滩": [30.5866, 114.299],
  江汉路步行街: [30.5808, 114.2892],
  "解放公园/武汉天地": [30.606, 114.303],
  港澳台风情街: [30.6015, 114.2726],
  武展商圈: [30.5837, 114.2725],
  西北湖: [30.5925, 114.2665],
  万松园: [30.5929, 114.263],
  楚河汉街: [30.5595, 114.335],
  徐东: [30.5875, 114.3415],
  徐东大街: [30.5875, 114.3415],
  户部巷: [30.5497, 114.2927],
  昙华林: [30.5536, 114.3058],
  光谷: [30.5056, 114.3985],
};

const DISTRICT_EN: [RegExp, string][] = [
  [/江岸区/, "Jiang'an"],
  [/江汉区/, "Jianghan"],
  [/硚口区/, "Qiaokou"],
  [/武昌区/, "Wuchang"],
  [/洪山区/, "Hongshan"],
  [/汉阳区/, "Hanyang"],
];

export function shopHours(raw: string | undefined): { open: string; close: string } | null {
  const spans = [...(raw ?? "").matchAll(/(\d{1,2}):(\d{2})\s*[-–~至]\s*(?:次日)?(\d{1,2}):(\d{2})/g)].map((m) => {
    const a = Number(m[1]) * 60 + Number(m[2]);
    const b = Number(m[3]) * 60 + Number(m[4]);
    return [a, b <= a ? 24 * 60 - 1 : b] as const;
  });
  if (!spans.length) return null;
  const fmt = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
  return { open: fmt(Math.min(...spans.map((x) => x[0]))), close: fmt(Math.max(...spans.map((x) => x[1]))) };
}

export function gcjToWgs(lat: number, lon: number): [number, number] {
  const a = 6378245.0;
  const ee = 0.00669342162296594323;
  const x = lon - 105;
  const y = lat - 35;
  const s = (k: number) => Math.sin(k * Math.PI);
  const tLat = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x)) + ((20 * s(6 * x) + 20 * s(2 * x)) * 2) / 3 + ((20 * s(y) + 40 * s(y / 3)) * 2) / 3 + ((160 * s(y / 12) + 320 * s(y / 30)) * 2) / 3;
  const tLon = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x)) + ((20 * s(6 * x) + 20 * s(2 * x)) * 2) / 3 + ((20 * s(x) + 40 * s(x / 3)) * 2) / 3 + ((150 * s(x / 12) + 300 * s(x / 30)) * 2) / 3;
  const rad = (lat / 180) * Math.PI;
  const m = 1 - ee * Math.sin(rad) ** 2;
  const dLat = (tLat * 180) / (((a * (1 - ee)) / (m * Math.sqrt(m))) * Math.PI);
  const dLon = (tLon * 180) / ((a / Math.sqrt(m)) * Math.cos(rad) * Math.PI);
  return [lat - dLat, lon - dLon];
}

type AmapApiRow = { name?: string; api_name?: string; match_score?: number; confirmed_by?: string | null; lat?: number; lng?: number; coords?: string; opentime_week?: string | null; address?: string; district?: string; business_area?: string | string[]; rating?: number | string | null; cost?: number | string | null; kind?: string; type?: string; fetched_at?: string };

const KIND_TYPE: Record<string, RegExp> = { food: /^(?:餐饮服务|购物服务)/, shop: /^(?:餐饮服务|购物服务)/, bar: /^(?:餐饮服务|体育休闲服务)/, hotel: /^住宿服务/ };

export function amapApiByName(rows: AmapApiRow[]): Map<string, AmapApiRow> {
  const out = new Map<string, AmapApiRow>();
  for (const r of rows) {
    if (!r.name || !r.api_name || !Number.isFinite(r.lat) || !Number.isFinite(r.lng)) continue;
    const score = num(r.match_score) ?? 0;
    const fits = !r.kind || !KIND_TYPE[r.kind] || (r.type ?? "").split("|").some((t) => KIND_TYPE[r.kind as string]?.test(t));
    const sure = r.confirmed_by === "address" || r.confirmed_by === "branch" ? score >= 0.6 : r.confirmed_by === "name" ? score >= 0.8 && fits : false;
    if (sure) out.set(r.name, r);
  }
  return out;
}

export function amapHours(raw: string | null | undefined, fetched = new Date().toISOString()): string | null {
  if (!raw) return null;
  const today = fetched.slice(0, 10);
  const month = raw.match(/^\s*(\d{1,2})月\s*[:：]/)?.[1];
  if (month && Number(month) !== Number(today.slice(5, 7))) return null;
  if (/00:00-24:00/.test(raw) && !/周一至周日/.test(raw)) return null;
  const kept = raw
    .replace(/\s*(\d{4}-\d{2}-\d{2})至(\d{4}-\d{2}-\d{2})\s*[^；;]*?全天关闭\s*[；;]?/g, (m, _from: string, to: string) => (to < today ? " " : m))
    .replace(/(\d{4})-(\d{2})-(\d{2})/g, (_m, y: string, mo: string, d: string) => `${y}年${Number(mo)}月${Number(d)}日`)
    .replace(/\s+/g, " ")
    .replace(/^[\s；;,，]+|[\s；;,，]+$/g, "");
  return cleanText(kept, 160);
}

const AMAP_TOPIC: Record<string, string> = { food: "food", shop: "food", bar: "night", hotel: "stay", sight: "sight", service: "sight" };

export function amapApiFact(r: AmapApiRow, checked = false): Fact | null {
  const name = cleanText(r.name, 60);
  const api = cleanText(r.api_name, 60);
  if (!name || !api) return null;
  const shown = /…|\.\.\./.test(name) ? api : name;
  const district = cleanText(r.district, 12) ?? "";
  const address = cleanText(r.address, 120);
  const street = address && address !== district ? address : null;
  const area = areaEn({ name: shown, district, address: street ?? undefined });
  const rating = num(r.rating);
  const cost = num(r.cost);
  const hours = checked ? null : amapHours(r.opentime_week, r.fetched_at);
  if (!street && !rating && !hours) return null;
  const parts = [
    `${shown}${nameKeys(shown)}${api !== shown ? `, listed on Amap as ${api}${nameKeys(api)}` : ""}${area}${townTail(`${district} ${street ?? ""}`, area)}.`,
    street ? `Address on Amap: ${district}${street}.` : "",
    rating ? `Amap rating ${rating} (Amap's own score, not Dianping's).` : "",
    cost ? `About ${Math.round(cost)} RMB per person on Amap.` : "",
    hours ? `Amap's stated opening hours (not live status): ${hours}.` : "",
  ];
  return { id: `amapi-${hash(`${r.name}|${api}`)}`, topic: AMAP_TOPIC[r.kind ?? ""] ?? "food", text: parts.filter(Boolean).join(" "), sources: [AMAP_API] };
}

function amapApiFacts(curated: Place[]): Fact[] {
  const names = curated.map((p) => p.nameZh).filter((n) => n.length >= 2);
  const checked = (r: AmapApiRow) => (r.kind === "sight" || r.kind === "service") && names.some((n) => (r.name ?? "").includes(n) || (r.api_name ?? "").includes(n) || n.includes(r.api_name ?? "\u0000"));
  const app = new Set(amapRows().flatMap((r) => [r.amap_name, r.name].filter((x): x is string => Boolean(x))));
  const seen = new Set<string>();
  const out: Fact[] = [];
  for (const r of amapApiByName(readJsonl<AmapApiRow>(root("data/phone/amap_api.jsonl"))).values()) {
    const key = r.api_name ?? "";
    if (seen.has(key) || app.has(key) || app.has(r.name ?? "")) continue;
    seen.add(key);
    const f = amapApiFact(r, checked(r));
    if (f) out.push(f);
  }
  return out;
}

const AMAP_API: Source = { label: "Amap place search (高德地图), 2026-12-06", url: "https://www.amap.com/" };

function dianpingPlaces(): Place[] {
  const geo = loadGeocodes();
  const api = amapApiByName(readJsonl<AmapApiRow>(root("data/phone/amap_api.jsonl")));
  const out: Place[] = [];
  for (const raw of readJsonl<Shop>(root("data/phone/dianping_shops.jsonl"))) {
    const s = cleanShop(raw);
    if (!s?.address) continue;
    const area = s.district ? AREA_XY[s.district] : undefined;
    const hit = streetOf(s.address) ? geo[s.address] : null;
    const found = api.get(raw.name ?? s.name) ?? api.get(s.name);
    const exact = found ? (found.coords === "WGS-84" ? ([found.lat, found.lng] as [number, number]) : gcjToWgs(found.lat as number, found.lng as number)) : null;
    const xy = exact ?? area ?? (hit ? ([hit.lat, hit.lon] as [number, number]) : null);
    const district = DISTRICT_EN.find(([re]) => re.test(s.address ?? ""))?.[1];
    if (!xy || !district) continue;
    const short = s.name.replace(/[(（][^)）]*[)）]\s*$/, "").trim();
    const hay = `${s.category ?? ""} ${s.name} ${(s.recommended_dishes ?? []).map((d) => d.dish).join(" ")}`;
    const en = [short, s.category ?? "", hay].map((t) => FOOD_EN.find(([re]) => re.test(t))?.[1]).find(Boolean);
    const dishes = (s.recommended_dishes ?? []).slice(0, 3).map((d) => d.dish);
    const bits = [s.list === "必吃榜" ? "Dianping Must-Eat 2026" : "", s.rating ? `rated ${s.rating} on Dianping` : "", s.price_per_person ? `about ${s.price_per_person} RMB per person` : "", dishes.length ? `try ${dishes.join(", ")}` : ""].filter(Boolean);
    out.push({
      id: `dp-${hash(`${s.name}|${s.address}`)}`,
      kind: "food",
      nameEn: en ? `${short} (${en})` : short,
      nameZh: short,
      district,
      lat: xy[0],
      lon: xy[1],
      ...(exact ? {} : { approx: true }),
      hours: shopHours(s.hours) ?? shopHours(found?.opentime_week ?? undefined),
      minutes: 60,
      score: 6 + Math.max(0, ((s.rating ?? 4.5) - 4.5) * 4) + (s.list === "必吃榜" ? 1 : 0),
      tags: ["food", ...(/小龙虾|烧烤|夜宵|蒸虾|大排档/.test(hay) ? ["night"] : []), ...(/热干面|早点|早餐|过早|油饼|面窝|糊汤粉|烧麦|豆皮/.test(`${s.category ?? ""} ${short}`) ? ["breakfast"] : []), ...(/湖北菜|鄂菜|楚菜|藕汤|热干面|烧麦|豆皮|小吃|面馆|拌面|蒸虾|小龙虾|牛肉鱼杂/.test(hay) ? ["local"] : /西餐|比萨|披萨|牛排|韩|日料|日式|墨西哥|西藏|东北|意大利/.test(hay) ? ["foreign"] : [])],
      note: bits.join(" · "),
      noteZh: [s.list === "必吃榜" ? "大众点评2026必吃榜" : "", s.rating ? `评分${Number(s.rating).toFixed(1)}` : "", s.price_per_person ? `人均约${s.price_per_person}元` : "", dishes.length ? `推荐${dishes.join("、")}` : ""].filter(Boolean).join(" · "),
      sources: exact ? [DIANPING, AMAP_API] : [DIANPING],
    });
  }
  return out;
}

function places(): Place[] {
  const seed = existsSync(root("kb/places.json")) ? (JSON.parse(readFileSync(root("kb/places.json"), "utf8")) as Place[]) : [];
  return seed.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
}

const RULES: Source = { label: "巴公房子住客须知（示例）Bagong House guest information sheet (sample rules drafted for this demo)", url: "https://tuntun.michaelque.com/bagong-rules.html" };

// Bagong House (巴公房子) guest-assistant facts: the sourced history sheet and the drafted house rules.
// Topic "bagong", never core: the main Tuntun chat is unchanged; the guest mode pins them.
export function parseBagongSheet(md: string): Fact[] {
  const named = new Map<string, Source>();
  for (const m of md.matchAll(/\[(src:[\w-]+)\]\s*=\s*(https?:\/\/[^\s;]+)\s*(?:\(([^)]*)\))?/g)) {
    const url = m[2] ?? "";
    const u = new URL(url);
    const wiki = u.hostname.endsWith("wikipedia.org") ? `Wikipedia: ${decodeURIComponent(u.pathname.split("/").pop() ?? "").replace(/_/g, " ")}` : "";
    named.set(m[1] ?? "", { label: m[3] || wiki || u.hostname.replace(/^www\./, ""), url });
  }
  const facts: Fact[] = [];
  let section = "";
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    const h = line.match(/^##\s+(.*)/);
    if (h) section = h[1] ?? "";
    if (h || !line.startsWith("- ") || /not found|sources?$/i.test(section)) continue;
    const tags = [...line.matchAll(/\[((?:src:)?[\w-]+)\]/g)].map((m) => m[1] ?? "");
    const sources = [...new Map(tags.map((t) => (t === "rules" ? RULES : named.get(t))).filter((x): x is Source => Boolean(x)).map((x) => [x.url, x])).values()];
    if (/^`?\[src:/.test(line.slice(2)) || !sources.length) continue;
    const text = line.slice(2).replace(/\s*\[(?:src:)?[\w-]+\]/g, "").replace(/\*\*/g, "").replace(/`/g, "").trim();
    if (text) facts.push({ id: `bagong-${hash(text)}`, topic: "bagong", text, sources });
  }
  return facts;
}

export function bagongFacts(): Fact[] {
  const facts = existsSync(root("data/bagong-facts.md")) ? readFileSync(root("data/bagong-facts.md"), "utf8") : "";
  // The rules sheet borrows the facts sheet's source list, so a rule tagged [src:ctrip] cites the Ctrip listing too.
  const header = facts.split("\n").find((l) => l.includes("Source tags:")) ?? "";
  const rules = existsSync(root("data/bagong-house-rules.md")) ? `${header}\n${readFileSync(root("data/bagong-house-rules.md"), "utf8")}` : "";
  return [...(facts ? parseBagongSheet(facts) : []), ...(rules ? parseBagongSheet(rules) : [])];
}

function placeFacts(ps: Place[]): Fact[] {
  return ps.map((p) => ({
    id: `place-${p.id}`,
    topic: p.kind === "food" ? "food" : "sight",
    text: `${p.nameEn} (${p.nameZh})${p.district ? `, ${p.district}` : ""}: ${p.note ?? p.tags.join(", ")}.`,
    sources: p.sources,
  }));
}

export function build(): KB {
  const sheet = parseFactSheet(readFileSync(root("data/spu-saig-facts.md"), "utf8"));
  const curated = places();
  const ps = [...curated, ...dianpingPlaces()];
  const facts = [...sheet, ...placeFacts(curated), ...dianpingFacts(), ...amapFacts(curated), ...amapApiFacts(curated), ...xhsFacts(), ...dellFacts(), ...bagongFacts()];
  const faq = existsSync(root("kb/faq.json")) ? (JSON.parse(readFileSync(root("kb/faq.json"), "utf8")) as FaqEntry[]) : [];
  const body = JSON.stringify({ facts, places: ps, faq });
  return { version: hash(body, 10), builtAt: new Date().toISOString(), facts, places: ps, faq };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const kb = build();
  writeFileSync(root("kb/kb.json"), JSON.stringify(kb, null, 1));
  console.log(`kb ${kb.version}: ${kb.facts.length} facts, ${kb.places.length} places, ${kb.faq.length} faq`);
}
