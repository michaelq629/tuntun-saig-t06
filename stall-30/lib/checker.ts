// The red line, in code: shop text must not exaggerate.
// 1. Superlatives are banned outright, even when the owner said them ("最好吃" never reaches the page).
// 2. Claims (certified, organic, intangible heritage, award, handmade, materials, health...) may only appear
//    when the owner's own three sentences mention them.
// 3. Every price and every other number must appear in the owner's sentences.
// checkShop() returns the list of violations; an empty list means the page may be published.

export type Issue = { kind: "superlative" | "claim" | "price" | "number"; term: string; field: string; text: string };
export type Bi = { zh: string; en: string };

// Chinese superlatives. "最近/最后" (recently/last) are time words, not boasts, and are removed before matching 最.
const SUPER_ZH = ["最", "第一", "首家", "首创", "唯一", "独家", "顶级", "顶尖", "极品", "极致", "无敌", "全网", "冠军", "史上", "绝对", "万能", "天花板", "一绝", "完美", "百分百", "王牌", "必买", "必吃", "超级好", "无与伦比", "独一无二", "数一数二", "首屈一指"];
const SUPER_EN = /\b(best|finest|greatest|top[- ]rated|top[- ]quality|top[- ]notch|world[- ]class|ultimate|perfect(?:ly)?|unbeatable|unrivall?ed|unmatched|unparalleled|number[- ]one|no\.? ?1|the only|first[- ]ever|most|legendary|must[- ](?:try|buy|have|eat|see)|guaranteed|award[- ]winning|premium|exclusive|incredible|amazing|superb|finest)\b|#1|100\s*%/gi;

// Claim families: [name, Chinese terms, English pattern]. A family may appear in output only if the owner's
// sentences match it (in either language).
const CLAIMS: [string, string[], RegExp][] = [
  ["certification", ["认证", "证书", "资质", "检测报告", "质检", "ISO"], /\b(certif\w*|iso\s?\d+|lab[- ]tested|inspected)\b/i],
  ["intangible heritage", ["非遗", "非物质文化遗产", "传承人"], /\b(intangible|heritage|inheritor|ich)\b/i],
  ["organic / green food", ["有机", "绿色食品", "无公害"], /\b(organic|pesticide[- ]free)\b/i],
  ["no additives", ["无添加", "零添加", "防腐剂", "添加剂"], /\b(additive|preservative)s?\b|\bno additives\b/i],
  ["award", ["获奖", "金奖", "奖项", "大奖", "荣获", "得奖"], /\b(award\w*|prize\w*|medal\w*)\b/i],
  ["patent", ["专利"], /\bpatent\w*\b/i],
  ["time-honoured", ["老字号", "百年", "祖传", "世代", "家传"], /\b(time[- ]honou?red|century[- ]old|generations?|ancestral|family recipe|heirloom)\b/i],
  ["official / genuine", ["官方", "授权", "正品", "正版"], /\b(official\w*|licensed|authori[sz]ed|genuine)\b/i],
  ["imported", ["进口"], /\bimported\b/i],
  ["handmade", ["手工", "手作", "手绘", "手写", "手编", "手打", "亲手", "手做", "手刻", "手捏"], /\b(hand[- ]?made|hand[- ]?crafted|hand[- ]painted|hand[- ]drawn|hand[- ]written|hand[- ]woven|hand[- ]carved|hand[- ]pulled|by hand)\b/i],
  ["authentic / original", ["正宗", "地道", "原汁原味", "原产"], /\b(authentic\w*|original recipe)\b/i],
  ["health benefit", ["养生", "保健", "治疗", "疗效", "降血压", "降血糖", "美容", "健康", "排毒"], /\b(health\w*|cure\w*|therapeutic|detox\w*|medicinal)\b/i],
  ["antique / era", ["古董", "民国", "清代", "清朝", "年代", "老物件"], /\b(antique|vintage|era|century|decade|\d{2,4}s)\b/i],
  ["full-grain leather", ["头层", "真皮"], /\b(full[- ]grain|top[- ]grain|genuine leather)\b/i],
  ["leather", ["皮"], /\b(leather|cowhide)\b/i],
  ["silver", ["银"], /\bsilver\b/i],
  ["copper / brass", ["铜"], /\b(copper|brass|bronze)\b/i],
  ["gold", ["金"], /\bgold(en)?\b/i],
  ["silk", ["丝绸", "真丝", "蚕丝"], /\bsilk\b/i],
  ["solid wood", ["实木", "红木", "紫檀", "黄花梨"], /\b(solid wood|rosewood|sandalwood|mahogany)\b/i],
  ["fresh today", ["现做", "现炸", "现烤", "现煮", "新鲜", "当天", "今天"], /\b(fresh\w*|made to order|same[- ]day|today)\b/i],
  ["limited", ["限量", "限定", "绝版"], /\b(limited|rare|one[- ]of[- ]a[- ]kind|out of print)\b/i],
];
// Claim words in Chinese that are part of harmless words and must not count (e.g. 皮 in 调皮; 金 in 金额).
const CLAIM_ZH_IGNORE = ["金额", "现金", "调皮", "皮肤", "资金", "黄金周", "年代感", "银行", "收银", "银联", "微信", "铜锣"];

