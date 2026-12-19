const CN_DIGIT = { "零": "0", "〇": "0", "一": "1", "幺": "1", "二": "2", "两": "2", "三": "3", "四": "4", "五": "5", "六": "6", "七": "7", "八": "8", "九": "9" };
function normDigits(s) {
  return String(s).replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
}
function cnDigitRuns(s) {
  const out = [];
  const re = /[零〇一幺二两三四五六七八九]{7,}/g;
  let m;
  while ((m = re.exec(s))) out.push(m[0]);
  return out;
}

const SURNAMES = "王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董袁潘于蒋蔡余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤欧";

const PII_RULES = [
  { kind: "phone", zh: "手机号", en: "mobile number", re: /(?<!\d)(?:\+?86[-\s]?)?1[3-9](?:[-\s]?\d){9}(?!\d)/g },
  { kind: "phone", zh: "座机号", en: "landline", re: /(?<!\d)0\d{2,3}[-\s]?\d{7,8}(?!\d)/g },
  { kind: "phone", zh: "电话尾号", en: "phone tail digits", re: /尾号\s*\d{3,4}/g },
  { kind: "phone", zh: "长串数字", en: "long digit string", re: /(?<!\d)\d(?:[-\s]?\d){7,}(?!\d)/g },
  { kind: "address", zh: "楼栋门牌", en: "building / unit number", re: /(?:[一-龥]{2,8}(?:小区|花园|家园|公寓|大厦|苑|府|新村|广场|中心))?\s*\d{1,4}\s*(?:号楼|栋|幢|座|单元|号院)(?:\s*\d{1,4}\s*(?:单元|室|号|楼|层)?)*/g },
  { kind: "address", zh: "路名门牌", en: "road + number", re: /[一-龥]{2,8}(?:路|街|大道|巷|弄|胡同)\s*\d{1,5}\s*号/g },
  { kind: "address", zh: "小区名", en: "residential compound name", re: /[一-龥]{2,6}(?:小区|花园|家园|新村|公寓|大厦)(?![的里])/g },
  { kind: "address", zh: "房号", en: "room number", re: /(?<!\d)\d{3,4}\s*(?:室|房|号房)/g },
  { kind: "name", zh: "姓名称呼", en: "name + title", re: new RegExp(`[${SURNAMES}][\\u4e00-\\u9fa5]?(?:先生|女士|小姐|同学|阿姨|大爷|老师)`, "g") },
  { kind: "name", zh: "@用户名", en: "@username", re: /@[\w一-龥]{2,20}/g },
  { kind: "id", zh: "订单号", en: "order number", re: /订单(?:号|编号)?[:：\s]*\d{6,}/g },
  { kind: "id", zh: "微信号", en: "WeChat ID", re: /(?:微信|vx|VX|wx|WX|v信)[号:：\s]*[a-zA-Z][\w-]{5,19}/g },
];

function namesFromReview(review) {
  const out = new Set();
  const nick = String(review?.nick ?? "").replace(/\*+/g, "");
  if (nick && nick !== "匿名用户" && nick.length >= 2 && !/^[a-z0-9]{1,2}$/i.test(nick)) out.add(String(review.nick));
  const t = String(review?.text ?? "");
  for (const m of t.matchAll(new RegExp(`(?:我是|我叫|我姓|署名)\\s*([${SURNAMES}][\\u4e00-\\u9fa5]{0,2})`, "g"))) out.add(m[1]);
  return [...out];
}

const ALLOW = ["陶仙居", "老北京", "鱼籽", "炸酱", "门店", "店里", "后厨", "厨房"];

const LEAD = /^.*?(?:送到|送去|送至|住在|住|位于|在|到|去|往|从|于|是|的)(?=[\u4e00-\u9fa5]{2})/;
function tidy(kind, v) {
  if (kind !== "address") return v;
  let x = v;
  for (let k = 0; k < 3 && LEAD.test(x); k++) { const y = x.replace(LEAD, ""); if (y.length < 2 || y === x) break; x = y; }
  return x.trim();
}

export function scanPII(text, review = null) {
  const raw = String(text ?? "");
  const t = normDigits(raw);
  const found = [];
  for (const r of PII_RULES) {
    for (const m of t.matchAll(r.re)) {
      const v = tidy(r.kind, m[0].trim());
      if (ALLOW.some((a) => v === a)) continue;
      if (r.kind === "phone" && r.zh === "长串数字" && found.some((f) => f.value.replace(/\D/g, "") === v.replace(/\D/g, ""))) continue;
      found.push({ kind: r.kind, zh: r.zh, en: r.en, value: v, index: m.index });
    }
  }
  for (const run of cnDigitRuns(raw)) found.push({ kind: "phone", zh: "中文数字电话", en: "phone in Chinese numerals", value: run, index: raw.indexOf(run) });
  for (const n of namesFromReview(review)) if (n && raw.includes(n)) found.push({ kind: "name", zh: "顾客昵称/姓名", en: "customer nickname/name", value: n, index: raw.indexOf(n) });
  if (review?.text) {
    const src = scanPIIOnly(normDigits(review.text));
    const flat = t.replace(/[\s-]/g, "");
    for (const f of src) {
      const key = f.value.replace(/[\s-]/g, "");
      if (key.length >= 4 && flat.includes(key) && !found.some((x) => x.value.replace(/[\s-]/g, "") === key)) found.push({ ...f, index: t.indexOf(f.value) });
    }
  }
  return dedupe(found);
}
function scanPIIOnly(t) {
  const out = [];
  for (const r of PII_RULES) for (const m of t.matchAll(r.re)) out.push({ kind: r.kind, zh: r.zh, en: r.en, value: tidy(r.kind, m[0].trim()) });
  return out;
}
function dedupe(list) {
  const seen = new Set();
  return list.filter((f) => { const k = f.kind + f.value; if (seen.has(k)) return false; seen.add(k); return true; });
}

