
export const PLACES = {
  east_canteen: { zh: '东区食堂', en: 'East Canteen' },
  west_canteen: { zh: '西苑二食堂', en: 'West Garden Canteen 2' },
  dorm3: { zh: '3号宿舍楼下', en: 'Dorm 3 front door' },
  dorm3_rack: { zh: '3号楼外卖架', en: 'Dorm 3 delivery rack' },
  dorm7: { zh: '7号楼门口', en: 'Dorm 7 entrance' },
  library: { zh: '图书馆北门', en: 'Library North Gate' },
  teachA: { zh: '教学楼A座', en: 'Teaching Building A' },
  south_gate: { zh: '南门快递站', en: 'South Gate parcel station' },
  snack_street: { zh: '后街小吃街', en: 'Back Street snack lane' },
  field: { zh: '操场东侧', en: 'east side of the sports field' },
};

export const FOODS = {
  reganmian: { zh: '热干面', en: 'hot-dry noodles', price: 6 },
  doupi: { zh: '三鲜豆皮', en: 'three-delicacy doupi', price: 7 },
  niuroufen: { zh: '牛肉粉', en: 'beef rice noodles', price: 12 },
  guanbing: { zh: '鸡蛋灌饼', en: 'egg-filled pancake', price: 7 },
  hutangfen: { zh: '糊汤粉', en: 'fish-soup rice noodles', price: 8 },
  naicha: { zh: '奶茶', en: 'milk tea', price: 13 },
  mianwo: { zh: '面窝', en: 'mianwo fritters', price: 3 },
  zhou: { zh: '皮蛋瘦肉粥', en: 'century-egg congee', price: 9 },
};

export const PEOPLE = {
  xiaoman: { zh: '林小满', en: 'Lin Xiaoman', tuntun: { zh: '团团', en: 'Tuantuan' }, home: 'dorm3' },
  suqing: { zh: '苏晴', en: 'Su Qing', tuntun: { zh: '布丁', en: 'Pudding' }, home: 'dorm7' },
  tangguo: { zh: '唐果', en: 'Tang Guo', tuntun: { zh: '可乐', en: 'Cola' }, home: 'dorm7' },
  chenmo: { zh: '陈默', en: 'Chen Mo', tuntun: { zh: '阿墨', en: 'Amo' }, home: 'dorm3' },
  xiaxia: { zh: '夏夏', en: 'Xia Xia', tuntun: { zh: '豆豆', en: 'Doudou' }, home: 'library' },
  zhouye: { zh: '周野', en: 'Zhou Ye', tuntun: { zh: '小满贯', en: 'Grandslam' }, home: 'teachA' },
};

export const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
export const toHHMM = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export const SCENARIOS = {
  lunch: {
    id: 'lunch', date: '2026-12-18',
    title: { zh: '午饭：帮我带一份热干面', en: 'Lunch: bring me hot-dry noodles' },
    say: { zh: '帮我带一份热干面，12:10 前送到 3号宿舍楼下，跑腿费最多 6 积分', en: 'Bring me hot-dry noodles at the Dorm 3 front door by 12:10, fee up to 6 pts' },
    me: { person: 'xiaoman', persona: 'yuanqi' },
    request: { food: 'reganmian', from: 'east_canteen', place: 'dorm3', deadline: '12:10', maxFee: 6, latest: '12:20', postedAt: '11:32', places: ['dorm3', 'dorm3_rack'] },
    helpers: [
      { person: 'suqing', persona: 'wenrou', rules: { minFee: 5, freeFrom: '11:50', freeTo: '12:40', at: 'east_canteen', earliest: '12:15', places: ['dorm3', 'dorm3_rack', 'dorm7'], acceptJobs: true, okMeet: true } },
      { person: 'tangguo', persona: 'yuanqi', rules: { minFee: 3, freeFrom: '11:40', freeTo: '12:40', at: 'east_canteen', earliest: '12:20', places: ['dorm3', 'dorm3_rack'], acceptJobs: true, okMeet: true } },
    ],
  },
  latenight: {
    id: 'latenight', date: '2026-12-18',
    title: { zh: '夜宵：帮我带一杯奶茶', en: 'Late night: bring me a milk tea' },
    say: { zh: '帮我从后街带杯奶茶，22:00 前送到 3号宿舍楼下，跑腿费最多 5 积分', en: 'Get me a milk tea from Back Street to the Dorm 3 front door by 22:00, fee up to 5 pts' },
    me: { person: 'chenmo', persona: 'gaoleng' },
    request: { food: 'naicha', from: 'snack_street', place: 'dorm3', deadline: '22:00', maxFee: 5, latest: '22:10', postedAt: '21:18', places: ['dorm3', 'dorm3_rack'] },
    helpers: [
      { person: 'tangguo', persona: 'yuanqi', rules: { minFee: 3, freeFrom: '21:20', freeTo: '22:30', at: 'snack_street', earliest: '21:50', places: ['dorm3', 'dorm7'], acceptJobs: true, okMeet: true } },
    ],
    script: { spend: ['no', 'yes'], meet: ['yes'], receive: ['yes'] },
  },
  breakfast: {
    id: 'breakfast', date: '2026-12-19',
    title: { zh: '早八：帮我带豆皮', en: '8 a.m. class: bring me doupi' },
    say: { zh: '帮我带份三鲜豆皮，7:50 前送到教学楼A座，跑腿费最多 4 积分', en: 'Bring me doupi by 7:50 at Teaching Building A, fee up to 4 pts' },
    me: { person: 'xiaxia', persona: 'wenrou' },
    request: { food: 'doupi', from: 'west_canteen', place: 'teachA', deadline: '07:50', maxFee: 4, latest: '07:55', postedAt: '07:12', places: ['teachA', 'library'] },
    helpers: [
      { person: 'zhouye', persona: 'yuanqi', rules: { minFee: 3, freeFrom: '08:00', freeTo: '09:00', at: 'west_canteen', earliest: '08:05', places: ['teachA'], acceptJobs: true, okMeet: true } },
      { person: 'chenmo', persona: 'gaoleng', rules: { minFee: 4, freeFrom: '07:20', freeTo: '07:55', at: 'west_canteen', earliest: '07:45', places: ['teachA', 'library'], acceptJobs: true, okMeet: true } },
    ],
    script: { spend: ['yes'], meet: ['no'], receive: ['yes'] },
  },
};

