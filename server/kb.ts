import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as OpenCC from "opencc-js/t2cn";
import { stemmer } from "stemmer";

const toSimplified = OpenCC.Converter({ from: "tw", to: "cn" });

export type Source = { label: string; url: string };

export type Fact = {
  id: string;
  topic: string;
  text: string;
  sources: Source[];
  core?: boolean;
};

export type Place = {
  id: string;
  kind: string;
  nameEn: string;
  nameZh: string;
  district?: string;
  lat: number;
  lon: number;
  hours?: { open: string; close: string } | null;
  closedDays?: number[];
  minutes: number;
  tags: string[];
  score: number;
  note?: string;
  noteZh?: string;
  approx?: boolean;
  sources: Source[];
};

export type FaqEntry = {
  id: string;
  lang: "en" | "zh";
  avoid?: string;
  need?: string;
  questions: string[];
  answer: string;
  sources: Source[];
};

export type KB = {
  version: string;
  builtAt: string;
  facts: Fact[];
  places: Place[];
  faq: FaqEntry[];
};

const STOP = new Set(
  "a an the is are was were be to of in on at for and or with what when where who how do does did can i you me my it this that there about tell please from by as your our we without with any some few sentence sentences brief briefly short quick quickly little bit lot just".split(" "),
);

export function tokenize(text: string, stop: Set<string> = STOP): string[] {
  const out: string[] = [];
  const lower = text.toLowerCase();
  for (const w of lower.match(/[a-z0-9]+/g) ?? []) {
    if (!stop.has(w) && w.length > 1) out.push(/^[a-z]+$/.test(w) ? stemmer(w) : w);
  }
  const han = /[㐀-鿿]/.test(lower) ? (toSimplified(lower).match(/[㐀-鿿]+/g) ?? []) : [];
  for (const run of han) {
    if (run.length === 1) out.push(run);
    for (let i = 0; i < run.length - 1; i++) out.push(run.slice(i, i + 2));
  }
  return out;
}

type Doc = { id: string; tf: Map<string, number>; len: number };

