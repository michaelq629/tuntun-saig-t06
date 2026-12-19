import { PLACES, walkMin, queueMin, suggestFee, hhmm } from './campus.mjs';

export const CAMPUS_NOW_MIN = 11 * 60 + 40;
export const FEE_CAP = 50;
export const FAVOUR_FEE = 2;
export const MINUTES_PER_DAY = 1440;

export const CATEGORIES = {
  food: { nounZh: '带饭', nounEn: 'food run', zh: '带饭', en: 'Bring food', defaultPickup: 'canE', isErrand: true, sessionMin: 0 },
  drink: { nounZh: '带饮料', nounEn: 'drink run', zh: '带饮料', en: 'Bring a drink', defaultPickup: 'tea', isErrand: true, sessionMin: 0 },
  parcel: { nounZh: '取快递', nounEn: 'parcel', zh: '取快递', en: 'Fetch a parcel', defaultPickup: 'parcel', isErrand: true, sessionMin: 0 },
  shop: { nounZh: '代买', nounEn: 'mart run', zh: '代买日用品', en: 'Buy from the mart', defaultPickup: 'mart', isErrand: true, sessionMin: 0 },
  carry: { nounZh: '搬东西', nounEn: 'carrying', zh: '搬东西', en: 'Help carry things', defaultPickup: null, isErrand: true, sessionMin: 10 },
  borrow: { nounZh: '借东西', nounEn: 'loan', zh: '借东西', en: 'Lend something', defaultPickup: null, isErrand: false, sessionMin: 2 },
  study: { nounZh: '讲题', nounEn: 'homework', zh: '讲题', en: 'Explain homework', defaultPickup: null, isErrand: false, sessionMin: 30 },
  other: { nounZh: '事', nounEn: 'favour', zh: '其他求助', en: 'Other help', defaultPickup: null, isErrand: false, sessionMin: 15 },
};
export const CATEGORY_IDS = Object.keys(CATEGORIES);
export const TIME_KINDS = ['now', 'at', 'by'];

export const firstStop = (request) => request.pickup || request.dropoff;

export function defaultFee(category, pickup, dropoff) {
  if (!CATEGORIES[category]?.isErrand) return FAVOUR_FEE;
  return suggestFee(pickup || dropoff, dropoff).fee;
}

export function taskWindow(request, approachMin) {
  const legMin = request.pickup ? walkMin(request.pickup, request.dropoff) : 0;
  const queue = request.pickup ? queueMin(request.pickup, request.timeMin) : 0;
  const duration = approachMin + queue + legMin + CATEGORIES[request.category].sessionMin;
  const start = request.timeKind === 'by' ? request.timeMin - duration : request.timeMin;
  return { start, end: start + duration, duration };
}

export function isValidRequest(request) {
  return Boolean(request)
    && CATEGORY_IDS.includes(request.category)
    && (request.pickup === null || Boolean(PLACES[request.pickup]))
    && Boolean(PLACES[request.dropoff])
    && Number.isInteger(request.timeMin) && request.timeMin >= 0 && request.timeMin < MINUTES_PER_DAY
    && TIME_KINDS.includes(request.timeKind)
    && Number.isFinite(request.fee) && request.fee >= 0 && request.fee <= FEE_CAP;
}

export function describeRequest(request) {
  const cat = CATEGORIES[request.category];
  const timeZh = request.timeKind === 'now' ? `现在（${hhmm(request.timeMin)}）` : `${hhmm(request.timeMin)}${request.timeKind === 'by' ? ' 前' : ''}`;
  const timeEn = request.timeKind === 'now' ? `now (${hhmm(request.timeMin)})` : `${request.timeKind === 'by' ? 'by ' : 'at '}${hhmm(request.timeMin)}`;
  const route = (lang) => (request.pickup ? `${PLACES[request.pickup][lang]} → ${PLACES[request.dropoff][lang]}` : PLACES[request.dropoff][lang]);
  return {
    zh: `${cat.zh}${request.item ? `（${request.item}）` : ''} · ${route('zh')} · ${timeZh} · ¥${request.fee}`,
    en: `${cat.en}${request.item ? ` (${request.item})` : ''} · ${route('en')} · ${timeEn} · ¥${request.fee}`,
  };
}
