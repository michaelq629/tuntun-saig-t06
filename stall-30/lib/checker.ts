// The red line, in code: shop text must not exaggerate.
// 1. Superlatives are banned outright, even when the owner said them ("最好吃" never reaches the page).
// 2. Claims (certified, organic, intangible heritage, award, handmade, materials, health...) may only appear
//    when the owner's own three sentences mention them.
// 3. Every price and every other number must appear in the owner's sentences.
// checkShop() returns the list of violations; an empty list means the page may be published.

import { pinyin } from "pinyin-pro";
import { readFileSync } from "node:fs";

export type Issue = { kind: "superlative" | "claim" | "price" | "number" | "name" | "lang"; term: string; field: string; text: string };
export type Bi = { zh: string; en: string };

// Chinese superlatives. "最近/最后" (recently/last) are time words, not boasts, and are removed before matching 最.
const SUPER_ZH = ["最", "第一", "首家", "首创", "唯一", "独家", "顶级", "顶尖", "极品", "极致", "无敌", "全网", "冠军", "史上", "绝对", "万能", "天花板", "一绝", "完美", "百分百", "王牌", "必买", "必吃", "超级好", "无与伦比", "独一无二", "数一数二", "首屈一指", "网红", "爆款", "人气王", "人气", "最火", "火爆", "超火", "热销", "畅销", "独一份", "出名", "闻名", "著名", "知名", "童叟无欺", "专门来买", "大家都说", "好多游客", "很多游客", "排长队"];
const SUPER_EN = /\b(best|finest|greatest|top[- ]rated|top[- ]quality|top[- ]notch|world[- ]class|ultimate|perfect(?:ly)?|unbeatable|unrivall?ed|unmatched|unparalleled|number[- ]one|no\.? ?1|the only|first[- ]ever|most|legendary|must[- ](?:try|buy|have|eat|see)|guaranteed|award[- ]winning|premium|exclusive|incredible|amazing|superb|finest|favou?rites?|famous|popular|renowned|iconic|viral|trendy|best[- ]?sell\w*|unique|tastiest|freshest|rarest|many tourists|everyone loves|crowds of|queues? of)\b|#1|100\s*%/gi;
// English "-est" superlatives (freshest, rarest, cheapest...) except ordinary words that end in "est".
const EST_OK = new Set("interest honest forest west test rest nest guest chest request contest suggest protest invest harvest modest earnest digest arrest manifest attest detest crest quest vest zest pest jest lest priest conquest least everest southwest northwest midwest".split(" "));
// Plain comparisons about price and time are facts, not boasts: allowed in answers ("the cheapest is ¥10").
const FACTUAL = /最便宜|最贵|最早|最晚|最多|最少|\b(cheapest|most expensive|costs? the most|costs? the least|earliest|latest|at most|at least)\b/gi;