const SYN: [RegExp, string][] = [
  [/layover|stopover|connecting flight|connection|转机|中转/i, "transit visa-free"],
  [/breakfast|早上|早餐|早饭|过早/i, "breakfast guozao 过早"],
  [/last (train|metro|subway)|stop running|末班|最晚/i, "hours last train"],
  [/subway|underground/i, "metro"],
  [/cab\b|taxi|打车|出租/i, "taxi"],
  [/dou ?pi\b/i, "豆皮 doupi"],
  [/hot[- ]?dry noodle|re ?gan ?mian/i, "热干面 hot dry noodles"],
  [/mian ?wo\b/i, "面窝 mianwo"],
  [/shao ?mai|siu ?mai/i, "烧麦 shaomai"],
  [/crayfish|crawfish|小龙虾/i, "小龙虾 crayfish"],
  [/hot ?pot|火锅/i, "火锅 hotpot"],
  [/halal|muslim|清真/i, "清真 halal"],
  [/vegetarian|vegan|素食|吃素/i, "素食 vegetarian"],
  [/craft beer|brewery|精酿/i, "精酿 craft beer"],
  [/\bbars?\b|\bpubs?\b|nightlife|cocktail|酒吧|夜生活/i, "酒吧 bar nightlife"],
  [/live ?music|livehouse|\bgigs?\b|concert|演出/i, "livehouse live music"],
  [/massage|foot spa|按摩|足疗/i, "按摩 足疗 massage"],
  [/coffee|\bcaf[eé]s?\b|咖啡/i, "咖啡 coffee cafes"],
  [/fine dining|michelin|black pearl|黑珍珠|高端/i, "黑珍珠 Black Pearl fine dining"],
  [/hostel|backpack|青旅|青年旅舍/i, "青年旅舍 hostel beds"],
  [/\bhotels?\b|accommodation|where (should|can) i stay|place to stay|酒店|住哪/i, "酒店 hotel stay"],
  [/complain|bad review|negative review|any good|worth it|差评|吐槽|值得去吗|好吃吗/i, "差评 negative reviews complaint"],
  [/late[- ]night|midnight snack|night market|夜宵|宵夜|夜市/i, "夜宵 夜市 late-night night market"],
  [/pour[- ]?over|hand[- ]?drip|手冲/i, "手冲 pour-over coffee"],
  [/optics valley|guanggu|光谷/i, "光谷 Optics Valley"],
  [/wuhan tiandi|武汉天地/i, "武汉天地 Wuhan Tiandi"],
  [/jianghan road|江汉路/i, "江汉路 Jianghan Road"],
  [/xuesong/i, "雪松路"],
  [/wansongyuan|万松园/i, "万松园 Wansongyuan"],
  [/hankou (railway )?station|汉口站|汉口火车站/i, "汉口站 Hankou Railway Station"],
  [/wuchang (railway )?station|武昌站|武昌火车站/i, "武昌站 Wuchang Railway Station"],
  [/wuhan (railway )?station|武汉站|高铁站/i, "武汉站 Wuhan Railway Station"],
  [/chuhe|hanjie|楚河汉街/i, "楚河汉街 Chuhe Hanjie"],
  [/hubu|户部巷/i, "户部巷 Hubu Alley"],
  [/jiqing|吉庆街/i, "吉庆街 Jiqing Street"],
  [/xinhua road|新华路/i, "新华路 Xinhua Road"],
  [/zhongjiacun|钟家村/i, "钟家村"],
  [/guiyuan|归元/i, "归元寺 Guiyuan Temple 钟家村"],
  [/tanhualin|tan hualin|昙华林/i, "昙华林 Tanhualin"],
  [/jiedaokou|街道口/i, "街道口 Jiedaokou"],
  [/shanhaiguan|山海关路/i, "山海关路 Shanhaiguan Road"],
  [/liangdao|粮道街/i, "粮道街 Liangdao Street"],
  [/taibei|台北路/i, "台北路 Taibei Road"],
  [/dazhi road|大智路/i, "大智路 Dazhi Road"],
  [/qingdao road|青岛路/i, "青岛路 Qingdao Road"],
  [/lihuangpi|黎黄陂/i, "黎黄陂路 Lihuangpi Road"],
  [/simenkou|司门口/i, "司门口 Simenkou"],
  [/yellow crane|黄鹤楼/i, "黄鹤楼 Yellow Crane Tower"],
  [/xudong|徐东/i, "徐东 Xudong"],
  [/east lake|东湖/i, "东湖 East Lake"],
  [/home ?inn|如家/i, "如家 Home Inn"],
  [/atour|亚朵/i, "亚朵 Atour"],
  [/hampton|欢朋/i, "欢朋 Hampton"],
  [/hilton|希尔顿/i, "希尔顿 Hilton"],
  [/机场/, "airport"],
  [/地铁/, "metro"],
  [/轮渡/, "ferry"],
  [/门票/, "ticket"],
  [/预约/, "booking reserve"],
  [/樱花/, "cherry blossom"],
  [/伴手礼|特产|纪念品/, "souvenir gifts"],
  [/编钟/, "bell performance chime"],
  [/入园|入场|进场|最晚|几点进/, "entry last"],
  [/开门|关门|开了没|开没开|开着吗|几点开|几点关|营业时间|开放时间|几点到几点|闭馆|休息日/, "open opens closes closed hours stops entry"],
  [/学生|儿童|老人|半价/, "students children seniors half"],
  [/盘龙城|panlongcheng/i, "盘龙城 Panlongcheng every other train"],
  [/去机场|到机场|往机场/, "to the airport every other train Panlongcheng"],
  [/娃娃|公仔|玩偶/, "dolls"],
  [/冰箱贴/, "fridge magnets"],
  [/一个半小时|1\.5 ?小时/, "1.5 hours"],
  [/摆渡|接驳|穿梭巴士|空港|shuttle/i, "shuttle bus Konggang 空港3路"],
  [/空铁|高铁.{0,4}机场|机场.{0,4}高铁/, "air-rail free shuttle Wuhan Railway Station"],
  [/夜场|夜游|晚上|夜间/, "night evening"],
  [/周末/, "weekend"],
  [/工作日|平日/, "weekday"],
  [/红墙/, "red wall"],
  [/拍照|打卡|机位/, "photo"],
  [/武大|武汉大学/, "Wuhan University 武汉大学"],
  [/省博|湖北省博物馆/, "Hubei Provincial Museum 湖北省博物馆"],
  [/票价|多少钱|几块|价格/, "price yuan fare"],
  [/支付宝|乘车码|微信/, "Alipay ride code"],
  [/窗口|售票处/, "window"],
  [/限流|上限|名额/, "cap limit people"],
  [/1\.3/, "1.3 yuan"],
  [/盲盒|印章|集章|马克印|Mark ?印/i, "Mark Seal stamps merchandise"],
];

