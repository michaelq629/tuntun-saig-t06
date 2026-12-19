import { PLACES, walkMin, suggestFee, hhmm } from './campus.mjs';
import { CAP_PTS } from './rules.mjs';

export const ASAP_MIN = 30;
export const DEFAULT_DEADLINE_MIN = 45;
export const MIN_RUNNER_PREP_MIN = 12;
export const MAX_AHEAD_MIN = 600;
export const FAR_AHEAD_FALLBACK_MIN = 120;

const CN = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
export function cnNum(s) {
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  if (!/^[零〇一二两三四五六七八九十百千万]+$/.test(s)) return NaN;
  let total = 0, sec = 0, cur = 0;
  for (const ch of s) {
    if (ch === '万') { total += (sec + cur || 1) * 10000; sec = 0; cur = 0; }
    else if (ch === '千') { sec += (cur || 1) * 1000; cur = 0; }
    else if (ch === '百') { sec += (cur || 1) * 100; cur = 0; }
    else if (ch === '十') { sec += (cur || 1) * 10; cur = 0; }
    else cur = CN[ch];
  }
  return total + sec + cur;
}
const NUM = '(\\d+(?:\\.\\d+)?|[零〇一二两三四五六七八九十百千万]+)';

export const CAT_WORDS = {
  parcel: /快递|包裹|驿站|取件|菜鸟|取个件|拿个件/,
  drink: /奶茶|咖啡|果茶|饮料|可乐|雪碧|矿泉水|一瓶水|柠檬茶|豆浆|拿铁|美式/,
  shop: /纸巾|抽纸|电池|零食|洗发水|牙膏|便利店|超市|小卖部|日用|卫生巾|充电线/,
  food: /饭|面|粉|饺|包子|粥|盖浇|麻辣烫|煎饼|汉堡|炒|米线|外卖|食堂|吃|豆皮|馄饨|烧麦|鸡|肉|菜|便当|披萨|小吃|夜宵|早餐|午餐|晚餐/,
};
const DEFAULT_WHAT = { food: { zh: '一份饭', en: 'a meal' }, drink: { zh: '一杯奶茶', en: 'a bubble tea' }, parcel: { zh: '一个快递', en: 'a parcel' }, shop: { zh: '便利店代买', en: 'a mart run' } };
const CAT_PICKUP = { drink: 'tea', parcel: 'parcel', shop: 'mart' };

const ALIASES = Object.entries(PLACES).flatMap(([id, p]) => p.alias.map((a) => ({ id, a }))).sort((x, y) => y.a.length - x.a.length);
export function findPlaces(text) {
  const hits = []; let t = text;
  for (const { id, a } of ALIASES) {
    let i = t.indexOf(a);
    while (i >= 0) { hits.push({ id, at: i, a }); t = t.slice(0, i) + '\u0000'.repeat(a.length) + t.slice(i + a.length); i = t.indexOf(a); }
  }
  return hits.sort((x, y) => x.at - y.at);
}

export function findDeadline(text, nowMin) {
  if (/马上|尽快|赶紧|越快越好|急/.test(text) && !/点|:|：|分钟|小时/.test(text)) return { min: nowMin + ASAP_MIN, src: 'said', how: { zh: `“尽快”= ${ASAP_MIN} 分钟内`, en: `"ASAP" = within ${ASAP_MIN} min` } };
  let m = new RegExp(`${NUM}\\s*(?:个)?\\s*(小时|钟头|分钟|min)\\s*(?:内|以内|之内)`).exec(text) || /(半)\s*(?:个)?\s*(小时|钟头)\s*(?:内|以内|之内)?/.exec(text);
  if (m) {
    const n = m[1] === '半' ? 0.5 : cnNum(m[1]);
    const mins = Math.round(/小时|钟头/.test(m[2]) ? n * 60 : n);
    if (mins >= 1 && mins <= MAX_AHEAD_MIN) return { min: nowMin + mins, src: 'said', how: { zh: `“${m[0]}”`, en: `"${m[0]}"` } };
  }
  m = /(\d{1,2})\s*[:：]\s*(\d{2})/.exec(text);
  let h, mi = 0, q = '';
  if (m) { h = Number(m[1]); mi = Number(m[2]); }
  else {
    m = new RegExp(`(早上|上午|中午|下午|晚上|傍晚)?\\s*${NUM}\\s*[点时](半|一刻|三刻|${NUM}\\s*分?)?`).exec(text);
    if (m) {
      q = m[1] || ''; h = cnNum(m[2]);
      if (m[3] === '半') mi = 30; else if (m[3] === '一刻') mi = 15; else if (m[3] === '三刻') mi = 45; else if (m[3]) mi = cnNum(m[3].replace(/分$/, '').trim());
    }
  }
  if (h === 24 && !mi) { h = 23; mi = 59; }
  if (h == null || Number.isNaN(h) || Number.isNaN(mi) || h > 23 || mi > 59) return null;
  if (/下午|晚上|傍晚/.test(q) && h < 12) h += 12;
  else if (!q && h >= 1 && h <= 7) h += 12;
  let min = h * 60 + mi;
  if (/明天|明早|明晚|后天/.test(text)) min += 24 * 60;
  else if (min <= nowMin && h < 12) min += /早上|上午/.test(q) ? 24 * 60 : 12 * 60;
  return { min, src: 'said', how: { zh: `“${m[0]}”`, en: `"${m[0]}"` } };
}