// Claim families: [name, Chinese terms, English pattern]. A family may appear in output only if the owner's
// sentences match it (in either language).
const CLAIMS: [string, string[], RegExp][] = [
  ["certification", ["认证", "证书", "资质", "检测报告", "质检", "ISO"], /\b(certif\w*|iso\s?\d+|lab[- ]tested|inspected)\b/i],
  ["intangible heritage", ["非遗", "非物质文化遗产", "传承人"], /\b(intangible|heritage|inheritor|ich)\b/i],
  ["organic / natural", ["有机", "绿色食品", "无公害", "天然"], /\b(organic|pesticide[- ]free|natural)\b/i],
  ["guarantee", ["保真", "假一赔", "包退", "保证", "放心"], /\b(guarantee\w*|money[- ]back|real antiques?)\b/i],
  ["no additives", ["无添加", "零添加", "防腐剂", "添加剂"], /\b(additive|preservative)s?\b|\bno additives\b/i],
  ["award", ["获奖", "金奖", "奖项", "大奖", "荣获", "得奖"], /\b(award\w*|prize\w*|medal\w*)\b/i],
  ["patent", ["专利"], /\bpatent\w*\b/i],
  ["time-honoured / secret recipe", ["老字号", "百年", "祖传", "世代", "家传", "秘方"], /\b(time[- ]honou?red|century[- ]old|generations?|ancestral|family recipe|secret recipe|heirloom)\b/i],
  ["official / genuine", ["官方", "授权", "正品", "正版"], /\b(official\w*|licensed|authori[sz]ed|genuine)\b/i],
  ["imported", ["进口"], /\bimported\b/i],
  ["handmade", ["手工", "手作", "手绘", "手写", "手编", "手打", "亲手", "手做", "手刻", "手捏"], /\b(hand[- ]?made|hand[- ]?crafted|hand[- ]painted|hand[- ]drawn|hand[- ]written|hand[- ]woven|hand[- ]carved|hand[- ]pulled|by hand)\b/i],
  ["authentic / original", ["正宗", "地道", "原汁原味", "原产"], /\b(authentic\w*|original recipe)\b/i],
  ["health benefit", ["养生", "保健", "治疗", "疗效", "降血压", "降血糖", "美容", "健康", "排毒"], /\b(health\w*|cure\w*|therapeutic|detox\w*|medicinal)\b/i],
  ["antique / era", ["古董", "民国", "清代", "清朝", "明代", "年代", "文物"], /\b(antiques?|era|century|decade|dynasty|\d{2,4}s)\b/i],
  ["full-grain leather", ["头层", "真皮"], /\b(full[- ]grain|top[- ]grain|genuine leather)\b/i],
  ["leather", ["皮"], /\b(leather|cowhide)\b/i],
  ["silver", ["银"], /\bsilver\b/i],
  ["copper / brass", ["铜"], /\b(copper|brass|bronze)\b/i],
  ["gold", ["金"], /\bgold(en)?\b/i],
  ["silk", ["丝绸", "真丝", "蚕丝"], /\bsilk\b/i],
  ["solid wood", ["实木", "红木", "紫檀", "黄花梨"], /\b(solid wood|rosewood|sandalwood|mahogany)\b/i],
  ["fresh today", ["现做", "现炸", "现烤", "现煮", "新鲜", "当天", "今天"], /\b(fresh\w*|made to order|same[- ]day|today)\b/i],
  ["limited", ["限量", "限定", "绝版"], /\b(limited|rare|one[- ]of[- ]a[- ]kind|out of print)\b/i],
  ["title / honorific", ["师傅", "大师", "匠人", "传人", "名家"], /\b(master|craftsman|craftswoman|artisan|maestro)\b/i],
  ["gender (he/she)", ["他", "她"], /\b(he|she|his|her|hers|him|himself|herself)\b/i],
];
// Claims a visitor cannot check at the stall. Even when the owner said them they never go on the page as fact:
// at most once, in the "owner says" list (shop.claims). The shop assistant never confirms them.
export const UNVERIFIABLE = new Set(["certification", "intangible heritage", "organic / natural", "guarantee", "no additives", "award", "patent", "time-honoured / secret recipe", "official / genuine", "imported", "authentic / original", "health benefit", "antique / era", "limited", "title / honorific"]);
// Claim words in Chinese that are part of harmless words and must not count (e.g. 皮 in 调皮; 金 in 金额).
const CLAIM_ZH_IGNORE = ["金额", "现金", "调皮", "皮肤", "资金", "黄金周", "年代感", "银行", "收银", "银联", "微信", "铜锣"];

const CN_DIGIT: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const CN_UNIT: Record<string, number> = { 十: 10, 百: 100, 千: 1000, 万: 10000 };

// A run of Chinese numerals -> the numbers in it, the way people say prices at a stall:
// "三十五" 35, "二十五一斤" 25 and 1, "两百八" 280, "一百二" 120, "三千五" 3500, "一万二" 12000, "一百零五" 105,
// "五一" (May Day) 5 and 1.
function cnRunToNumbers(run: string): number[] {
  const out: number[] = [];
  let total = 0, section = 0, num: number | null = null, lastUnit = 0, afterUnit = 0, zero = false, started = false;
  const flush = () => {
    if (started) {
      const tail = num ?? 0;
      const scaled = afterUnit >= 100 && !zero ? tail * (afterUnit / 10) : tail; // 两百八 = 280
      out.push(total + section + scaled);
    }
    total = 0; section = 0; num = null; lastUnit = 0; afterUnit = 0; zero = false; started = false;
  };
  for (const ch of run) {
    if (ch === "零" || ch === "〇") { if (started) { zero = true; continue; } num = 0; started = true; continue; }
    if (ch in CN_DIGIT) {
      if (num !== null) flush();
      afterUnit = started && lastUnit && num === null ? lastUnit : 0;
      num = CN_DIGIT[ch]; started = true;
    } else if (ch in CN_UNIT) {
      const u = CN_UNIT[ch];
      if (u === 10000) { total = (total + section + (num ?? 0)) * u; section = 0; }
      else section += (num ?? 1) * u;
      num = null; lastUnit = u; afterUnit = 0; zero = false; started = true;
    }
  }
  flush();
  return out;
}

