import { PLACES, PLACE_IDS } from './campus.mjs';
import { CATEGORIES, CAMPUS_NOW_MIN, FEE_CAP, defaultFee } from './request.mjs';

export const MAX_TEXT_CHARS = 300;

const PRIVATE_PATTERNS = [
  { re: /\d{17}[\dXx]/g, zh: '[身份证号已隐去]', en: '[ID number hidden]' },
  { re: /(?<!\d)1[3-9]\d{9}(?!\d)/g, zh: '[手机号已隐去]', en: '[phone hidden]' },
  { re: /(?<!\d)\d{8,12}(?!\d)/g, zh: '[学号已隐去]', en: '[student no. hidden]' },
  { re: /[\w.+-]+@[\w-]+\.[\w.]+/g, zh: '[邮箱已隐去]', en: '[email hidden]' },
  { re: /(\d{1,2}\s*(?:号楼|栋))\s*\d{3,4}\s*(?:室|房|宿舍)?/g, zh: '[宿舍号已隐去]', en: '[room no. hidden]', keepsBuilding: true },
  { re: /(?:宿舍|寝室|房间|room)\s*\d{3,4}/gi, zh: '[宿舍号已隐去]', en: '[room no. hidden]' },
];

export function scrubPrivate(text) {
  let clean = String(text ?? '');
  const hidden = [];
  for (const { re, zh, en, keepsBuilding } of PRIVATE_PATTERNS) {
    clean = clean.replace(re, (match, building) => { hidden.push({ zh, en }); return keepsBuilding ? `${building}${zh}` : zh; });
  }
  return { clean, hidden };
}

const CATEGORY_KEYWORDS = [
  ['study', /讲题|讲讲|讲一下|题目|作业|复习|高数|线代|辅导|教我|不会做|study|homework|tutor|explain|math/i],
  ['borrow', /借|伞|充电宝|充电器|计算器|雨衣|borrow|lend|umbrella|charger|power bank/i],
  ['carry', /搬|行李|抬|扛|箱子|carry|move|luggage|lift/i],
  ['parcel', /快递|包裹|驿站|菜鸟|取件|parcel|package|delivery/i],
  ['drink', /奶茶|咖啡|饮料|果茶|柠檬茶|杨枝甘露|可乐|bubble tea|coffee|drink|tea\b/i],
  ['food', /饭|面|粉|包子|饺子|馒头|外卖|夜宵|烧烤|煎饼|早餐|午餐|晚餐|吃|meal|food|lunch|dinner|breakfast|noodle|rice|snack|bbq/i],
  ['shop', /便利店|超市|小卖部|纸巾|日用|零食|水|牙膏|洗发|买|mart|shop|buy|tissue|water/i],
];

const CHINESE_DIGITS = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
function chineseNumber(text) {
  if (/^\d+$/.test(text)) return Number(text);
  if (text === '十') return 10;
  if (text.startsWith('十')) return 10 + (CHINESE_DIGITS[text[1]] ?? 0);
  if (text.includes('十')) return CHINESE_DIGITS[text[0]] * 10 + (CHINESE_DIGITS[text[2]] ?? 0);
  return CHINESE_DIGITS[text] ?? NaN;
}

const GENERIC_WORDS = /^(lend|borrow|吃|买|借|搬|抬|扛|讲讲|讲一下|教我|不会做|饭|水|buy|move|lift|food|meal|explain|drink)$/i;

export function detectCategory(text) {
  for (const [category, re] of CATEGORY_KEYWORDS) {
    const m = re.exec(text);
    if (m) return { category, item: GENERIC_WORDS.test(m[0]) ? '' : m[0] };
  }
  return { category: 'other', item: '' };
}

function placeMentions(text) {
  const lower = text.toLowerCase();
  const found = [];
  for (const id of PLACE_IDS) {
    for (const alias of [...PLACES[id].alias].sort((a, b) => b.length - a.length)) {
      const at = lower.indexOf(alias.toLowerCase());
      if (at >= 0) { found.push({ id, at, end: at + alias.length }); break; }
    }
  }
  const isInsideLonger = (m) => found.some((o) => o !== m && o.at <= m.at && o.end >= m.end && o.end - o.at > m.end - m.at);
  return found.filter((m) => !isInsideLonger(m)).sort((a, b) => a.at - b.at);
}

const DROPOFF_CUE = /(送到|送去|送至|带到|带回|拿到|拿回|放到|到|在|to|at)\s*$/i;

