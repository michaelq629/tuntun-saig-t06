import { findSafety } from "./classify.mjs";
import { scanPII } from "./guard.mjs";

const withoutFalseAlarms = (text) => String(text ?? "").replace(/凉拌/g, "拌").replace(/解腻/g, "").replace(/咸香|香咸/g, "香").replace(/(不|没|能不)(咸|齁|腥|腻|油|坨|慢|贵|凉)/g, "");

export const ISSUE_TAGS = [
  { key: "safety", zh: "食品安全", en: "Food safety", test: (t) => findSafety(t).length > 0 },
  { key: "taste", zh: "口味", en: "Taste", re: /咸|齁|腥|太油|油腻|腻|难吃|怪味|不新鲜|像沙子|没味|太淡|坨/ },
  { key: "portion", zh: "分量", en: "Portion", re: /量少|份量.{0,3}少|分量.{0,3}少|面量.{0,6}少|吃不饱|缩水|鱼籽.{0,4}少|少了一半|太少|有点少/ },
  { key: "slow", zh: "慢", en: "Slow", re: /慢|超时|一个多小时|一个半小时|等了|晚了|迟到|分钟/ },
  { key: "delivery", zh: "配送", en: "Delivery", re: /骑手.{0,8}(洒|绕|错|慢|晚|找)|送错|隔壁|绕路|凉了|全凉|凉透|凉的|不热/ },
  { key: "packaging", zh: "包装", en: "Packaging", re: /洒|漏|包装破|破了|盖子|撒了|弄脏|湿了/ },
  { key: "service", zh: "服务", en: "Service", re: /备注|没人接|占线|客服|态度差|少送|漏送|没送/ },
  { key: "price", zh: "价格", en: "Price", re: /贵|涨价|涨了|性价比|割韭菜/ },
];

export function issueTags(text) {
  const t = withoutFalseAlarms(text);
  return ISSUE_TAGS.filter((tag) => (tag.test ? tag.test(t) : tag.re.test(t))).map((tag) => tag.key);
}

export const THEMES = [
  { key: "safety", zh: "食品安全问题", en: "Food-safety complaints", test: (t) => findSafety(t).length > 0, action_zh: "今天就逐项排查：后厨戴帽、鱼籽过筛、开封食材写日期", action_en: "Check today: hair nets in the kitchen, sieve the roe, date every opened ingredient" },
  { key: "soggy", zh: "面坨了", en: "Noodles went soggy", re: /坨|泡软|泡烂|粘成|黏成/, action_zh: "打包时汤面分装，面少煮 30 秒、过一遍凉水再装", action_en: "Pack noodles and sauce apart; cook 30 s less and rinse before packing" },
  { key: "slow", zh: "等太久", en: "Waited too long", re: /慢|超时|一个多小时|一个半小时|等了|晚了|分钟/, action_zh: "午晚高峰前备好两锅炸酱，平台上把预计送达调长 10 分钟", action_en: "Pre-make two pots of sauce before rush hours; add 10 min to the promised time" },
  { key: "cold", zh: "送到时凉了", en: "Arrived cold", re: /凉了|全凉|凉透|凉的|冰凉|不热/, action_zh: "外卖袋加铝箔保温袋，出餐后 5 分钟内交给骑手", action_en: "Use foil insulated bags; hand orders to the rider within 5 min" },
  { key: "portion", zh: "分量、鱼籽少", en: "Small portions, too little roe", re: /少|吃不饱|缩水/, action_zh: "鱼籽和面按克称，统一用一个量勺", action_en: "Weigh roe and noodles; use one scoop size for everyone" },
  { key: "salty", zh: "偏咸", en: "Too salty", re: /咸|齁/, action_zh: "炸酱减盐 10%，每锅出锅前尝一口", action_en: "Cut salt in the sauce by 10%; taste every pot" },
  { key: "spill", zh: "洒了、包装破", en: "Spilled or broken packaging", re: /洒|漏|破了|撒了|弄脏/, action_zh: "汤汁盒加封口膜，袋口贴封条", action_en: "Seal sauce cups with film; tape every bag shut" },
  { key: "price", zh: "嫌贵", en: "Feels too expensive", re: /贵|涨价|涨了|割韭菜|性价比/, action_zh: "考虑加一个小份或午市套餐", action_en: "Consider a smaller size or a lunch combo" },
  { key: "notes", zh: "备注没照做", en: "Order notes ignored", re: /备注/, action_zh: "打单时备注加粗打印，打包前再核一遍", action_en: "Print notes in bold; check them again before packing" },
  { key: "oily", zh: "太油", en: "Too oily", re: /太油|油腻|腻/, action_zh: "炸酱出锅前撇一次浮油", action_en: "Skim the oil off the sauce before serving" },
];