// Replace Chinese numerals with digits: "两百八一面" -> " 280 1 面".
export function normalizeNumerals(s: string): string {
  return s
    .replace(/星期[一二三四五六日天]|周[一二三四五六日天]|礼拜[一二三四五六日天]/g, "") // weekdays are not quantities
    .replace(/[零〇一二两三四五六七八九十百千万]+/g, (m) => ` ${cnRunToNumbers(m).join(" ")} `);
}

export function numbersIn(raw: string): Set<string> {
  const s = normalizeNumerals(raw);
  const out = new Set<string>();
  for (const m of s.matchAll(/\d+(?:\.\d+)?/g)) {
    out.add(String(Number(m[0])));
  }
  // "3块5" = 3.5, but "5块1碗" = 5 yuan for 1 bowl.
  for (const m of s.matchAll(/(\d+)\s*(?:块|元)\s*(\d)(?!\d)(?!\s*[个碗张只件杯份串盒包本支条对套瓶斤两根束袋罐双副把片])/g)) out.add(String(Number(`${m[1]}.${m[2]}`)));
  for (const m of s.matchAll(/(\d+)\s*毛/g)) out.add(String(Number(m[1]) / 10)); // 五毛 = 0.5
  for (const m of s.matchAll(/(\d+)\s*(?:块|元)半/g)) out.add(String(Number(m[1]) + 0.5));
  return out;
}

const stripTimeWords = (s: string) => s.replace(/最近|最后/g, "");

// factual=true (for answers) lets plain price/time comparisons through: "最便宜", "the earliest".
export function superlatives(text: string, factual = false): string[] {
  let t = stripTimeWords(text);
  if (factual) t = t.replace(FACTUAL, " ");
  const hits = SUPER_ZH.filter((w) => t.includes(w));
  for (const m of t.matchAll(SUPER_EN)) hits.push(m[0]);
  for (const m of t.matchAll(/\b([a-z]{2,}est)\b/gi)) if (!EST_OK.has(m[1].toLowerCase())) hits.push(m[1]);
  return [...new Set(hits.map((h) => h.toLowerCase()))];
}
export function unverifiableClaims(text: string): string[] {
  return claimFamilies(text).filter((f) => UNVERIFIABLE.has(f));
}

export function claimFamilies(text: string): string[] {
  let t = text;
  for (const w of CLAIM_ZH_IGNORE) t = t.split(w).join("");
  return CLAIMS.filter(([, zh, en]) => zh.some((w) => t.includes(w)) || en.test(t)).map(([name]) => name);
}

// Numbers in output that the owner never said. Times may be written 12h or 24h, so n-12 also counts.
function inventedNumbers(text: string, allowed: Set<string>): string[] {
  const bad: string[] = [];
  const s = normalizeNumerals(text).replace(/(\d{1,2}):00/g, "$1"); // "14:00" -> "14"
  for (const m of s.matchAll(/\d+(?:\.\d+)?/g)) {
    const n = Number(m[0]);
    const ok = n === 0 || n === 1 || allowed.has(String(n)) || (n > 12 && n <= 24 && allowed.has(String(n - 12))) || (n === 12 && allowed.has("0"));
    if (!ok) bad.push(m[0]);
  }
  return bad;
}

