export const FORMAT_ORDER = ['talk', 'walk', 'workshop'];

export const FORMATS = {
  talk: {
    pattern: /讲座|分享|沙龙|对谈|读书|讲堂|故事会|talk|salon|lecture/i,
    name: { zh: '主题分享', en: 'Talk' },
    isOutdoor: false,
  },
  walk: {
    pattern: /漫步|走读|citywalk|city\s*walk|徒步|寻访|探访|街区|walk|tour/i,
    name: { zh: '城市漫步', en: 'Walking tour' },
    isOutdoor: true,
  },
  workshop: {
    pattern: /工作坊|手作|手绘|明信片|扎染|拓印|绘画|印章|剪纸|workshop|diy|craft/i,
    name: { zh: '手作工作坊', en: 'Workshop' },
    isOutdoor: false,
  },
};

export const FALLBACK_FORMATS = ['talk'];
export const LIBRARY_FALLBACK_FORMATS = ['workshop'];

export const LOCAL_ROUTE_PATTERN = /黎黄陂|江岸|汉口|老建筑|老街|巴公|租界|lihuangpi|hankou|jiang'?an/i;

export const WALK_MINUTES = 90;
export const STOP_MINUTES = 12;
export const TALK_MINUTES = 45;
export const QA_MINUTES = 15;
export const WORKSHOP_MINUTES = 70;
export const TRANSFER_MINUTES = 10;
export const SETUP_MINUTES = 40;
export const BRIEFING_MINUTES = 20;
export const CHECK_IN_MINUTES = 20;
export const OPENING_MINUTES = 10;
export const WRAP_UP_MINUTES = 20;
export const TEARDOWN_MINUTES = 30;

export const WALK_GROUP_RATIO = 10;
export const MAKERS_PER_FACILITATOR = 15;
export const ARRIVALS_PER_DESK = 40;
export const SEATS_PER_TABLE = 6;
export const LISTENERS_PER_AMPLIFIER = 15;
export const SPARE_RATIO = 0.1;
export const PONCHO_RATIO = 0.5;
export const CONTINGENCY_RATIO = 0.1;

export const FEES = {
  guide: 600,
  facilitator: 500,
  speaker: 800,
  photographer: 300,
  indoorVenue: 600,
  insurancePerHead: 3,
  refreshmentPerHead: 12,
};

export const ROLE_LIBRARY = {
  lead: { name: { zh: '总负责人', en: 'Event lead' }, duty: { zh: '统筹全流程、对外沟通、现场突发决策', en: 'Runs the day, talks to partners, makes on-the-spot calls' } },
  checkin: { name: { zh: '签到与报名', en: 'Check-in desk' }, duty: { zh: '核对确认码、维护候补名单、发放物料', en: 'Checks confirmation codes, manages the waitlist, hands out materials' } },
  guide: { name: { zh: '路线讲解员', en: 'Route guide' }, duty: { zh: '带队讲解老建筑、控制步行节奏', en: 'Leads the walk and tells the building stories' } },
  safety: { name: { zh: '安全与收尾', en: 'Safety & sweep' }, duty: { zh: '队尾收容、过马路护送、急救包、雨天预案执行', en: 'Walks at the back, crossings, first aid, runs the rain plan' } },
  facilitator: { name: { zh: '工作坊带领', en: 'Workshop lead' }, duty: { zh: '示范步骤、巡回指导、作品晾晒', en: 'Demonstrates, helps each table, dries the work' } },
  host: { name: { zh: '主持与嘉宾对接', en: 'Host' }, duty: { zh: '主持分享、控制时间、组织问答', en: 'Hosts the talk, keeps time, runs Q&A' } },
  logistics: { name: { zh: '物料与后勤', en: 'Logistics' }, duty: { zh: '物料采购、布场、收场复原', en: 'Buys materials, sets up, restores the venue' } },
  photographer: { name: { zh: '摄影记录', en: 'Photographer' }, duty: { zh: '拍摄过程与合影，供活动小结使用', en: 'Shoots the day for the wrap-up page' } },
};

export const GENERIC_STOPS = [
  { id: 'stop-1', nameZh: '讲解点 1（踩线时确定）', nameEn: 'Stop 1 (fix on the route check)', addressZh: '待定', addressEn: 'To be fixed', facts: [] },
  { id: 'stop-2', nameZh: '讲解点 2（踩线时确定）', nameEn: 'Stop 2 (fix on the route check)', addressZh: '待定', addressEn: 'To be fixed', facts: [] },
  { id: 'stop-3', nameZh: '讲解点 3（踩线时确定）', nameEn: 'Stop 3 (fix on the route check)', addressZh: '待定', addressEn: 'To be fixed', facts: [] },
];

const entry = (pattern, talk, workshop, kit, unitPrice, highlight) => ({ pattern, talk, workshop, kit, unitPrice, highlight });