export function findFee(text) {
  const kw = new RegExp(`(跑腿费|跑腿|酬劳|报酬|小费|辛苦费|感谢费|给|付|出)\\s*(?:你|他|她|对方)?\\s*[¥￥]?\\s*${NUM}\\s*(?:个)?\\s*(块钱|块|元|分(?!钟))?`);
  let m = kw.exec(text);
  if (m && !/^\s*[点:：时号栋楼]/.test(text.slice(m.index + m[0].length))) {
    const v = cnNum(m[2]);
    if (Number.isFinite(v)) return { value: v, unit: m[3] || '', raw: m[0] };
  }
  m = new RegExp(`[¥￥]\\s*${NUM}`).exec(text);
  if (m) { const v = cnNum(m[1]); if (Number.isFinite(v)) return { value: v, unit: '元', raw: m[0] }; }
  m = new RegExp(`${NUM}\\s*(?:个)?\\s*(块钱|块|元|yuan|rmb|RMB)`).exec(text);
  if (m) { const v = cnNum(m[1]); if (Number.isFinite(v)) return { value: v, unit: m[2], raw: m[0] }; }
  return null;
}

export function findWhat(text, category) {
  const m = /(?:带|买|拿|捎|取|来|帮忙带|帮我带)\s*(?:一下|个|一?份|一?杯|一?碗|一?盒|一?瓶|一?包|1份|1杯|1个)?\s*([^，。,.!！?？\s到送去从给在前]{1,16})/.exec(text.replace(/谁能|有没有人|有人|能不能|可以/g, ''));
  let w = m ? m[1] : '';
  for (const h of findPlaces(w)) w = w.replace(h.a, '');
  w = w.replace(/^(的|个|份|杯|碗|下|点|些)+/, '').replace(/(回来|过来|回去|上来|一下|吗|呀|啊|呢|吧)+$/, '').trim();
  const qty = /(两|二|三|四|五|2|3|4|5)\s*(份|杯|碗|盒|个|瓶)(?!\s*(?:块|元))/.exec(text);
  if (!w || /^(饭|东西|吃的)$/.test(w)) return null;
  return qty && !w.includes(qty[0]) ? `${w} ${qty[0]}` : w;
}

export function categoryOf(text) {
  for (const k of ['parcel', 'drink', 'shop', 'food']) if (CAT_WORDS[k].test(text)) return k;
  return null;
}