// ---- Invented names (people, brands, places): a name may only appear if the owner said it. ----
// English side: a capitalised word sequence that is romanised Chinese (e.g. "A Mei", "Lao Chen") must be the
// pinyin of Chinese the owner actually said, or a word from the owner's English sentences.
// Chinese side: the owner field must be the owner's own words; and any Chinese text whose pinyin matches an
// invented English name is flagged too.
const SYL = new Set("a ai an ang ao ba bai ban bang bao bei ben beng bi bian biao bie bin bing bo bu ca cai can cang cao ce cen ceng cha chai chan chang chao che chen cheng chi chong chou chu chua chuai chuan chuang chui chun chuo ci cong cou cu cuan cui cun cuo da dai dan dang dao de dei den deng di dia dian diao die ding diu dong dou du duan dui dun duo e ei en eng er fa fan fang fei fen feng fo fou fu ga gai gan gang gao ge gei gen geng gong gou gu gua guai guan guang gui gun guo ha hai han hang hao he hei hen heng hong hou hu hua huai huan huang hui hun huo ji jia jian jiang jiao jie jin jing jiong jiu ju juan jue jun ka kai kan kang kao ke kei ken keng kong kou ku kua kuai kuan kuang kui kun kuo la lai lan lang lao le lei leng li lia lian liang liao lie lin ling liu lo long lou lu lv luan lve lun luo ma mai man mang mao me mei men meng mi mian miao mie min ming miu mo mou mu na nai nan nang nao ne nei nen neng ni nian niang niao nie nin ning niu nong nou nu nv nuan nve nuo o ou pa pai pan pang pao pei pen peng pi pian piao pie pin ping po pou pu qi qia qian qiang qiao qie qin qing qiong qiu qu quan que qun ran rang rao re ren reng ri rong rou ru rua ruan rui run ruo sa sai san sang sao se sen seng sha shai shan shang shao she shei shen sheng shi shou shu shua shuai shuan shuang shui shun shuo si song sou su suan sui sun suo ta tai tan tang tao te teng ti tian tiao tie ting tong tou tu tuan tui tun tuo wa wai wan wang wei wen weng wo wu xi xia xian xiang xiao xie xin xing xiong xiu xu xuan xue xun ya yan yang yao ye yi yin ying yo yong you yu yuan yue yun za zai zan zang zao ze zei zen zeng zha zhai zhan zhang zhao zhe zhei zhen zheng zhi zhong zhou zhu zhua zhuai zhuan zhuang zhui zhun zhuo zi zong zou zu zuan zui zun zuo".split(" "));
// Capitalised English words that happen to spell pinyin, and well-known place names: never names to check.
// lib/en-pinyin-words.json: ordinary English words that happen to spell pinyin ("made", "name", "open",
// "chinese"…), from the system word list with common Chinese surnames and city names taken out.
const EN_WORDS: Set<string> = new Set(JSON.parse(readFileSync(new URL("./en-pinyin-words.json", import.meta.url), "utf8")));
const EN_OK = new Set("a an he she me man men can fan hang long sun tie die pie lie pin bin ping gong bang ban pan tan dan nan ran yo ye yen ma pa la hen pen bun gun run song dong zen gang ding wing yuan rmb lihuangpi hankou wuhan hubei jiangan huangpi i".split(" "));
// An English word, or a compound of two ("Teaware" = tea + ware), or a plural of one.
function isEnglish(w: string): boolean {
  const l = w.toLowerCase();
  if (EN_WORDS.has(l) || (l.endsWith("s") && EN_WORDS.has(l.slice(0, -1)))) return true;
  for (let i = 3; i <= l.length - 3; i++) if (EN_WORDS.has(l.slice(0, i)) && (EN_WORDS.has(l.slice(i)) || EN_WORDS.has(l.slice(i).replace(/s$/, "")))) return true;
  return false;
}
function isPinyin(w: string): boolean {
  w = w.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return false;
  const ok = new Array(w.length + 1).fill(false);
  ok[0] = true;
  for (let i = 1; i <= w.length; i++) for (let j = Math.max(0, i - 6); j < i; j++) if (ok[j] && SYL.has(w.slice(j, i))) { ok[i] = true; break; }
  return ok[w.length];
}
const py = (zh: string) => pinyin(zh, { toneType: "none", type: "array" }).join("").toLowerCase().replace(/[^a-z]/g, "");
function cjkSubstrings(text: string, max = 6): string[] {
  const out: string[] = [];
  for (const run of text.match(/[\u3400-\u9fff]+/g) ?? []) for (let i = 0; i < run.length; i++) for (let l = 1; l <= max && i + l <= run.length; l++) out.push(run.slice(i, i + l));
  return out;
}
const pinyinSetCache = new Map<string, Set<string>>();
function sourcePinyin(source: string): Set<string> {
  let s = pinyinSetCache.get(source);
  if (!s) {
    s = new Set(cjkSubstrings(source).flatMap((sub) => [py(sub), pinyin(sub, { toneType: "none", type: "array", surname: "head" }).join("").toLowerCase()]));
    pinyinSetCache.set(source, s);
    if (pinyinSetCache.size > 200) pinyinSetCache.delete(pinyinSetCache.keys().next().value!);
  }
  return s;
}
// Romanised names in English text that the owner never said. Returns normalised pinyin strings, e.g. "mei".
export function inventedRomanNames(text: string, source: string): string[] {
  const srcWords = new Set((source.toLowerCase().match(/[a-z]+/g) ?? []));
  const pys = sourcePinyin(source);
  const bad: string[] = [];
  // Runs of capitalised words, possessive 's stripped: "A Mei's Bamboo" -> ["A", "Mei", "Bamboo"].
  for (const run of text.replace(/'s\b/g, "").match(/\b[A-Z][a-zA-Z]*(?:[\s-]+[A-Z][a-zA-Z]*)*/g) ?? []) {
    let group: string[] = [];
    const flush = () => {
      group = group.filter((w) => !isEnglish(w) || /^[A-Z]{2,}$/.test(w));
      while (group.length && EN_OK.has(group[0].toLowerCase())) group.shift();
      if (group.length) {
        const joined = group.join("").toLowerCase();
        const fine = pys.has(joined) || group.every((w) => srcWords.has(w.toLowerCase()) || EN_OK.has(w.toLowerCase()) || pys.has(w.toLowerCase()));
        if (!fine) bad.push(joined);
      }
      group = [];
    };
    for (const w of run.split(/[\s-]+/)) { if (isPinyin(w)) group.push(w); else flush(); }
    flush();
  }
  return [...new Set(bad)];
}

export type ShopText = {
  name: Bi; tagline: Bi; about: Bi; owner?: Bi; location?: Bi; hours?: Bi; payment?: Bi; contact?: Bi;
  products: { name: Bi; price: number | null; unit?: Bi; desc: Bi }[];
  notes?: Bi[];
  claims?: Bi[]; // the owner's own unverifiable claims, shown once as "owner says"
};

// Every text field of a shop, with a path for the report.
export function fields(shop: ShopText): [string, string][] {
  const out: [string, string][] = [];
  const bi = (path: string, v?: Bi) => { if (v) { out.push([`${path}.zh`, v.zh ?? ""], [`${path}.en`, v.en ?? ""]); } };
  bi("name", shop.name); bi("tagline", shop.tagline); bi("about", shop.about); bi("owner", shop.owner);
  bi("location", shop.location); bi("hours", shop.hours); bi("payment", shop.payment); bi("contact", shop.contact);
  shop.products.forEach((p, i) => { bi(`products[${i}].name`, p.name); bi(`products[${i}].unit`, p.unit); bi(`products[${i}].desc`, p.desc); });
  (shop.notes ?? []).forEach((n, i) => bi(`notes[${i}]`, n));
  (shop.claims ?? []).forEach((n, i) => bi(`claims[${i}]`, n));
  return out;
}

export function checkText(text: string, source: string, field = "text"): Issue[] {
  const issues: Issue[] = [];
  for (const term of superlatives(text)) issues.push({ kind: "superlative", term, field, text });
  const allowedClaims = new Set(claimFamilies(source));
  for (const fam of claimFamilies(text)) if (!allowedClaims.has(fam)) issues.push({ kind: "claim", term: fam, field, text });
  for (const n of inventedNumbers(text, numbersIn(source))) issues.push({ kind: "number", term: n, field, text });
  return issues;
}

// source = the owner's own sentences (plus any facts the owner added later).
export function checkShop(shop: ShopText, source: string): Issue[] {
  const issues: Issue[] = [];
  const all = fields(shop);
  for (const [field, text] of all) issues.push(...checkText(text, source, field));
  // Unverifiable claims may only sit in the "owner says" list, never on cards, names or descriptions.
  for (const [field, text] of all) if (!field.startsWith("claims[")) for (const fam of unverifiableClaims(text)) issues.push({ kind: "claim", term: `${fam} (only as "owner says")`, field, text });
  // Chinese fields are Chinese: lowercase English words ("handmade candles", "gift box") must be translated.
  for (const [field, text] of all) if (field.endsWith(".zh")) for (const m of text.match(/\b[a-z]{3,}\b/g) ?? []) issues.push({ kind: "lang", term: m, field, text });
  // Invented names. English side first, then map each invented name to the Chinese text that spells it.
  const badPy = new Set<string>();
  for (const [field, text] of all) if (field.endsWith(".en")) for (const n of inventedRomanNames(text, source)) { badPy.add(n); issues.push({ kind: "name", term: n, field, text }); }
  const badZh = new Set<string>();
  const ownerZh = shop.owner?.zh?.trim();
  if (ownerZh && /[\u3400-\u9fff]/.test(source) && !source.includes(ownerZh)) badZh.add(ownerZh);
  for (const [, text] of all) for (const sub of cjkSubstrings(text, 4)) if (badPy.has(py(sub))) badZh.add(sub);
  for (const [field, text] of all) if (field.endsWith(".zh")) for (const n of badZh) if (text.includes(n)) issues.push({ kind: "name", term: n, field, text });
  const said = numbersIn(source);
  shop.products.forEach((p, i) => {
    if (p.price != null && !said.has(String(Number(p.price)))) issues.push({ kind: "price", term: String(p.price), field: `products[${i}].price`, text: String(p.price) });
  });
  return issues;
}