const CN_DIGIT: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const CN_UNIT: Record<string, number> = { 十: 10, 百: 100, 千: 1000, 万: 10000 };

// "三十五" -> 35, "两百" -> 200, "十二" -> 12. Good enough for prices, hours and counts said at a stall.
function cnToInt(s: string): number {
  let total = 0, section = 0, num = 0;
  for (const ch of s) {
    if (ch in CN_DIGIT) num = CN_DIGIT[ch];
    else if (ch in CN_UNIT) {
      const u = CN_UNIT[ch];
      if (u === 10000) { total += (section + num) * u; section = 0; }
      else section += (num || 1) * u;
      num = 0;
    }
  }
  return total + section + num;
}

// Replace Chinese numerals with digits; "三块五" -> "3块5" (plus 3.5 added by numbersIn).
export function normalizeNumerals(s: string): string {
  return s
    .replace(/星期[一二三四五六日天]|周[一二三四五六日天]|礼拜[一二三四五六日天]/g, "") // weekdays are not quantities
    .replace(/[零〇一二两三四五六七八九十百千万]+/g, (m) => {
      if (/[十百千万]/.test(m)) return ` ${cnToInt(m)} `;
      return " " + [...m].map((c) => CN_DIGIT[c] ?? c).join(" ") + " "; // "五一个" = 5 and 1, not 51
    });
}

export function numbersIn(raw: string): Set<string> {
  const s = normalizeNumerals(raw);
  const out = new Set<string>();
  for (const m of s.matchAll(/\d+(?:\.\d+)?/g)) {
    out.add(String(Number(m[0])));
  }
  // "3块5" = 3.5, but "5块1碗" = 5 yuan for 1 bowl.
  for (const m of s.matchAll(/(\d+)\s*(?:块|元)\s*(\d)(?!\d)(?!\s*[个碗张只件杯份串盒包本支条对套])/g)) out.add(String(Number(`${m[1]}.${m[2]}`)));
  for (const m of s.matchAll(/(\d+)\s*(?:块|元)半/g)) out.add(String(Number(m[1]) + 0.5));
  return out;
}

const stripTimeWords = (s: string) => s.replace(/最近|最后/g, "");

export function superlatives(text: string): string[] {
  const t = stripTimeWords(text);
  const hits = SUPER_ZH.filter((w) => t.includes(w));
  for (const m of t.matchAll(SUPER_EN)) hits.push(m[0]);
  return [...new Set(hits.map((h) => h.toLowerCase()))];
}

function claimFamilies(text: string): string[] {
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

export type ShopText = {
  name: Bi; tagline: Bi; about: Bi; owner?: Bi; location?: Bi; hours?: Bi; payment?: Bi; contact?: Bi;
  products: { name: Bi; price: number | null; unit?: Bi; desc: Bi }[];
  notes?: Bi[];
};

// Every text field of a shop, with a path for the report.
export function fields(shop: ShopText): [string, string][] {
  const out: [string, string][] = [];
  const bi = (path: string, v?: Bi) => { if (v) { out.push([`${path}.zh`, v.zh ?? ""], [`${path}.en`, v.en ?? ""]); } };
  bi("name", shop.name); bi("tagline", shop.tagline); bi("about", shop.about); bi("owner", shop.owner);
  bi("location", shop.location); bi("hours", shop.hours); bi("payment", shop.payment); bi("contact", shop.contact);
  shop.products.forEach((p, i) => { bi(`products[${i}].name`, p.name); bi(`products[${i}].unit`, p.unit); bi(`products[${i}].desc`, p.desc); });
  (shop.notes ?? []).forEach((n, i) => bi(`notes[${i}]`, n));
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
  for (const [field, text] of fields(shop)) issues.push(...checkText(text, source, field));
  const said = numbersIn(source);
  shop.products.forEach((p, i) => {
    if (p.price != null && !said.has(String(Number(p.price)))) issues.push({ kind: "price", term: String(p.price), field: `products[${i}].price`, text: String(p.price) });
  });
  return issues;
}