export const PRAISE = [
  { key: "roe", zh: "鱼籽给得足", en: "Generous roe", re: /鱼籽.{0,6}(足|多|粒粒|爆开|值)/ },
  { key: "sauce", zh: "酱香浓", en: "Rich sauce", re: /酱.{0,2}(香|浓)|咸香|锅气/ },
  { key: "fast", zh: "送得快、还是热的", en: "Fast and still hot", re: /送得.{0,2}快|出餐快|还是热的|温度刚好/ },
  { key: "packing", zh: "包装用心", en: "Careful packaging", re: /包装.{0,3}(严实|用心)|分装|细节/ },
  { key: "kids", zh: "孩子爱吃", en: "Kids love it", re: /孩子|儿童/ },
];

const DAY_MS = 86400000;
const WEEK_DAYS = 7;
const EXAMPLES_PER_THEME = 2;
const QUOTE_RADIUS = 12;

function quoteAround(text, re) {
  const m = re.exec(text);
  if (!m) return text.slice(0, QUOTE_RADIUS * 2);
  const start = Math.max(0, m.index - QUOTE_RADIUS);
  const end = Math.min(text.length, m.index + m[0].length + QUOTE_RADIUS);
  return (start > 0 ? "…" : "") + text.slice(start, end) + (end < text.length ? "…" : "");
}

function matches(theme, text) {
  return theme.test ? theme.test(text) : theme.re.test(text);
}

function themeSummary(theme, hits) {
  return {
    key: theme.key, zh: theme.zh, en: theme.en, count: hits.length,
    action_zh: theme.action_zh, action_en: theme.action_en,
    examples: hits.slice(0, EXAMPLES_PER_THEME).map((r) => ({ id: r.id, stars: r.stars, quote: theme.re ? quoteAround(r.textMasked, theme.re) : r.textMasked, quote_en: r.textEn ?? "" })),
  };
}

export function weeklyThemes(reviews, now = Date.now()) {
  const since = now - WEEK_DAYS * DAY_MS;
  const week = reviews.filter((r) => new Date(r.arrivedAt).getTime() >= since);
  const unhappy = week.filter((r) => r.label !== "好评").map((r) => ({ ...r, plain: withoutFalseAlarms(r.text) }));
  const happy = week.filter((r) => r.label === "好评");
  const complaints = THEMES.map((theme) => themeSummary(theme, unhappy.filter((r) => matches(theme, r.plain))))
    .filter((x) => x.count > 0)
    .sort((a, b) => (b.key === "safety") - (a.key === "safety") || b.count - a.count);
  const praise = PRAISE.map((p) => themeSummary(p, happy.filter((r) => p.re.test(r.text)))).filter((x) => x.count > 0).sort((a, b) => b.count - a.count);
  return { since: new Date(since).toISOString(), total: week.length, unhappy: unhappy.length, happy: happy.length, complaints, praise };
}

const NOT_PERSONAL = /^(隔壁|附近|对面|旁边)/;

function maskOne(finding) {
  const v = finding.value;
  if (finding.kind === "phone") {
    const digits = v.replace(/\D/g, "");
    return digits.length >= 7 ? digits.slice(0, 3) + "****" + digits.slice(-4) : "****";
  }
  if (finding.kind === "name") return [...v][0] + "**";
  return "***";
}

export function maskText(text, review = null) {
  let out = String(text ?? "");
  const found = scanPII(out, review).sort((a, b) => b.value.length - a.value.length);
  for (const f of found) if (!NOT_PERSONAL.test(f.value)) out = out.split(f.value).join(maskOne(f));
  return out;
}
