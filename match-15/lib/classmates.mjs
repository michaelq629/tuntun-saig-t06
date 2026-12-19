const R = (minFee, maxWalk, perDay, cats, free, extra = {}) => ({ minFee, maxWalk, perDay, doneToday: 0, cats, free, counter: true, ...extra });
const ALL = ['food', 'drink', 'parcel', 'shop'];

export const DEFAULT_REQUESTER = 'c01';

export const CLASSMATES = [
  { id: 'c01', zh: '林小雨', en: 'Lin Xiaoyu', tag: { zh: '大二 · 会计', en: 'Year 2 · Accounting' }, persona: 'yuanqi', building: 'd3', online: true, willing: 0.7,
    trait: { zh: '下课总是最后一个走，常常赶不上饭点', en: 'Always last to leave class, often misses lunch' },
    rules: R(4, 10, 2, ALL, [['11:00', '13:30'], ['17:00', '19:00']]) },
  { id: 'c02', zh: '王可可', en: 'Wang Keke', tag: { zh: '大一 · 新闻', en: 'Year 1 · Journalism' }, persona: 'yuanqi', building: 'd2', online: true, willing: 0.85,
    trait: { zh: '社牛，跑腿当散步，顺路就帮', en: 'Outgoing; treats errands as a walk' },
    rules: R(4, 12, 3, ALL, [['11:00', '13:30'], ['17:00', '19:00']]) },
  { id: 'c03', zh: '陈一鸣', en: 'Chen Yiming', tag: { zh: '大三 · 计算机', en: 'Year 3 · CS' }, persona: 'gaoleng', building: 'd4', online: true, willing: 0.6,
    trait: { zh: '话少效率高，只接顺路的', en: 'Quiet and quick; only takes errands on his way' },
    rules: R(5, 10, 2, ['food', 'parcel'], [['11:30', '13:00'], ['21:00', '23:00']]) },
  { id: 'c04', zh: '周暖暖', en: 'Zhou Nuannuan', tag: { zh: '大四 · 设计', en: 'Year 4 · Design' }, persona: 'wenrou', building: 'd5', online: true, willing: 0.75,
    trait: { zh: '温柔细心，会帮你多拿一双筷子', en: 'Gentle and careful; brings extra chopsticks' },
    rules: R(3, 10, 2, ['food', 'drink'], [['11:40', '14:00'], ['18:00', '20:00']]) },
  { id: 'c05', zh: '赵子轩', en: 'Zhao Zixuan', tag: { zh: '研一 · 机械', en: 'MSc 1 · Mech. Eng.' }, persona: 'gaoleng', building: 'd4', online: true, willing: 0.5,
    trait: { zh: '实验室常驻，中午 12:40 才下实验', en: 'Lives in the lab; free only after 12:40' },
    rules: R(4, 12, 2, ALL, [['12:40', '14:00'], ['19:00', '22:00']]) },
  { id: 'c06', zh: '孙小北', en: 'Sun Xiaobei', tag: { zh: '大二 · 体育', en: 'Year 2 · PE' }, persona: 'yuanqi', building: 'd3', online: true, willing: 0.9,
    trait: { zh: '腿长跑得快，但跑腿费要得高', en: 'Fast runner, but charges a premium' },
    rules: R(10, 15, 4, ALL, [['10:00', '22:00']], { counter: false }) },
  { id: 'c07', zh: '何静', en: 'He Jing', tag: { zh: '大三 · 法学', en: 'Year 3 · Law' }, persona: 'wenrou', building: 'd5', online: true, willing: 0.6,
    trait: { zh: '只帮拿快递，不碰吃的（怕洒）', en: 'Parcels only, never food (afraid of spills)' },
    rules: R(3, 12, 2, ['parcel'], [['11:00', '14:00'], ['16:00', '20:00']]) },
  { id: 'c08', zh: '吴昊', en: 'Wu Hao', tag: { zh: '大一 · 物理', en: 'Year 1 · Physics' }, persona: 'yuanqi', building: 'd2', online: true, willing: 0.8,
    trait: { zh: '一天只帮一单，怕耽误学习', en: 'One errand a day max, to protect study time' },
    rules: R(3, 12, 1, ALL, [['11:00', '13:30']], { doneToday: 1 }) },
  { id: 'c09', zh: '郑雪', en: 'Zheng Xue', tag: { zh: '大四 · 外语', en: 'Year 4 · Languages' }, persona: 'gaoleng', building: 'd3', online: false, willing: 0.5,
    trait: { zh: '在外实习，平时不在线', en: 'Away on an internship, usually offline' },
    rules: R(5, 10, 1, ALL, [['18:00', '21:00']]) },
  { id: 'c10', zh: '冯晓', en: 'Feng Xiao', tag: { zh: '大二 · 化学', en: 'Year 2 · Chemistry' }, persona: 'wenrou', building: 'd1', online: true, willing: 0.6,
    trait: { zh: '懒得走远，8 分钟以上的路不去', en: 'Won\'t walk more than 8 minutes' },
    rules: R(3, 8, 2, ALL, [['11:00', '13:30'], ['17:00', '19:00']]) },
  { id: 'c11', zh: '褚一帆', en: 'Chu Yifan', tag: { zh: '大三 · 金融', en: 'Year 3 · Finance' }, persona: 'gaoleng', building: 'd1', online: true, willing: 0.55,
    trait: { zh: '精打细算，跑腿费低于 6 不干', en: 'Thrifty; nothing under ¥6' },
    rules: R(6, 12, 2, ALL, [['11:00', '13:30'], ['17:00', '20:00']]) },
  { id: 'c12', zh: '卫思琪', en: 'Wei Siqi', tag: { zh: '大一 · 音乐', en: 'Year 1 · Music' }, persona: 'yuanqi', building: 'd1', online: true, willing: 0.8,
    trait: { zh: '琴房练琴间隙最爱帮人买奶茶', en: 'Loves buying bubble tea between practice' },
    rules: R(3, 12, 3, ['drink', 'food', 'shop'], [['10:00', '12:00'], ['14:00', '18:00']]) },
  { id: 'c13', zh: '蒋天', en: 'Jiang Tian', tag: { zh: '研二 · 土木', en: 'MSc 2 · Civil Eng.' }, persona: 'gaoleng', building: 'd6', online: true, willing: 0.5,
    trait: { zh: '晚上才有空，白天在工地实习', en: 'Free only at night; site internship by day' },
    rules: R(5, 15, 2, ALL, [['19:00', '23:00']]) },
  { id: 'c14', zh: '沈乐乐', en: 'Shen Lele', tag: { zh: '大二 · 新传', en: 'Year 2 · Media' }, persona: 'yuanqi', building: 'd6', online: true, willing: 0.85,
    trait: { zh: '自来熟，送饭顺便聊两句', en: 'Chatty; delivers food with a side of gossip' },
    rules: R(4, 14, 3, ALL, [['11:00', '13:30'], ['17:00', '21:00']]) },
  { id: 'c15', zh: '韩梅', en: 'Han Mei', tag: { zh: '大三 · 护理', en: 'Year 3 · Nursing' }, persona: 'wenrou', building: 'd6', online: true, willing: 0.7,
    trait: { zh: '作息规律，22:00 以后不出门', en: 'Early sleeper; never out after 22:00' },
    rules: R(3, 12, 2, ALL, [['11:30', '13:30'], ['17:00', '22:00']]) },
  { id: 'c16', zh: '杨帆', en: 'Yang Fan', tag: { zh: '大四 · 建筑', en: 'Year 4 · Architecture' }, persona: 'gaoleng', building: 'd7', online: true, willing: 0.45,
    trait: { zh: '熬夜画图，夜宵时间最好找', en: 'Draws all night; easiest to find at supper time' },
    rules: R(5, 15, 2, ['food', 'drink', 'shop'], [['21:00', '23:59'], ['12:00', '13:00']]) },
  { id: 'c17', zh: '朱小鹿', en: 'Zhu Xiaolu', tag: { zh: '大一 · 生物', en: 'Year 1 · Biology' }, persona: 'wenrou', building: 'd7', online: true, willing: 0.7,
    trait: { zh: '腼腆但靠谱，从不迟到', en: 'Shy but reliable, never late' },
    rules: R(3, 15, 2, ALL, [['11:00', '13:30'], ['16:30', '19:30']]) },
  { id: 'c18', zh: '秦朗', en: 'Qin Lang', tag: { zh: '大二 · 自动化', en: 'Year 2 · Automation' }, persona: 'yuanqi', building: 'd7', online: false, willing: 0.8,
    trait: { zh: '打球去了，手机经常不在身边', en: 'Usually on the court, phone not nearby' },
    rules: R(4, 15, 2, ALL, [['11:00', '13:00'], ['17:00', '19:00']]) },
  { id: 'c19', zh: '许诺', en: 'Xu Nuo', tag: { zh: '大三 · 心理', en: 'Year 3 · Psychology' }, persona: 'wenrou', building: 'd8', online: true, willing: 0.75,
    trait: { zh: '热心肠，但住得远', en: 'Kind-hearted, but lives far away' },
    rules: R(4, 15, 2, ALL, [['11:00', '14:00'], ['17:00', '20:00']]) },
  { id: 'c20', zh: '吕航', en: 'Lyu Hang', tag: { zh: '研一 · 软件', en: 'MSc 1 · Software' }, persona: 'gaoleng', building: 'd8', online: true, willing: 0.5,
    trait: { zh: '只帮拿快递和便利店，顺路才去', en: 'Parcels and mart runs only, if on the way' },
    rules: R(5, 15, 2, ['parcel', 'shop'], [['12:00', '14:00'], ['20:00', '22:00']]) },
  { id: 'c21', zh: '施雨桐', en: 'Shi Yutong', tag: { zh: '大二 · 历史', en: 'Year 2 · History' }, persona: 'wenrou', building: 'd8', online: true, willing: 0.65,
    trait: { zh: '图书馆常客，帮人带饭顺手借书', en: 'Library regular; fetches food and books' },
    rules: R(3, 15, 2, ALL, [['11:30', '13:30'], ['17:30', '21:00']]) },
  { id: 'c22', zh: '孔一诺', en: 'Kong Yinuo', tag: { zh: '大一 · 数学', en: 'Year 1 · Maths' }, persona: 'yuanqi', building: 'd1', online: true, willing: 0.75,
    trait: { zh: '上午满课，下午才有空', en: 'Classes all morning; free in the afternoon' },
    rules: R(3, 12, 2, ALL, [['13:30', '18:00']]) },
  { id: 'c23', zh: '曹阳', en: 'Cao Yang', tag: { zh: '大四 · 电子', en: 'Year 4 · Electronics' }, persona: 'gaoleng', building: 'd5', online: false, willing: 0.4,
    trait: { zh: '忙毕设，基本不在线', en: 'Busy with the thesis, rarely online' },
    rules: R(6, 10, 1, ALL, [['20:00', '22:00']]) },
  { id: 'c24', zh: '严小舟', en: 'Yan Xiaozhou', tag: { zh: '大三 · 环境', en: 'Year 3 · Environment' }, persona: 'wenrou', building: 'd6', online: true, willing: 0.7,
    trait: { zh: '晚饭点最积极，中午要午睡', en: 'Keen at dinner time; naps at noon' },
    rules: R(3, 12, 2, ALL, [['16:30', '19:30'], ['20:30', '22:00']]) },
];