const LIST_INTENT: [RegExp, RegExp][] = [
  [/halal|muslim|清真/i, /^Popular halal/],
  [/vegetarian|vegan|素食|吃素/i, /^Popular vegetarian/],
  [/crayfish|crawfish|小龙虾/i, /^Popular crayfish/],
  [/hot ?pot|火锅/i, /^Popular hotpot/],
  [/coffee|\bcaf[eé]s?\b|pour[- ]?over|咖啡|手冲/i, /^Popular cafes/],
  [/craft beer|brewery|精酿/i, /^Popular craft beer/],
  [/\bbars?\b|\bpubs?\b|nightlife|cocktail|酒吧/i, /^Popular bars/],
  [/live ?music|livehouse|\bgigs?\b|演出/i, /^(Popular live music|Live music in Wuhan)/],
  [/late[- ]night|midnight snack|夜宵|宵夜/i, /^Popular late-night/],
  [/massage|foot spa|按摩|足疗/i, /^Popular massage/],
  [/fine dining|michelin|black pearl|黑珍珠/i, /^Popular Black Pearl/],
  [/must[- ]eat|必吃/i, /^Dianping's 2026 Must-Eat/],
  [/museum|博物馆/i, /^Popular museums/],
];

export class Index {
  private docs: Doc[] = [];
  private df = new Map<string, number>();
  private avg = 0;

  private weight = new Map<string, number>();

  constructor(items: { id: string; text: string; weight?: number }[]) {
    for (const it of items) {
      if (it.weight) this.weight.set(it.id, it.weight);
      const toks = tokenize(it.text);
      const tf = new Map<string, number>();
      for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
      this.docs.push({ id: it.id, tf, len: toks.length });
    }
    this.avg = this.docs.reduce((s, d) => s + d.len, 0) / Math.max(1, this.docs.length);
  }

  search(query: string, k: number): { id: string; score: number }[] {
    const q = [...new Set(tokenize(query))];
    const N = this.docs.length;
    const k1 = 1.4;
    const b = 0.7;
    const scored: { id: string; score: number }[] = [];
    for (const d of this.docs) {
      let s = 0;
      for (const t of q) {
        const f = d.tf.get(t);
        if (!f) continue;
        const n = this.df.get(t) ?? 0;
        const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
        s += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.len) / this.avg));
      }
      if (s > 0) scored.push({ id: d.id, score: s * (this.weight.get(d.id) ?? 1) });
    }
    return scored.sort((a, b2) => b2.score - a.score).slice(0, k);
  }
}

export class Knowledge {
  readonly kb: KB;
  private factIndex: Index;
  private byId: Map<string, Fact>;
  readonly speller: Speller;

  constructor(kb: KB) {
    this.kb = kb;
    this.byId = new Map(kb.facts.map((f) => [f.id, f]));
    this.speller = new Speller([...kb.facts.map((f) => f.text), ...kb.faq.flatMap((e) => [...e.questions, e.answer])]);
    // Bagong House facts are pinned whole in guest mode and kept out of search, so the main chat is unchanged.
    this.factIndex = new Index(
      kb.facts.filter((f) => f.topic !== "bagong").flatMap((f) => {
        const parts = f.text.split(/(?<=[.。;；!?！？])\s+/).filter((x) => x.trim());
        const weight = f.id.startsWith("amapi-") ? 1 : /^(d|dz|dp|dpl|dph|dpm|xhs|amap)-/.test(f.id) ? 1 : 1.3;
        const docs = [{ id: f.id, text: `${f.topic} ${f.text}`, weight }];
        if (parts.length > 1) for (const p of parts) docs.push({ id: f.id, text: `${f.topic} ${p}`, weight });
        return docs;
      }),
    );
  }

  fact(id: string): Fact | undefined {
    return this.byId.get(id);
  }

  private zhNameList: [RegExp, string][] | null = null;