export const THEME_LIBRARY = [
  entry(/冬至|winter solstice/i, { zh: '冬至习俗小讲堂', en: 'Winter Solstice customs talk' }, { zh: '冬至搓汤圆工作坊', en: 'Winter Solstice tangyuan workshop' }, { zh: '糯米粉、馅料与一次性手套', en: 'Rice flour, fillings and gloves' }, 15, { zh: '亲手搓一碗冬至汤圆，现场煮好一起吃', en: 'Roll your own Winter Solstice tangyuan and eat them hot' }),
  entry(/中秋|mid-?autumn|月饼/i, { zh: '中秋诗词与习俗分享', en: 'Mid-Autumn poems and customs' }, { zh: '冰皮月饼工作坊', en: 'Snow-skin mooncake workshop' }, { zh: '冰皮月饼材料包与模具', en: 'Snow-skin mooncake kit and mould' }, 20, { zh: '做 4 个冰皮月饼装盒带回家', en: 'Make 4 snow-skin mooncakes to take home' }),
  entry(/春节|新年|过年|年俗|spring festival|lunar new year/i, { zh: '年俗故事分享', en: 'New Year customs talk' }, { zh: '写春联剪窗花工作坊', en: 'Couplets and paper-cut workshop' }, { zh: '红纸、毛笔墨汁与剪纸材料', en: 'Red paper, brushes, ink and paper-cut set' }, 12, { zh: '写一副春联、剪一张窗花带回家过年', en: 'Write a couplet and cut a window flower for home' }),
  entry(/元宵|灯谜|花灯|lantern/i, { zh: '元宵灯俗分享', en: 'Lantern Festival customs talk' }, { zh: '扎花灯工作坊 + 猜灯谜', en: 'Lantern making + riddles' }, { zh: '花灯骨架、彩纸与灯泡', en: 'Lantern frame, paper and light' }, 25, { zh: '扎一盏自己的花灯，猜灯谜赢小奖品', en: 'Build your own lantern and solve riddles for small prizes' }),
  entry(/端午|粽子|香囊|dragon boat/i, { zh: '端午习俗分享', en: 'Dragon Boat customs talk' }, { zh: '包粽子做香囊工作坊', en: 'Zongzi and sachet workshop' }, { zh: '粽叶糯米与香囊材料包', en: 'Zongzi leaves, rice and sachet kit' }, 22, { zh: '包两只粽子、缝一个香囊带回家', en: 'Wrap two zongzi and sew a sachet to take home' }),
  entry(/重阳|敬老|chongyang/i, { zh: '重阳敬老茶话会', en: 'Chongyang tea gathering' }, { zh: '重阳糕手作', en: 'Chongyang cake making' }, { zh: '米糕材料与模具', en: 'Rice-cake ingredients and mould' }, 15, { zh: '和家里长辈一起做重阳糕', en: 'Make Chongyang cakes together with older family members' }),
  entry(/清明|青团|qingming/i, { zh: '清明节气分享', en: 'Qingming season talk' }, { zh: '青团手作', en: 'Qingtuan making' }, { zh: '艾草粉、糯米粉与馅料', en: 'Mugwort, rice flour and fillings' }, 15, { zh: '做一盒青团带回家', en: 'Make a box of qingtuan to take home' }),
  entry(/茶|tea/i, { zh: '茶事分享', en: 'Tea talk' }, { zh: '茶艺体验', en: 'Tea ceremony session' }, { zh: '茶叶与一次性茶具', en: 'Tea and cups' }, 18, { zh: '学泡一壶茶，带走一小包茶叶', en: 'Learn to brew a pot and take some tea home' }),
  entry(/书法|毛笔|calligraphy/i, { zh: '书法小讲堂', en: 'Calligraphy talk' }, { zh: '书法体验', en: 'Calligraphy practice' }, { zh: '毛笔、墨汁与宣纸', en: 'Brush, ink and rice paper' }, 15, { zh: '写一幅自己的字带回家', en: 'Write and take home your own piece' }),
];

export function themeEntry(theme) {
  return THEME_LIBRARY.find((item) => item.pattern.test(theme)) ?? null;
}

export function craftKitFor(theme) {
  const themed = themeEntry(theme);
  if (themed && !/明信片|postcard|扎染|tie.?dye|拓印|rubbing/i.test(theme)) return { name: themed.kit, unitPrice: themed.unitPrice };
  if (/明信片|postcard/i.test(theme)) return { name: { zh: '空白水彩明信片卡纸 + 画材', en: 'Blank watercolour postcards + paints' }, unitPrice: 18 };
  if (/扎染|tie.?dye/i.test(theme)) return { name: { zh: '扎染布料与染料包', en: 'Tie-dye cloth and dye kit' }, unitPrice: 30 };
  if (/拓印|印章|rubbing|stamp/i.test(theme)) return { name: { zh: '拓印纸墨与印章材料', en: 'Rubbing paper, ink and stamp blanks' }, unitPrice: 22 };
  return { name: { zh: '手作材料包', en: 'Craft kit' }, unitPrice: 25 };
}