const HISTORY = { c01: [4.8, 6], c02: [4.9, 23], c03: [4.7, 15], c04: [4.8, 11], c05: [4.6, 4], c06: [4.9, 31], c07: [4.8, 9], c08: [4.5, 3], c09: [4.7, 2], c10: [4.6, 7], c11: [4.7, 12],
  c12: [4.9, 18], c13: [4.6, 5], c14: [4.8, 20], c15: [4.9, 13], c16: [4.5, 6], c17: [4.9, 8], c18: [4.6, 10], c19: [4.8, 14], c20: [4.4, 5], c21: [4.7, 9], c22: [4.8, 4], c23: [4.5, 1], c24: [4.7, 7] };

const CREDIT = { c01: 86, c02: 94, c03: 88, c04: 91, c05: 80, c06: 95, c07: 90, c08: 74, c09: 83, c10: 81, c11: 87, c12: 93,
  c13: 79, c14: 92, c15: 96, c16: 72, c17: 95, c18: 78, c19: 89, c20: 70, c21: 85, c22: 84, c23: 68, c24: 86 };

const ASKED_LAST_30_DAYS = { c01: 9, c02: 14, c03: 11, c04: 10, c05: 8, c06: 16, c07: 9, c08: 6, c09: 5, c10: 10, c11: 12, c12: 13,
  c13: 7, c14: 15, c15: 11, c16: 9, c17: 10, c18: 8, c19: 12, c20: 7, c21: 10, c22: 6, c23: 4, c24: 9 };