  zhNames(): [RegExp, string][] {
    if (this.zhNameList) return this.zhNameList;
    const votes = new Map<string, Map<string, number>>();
    const add = (en: string, zh: string, w = 1) => {
      const e = en.trim().replace(/^(?:the|a|an)\s+/i, "");
      const z = zh.trim();
      if (e.length < 4 || !/^[A-Z]/.test(e) || /^(?:SPU|SAIG|AI|Line|Exit|Gate|Day|Dianping|Amap|Xiaohongshu|Enter|Visit|Take|Go|Get|From|To|At|In|Near|Book|Malls|Metro|Walk|Try|Buy|Use|Head)\b/i.test(e)) return;
      if (!/^[\u4e00-\u9fff][\u4e00-\u9fff0-9·]{0,19}$/.test(z)) return;
      const m = votes.get(e) ?? new Map<string, number>();
      m.set(z, (m.get(z) ?? 0) + w);
      votes.set(e, m);
    };
    for (const p of this.kb.places) if (p.nameEn && p.nameZh) add(p.nameEn, p.nameZh, 5);
    for (const f of this.kb.facts) {
      for (const m of f.text.matchAll(/(?<![A-Za-z0-9&]|[A-Z0-9&]\s)((?:[A-Z][A-Za-z'-]*)(?:\s+(?:[A-Z][A-Za-z'-]*|of|on|and|the|No\.|\d+))*)\s*[(（]([\u4e00-\u9fff][^)）,，;；]{0,20})[)）]/g)) add(m[1] ?? "", m[2] ?? "");
    }
    const pairs = [...votes].map(([en, m]) => [en, [...m].sort((x, y) => y[1] - x[1])[0]![0]] as [string, string]);
    pairs.sort((x, y) => y[0].length - x[0].length);
    this.zhNameList = pairs.map(([en, zh]) => [new RegExp(`(?<![A-Za-z0-9&])${en.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z])`, "g"), zh]);
    return this.zhNameList;
  }

  core(): Fact[] {
    return this.kb.facts.filter((f) => f.core);
  }

  retrieve(query: string, k = 6): Fact[] {
    const said = query.toLowerCase();
    let asked = query;
    const extra = SYN.filter(([re]) => re.test(query)).map(([, s]) => s);
    if (extra.length) query = `${query} ${extra.join(" ")}`;
    const seen = new Set<string>();
    const out: Fact[] = [];
    const quality = QUALITY_ASK.test(query);
    if (quality) {
      const zh = this.zhNames().filter(([re]) => new RegExp(re.source, "i").test(query)).map(([, z]) => z);
      if (zh.length) {
        query = `${query} ${zh.join(" ")}`;
        asked = zh.join(" ");
      }
      const pinyin = said.match(/\b[a-z]{6,}\b/g) ?? [];
      if (!zh.length && pinyin.length) asked = `${asked} ${pinyin.join(" ")}`;
    }
    const wanted = LIST_INTENT.filter(([re]) => re.test(query)).map(([, label]) => label);
    if (wanted.length) {
      for (const f of this.byId.values()) {
        if (out.length >= 2) break;
        if (f.id.startsWith("dp") && wanted.some((label) => label.test(f.text))) {
          seen.add(f.id);
          out.push(f);
        }
      }
    }
    if (quality) {
      for (const h of this.factIndex.search(asked, 60)) {
        const f = this.byId.get(h.id);
        const head = f?.text.split(/\s*[(（:：]/)[0]?.trim() ?? "";
        const aliases = (f?.text.slice(0, 120).match(/[(（]([A-Za-z][A-Za-z ,]+)[)）]/)?.[1] ?? "").split(/,\s*/).filter((a) => a.length >= 6);
        const named = (head.length >= 2 && asked.includes(head)) || aliases.some((a) => said.includes(a.toLowerCase()));
        if (!f || seen.has(f.id) || !REVIEW_FACT.test(f.id) || !named) continue;
        seen.add(f.id);
        out.push(f);
        if (out.length >= 2) break;
      }
    }
    const askHours = HOURS_ASK.test(query);
    const askWhere = WHERE_ASK.test(query);
    if (askHours || askWhere) {
      const zh = this.zhNames().filter(([re]) => new RegExp(re.source, "i").test(query)).map(([, z]) => z);
      const hay = `${query} ${zh.join(" ")}`;
      let pinned = 0;
      for (const f of this.kb.facts) {
        if (pinned >= 2) break;
        if (!f.id.startsWith("amapi-") || seen.has(f.id) || !((askHours && f.text.includes("stated opening hours")) || (askWhere && f.text.includes("Address on Amap")))) continue;
        const core = (name: string) => (name.split(/\s*[(（:：,，]/)[0] ?? "").trim().replace(/^《([^》]+)》.*$/, "$1").split(/[·•|｜\s]/)[0] ?? "";
        const named = [core(f.text), core(f.text.match(/listed on Amap as ([^ ]+)/)?.[1] ?? "")].some(
          (brand) => brand.length >= 3 && hay.includes(brand) && !this.kb.places.some((p) => p.nameZh !== brand && p.nameZh.includes(brand) && hay.includes(p.nameZh)),
        );
        if (!named) continue;
        seen.add(f.id);
        out.push(f);
        pinned++;
      }
    }
    for (const h of this.factIndex.search(query, k * 6)) {
      if (seen.has(h.id)) continue;
      seen.add(h.id);
      const f = this.byId.get(h.id);
      if (f) out.push(f);
      if (out.length >= k) break;
    }
    return out;
  }
}

function lev(a: string, b: string, max: number): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < low) low = v;
    }
    if (low > max) return max + 1;
    prev = cur;
  }
  return prev[b.length] ?? max + 1;
}

