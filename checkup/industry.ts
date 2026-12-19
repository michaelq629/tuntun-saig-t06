import type { Answers } from "./questions.ts";

export const WAGE_SOURCE = { label: "国家统计局：2024年城镇私营单位分行业、分地区就业人员年平均工资（表4、表5）", url: "https://www.stats.gov.cn/sj/zxfb/202505/t20250516_1959826.html" };

export const SECTOR_WAGE = {
  manufacturing: { label: "制造业", yearly: 71_467 },
  trade: { label: "批发和零售业", yearly: 67_059 },
  transport: { label: "交通运输、仓储和邮政业", yearly: 67_973 },
  hospitality: { label: "住宿和餐饮业", yearly: 54_042 },
  it: { label: "信息传输、软件和信息技术服务业", yearly: 123_193 },
  business: { label: "租赁和商务服务业", yearly: 69_214 },
  education: { label: "教育", yearly: 60_719 },
  health: { label: "卫生和社会工作", yearly: 75_287 },
  construction: { label: "建筑业", yearly: 65_494 },
  realEstate: { label: "房地产业", yearly: 55_979 },
  all: { label: "全部行业", yearly: 69_476 },
} as const;
export type Sector = keyof typeof SECTOR_WAGE;

export const REGION_WAGE = {
  east: { label: "东部地区", yearly: 77_585, cities: /北京|上海|广州|深圳|杭州|南京|苏州|宁波|厦门|天津|青岛|济南|福州|无锡|东莞|佛山|温州/ },
  central: { label: "中部地区", yearly: 57_363, cities: /武汉|长沙|郑州|合肥|南昌|太原|宜昌|襄阳|洛阳|株洲/ },
  west: { label: "西部地区", yearly: 60_047, cities: /成都|重庆|西安|昆明|贵阳|南宁|兰州|乌鲁木齐|银川|西宁|呼和浩特|拉萨/ },
  northeast: { label: "东北地区", yearly: 53_058, cities: /沈阳|大连|长春|哈尔滨/ },
} as const;
export type Region = keyof typeof REGION_WAGE;
export const NATIONAL_PRIVATE_WAGE = SECTOR_WAGE.all.yearly;
export const EMPLOYER_SOCIAL_SHARE = 0.306;
export const PAID_DAYS_PER_MONTH = 21.75;
export const HOURS_PER_PAID_DAY = 8;
export const WEEKS_PER_MONTH = 4.33;
export const TEAM_BASELINE = 30;
export const MAX_FOLLOW_UPS = 2;

export type Profile = {
  id: string;
  name: string;
  match: RegExp;
  sector: Sector;
  daysPerWeek: number;
  open: string;
  close: string;
  allDay: boolean;
  shifts: string;
  peak: string;
  season: string;
  touTariff: boolean;
  volume: { perDay: number; what: string; minutes: number; maxPerDay: number };
  basis: string;
  refines?: string;
};