const EXTRA_SKILLS = {
  c01: ['borrow'], c02: ['borrow', 'carry', 'other'], c03: ['study', 'borrow'], c04: ['borrow', 'other'], c05: ['carry', 'study'],
  c06: ['carry', 'borrow', 'other'], c07: ['borrow', 'study'], c08: ['study'], c09: ['borrow'], c10: ['borrow'], c11: ['study'],
  c12: ['borrow', 'other'], c13: ['carry'], c14: ['borrow', 'carry', 'other'], c15: ['borrow', 'other'], c16: ['study'],
  c17: ['borrow', 'study', 'other'], c18: ['carry'], c19: ['borrow', 'other'], c20: ['study', 'carry'], c21: ['borrow', 'study'],
  c22: ['study', 'borrow'], c23: ['study'], c24: ['borrow', 'other'],
};

const EXTRA_FREE_SLOTS = {
  c15: [['07:00', '08:30']], c17: [['07:30', '08:30'], ['15:00', '16:30']], c04: [['07:30', '08:40']], c21: [['07:40', '09:00'], ['14:00', '17:00']],
  c02: [['14:30', '16:30']], c10: [['14:00', '16:00']], c14: [['14:00', '15:30']], c19: [['14:30', '16:30']], c03: [['15:30', '17:00']],
};

for (const c of CLASSMATES) {
  [c.rating, c.jobs] = HISTORY[c.id];
  c.credit = CREDIT[c.id];
  c.asked30 = ASKED_LAST_30_DAYS[c.id];
  c.accepted30 = Math.round(c.asked30 * c.willing);
  c.rules.cats = [...c.rules.cats, ...EXTRA_SKILLS[c.id]];
  c.rules.free = [...(EXTRA_FREE_SLOTS[c.id] || []), ...c.rules.free].sort((a, b) => a[0].localeCompare(b[0]));
}

export const byId = Object.fromEntries(CLASSMATES.map((c) => [c.id, c]));