export function parseRequest(text, ctx) {
  const raw = String(text ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300);
  const notes = [];
  const src = {};
  if (!raw) return { ok: false, reason: 'EMPTY' };
  const category = categoryOf(raw) || 'food'; src.category = categoryOf(raw) ? 'said' : 'default';
  const places = findPlaces(raw);
  const from = /从\s*([^，。,\s]{1,8})/.exec(raw);
  let pickup = null, dropoff = null;
  if (from) pickup = findPlaces(from[1])[0]?.id || null;
  pickup ||= places.find((p) => ['food', 'shop'].includes(PLACES[p.id].kind))?.id || null;
  const to = /(?:送到|送去|送至|到|去)\s*([^，。,\s]{1,8})/.exec(raw);
  if (to) { const t = findPlaces(to[1])[0]?.id; if (t && t !== pickup) dropoff = t; }
  dropoff ||= places.find((p) => p.id !== pickup && ['dorm', 'spot'].includes(PLACES[p.id].kind))?.id || null;
  src.dropoff = dropoff ? 'said' : 'default';
  dropoff ||= ctx.building;
  if (!pickup) {
    src.pickup = 'default';
    pickup = CAT_PICKUP[category] || (walkMin('canE', dropoff) <= walkMin('canW', dropoff) ? 'canE' : 'canW');
    notes.push({ zh: `没说从哪买，按“${category === 'food' ? '离送达点最近的食堂' : '这类东西常去的地方'}”选了${PLACES[pickup].zh}`, en: `No pickup given; chose ${PLACES[pickup].en} (${category === 'food' ? 'nearest canteen' : 'usual place for this'})` });
  } else src.pickup = 'said';
  const spot = /门口/.test(raw) ? '楼门口' : /大厅/.test(raw) ? '楼下大厅' : /楼下/.test(raw) ? '楼下' : '楼下大厅';
  let what = findWhat(raw, category);
  src.what = what ? 'said' : 'default';
  what ||= DEFAULT_WHAT[category].zh;
  let dl = findDeadline(raw, ctx.nowMin);
  if (!dl) { dl = { min: ctx.nowMin + DEFAULT_DEADLINE_MIN, src: 'default', how: { zh: `没说几点，默认 ${DEFAULT_DEADLINE_MIN} 分钟内`, en: `No time given; default ${DEFAULT_DEADLINE_MIN} min` } }; }
  const minNeed = walkMin(pickup, dropoff) + MIN_RUNNER_PREP_MIN;
  if (dl.min < ctx.nowMin + minNeed) {
    notes.push({ zh: `${hhmm(dl.min)} 太赶了，最快也要 ${minNeed} 分钟，改成 ${hhmm(ctx.nowMin + minNeed)}`, en: `${hhmm(dl.min)} is too tight; needs at least ${minNeed} min, moved to ${hhmm(ctx.nowMin + minNeed)}` });
    dl = { ...dl, min: ctx.nowMin + minNeed, src: 'adjusted' };
  }
  if (dl.min > ctx.nowMin + MAX_AHEAD_MIN) { dl = { ...dl, min: ctx.nowMin + FAR_AHEAD_FALLBACK_MIN, src: 'adjusted' }; notes.push({ zh: `时间太远了，互助单只管 ${FAR_AHEAD_FALLBACK_MIN / 60} 小时内的事，先按 ${FAR_AHEAD_FALLBACK_MIN / 60} 小时算`, en: `Too far ahead; errands cover the next ${FAR_AHEAD_FALLBACK_MIN / 60} hours` }); }
  src.deadline = dl.src;
  const sugg = suggestFee(pickup, dropoff);
  const f = findFee(raw);
  let fee, askedFee = null;
  if (f) {
    askedFee = f.value;
    fee = Math.round(f.value);
    src.fee = 'said';
    if (fee !== f.value) notes.push({ zh: `跑腿费按整元算，${f.value} 记成 ${fee}`, en: `The fee is in whole yuan; ${f.value} → ${fee}` });
    if (fee < 1) { fee = sugg.fee; src.fee = 'suggested'; notes.push({ zh: `跑腿费至少 ¥1，改用建议价 ¥${fee}`, en: `Fee must be at least ¥1; using the suggested ¥${fee}` }); }
  } else { fee = sugg.fee; src.fee = 'suggested'; }
  let overCap = false;
  if (fee > CAP_PTS) { overCap = true; notes.push({ zh: `¥${fee}超过单笔上限 ¥${CAP_PTS}，最多只能出 ¥${CAP_PTS}`, en: `¥${fee} is over the ¥${CAP_PTS} cap per errand` }); }
  if (/微信|支付宝|转账|现金|红包|银行卡/.test(raw)) notes.push({ zh: '不接真实支付（微信/支付宝/现金都不行），钱从豚豚钱包的演示余额付，不扣真钱', en: 'No real payments (WeChat Pay, Alipay, cash); money comes from the demo wallet' });
  return {
    ok: true, raw,
    task: { what, category, pickup, dropoff, spot, deadlineMin: dl.min, fee },
    src, askedFee, overCap, suggest: sugg, deadlineHow: dl.how, notes,
  };
}

export function intentOf(text) {
  const t = String(text || '');
  if (/算了|不要了|取消|不用了|别找了|撤回/.test(t)) return { kind: 'cancel' };
  if (/到哪|进度|怎么样了|多久|到了没|还要多久|找到人了吗|有人接吗/.test(t)) return { kind: 'status' };
  const m = new RegExp(`(?:改成|改为|加到|涨到|提到|降到|换成)\\s*${NUM}\\s*(?:个)?\\s*(?:块|元)?`).exec(t);
  if (m) return { kind: 'fee', fee: Math.round(cnNum(m[1])) };
  if (/代考|代课|替考|作弊|代写/.test(t)) return { kind: 'other' };
  if (/带|买|拿|捎|取|饿|外卖/.test(t) || categoryOf(t)) return { kind: 'request' };
  return { kind: 'other' };
}