export const PROFILES: Profile[] = [
  {
    id: "manufacturing", name: "制造业（工厂）", match: /工厂|制造|加工厂|机加工|零件|模具|注塑|车间|代工|电子厂|生产线|铸造|冲压|钣金|包装厂|印刷厂|factory|manufactur/i, sector: "manufacturing",
    daysPerWeek: 6, open: "08:00", close: "17:30", allDay: false, shifts: "办公室单班；车间常见两班倒（8点至20点、20点至次日8点）", peak: "月底集中交货前几天", season: "年底和春节前备货", touTariff: true,
    volume: { perDay: 15, what: "询价、订单和生产单据", minutes: 30, maxPerDay: 2_000 },
    basis: "中小工厂多为单休，办公室按白班；车间有用电设备，用电容量一般在100千伏安以上，执行分时电价（典型做法，属于假设）",
  },
  {
    id: "ecommerce", name: "电商（含跨境电商）", match: /电商|淘宝|天猫|京东|拼多多|抖音小店|快手小店|亚马逊|amazon|shopify|跨境|网店|直播带货|速卖通|temu|shein|e-?commerce|online store/i, sector: "trade",
    daysPerWeek: 7, open: "09:00", close: "24:00", allDay: false, shifts: "客服早晚两班轮班，全年无休", peak: "每晚20点至23点", season: "618、双11、黑五和圣诞季", touTariff: false,
    volume: { perDay: 200, what: "买家消息和订单问题", minutes: 2, maxPerDay: 50_000 },
    basis: "平台要求客服及时响应，客服按早晚两班覆盖到午夜，周末不休（典型做法，属于假设）",
  },
  {
    id: "accounting", name: "代理记账和财税服务", match: /记账|代账|财税|会计|税务|报税|审计|账务|bookkeep|accounting/i, sector: "business",
    daysPerWeek: 5, open: "09:00", close: "18:00", allDay: false, shifts: "单班", peak: "每月1日至15日申报期", season: "3月至6月年度汇算清缴", touTariff: false,
    volume: { perDay: 40, what: "票据和客户问题", minutes: 5, maxPerDay: 3_000 },
    basis: "税务申报期在每月上半月，代账公司按标准工时双休（典型做法，属于假设）",
  },
  {
    id: "restaurant", name: "餐饮", match: /餐饮|餐厅|饭店|火锅|奶茶|咖啡|小吃|热干面|酒楼|外卖|烘焙|面馆|烧烤|茶饮|快餐|食堂|coffee|cafe|restaurant|bakery|tea shop/i, sector: "hospitality",
    daysPerWeek: 7, open: "10:00", close: "22:00", allDay: false, shifts: "早晚两班", peak: "午市11:30至13:30，晚市17:30至20:30", season: "周末和节假日", touTariff: false,
    volume: { perDay: 80, what: "外卖订单、预订和评价", minutes: 2, maxPerDay: 20_000 },
    basis: "餐厅天天营业，午市和晚市集中出餐（典型做法，属于假设）",
  },
  {
    id: "retail", name: "零售门店", match: /零售|门店|超市|便利店|专卖店|服装店|商店|母婴|精品店|眼镜店|花店|书店|五金店|瓷砖|建材店|家具店|灯具店|retail|supermarket|store/i, sector: "trade",
    daysPerWeek: 7, open: "09:00", close: "21:00", allDay: false, shifts: "店员早晚两班", peak: "每天18点至21点和周末", season: "春节、国庆和店庆", touTariff: false,
    volume: { perDay: 60, what: "顾客咨询和会员问题", minutes: 3, maxPerDay: 20_000 },
    basis: "门店天天营业，下班后和周末客流多（典型做法，属于假设）",
  },
  {
    id: "logistics", name: "物流和运输", match: /物流|货运|快递|配送|运输|货代|冷链|车队|零担|整车|logistics|freight|delivery|trucking/i, sector: "transport",
    daysPerWeek: 7, open: "08:00", close: "20:00", allDay: false, shifts: "调度和客服早晚两班，司机按趟出车", peak: "每天上午8点至10点派车，下午查件", season: "双11、年货节和春节前", touTariff: false,
    volume: { perDay: 300, what: "查件、派车和异常件", minutes: 2, maxPerDay: 200_000 },
    basis: "运输配送公司天天发车，调度和客服按早晚两班覆盖白天和傍晚；办公室用电容量一般不到100千伏安（典型做法，属于假设）",
  },
  {
    id: "hub", name: "物流分拣中心和仓库", match: /分拣|转运中心|中转场|仓储中心|云仓|仓库|24小时仓|warehouse|sorting/i, sector: "transport", refines: "logistics",
    daysPerWeek: 7, open: "00:00", close: "00:00", allDay: true, shifts: "三班倒，24小时运转", peak: "夜间20点至次日6点集中分拣", season: "双11、年货节和春节前", touTariff: true,
    volume: { perDay: 500, what: "运单查询和异常件", minutes: 1, maxPerDay: 200_000 },
    basis: "分拣中心和仓库通常24小时三班倒；有传送带和照明，用电容量一般在100千伏安以上，执行分时电价（典型做法，属于假设）",
  },
  {
    id: "legal", name: "律师事务所和法律服务", match: /律师|律所|法律|法务|仲裁|知识产权|专利|商标|law firm|lawyer|legal/i, sector: "business",
    daysPerWeek: 5, open: "09:00", close: "18:00", allDay: false, shifts: "单班", peak: "工作日上午和开庭前一两天", season: "年底合同续签和年初法律顾问续约", touTariff: false,
    volume: { perDay: 10, what: "合同、文书和咨询", minutes: 45, maxPerDay: 2_000 },
    basis: "律所按工作日双休，单件文书耗时长、件数少（典型做法，属于假设）",
  },
  {
    id: "health", name: "诊所和药店", match: /诊所|口腔|牙科|医院|药店|药房|医疗|医美|体检|康复|中医|宠物医院|clinic|dental|pharmacy|hospital/i, sector: "health",
    daysPerWeek: 7, open: "08:30", close: "20:00", allDay: false, shifts: "医护和前台早晚两班", peak: "周一上午和周末", season: "冬春流感季和寒暑假", touTariff: false,
    volume: { perDay: 100, what: "预约、咨询和回访", minutes: 3, maxPerDay: 20_000 },
    basis: "门诊和药店天天开门，周一和周末人多（典型做法，属于假设）",
  },
  {
    id: "education", name: "教育培训", match: /培训|教育|学校|辅导|课程|早教|琴行|驾校|留学|托管|夏令营|网课|school|tutor|training|education/i, sector: "education",
    daysPerWeek: 6, open: "09:00", close: "21:00", allDay: false, shifts: "老师集中在放学后和周末上课，周一常休息", peak: "工作日18点至21点和周末", season: "寒暑假和开学季", touTariff: false,
    volume: { perDay: 50, what: "家长咨询和排课问题", minutes: 4, maxPerDay: 10_000 },
    basis: "课多在放学后和周末，机构一般周一休息（典型做法，属于假设）",
  },
  {
    id: "trade", name: "批发和外贸", match: /贸易|外贸|批发|进出口|经销|代理商|分销|采购商|供货|trading|wholesale|import|export/i, sector: "trade",
    daysPerWeek: 5, open: "09:00", close: "18:00", allDay: false, shifts: "单班；外贸业务晚上按海外时差回邮件", peak: "工作日上午处理订单，晚上回海外邮件", season: "广交会（4月、10月）前后和年底备货", touTariff: false,
    volume: { perDay: 30, what: "询价和订单", minutes: 15, maxPerDay: 5_000 },
    basis: "贸易公司按工作日双休；外贸要兼顾海外时差（典型做法，属于假设）",
  },
  {
    id: "hotel", name: "酒店和民宿", match: /酒店|民宿|宾馆|客栈|公寓|旅馆|度假村|hotel|hostel|guesthouse/i, sector: "hospitality",
    daysPerWeek: 7, open: "00:00", close: "00:00", allDay: true, shifts: "前台三班倒，24小时值班", peak: "每天14点至18点入住高峰", season: "周末、五一、国庆和暑假", touTariff: true,
    volume: { perDay: 60, what: "预订、入住咨询和点评", minutes: 3, maxPerDay: 10_000 },
    basis: "酒店前台24小时值班；有中央空调和热水，用电容量一般在100千伏安以上，执行分时电价（典型做法，属于假设）",
  },
  {
    id: "software", name: "软件和互联网", match: /软件|互联网|SaaS|APP开发|小程序开发|系统开发|IT服务|信息技术|游戏公司|网络科技/i, sector: "it",
    daysPerWeek: 5, open: "09:30", close: "18:30", allDay: false, shifts: "单班，上线时有人值班", peak: "版本上线前和月底", season: "年底项目结算", touTariff: false,
    volume: { perDay: 20, what: "工单和客户需求", minutes: 20, maxPerDay: 5_000 },
    basis: "软件公司按工作日双休，弹性上下班（典型做法，属于假设）",
  },
  {
    id: "services", name: "广告、设计和咨询服务", match: /广告|设计|传媒|营销|咨询|策划|公关|人力资源|猎头|会展|摄影|文化公司|工作室|agency|design|marketing|consulting/i, sector: "business",
    daysPerWeek: 5, open: "09:00", close: "18:00", allDay: false, shifts: "单班，交付前常加班", peak: "项目交付前和月底", season: "年底客户预算集中", touTariff: false,
    volume: { perDay: 15, what: "客户需求、改稿和报告", minutes: 30, maxPerDay: 2_000 },
    basis: "服务类公司按工作日双休，按项目节奏忙闲（典型做法，属于假设）",
  },
  {
    id: "construction", name: "建筑和装修", match: /装修|建筑|工程|施工|家装|装饰|水电|安装公司|construction|renovation/i, sector: "construction",
    daysPerWeek: 6, open: "08:00", close: "18:00", allDay: false, shifts: "工地白班", peak: "工作日上午派工和下午验收", season: "春秋施工旺季，春节前收尾", touTariff: false,
    volume: { perDay: 20, what: "报价、派工和材料单", minutes: 15, maxPerDay: 2_000 },
    basis: "工地和装修公司多为单休，白天施工（典型做法，属于假设）",
  },
  {
    id: "realEstate", name: "房产中介和物业", match: /房产|中介|租房|楼盘|二手房|地产|real estate/i, sector: "realEstate",
    daysPerWeek: 7, open: "09:00", close: "21:00", allDay: false, shifts: "经纪人轮休，门店天天开", peak: "周末看房", season: "每年9月、10月成交旺季", touTariff: false,
    volume: { perDay: 80, what: "客户咨询和带看预约", minutes: 3, maxPerDay: 10_000 },
    basis: "中介门店天天开，周末带看多（典型做法，属于假设）",
  },
  {
    id: "property", name: "物业管理", match: /物业|小区管理|社区服务中心|property management/i, sector: "realEstate",
    daysPerWeek: 7, open: "08:00", close: "18:00", allDay: false, shifts: "客服白班，保安和维修24小时值班", peak: "早上8点至9点和晚上下班后报修", season: "夏季空调、冬季水管报修，年底收物业费", touTariff: false,
    volume: { perDay: 50, what: "报修、投诉和缴费咨询", minutes: 5, maxPerDay: 10_000 },
    basis: "物业客服中心天天开，白天接报修，夜间由值班保安处理（典型做法，属于假设）",
  },
];