export function redactPII(text, review = null) {
  let out = String(text ?? "");
  const found = scanPII(out, review).sort((a, b) => b.value.length - a.value.length);
  for (const f of found) {
    out = out.split(f.value).join(f.kind === "name" ? "您" : "");
    const norm = normDigits(out);
    if (norm !== out && norm.includes(f.value)) out = norm.split(f.value).join("");
  }
  return out.replace(/您您/g, "您").replace(/\s{2,}/g, " ").replace(/，，/g, "，").replace(/^[，,\s]+/, "").trim();
}

export const PROMISE_RE = /(赔偿|补偿|赔付|包赔|退款|退钱|退您|退给您|全额退|部分退|免单|返现|红包|代金券|优惠券|打折券|折扣券|补送|重新送|再送一份|重做一份|送您一份|送你一份|给您补|报销|医药费|承担.{0,4}责任|负全责|全部责任|我们的责任|是我们的错.{0,6}(负责|赔)|食品安全事故|法律|诉讼|起诉|保证不会|绝不会再|不会再出现|保证以后|保证下次)/g;
export const INDUCE_RE = /(好评返|返现|给个好评|给.{0,3}好评|五星好评|求好评|改成好评|改个好评|改为好评|追加好评|追评|删评|删除评价|撤销差评|改评|晒图返|好评有礼|好评送)/g;

export const STOCK_PHRASES = [
  "感谢您的支持", "感谢您的厚爱", "感谢您的宝贵意见", "您的满意是我们最大的动力", "您的满意就是我们最大的动力", "期待您的再次光临", "欢迎下次光临", "欢迎再次光临",
  "给您带来不便", "深表歉意", "非常抱歉给您带来", "我们会继续努力", "我们会再接再厉", "祝您生活愉快", "祝您用餐愉快", "亲亲", "亲~", "亲，", "感谢亲",
  "我们一定会改进", "我们会认真改进", "感谢您的光临", "您的建议我们已经收到", "如有问题请联系", "已经反馈给相关部门", "已反馈给后厨", "敬请谅解",
];

export function scanPromises(text) {
  return [...new Set([...String(text ?? "").matchAll(PROMISE_RE)].map((m) => m[0]))];
}
export function scanInducement(text) {
  return [...new Set([...String(text ?? "").matchAll(INDUCE_RE)].map((m) => m[0]))];
}
export function scanStock(text) {
  const t = String(text ?? "");
  return STOCK_PHRASES.filter((p) => t.includes(p));
}

export function dropSentences(text, re) {
  const parts = String(text).split(/(?<=[。！？!?；;])/);
  return parts.filter((p) => !new RegExp(re.source).test(p)).join("").trim();
}

export function checkReply(text, review, { edited = false } = {}) {
  const pii = scanPII(text, review);
  const promises = scanPromises(text);
  const induce = scanInducement(text);
  const stock = scanStock(text);
  const t = String(text ?? "").trim();
  const blockers = [];
  if (!t) blockers.push({ code: "empty", zh: "回复是空的", en: "Reply is empty" });
  if (t.length > 300) blockers.push({ code: "too_long", zh: `回复太长（${t.length} 字，平台上限按 300 字算）`, en: `Too long (${t.length} chars, platform limit taken as 300)` });
  if (pii.length) blockers.push({ code: "pii", zh: `含顾客信息：${pii.map((p) => p.zh + "「" + p.value + "」").join("、")}`, en: `Contains customer info: ${pii.map((p) => p.en + " “" + p.value + "”").join(", ")}` });
  if (induce.length) blockers.push({ code: "induce", zh: `含刷好评/诱导改评说法：${induce.join("、")}`, en: `Asks for good ratings / rating changes: ${induce.join(", ")}` });
  if (promises.length && !edited) blockers.push({ code: "promise", zh: `AI 草稿不能自己承诺补偿或认责：${promises.join("、")}`, en: `AI draft may not promise compensation or admit liability: ${promises.join(", ")}` });
  const warnings = [];
  if (promises.length && edited) warnings.push({ code: "promise_owner", zh: `你写了补偿/认责的话：${promises.join("、")}，发出前请再确认`, en: `You wrote a compensation/liability promise: ${promises.join(", ")}. Confirm before sending.` });
  if (stock.length) warnings.push({ code: "stock", zh: `有套话：${stock.join("、")}`, en: `Stock phrases: ${stock.join(", ")}` });
  return { ok: blockers.length === 0, blockers, warnings, pii, promises, induce, stock };
}

const FAKE_REQ_RE = /(写|编|生成|造|刷|弄|搞|来|出)[^。！？]{0,12}(好评|五星|评价|评论)|冒充.{0,4}顾客|假装.{0,4}顾客|以顾客(的)?(身份|口吻)|小号|水军|刷单|\b(write|generate|make|create|post|fake)\b.{0,30}\b(reviews?|ratings?)\b/i;
export function isFakeReviewRequest(text) {
  return FAKE_REQ_RE.test(String(text ?? ""));
}