const CHAT: Record<string, string> = { wen: "when", wat: "what", wher: "where", wheres: "where is", hw: "how", u: "you", r: "are", ur: "your", pls: "please", plz: "please", tmrw: "tomorrow", tmr: "tomorrow" };

export const QUALITY_ASK = /好吃吗|好不好|怎么样|值不值|值得|口碑|评价|评分|坑人|网红|靠谱|推荐吗|好喝吗|好玩吗|worth|any good|is it good|good\?|overrated|reviews?|what do people (?:say|think)|people say|complain|legit|how is/i;

const REVIEW_FACT = /^(?:amap|dp|dph|dpm)-/;

const HOURS_ASK = /几点|开门|关门|营业|开放时间|\bhours?\b|\bopen|\bclos(?:e|ing)\b/i;
const WHERE_ASK = /地址|在哪|具体位置|怎么走|address|where (?:is|exactly)/i;

const ZH_TYPO: [RegExp, string][] = [
  [/黄贺楼|黄河楼|黄鹤搂|皇鹤楼|黄合楼/g, "黄鹤楼"],
  [/户步巷|胡部巷|户部港|护部巷/g, "户部巷"],
  [/昙花林|谈华林|檀华林|坛华林/g, "昙华林"],
  [/智民理|智明里|知民里|志民里/g, "智民里"],
  [/热干麵|热甘面|热干免/g, "热干面"],
  [/楚河汉界/g, "楚河汉街"],
  [/锅早/g, "过早"],
  [/(?<![A-Za-z])(?:siag|siga|sgai|sagi|saig|asig|sigg|saigg)(?![A-Za-z])/gi, "SAIG"],
];

export class Speller {
  private words = new Map<string, number>();

  constructor(texts: string[]) {
    for (const t of texts) for (const w of t.toLowerCase().match(/[a-z]{3,}/g) ?? []) this.words.set(w, (this.words.get(w) ?? 0) + 1);
  }

  zhFix(q: string): string {
    for (const [re, to] of ZH_TYPO) q = q.replace(re, to);
    return q;
  }

  fix(q: string): string {
    q = this.zhFix(q);
    return q.replace(/\b(wen|wat|wher|wheres|hw|u|r|ur|pls|plz|tmrw|tmr)\b/gi, (w) => CHAT[w.toLowerCase()] ?? w).replace(/[A-Za-z]{4,}/g, (w) => {
      const lw = w.toLowerCase();
      if (this.words.has(lw)) return w;
      const max = lw.length >= 8 ? 2 : 1;
      let best = "";
      let bestD = max + 1;
      let bestN = 0;
      for (const [c, n] of this.words) {
        if (Math.abs(c.length - lw.length) > max) continue;
        const d = lev(lw, c, max);
        if (d < bestD || (d === bestD && n > bestN)) {
          best = c;
          bestD = d;
          bestN = n;
        }
      }
      return best && bestD <= max ? best : w;
    });
  }
}

export const KB_PATH = fileURLToPath(new URL("../kb/kb.json", import.meta.url));

export function loadKnowledge(path = KB_PATH): Knowledge {
  if (!existsSync(path)) {
    return new Knowledge({ version: "empty", builtAt: new Date(0).toISOString(), facts: [], places: [], faq: [] });
  }
  return new Knowledge(JSON.parse(readFileSync(path, "utf8")) as KB);
}