export const GENERAL_PROFILE: Profile = {
  id: "general", name: "其他行业（按一般办公室）", match: /$^/, sector: "all",
  daysPerWeek: 5, open: "09:00", close: "18:00", allDay: false, shifts: "单班", peak: "回答里没提到，请确认", season: "回答里没提到，请确认", touTariff: false,
  volume: { perDay: 20, what: "日常重复事务", minutes: 10, maxPerDay: 5_000 },
  basis: "没能从回答判断行业，按一般办公室的工作日双休、朝九晚六（假设）",
};

export function industryOf(text: string): Profile | null {
  let best: { profile: Profile; at: number } | null = null;
  for (const p of PROFILES) {
    const m = text.match(p.match);
    if (m && m.index !== undefined && (best === null || m.index < best.at)) best = { profile: p, at: m.index };
  }
  const refined = best && PROFILES.find((p) => p.refines === best.profile.id && p.match.test(text));
  return refined ?? best?.profile ?? null;
}

const ZH_DIGIT: Record<string, number> = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

export function toNumber(s: string): number | null {
  if (/^\d+(?:\.\d+)?$/.test(s)) return Number(s);
  let total = 0;
  let section = 0;
  let digit = 0;
  for (const ch of s) {
    if (ch in ZH_DIGIT) digit = ZH_DIGIT[ch]!;
    else if (ch === "十") (section += (digit || 1) * 10), (digit = 0);
    else if (ch === "百") (section += digit * 100), (digit = 0);
    else if (ch === "千") (section += digit * 1000), (digit = 0);
    else if (ch === "万") (total += (section + digit) * 10_000), (section = 0), (digit = 0);
    else return null;
  }
  const n = total + section + digit;
  return n > 0 ? n : null;
}