export const CUSTOM_LIMITS = { earliestDeadline: '06:00', latestDeadline: '23:30', minFee: 1, maxFee: 20, defaultFee: 6, defaultDeadline: '12:10' };
const CUSTOM_TIMING = { lateToleranceMin: 10, postedBeforeMin: 38, helperFreeBeforeMin: 25, cheapHelperFreeBeforeMin: 30, helperFreeAfterMin: 40, helperLateMin: 5, cheapHelperLateMin: 10 };
const CUSTOM_HELPER_FEE = { firstFloorRatio: 0.75, firstFloorMin: 2, cheapFloorRatio: 0.5, cheapFloorMin: 1 };

export function customScenario({ food = 'reganmian', place = 'dorm3', deadline = '12:10', maxFee = 6, mePersona = 'yuanqi', helperPersona = 'wenrou' } = {}) {
  if (!FOODS[food]) food = 'reganmian';
  if (!PLACES[place] || place === 'east_canteen' || place === 'west_canteen' || place === 'snack_street') place = 'dorm3';
  if (!/^\d{1,2}:\d{2}$/.test(String(deadline)) || toMin(deadline) < toMin(CUSTOM_LIMITS.earliestDeadline) || toMin(deadline) > toMin(CUSTOM_LIMITS.latestDeadline)) deadline = CUSTOM_LIMITS.defaultDeadline;
  deadline = toHHMM(toMin(deadline));
  maxFee = Math.max(CUSTOM_LIMITS.minFee, Math.min(CUSTOM_LIMITS.maxFee, Math.round(Number(maxFee) || CUSTOM_LIMITS.defaultFee)));
  const dl = toMin(deadline);
  const f = FOODS[food];
  return {
    id: 'custom', date: '2026-12-18',
    title: { zh: `自定义：帮我带${f.zh}`, en: `Custom: bring me ${f.en}` },
    say: { zh: `帮我带一份${f.zh}，${deadline} 前送到${PLACES[place].zh}，跑腿费最多 ${maxFee} 积分`, en: `Bring me ${f.en} at ${PLACES[place].en} by ${deadline}, fee up to ${maxFee} pts` },
    me: { person: 'xiaoman', persona: mePersona },
    request: { food, from: 'east_canteen', place, deadline, maxFee, latest: toHHMM(dl + CUSTOM_TIMING.lateToleranceMin), postedAt: toHHMM(dl - CUSTOM_TIMING.postedBeforeMin), places: [place, place === 'dorm3' ? 'dorm3_rack' : 'dorm3'] },
    helpers: [
      { person: 'suqing', persona: helperPersona, rules: { minFee: Math.max(CUSTOM_HELPER_FEE.firstFloorMin, Math.min(maxFee, Math.ceil(maxFee * CUSTOM_HELPER_FEE.firstFloorRatio))), freeFrom: toHHMM(dl - CUSTOM_TIMING.helperFreeBeforeMin), freeTo: toHHMM(dl + CUSTOM_TIMING.helperFreeAfterMin), at: 'east_canteen', earliest: toHHMM(dl + CUSTOM_TIMING.helperLateMin), places: [place, 'dorm3_rack', 'dorm7'], acceptJobs: true, okMeet: true } },
      { person: 'tangguo', persona: helperPersona, rules: { minFee: Math.max(CUSTOM_HELPER_FEE.cheapFloorMin, Math.ceil(maxFee * CUSTOM_HELPER_FEE.cheapFloorRatio)), freeFrom: toHHMM(dl - CUSTOM_TIMING.cheapHelperFreeBeforeMin), freeTo: toHHMM(dl + CUSTOM_TIMING.helperFreeAfterMin), at: 'east_canteen', earliest: toHHMM(dl + CUSTOM_TIMING.cheapHelperLateMin), places: [place, 'dorm3_rack', 'dorm7'], acceptJobs: true, okMeet: true } },
    ],
  };
}
