export const WALK_M_PER_MIN = 80;
export const DEFAULT_QUEUE_MIN = 3;
export const MEAL_PEAKS = [[710, 740], [1050, 1080]];
export const PEAK_EXTRA_QUEUE_MIN = 4;
export const RUNNER_APPROACH_MIN = 4;

export const PLACES = {
  d1: { zh: '1号楼', en: 'Dorm 1', kind: 'dorm', x: 100, y: 120, alias: ['1号楼', '一号楼', '1栋', '一栋', '1号宿舍'] },
  d2: { zh: '2号楼', en: 'Dorm 2', kind: 'dorm', x: 220, y: 100, alias: ['2号楼', '二号楼', '2栋', '二栋', '2号宿舍'] },
  d3: { zh: '3号楼', en: 'Dorm 3', kind: 'dorm', x: 340, y: 140, alias: ['3号楼', '三号楼', '3栋', '三栋', '3号宿舍'] },
  d4: { zh: '4号楼', en: 'Dorm 4', kind: 'dorm', x: 460, y: 110, alias: ['4号楼', '四号楼', '4栋', '四栋', '4号宿舍'] },
  d5: { zh: '5号楼', en: 'Dorm 5', kind: 'dorm', x: 580, y: 160, alias: ['5号楼', '五号楼', '5栋', '五栋', '5号宿舍'] },
  d6: { zh: '6号楼', en: 'Dorm 6', kind: 'dorm', x: 700, y: 520, alias: ['6号楼', '六号楼', '6栋', '六栋', '6号宿舍'] },
  d7: { zh: '7号楼', en: 'Dorm 7', kind: 'dorm', x: 820, y: 560, alias: ['7号楼', '七号楼', '7栋', '七栋', '7号宿舍'] },
  d8: { zh: '8号楼', en: 'Dorm 8', kind: 'dorm', x: 940, y: 600, alias: ['8号楼', '八号楼', '8栋', '八栋', '8号宿舍'] },
  canE: { zh: '东区食堂', en: 'East Canteen', kind: 'food', x: 420, y: 300, alias: ['东区食堂', '东食堂', '东区', '一食堂'], queue: 6 },
  canW: { zh: '西区食堂', en: 'West Canteen', kind: 'food', x: 120, y: 360, alias: ['西区食堂', '西食堂', '西区', '二食堂'], queue: 5 },
  snack: { zh: '北门小吃街', en: 'North Gate food street', kind: 'food', x: 300, y: -40, alias: ['北门小吃街', '北门', '小吃街'], queue: 8 },
  tea: { zh: '图书馆奶茶店', en: 'Library tea shop', kind: 'shop', x: 640, y: 340, alias: ['奶茶店', '茶饮店', '图书馆奶茶店'], queue: 7 },
  mart: { zh: '南区便利店', en: 'South mart', kind: 'shop', x: 760, y: 430, alias: ['便利店', '超市', '小卖部', '南区便利店'], queue: 3 },
  parcel: { zh: '快递驿站', en: 'Parcel station', kind: 'shop', x: 520, y: 460, alias: ['快递驿站', '驿站', '快递站', '菜鸟', '快递点'], queue: 4 },
  lib: { zh: '图书馆', en: 'Library', kind: 'spot', x: 620, y: 300, alias: ['图书馆'] },
  teachA: { zh: '教学楼A', en: 'Teaching Block A', kind: 'spot', x: 360, y: 420, alias: ['教学楼', 'A楼', '教学楼A', '教一'] },
  gym: { zh: '体育馆', en: 'Gym', kind: 'spot', x: 860, y: 300, alias: ['体育馆', '操场'] },
};
const ENGLISH_ALIASES = {
  d1: ['dorm 1', 'building 1'], d2: ['dorm 2', 'building 2'], d3: ['dorm 3', 'building 3'], d4: ['dorm 4', 'building 4'],
  d5: ['dorm 5', 'building 5'], d6: ['dorm 6', 'building 6'], d7: ['dorm 7', 'building 7'], d8: ['dorm 8', 'building 8'],
  canE: ['east canteen'], canW: ['west canteen'], snack: ['north gate', 'food street'], tea: ['library tea shop', 'tea shop', 'bubble tea shop'],
  mart: ['mart', 'convenience store', 'supermarket'], parcel: ['parcel station', 'parcel', 'package station'], lib: ['library'],
  teachA: ['teaching block', 'block a', 'classroom'], gym: ['gym', 'sports hall', 'playground'],
};
for (const [id, aliases] of Object.entries(ENGLISH_ALIASES)) PLACES[id].alias.push(...aliases);

export const PLACE_IDS = Object.keys(PLACES);
export const placeName = (id, lang = 'zh') => (PLACES[id] ? PLACES[id][lang === 'en' ? 'en' : 'zh'] : id);

export function walkMin(a, b) {
  const p = PLACES[a], q = PLACES[b];
  if (!p || !q) return Infinity;
  const m = Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
  return Math.max(1, Math.ceil(m / WALK_M_PER_MIN));
}

export function queueMin(placeId, minuteOfDay) {
  const base = PLACES[placeId]?.queue ?? DEFAULT_QUEUE_MIN;
  const isPeak = MEAL_PEAKS.some(([from, to]) => minuteOfDay >= from && minuteOfDay <= to);
  return base + (isPeak ? PEAK_EXTRA_QUEUE_MIN : 0);
}


export const FEE_RULE = { base: 2, perMin: 0.4, min: 3, max: 15 };
export function suggestFee(pickup, dropoff) {
  const m = walkMin(pickup, dropoff) + RUNNER_APPROACH_MIN;
  const raw = FEE_RULE.base + FEE_RULE.perMin * m;
  return { fee: Math.min(FEE_RULE.max, Math.max(FEE_RULE.min, Math.round(raw))), minutes: m, raw: Math.round(raw * 10) / 10 };
}

export const hhmm = (min) => `${String(Math.floor(((min % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((min % 60) + 60) % 60).padStart(2, '0')}`;
export const parseHHMM = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; };