const NUM = "(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十百千万]+)";
const normalize = (text: string) => text.replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0)).replace(/,/g, "").replace(/\s+/g, "");

export function parseTeam(text: string): number | null {
  const t = normalize(text);
  const range = t.match(new RegExp(`${NUM}(?:到|至|-|~|～)${NUM}(?:个)?(?:人|名)`));
  if (range) {
    const a = toNumber(range[1]!);
    const b = toNumber(range[2]!);
    if (a && b) return Math.round((a + b) / 2);
  }
  const one = t.match(new RegExp(`${NUM}(?:多|来|几)?(?:个)?(?:号)?(?:人|名员工|名|位员工)`));
  return one ? toNumber(one[1]!) : null;
}

export type Hours = { open?: string; close?: string; daysPerWeek?: number; allDay?: boolean };

const pad = (h: number, m = 0) => `${String(h % 24).padStart(2, "0")}:${String(m).padStart(2, "0")}`;

export function parseHours(text: string): Hours {
  const t = normalize(text);
  const out: Hours = {};
  if (/24小时|全天候|全天营业|24h|三班倒|不打烊|昼夜/i.test(t)) out.allDay = true;
  if (/全年无休|天天(?:开|营业|上班)|每天都(?:开|营业|上班)|七天|7天|周一到周日|周一至周日/.test(t)) out.daysPerWeek = 7;
  else if (/单休|周一到周六|周一至周六|六天|6天/.test(t)) out.daysPerWeek = 6;
  else if (/大小周/.test(t)) out.daysPerWeek = 5.5;
  else if (/双休|周一到周五|周一至周五|五天|5天|工作日/.test(t)) out.daysPerWeek = 5;
  const days = t.match(/每周(?:上|开|营业|工作)?(\d|[一二两三四五六七])天/);
  if (days) out.daysPerWeek = Math.min(7, toNumber(days[1]!) ?? 5);
  const time = t.match(/(早上|上午|中午|下午|晚上)?(\d{1,2})(?:[:：点](半|\d{2})?)(?:分)?(?:到|至|-|~|～)(早上|上午|中午|下午|晚上)?(\d{1,2})(?:[:：点](半|\d{2})?)?/);
  if (time && !out.allDay) {
    const minute = (s: string | undefined) => (s === "半" ? 30 : s ? Number(s) : 0);
    let a = Number(time[2]);
    let b = Number(time[5]);
    if (/下午|晚上/.test(time[1] ?? "") && a < 12) a += 12;
    if ((/下午|晚上/.test(time[4] ?? "") && b <= 12) || (!time[4] && b <= a && b < 12)) b += 12;
    if (a <= 24 && b <= 24 && b > a) {
      out.open = pad(a, minute(time[3]));
      out.close = pad(b, minute(time[6]));
    }
  }
  return out;
}