export function detectPlaces(text, category, requesterBuilding) {
  const mentions = placeMentions(text);
  const isDorm = (m) => PLACES[m.id].kind === 'dorm';
  const cued = mentions.filter((m) => DROPOFF_CUE.test(text.slice(Math.max(0, m.at - 4), m.at)) && (isDorm(m) || !CATEGORIES[category].defaultPickup));
  const dropoffMention = cued[cued.length - 1] || mentions.find(isDorm) || (CATEGORIES[category].isErrand ? null : mentions[0]);
  const dropoff = dropoffMention?.id || requesterBuilding;
  const pickupMention = mentions.find((m) => m !== dropoffMention && !isDorm(m));
  const pickup = pickupMention?.id || (category === 'carry' ? null : CATEGORIES[category].defaultPickup);
  return { pickup: pickup === dropoff ? null : pickup, dropoff, saidPickup: Boolean(pickupMention), saidDropoff: Boolean(dropoffMention) };
}

const PERIOD_OFFSET = [[/下午|晚上|今晚|傍晚|pm|evening|tonight/i, 12], [/中午|noon/i, 0], [/早上|上午|早晨|明早|am|morning/i, 0]];

export function detectTime(text, nowMin = CAMPUS_NOW_MIN) {
  const within = /(\d+|半)\s*(?:个)?\s*(小时|分钟)\s*内|within\s*(\d+)\s*(min|minutes|hour|hours)/i.exec(text);
  if (within) {
    const n = within[1] === '半' ? 0.5 : Number(within[1] || within[3]);
    const unit = within[2] || within[4];
    const minutes = /小时|hour/i.test(unit) ? n * 60 : n;
    return { timeMin: Math.min(1439, nowMin + Math.round(minutes)), timeKind: 'by', said: true };
  }
  const clock = /(早上|上午|早晨|明早|明天早上|中午|下午|傍晚|晚上|今晚)?\s*(\d{1,2}|[一二两三四五六七八九十]{1,3})\s*(?:[点:：时]|o'?clock)\s*(半|一刻|\d{1,2})?\s*(?:分)?\s*(前|之前|以前)?/.exec(text)
    || /(?:(by|before|at)\s*)(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i.exec(text);
  if (!clock) return { timeMin: nowMin, timeKind: 'now', said: /现在|马上|立刻|急|now|asap|right away/i.test(text) };
  const isEnglish = /^(by|before|at)/i.test(clock[0]);
  let hour = chineseNumber(clock[2]);
  const minutePart = clock[3];
  const minute = minutePart === '半' ? 30 : minutePart === '一刻' ? 15 : Number(minutePart || 0);
  const periodText = isEnglish ? clock[4] || '' : clock[1] || '';
  const offset = PERIOD_OFFSET.find(([re]) => re.test(periodText))?.[1];
  if (offset === 12 && hour < 12) hour += 12;
  if (offset === undefined && hour >= 1 && hour <= 6) hour += 12;
  if (!Number.isFinite(hour) || hour > 23 || minute > 59) return { timeMin: nowMin, timeKind: 'now', said: false };
  const saysBefore = /(by|before)\s*$/i.test(text.slice(Math.max(0, clock.index - 8), clock.index));
  const isDeadline = isEnglish ? /^(by|before)/i.test(clock[0]) : Boolean(clock[4]) || saysBefore;
  return { timeMin: hour * 60 + minute, timeKind: isDeadline ? 'by' : 'at', said: true };
}

export function detectFee(text) {
  const m = /[¥￥]\s*(\d{1,4})|(\d{1,4})\s*(分|块钱|块|元|yuan|rmb)/i.exec(text);
  return m ? Number(m[1] ?? m[2]) : null;
}

export function parseByRules(rawText, { requesterBuilding, nowMin = CAMPUS_NOW_MIN } = {}) {
  const text = String(rawText ?? '').slice(0, MAX_TEXT_CHARS);
  const { category, item } = detectCategory(text);
  const places = detectPlaces(text, category, requesterBuilding);
  const time = detectTime(text, nowMin);
  const saidFee = detectFee(text);
  const fee = saidFee === null ? defaultFee(category, places.pickup, places.dropoff) : Math.min(FEE_CAP, saidFee);
  return {
    request: { category, item, pickup: places.pickup, dropoff: places.dropoff, timeMin: time.timeMin, timeKind: time.timeKind, fee },
    sources: {
      category: item ? 'said' : 'guessed',
      pickup: places.saidPickup ? 'said' : 'default',
      dropoff: places.saidDropoff ? 'said' : 'default',
      time: time.said ? 'said' : 'default',
      fee: saidFee === null ? 'default' : saidFee > FEE_CAP ? 'capped' : 'said',
    },
  };
}