export type Volume = { amount?: number; unit?: "day" | "week" | "month"; minutes?: number; quote?: string };

const UNIT_OF: Record<string, "day" | "week" | "month"> = { 天: "day", 日: "day", 周: "week", 星期: "week", 礼拜: "week", 月: "month", 个月: "month" };

export function parseVolume(text: string): Volume {
  const t = normalize(text);
  const out: Volume = {};
  const NOT_DURATION = "(?!\\d|(?:个)?(?:小时|钟头|分钟|分|天|周|月|年|%|元|块|万元|岁))";
  const lead = t.match(new RegExp(`(?:每|一|天天)(天|日|周|星期|礼拜|个月|月)[^，。；;\\d一二两三四五六七八九十百千万]{0,10}${NUM}(?:(?:到|至|-|~|～)${NUM})?${NOT_DURATION}(?:多|来)?(?:个|次|单|条|件|份|张|笔|封|票|通|位|家)?[一-鿿]{0,4}`));
  const tail = t.match(new RegExp(`${NUM}(?:(?:到|至|-|~|～)${NUM})?(?:多|来)?(?:个|次|单|条|件|份|张|笔|封|票|通|位)[^，。；;]{0,6}?(?:每|一)(天|日|周|星期|礼拜|个月|月)`));
  const pick = lead ? { unit: lead[1]!, a: lead[2]!, b: lead[3] } : tail ? { unit: tail[3]!, a: tail[1]!, b: tail[2] } : null;
  if (pick) {
    const a = toNumber(pick.a);
    const b = pick.b ? toNumber(pick.b) : null;
    if (a) {
      out.amount = b ? Math.round((a + b) / 2) : a;
      out.unit = UNIT_OF[pick.unit] ?? "day";
      out.quote = (lead ?? tail)![0];
    }
  }
  const scope = out.quote ? t.split(/[。；;！!？?]/).find((x) => x.includes(out.quote!)) ?? t : t;
  const dur = scope.match(new RegExp(`${NUM}(?:多|来)?(?:个)?(半)?(小时|钟头|分钟|分)`));
  const n = dur ? toNumber(dur[1]!) : null;
  if (dur && n) out.minutes = (n + (dur[2] ? 0.5 : 0)) * (/小时|钟头/.test(dur[3]!) ? 60 : 1);
  else if (/半小时|半个小时/.test(scope)) out.minutes = 30;
  else if (/一刻钟/.test(scope)) out.minutes = 15;
  else if (/半天/.test(scope)) out.minutes = 240;
  return out;
}

export function regionOf(text: string): { region: Region; city: string; fromAnswers: boolean } {
  for (const [key, r] of Object.entries(REGION_WAGE) as [Region, (typeof REGION_WAGE)[Region]][]) {
    const m = text.match(r.cities);
    if (m) return { region: key, city: m[0], fromAnswers: true };
  }
  return { region: "central", city: "武汉", fromAnswers: false };
}

export function hourlyLabourCost(sector: Sector, region: Region): { perHour: number; how: string } {
  const factor = REGION_WAGE[region].yearly / NATIONAL_PRIVATE_WAGE;
  const yearly = SECTOR_WAGE[sector].yearly * factor;
  const perHour = (yearly * (1 + EMPLOYER_SOCIAL_SHARE)) / 12 / PAID_DAYS_PER_MONTH / HOURS_PER_PAID_DAY;
  const n = (x: number) => Math.round(x).toLocaleString("en");
  return {
    perHour: Math.round(perHour),
    how:
      `${SECTOR_WAGE[sector].label}私营单位年平均工资${n(SECTOR_WAGE[sector].yearly)}元 × 地区系数${factor.toFixed(2)}` +
      `（${REGION_WAGE[region].label}${n(REGION_WAGE[region].yearly)}元 ÷ 全国${n(NATIONAL_PRIVATE_WAGE)}元）× 1.306（单位社保公积金30.6%）` +
      ` ÷ 12个月 ÷ ${PAID_DAYS_PER_MONTH}天 ÷ ${HOURS_PER_PAID_DAY}小时 = 每小时约${Math.round(perHour)}元`,
  };
}

export type Origin = "answer" | "default" | "public";
export type Fact = { key: string; label: string; value: string; origin: Origin; basis: string };

export type Context = {
  profile: Profile;
  industryFromAnswers: boolean;
  team: number | null;
  daysPerWeek: number;
  daysPerMonth: number;
  open: string;
  close: string;
  allDay: boolean;
  hoursFromAnswers: boolean;
  daysFromAnswers: boolean;
  volume: Volume;
  city: string;
  region: Region;
  cityFromAnswers: boolean;
  labour: { perHour: number; how: string };
  defaultPerDay: number;
  defaultPerDayHow: string;
};

export function contextOf(answers: Answers): Context {
  const all = Object.values(answers).join("\n");
  const fromBusiness = industryOf(answers.business ?? "");
  const profile = fromBusiness ?? industryOf(all) ?? GENERAL_PROFILE;
  const team = parseTeam(answers.team ?? "");
  const hours = parseHours(answers.team ?? "");
  const allDay = hours.allDay ?? (hours.open ? false : profile.allDay);
  const daysPerWeek = hours.daysPerWeek ?? profile.daysPerWeek;
  const place = regionOf(all);
  const scale = team ? Math.min(20, Math.max(0.2, team / TEAM_BASELINE)) : 1;
  const defaultPerDay = Math.max(1, Math.round(profile.volume.perDay * scale));
  return {
    profile,
    industryFromAnswers: Boolean(fromBusiness ?? industryOf(all)),
    team,
    daysPerWeek,
    daysPerMonth: Math.min(31, Math.round(daysPerWeek * WEEKS_PER_MONTH)),
    open: allDay ? "00:00" : hours.open ?? profile.open,
    close: allDay ? "00:00" : hours.close ?? (profile.close === "24:00" ? "00:00" : profile.close),
    allDay,
    hoursFromAnswers: Boolean(hours.open || hours.allDay),
    daysFromAnswers: hours.daysPerWeek !== undefined,
    volume: parseVolume(answers.volume ?? ""),
    city: place.city,
    region: place.region,
    cityFromAnswers: place.fromAnswers,
    labour: hourlyLabourCost(profile.sector, place.region),
    defaultPerDay,
    defaultPerDayHow: team
      ? `${profile.name}按${TEAM_BASELINE}人规模每天约${profile.volume.perDay}件${profile.volume.what} × ${team}人 ÷ ${TEAM_BASELINE}人 = 每天约${defaultPerDay}件`
      : `${profile.name}按${TEAM_BASELINE}人规模每天约${profile.volume.perDay}件${profile.volume.what}（回答里没说人数）`,
  };
}

export const hoursText = (c: Pick<Context, "allDay" | "open" | "close">) => (c.allDay ? "全天24小时" : `${c.open}至${c.close === "00:00" ? "24:00" : c.close}`);
