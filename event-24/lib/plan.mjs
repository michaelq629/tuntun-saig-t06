import { readFileSync } from 'node:fs';
import { MINUTE_MS, HOUR_MS, DAY_MS, chinaTimeToEpoch, atChinaClock } from './china-time.mjs';
import {
  FORMAT_ORDER, FORMATS, FALLBACK_FORMATS, LIBRARY_FALLBACK_FORMATS, LOCAL_ROUTE_PATTERN, GENERIC_STOPS, ROLE_LIBRARY, FEES, craftKitFor, themeEntry,
  WALK_MINUTES, STOP_MINUTES, TALK_MINUTES, QA_MINUTES, WORKSHOP_MINUTES, TRANSFER_MINUTES, SETUP_MINUTES, BRIEFING_MINUTES,
  CHECK_IN_MINUTES, OPENING_MINUTES, WRAP_UP_MINUTES, TEARDOWN_MINUTES, WALK_GROUP_RATIO, MAKERS_PER_FACILITATOR,
  ARRIVALS_PER_DESK, SEATS_PER_TABLE, LISTENERS_PER_AMPLIFIER, SPARE_RATIO, PONCHO_RATIO, CONTINGENCY_RATIO,
} from './plan-library.mjs';

export const DEFAULT_ORGANISER = '江岸区墨以文化';
export const MIN_CAPACITY = 5;
export const MAX_CAPACITY = 200;
export const MAX_BUDGET = 1_000_000;
export const MAX_THEME_CHARS = 60;
export const MAX_VENUE_CHARS = 60;
export const VENUE_TO_BOOK = '场地待定（已预留场地费）';
export const EARLIEST_START_HOUR = 8;
export const LATEST_END_MINUTES = 21 * 60 + 30;
export const SIGNUP_DEADLINE_HOUR = 20;
export const SIGNUP_OPENS_DAYS_BEFORE = 14;
export const RAIN_DECISION_HOURS_BEFORE = 26;
export const RETENTION_HOURS = 72;
export const REMINDER_OFFSETS = { t24: -24 * HOUR_MS, t2: -2 * HOUR_MS };
export const THANKS_DELAY_MS = HOUR_MS;

const STOPS = JSON.parse(readFileSync(new URL('../content/jiangan-stops.json', import.meta.url), 'utf8')).stops;

export class PlanInputError extends Error {
  constructor(zh, en) {
    super(en);
    this.zh = zh;
  }
}

const text = (zh, en) => ({ zh, en });

function cleanLine(value, maxChars) {
  return String(value ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxChars);
}

export function normalizeInput(raw = {}) {
  const theme = cleanLine(raw.theme, MAX_THEME_CHARS);
  if (theme.length < 2) throw new PlanInputError('请输入活动主题（至少 2 个字）', 'Please enter an event theme (at least 2 characters)');
  const startAt = chinaTimeToEpoch(raw.date, raw.time);
  if (startAt === null) throw new PlanInputError('日期或时间格式不对，请重新选择', 'The date or time is not valid; please pick it again');
  const capacity = Math.round(Number(raw.capacity));
  if (!Number.isFinite(capacity) || capacity < MIN_CAPACITY || capacity > MAX_CAPACITY) {
    throw new PlanInputError(`人数请填 ${MIN_CAPACITY}–${MAX_CAPACITY}`, `Capacity must be ${MIN_CAPACITY}–${MAX_CAPACITY}`);
  }
  const budget = Math.round(Number(raw.budget));
  if (!Number.isFinite(budget) || budget < 0 || budget > MAX_BUDGET) throw new PlanInputError('预算请填 0 或正整数（元）', 'Budget must be 0 or a whole number of yuan');
  const givenVenue = cleanLine(raw.venue, MAX_VENUE_CHARS);
  const organiser = cleanLine(raw.organiser, 30) || DEFAULT_ORGANISER;
  return { theme, date: raw.date, time: raw.time, startAt, capacity, budget, venue: givenVenue || VENUE_TO_BOOK, hasVenue: Boolean(givenVenue), organiser };
}

export function detectFormats(theme) {
  const found = FORMAT_ORDER.filter((key) => FORMATS[key].pattern.test(theme));
  if (found.length) return found;
  return themeEntry(theme) ? LIBRARY_FALLBACK_FORMATS : FALLBACK_FORMATS;
}

function routeFor(theme, formats) {
  if (!formats.includes('walk')) return null;
  const isLocal = LOCAL_ROUTE_PATTERN.test(theme);
  const stops = isLocal ? STOPS : GENERIC_STOPS;
  const stopMinutes = stops.length * STOP_MINUTES;
  return { isLocal, stops, stopMinutes, walkingMinutes: WALK_MINUTES - stopMinutes, totalMinutes: WALK_MINUTES };
}

function buildRoles(input, formats) {
  const roles = [{ id: 'lead', count: 1 }, { id: 'checkin', count: Math.ceil(input.capacity / ARRIVALS_PER_DESK) }];
  if (formats.includes('talk')) roles.push({ id: 'host', count: 1 });
  if (formats.includes('walk')) {
    roles.push({ id: 'guide', count: 1 });
    roles.push({ id: 'safety', count: Math.max(1, Math.ceil(input.capacity / WALK_GROUP_RATIO) - 1) });
  }
  if (formats.includes('workshop')) roles.push({ id: 'facilitator', count: Math.ceil(input.capacity / MAKERS_PER_FACILITATOR) });
  roles.push({ id: 'logistics', count: 1 }, { id: 'photographer', count: 1 });
  return roles.map((role) => ({ ...role, ...ROLE_LIBRARY[role.id] }));
}

function segmentBlocks(formats, route, themed) {
  const blocks = [];
  if (formats.includes('talk')) {
    blocks.push({ key: 'talk', minutes: TALK_MINUTES, owner: 'host', title: themed ? themed.talk : text('主题分享', 'Talk'), detail: text('嘉宾分享 45 分钟，主持人在第 40 分钟提示收尾', 'Guest talk for 45 minutes; the host signals at minute 40') });
    blocks.push({ key: 'qa', minutes: QA_MINUTES, owner: 'host', title: text('问答交流', 'Q&A'), detail: text('现场提问 3–5 个，话筒由工作人员传递', '3–5 questions from the floor; staff pass the mic') });
  }
  if (formats.includes('walk')) {
    const names = route.stops.map((stop) => stop.nameZh.replace(/（.*）/, '')).join(' → ');
    const namesEn = route.stops.map((stop) => stop.nameEn.replace(/ \(.*\)/, '')).join(' → ');
    blocks.push({
      key: 'walk', minutes: WALK_MINUTES, owner: 'guide', isOutdoor: true,
      title: text('城市漫步', 'Walking tour'),
      detail: text(`${route.stops.length} 个讲解点 × ${STOP_MINUTES} 分钟 + 步行 ${route.walkingMinutes} 分钟：${names}`, `${route.stops.length} stops × ${STOP_MINUTES} min + ${route.walkingMinutes} min walking: ${namesEn}`),
    });
  }
  if (formats.includes('workshop')) {
    const withIntro = themed && !formats.includes('talk');
    blocks.push({
      key: 'workshop', minutes: WORKSHOP_MINUTES, owner: 'facilitator', title: themed ? themed.workshop : text('手作工作坊', 'Workshop'),
      detail: withIntro ? text(`${themed.talk.zh} 15 分钟 + 示范 10 分钟 + 动手 35 分钟 + 分享 10 分钟`, `${themed.talk.en} 15 min + demo 10 min + making 35 min + sharing 10 min`) : text('示范 15 分钟 + 动手 45 分钟 + 互相点评 10 分钟', 'Demo 15 min + making 45 min + sharing 10 min'),
    });
  }
  return blocks;
}

function withTransfers(blocks) {
  return blocks.flatMap((block, index) => {
    if (index === 0) return [block];
    const previous = blocks[index - 1];
    if (previous.key === 'talk' && block.key === 'qa') return [block];
    return [{ key: 'transfer', minutes: TRANSFER_MINUTES, owner: 'safety', title: text('转场与补水', 'Move & water break'), detail: text('清点人数后转场，补水休息', 'Head count, move on, water break') }, block];
  });
}

function buildTimeline(input, formats, route, roles) {
  const roleIds = new Set(roles.map((role) => role.id));
  const opening = [
    { key: 'setup', minutes: SETUP_MINUTES, owner: 'logistics', isStaffOnly: true, title: text('物料到场与布场', 'Materials in & set-up'), detail: text('对照物料清单逐项清点，摆签到台和指引牌', 'Check every item against the list; set up the desk and signs') },
    { key: 'briefing', minutes: BRIEFING_MINUTES, owner: 'lead', isStaffOnly: true, title: text('工作人员碰头', 'Staff briefing'), detail: text('确认分工、应急电话、雨天口令', 'Confirm roles, emergency numbers, rain-plan call') },
    { key: 'checkin', minutes: CHECK_IN_MINUTES, owner: 'checkin', title: text('签到入场', 'Check-in'), detail: text('核对确认码，发姓名贴和手册', 'Check codes, hand out name tags and handbooks') },
    { key: 'opening', minutes: OPENING_MINUTES, owner: 'lead', title: text('开场与安全须知', 'Welcome & safety'), detail: text('介绍流程、集合口令、紧急联系人', 'Run of show, regroup call, emergency contact') },
  ];
  const closing = [
    { key: 'wrapup', minutes: WRAP_UP_MINUTES, owner: 'lead', title: text('展示、合影与反馈', 'Show, photo & feedback'), detail: text('合影，扫码填 1 分钟反馈', 'Group photo, 1-minute feedback form') },
    { key: 'teardown', minutes: TEARDOWN_MINUTES, owner: 'logistics', isStaffOnly: true, title: text('收场与复原', 'Teardown'), detail: text('回收物料，场地复原，垃圾带走', 'Pack up, restore the venue, take rubbish away') },
  ];
  const sequence = [...opening, ...withTransfers(segmentBlocks(formats, route, themeEntry(input.theme))), ...closing];
  const setupStart = input.startAt - (SETUP_MINUTES + BRIEFING_MINUTES) * MINUTE_MS;
  let cursor = setupStart;
  return sequence.map((block, index) => {
    const owner = roleIds.has(block.owner) ? block.owner : 'lead';
    const item = { id: `t${index + 1}`, ...block, owner, isStaffOnly: Boolean(block.isStaffOnly), isOutdoor: Boolean(block.isOutdoor), startAt: cursor, endAt: cursor + block.minutes * MINUTE_MS };
    cursor = item.endAt;
    return item;
  });
}

function staffCount(roles) {
  return roles.reduce((sum, role) => sum + role.count, 0);
}

function buildMaterials(input, formats, staff) {
  const capacity = input.capacity;
  const withSpare = Math.ceil(capacity * (1 + SPARE_RATIO));
  const items = [
    { id: 'tags', name: text('姓名贴', 'Name tags'), quantity: withSpare, unit: text('张', 'pcs'), unitPrice: 0.2, rule: text('人数 × 1.1（10% 备用）', 'Capacity × 1.1 (10% spare)') },
    { id: 'sheets', name: text('签到核对表（打印）', 'Check-in sheet (printed)'), quantity: 2, unit: text('份', 'copies'), unitPrice: 2, rule: text('签到台 1 份 + 备用 1 份', 'One for the desk + one spare') },
    { id: 'signs', name: text('A3 指引牌', 'A3 direction signs'), quantity: 4, unit: text('块', 'pcs'), unitPrice: 25, rule: text('入口、签到台、洗手间、集合点各 1 块', 'Entrance, desk, toilets, meeting point') },
    { id: 'posters', name: text('A3 海报印刷', 'A3 poster prints'), quantity: 10, unit: text('张', 'pcs'), unitPrice: 8, rule: text('社区公告栏与合作门店张贴 10 处', '10 notice boards and partner shops') },
    { id: 'water', name: text('饮用水', 'Bottled water'), quantity: capacity + staff, unit: text('瓶', 'bottles'), unitPrice: 2, rule: text(`参与者 ${capacity} + 工作人员 ${staff}`, `${capacity} guests + ${staff} staff`) },
    { id: 'firstaid', name: text('急救包', 'First-aid kit'), quantity: formats.includes('walk') ? 2 : 1, unit: text('个', 'kits'), unitPrice: 80, rule: formats.includes('walk') ? text('队首、队尾各 1 个', 'One at the front, one at the back') : text('活动现场 1 个', 'One on site') },
    { id: 'bags', name: text('垃圾袋', 'Rubbish bags'), quantity: 6, unit: text('个', 'pcs'), unitPrice: 1, rule: text('每个环节 2 个', '2 per area') },
  ];
  if (formats.includes('walk')) {
    items.push(
      { id: 'handbook', name: text('路线手册（含地图）', 'Route handbook with map'), quantity: capacity + staff, unit: text('份', 'copies'), unitPrice: 4, rule: text(`参与者 ${capacity} + 工作人员 ${staff}`, `${capacity} guests + ${staff} staff`) },
      { id: 'amps', name: text('讲解扩音器（租）', 'Guide amplifiers (rented)'), quantity: Math.ceil(capacity / LISTENERS_PER_AMPLIFIER), unit: text('台', 'units'), unitPrice: 30, rule: text(`每 ${LISTENERS_PER_AMPLIFIER} 人 1 台，街边才听得清`, `1 per ${LISTENERS_PER_AMPLIFIER} people so the street noise doesn't win`) },
      { id: 'ponchos', name: text('备用雨披', 'Spare rain ponchos'), quantity: Math.ceil(capacity * PONCHO_RATIO), unit: text('件', 'pcs'), unitPrice: 3, rule: text('人数 × 0.5（多数人自带伞）', 'Capacity × 0.5 (most bring umbrellas)') },
      { id: 'flag', name: text('领队旗', 'Group flag'), quantity: 1, unit: text('面', 'pcs'), unitPrice: 30, rule: text('讲解员举旗，走散的人好找', 'Guide carries it so stragglers can find the group') },
    );
  }
  if (formats.includes('workshop')) {
    const kit = craftKitFor(input.theme);
    items.push(
      { id: 'kits', name: kit.name, quantity: withSpare, unit: text('份', 'kits'), unitPrice: kit.unitPrice, rule: text('人数 × 1.1（画坏可以换）', 'Capacity × 1.1 (spares for mistakes)'), isPerGuest: true },
      { id: 'tables', name: text('桌子（租）', 'Tables (rented)'), quantity: Math.ceil(capacity / SEATS_PER_TABLE), unit: text('张', 'pcs'), unitPrice: 30, rule: text(`每桌 ${SEATS_PER_TABLE} 人`, `${SEATS_PER_TABLE} per table`) },
      { id: 'line', name: text('作品晾晒绳与夹子', 'Drying line and pegs'), quantity: 2, unit: text('套', 'sets'), unitPrice: 15, rule: text('晾干作品，合影时当背景', 'Dries the work; doubles as photo backdrop') },
    );
  }
  if (formats.includes('workshop') || formats.includes('talk')) {
    items.push({ id: 'chairs', name: text('椅子（租）', 'Chairs (rented)'), quantity: withSpare, unit: text('把', 'pcs'), unitPrice: 5, rule: text('人数 × 1.1', 'Capacity × 1.1'), isPerGuest: true });
  }
  if (formats.includes('talk')) {
    items.push(
      { id: 'projector', name: text('投影与幕布（租）', 'Projector and screen (rented)'), quantity: 1, unit: text('套', 'sets'), unitPrice: 150, rule: text('分享环节 1 套', 'One for the talk') },
      { id: 'mics', name: text('无线话筒（租）', 'Wireless mics (rented)'), quantity: 2, unit: text('支', 'pcs'), unitPrice: 50, rule: text('嘉宾 1 支 + 问答传递 1 支', 'Speaker + one for Q&A') },
    );
  }
  return items.map((item) => ({ ...item, cost: Math.round(item.quantity * item.unitPrice) }));
}

function buildBudget(input, formats, roles, materials) {
  const roleCount = (id) => roles.find((role) => role.id === id)?.count ?? 0;
  const heads = input.capacity + staffCount(roles);
  const lines = [];
  if (formats.includes('walk')) lines.push({ id: 'guide', name: text('讲解员劳务', 'Guide fee'), amount: FEES.guide, rule: text(`¥${FEES.guide} × 1 人（半天）`, `¥${FEES.guide} × 1 (half day)`) });
  if (formats.includes('workshop')) lines.push({ id: 'facilitator', name: text('工作坊带领劳务', 'Workshop lead fee'), amount: FEES.facilitator * roleCount('facilitator'), rule: text(`¥${FEES.facilitator} × ${roleCount('facilitator')} 人`, `¥${FEES.facilitator} × ${roleCount('facilitator')}`) });
  if (formats.includes('talk')) lines.push({ id: 'speaker', name: text('嘉宾劳务', 'Speaker fee'), amount: FEES.speaker, rule: text(`¥${FEES.speaker} × 1 人`, `¥${FEES.speaker} × 1`) });
  lines.push({ id: 'photographer', name: text('摄影补贴', 'Photographer'), amount: FEES.photographer, rule: text(`¥${FEES.photographer} × 1 人`, `¥${FEES.photographer} × 1`) });
  if (!input.hasVenue && (formats.includes('workshop') || formats.includes('talk'))) lines.push({ id: 'venue', name: text('室内场地（半天，地点待定）', 'Indoor venue (half day, to be booked)'), amount: FEES.indoorVenue, rule: text(`半天 ¥${FEES.indoorVenue}，也是雨天备用场地`, `Half day ¥${FEES.indoorVenue}; doubles as the rain venue`) });
  lines.push({ id: 'insurance', name: text('活动意外险', 'Event accident insurance'), amount: FEES.insurancePerHead * heads, rule: text(`¥${FEES.insurancePerHead} × ${heads} 人（含工作人员）`, `¥${FEES.insurancePerHead} × ${heads} people incl. staff`) });
  lines.push({ id: 'refreshments', name: text('茶歇', 'Refreshments'), amount: FEES.refreshmentPerHead * input.capacity, rule: text(`¥${FEES.refreshmentPerHead} × ${input.capacity} 人`, `¥${FEES.refreshmentPerHead} × ${input.capacity} guests`) });
  const materialTotal = materials.reduce((sum, item) => sum + item.cost, 0);
  lines.push({ id: 'materials', name: text('物料（见物料清单）', 'Materials (see list)'), amount: materialTotal, rule: text(`物料清单 ${materials.length} 项合计`, `Sum of ${materials.length} material lines`) });
  const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);
  const contingency = Math.round(subtotal * CONTINGENCY_RATIO);
  lines.push({ id: 'contingency', name: text('应急备用金', 'Contingency'), amount: contingency, rule: text(`小计 ¥${subtotal} × 10%`, `Subtotal ¥${subtotal} × 10%`) });
  const total = subtotal + contingency;
  return { lines, subtotal, contingency, total, budget: input.budget, headroom: input.budget - total };
}

function buildPrep(input, formats, startAt, endAt) {
  const dayBefore = startAt - DAY_MS;
  const tasks = [
    { key: 'book', dueAt: atChinaClock(startAt - 21 * DAY_MS, 10), owner: 'lead', title: text('确认场地、讲解员/嘉宾档期，各定 1 名备份', 'Confirm venue and guide/speaker; name a backup for each') },
    { key: 'publish', dueAt: atChinaClock(startAt - SIGNUP_OPENS_DAYS_BEFORE * DAY_MS, 10), owner: 'lead', title: text('策划案定稿，张贴海报、发布文案（报名链接生成后即可用）', 'Sign off the plan, put up posters, publish the copy (the sign-up link works from day one)') },
  ];
  if (formats.includes('walk')) tasks.push({ key: 'route', dueAt: atChinaClock(startAt - 10 * DAY_MS, 14), owner: 'guide', title: text('踩线：按路线实走一遍并计时，确认每个讲解点能停 30 人', 'Walk the route with a stopwatch; check every stop can hold the group') });
  if (formats.includes('workshop')) tasks.push({ key: 'trial', dueAt: atChinaClock(startAt - 10 * DAY_MS, 15), owner: 'facilitator', title: text('试做一份作品，核对材料清单和 70 分钟时长', 'Make one piece end to end; check the kit list and the 70-minute timing') });
  tasks.push(
    { key: 'buy', dueAt: atChinaClock(startAt - 7 * DAY_MS, 18), owner: 'logistics', title: text('采购物料，购买活动意外险', 'Buy materials and accident insurance') },
    { key: 'team', dueAt: atChinaClock(startAt - 3 * DAY_MS, 19), owner: 'lead', title: text('工作人员分工会，发本策划案', 'Staff meeting; share this plan') },
  );
  if (formats.some((key) => FORMATS[key].isOutdoor)) tasks.push({ key: 'rain', dueAt: startAt - RAIN_DECISION_HOURS_BEFORE * HOUR_MS, owner: 'lead', title: text('看天气预报，决定是否启用雨天预案（写进 24 小时提醒）', 'Check the forecast and decide on the rain plan (goes into the 24-hour reminder)') });
  tasks.push(
    { key: 'deadline', dueAt: atChinaClock(dayBefore, SIGNUP_DEADLINE_HOUR), owner: 'checkin', title: text('报名截止，打印签到核对表', 'Sign-up closes; print the check-in sheet') },
    { key: 't24', dueAt: startAt + REMINDER_OFFSETS.t24, owner: 'system', title: text('系统自动发送 24 小时提醒', 'System sends the 24-hour reminder') },
    { key: 't2', dueAt: startAt + REMINDER_OFFSETS.t2, owner: 'system', title: text('系统自动发送 2 小时提醒', 'System sends the 2-hour reminder') },
    { key: 'thanks', dueAt: endAt + THANKS_DELAY_MS, owner: 'system', title: text('系统自动发送感谢与反馈链接', 'System sends thanks and the feedback link') },
    { key: 'summary', dueAt: atChinaClock(endAt + DAY_MS, 18), owner: 'lead', title: text('填实际花费，生成一页活动小结', 'Enter actual costs; generate the one-page wrap-up') },
    { key: 'purge', dueAt: endAt + RETENTION_HOURS * HOUR_MS, owner: 'system', title: text(`系统自动删除报名信息（活动结束后 ${RETENTION_HOURS} 小时）`, `System deletes sign-up data (${RETENTION_HOURS} h after the event)`) },
  );
  return tasks.sort((a, b) => a.dueAt - b.dueAt);
}

function buildRisks(formats, route) {
  const risks = [
    { id: 'full', risk: text('报名超过名额', 'More sign-ups than seats'), action: text('系统满额自动转候补；有人取消时按顺序递补并通知', 'Full sign-ups go to the waitlist automatically; cancellations promote the next person and notify them'), owner: 'checkin' },
    { id: 'noshow', risk: text('报了名不来', 'No-shows'), action: text('24 小时、2 小时两次自动提醒，提醒里附取消方式，空位还给候补', 'Two automatic reminders (24 h and 2 h) with a cancel link so seats go back to the waitlist'), owner: 'system' },
    { id: 'health', risk: text('参与者身体不适', 'Someone feels unwell'), action: text('急救包随身；安全员负责送医，总负责人联系家属', 'First-aid kit on hand; safety staff escort, lead calls family'), owner: 'safety' },
  ];
  if (formats.includes('walk')) {
    risks.push(
      { id: 'rain', risk: text('下雨或高温', 'Rain or heat'), action: text(`活动前 ${RAIN_DECISION_HOURS_BEFORE} 小时看预报：降水概率 ≥ 60% 或有预警，启用雨天预案`, `${RAIN_DECISION_HOURS_BEFORE} h before: if rain chance ≥ 60% or a weather warning, switch to the rain plan`), owner: 'lead' },
      { id: 'lost', risk: text('有人走散', 'Someone gets separated'), action: text('讲解员举旗在前、安全员收尾；每个讲解点清点人数', 'Guide with flag in front, safety at the back; head count at every stop'), owner: 'safety' },
      { id: 'noise', risk: text('街边人多听不清', 'Street too noisy'), action: text('每 15 人 1 台扩音器，讲解点选人行道内侧，不堵店门', '1 amplifier per 15 people; stop on the inner side of the pavement, never in shop doorways'), owner: 'guide' },
    );
  }
  if (formats.includes('workshop')) risks.push({ id: 'kit', risk: text('材料不够或画坏', 'Kits run out or get spoilt'), action: text('材料多备 10%；试做时记下易错步骤', '10% spare kits; note tricky steps during the trial run'), owner: 'facilitator' });
  if (formats.includes('talk')) risks.push({ id: 'av', risk: text('投影或话筒故障', 'Projector or mic failure'), action: text('开场前 30 分钟试播；备一台笔记本和有线话筒', 'Test 30 minutes before; spare laptop and wired mic'), owner: 'host' });
  const rainPlan = formats.includes('walk') ? {
    decisionHoursBefore: RAIN_DECISION_HOURS_BEFORE,
    trigger: text('降水概率 ≥ 60% 或发布气象预警', 'Rain chance ≥ 60% or a weather warning'),
    action: text(
      `漫步改为室内图文讲解（用路线手册里的老照片）+ 沿骑楼和门廊的 30 分钟短线，${route?.isLocal ? '只走巴公房子一段' : '只走有遮挡的一段'}；工作坊照常。`,
      `The walk becomes an indoor picture talk (old photos in the handbook) plus a 30-minute covered loop${route?.isLocal ? ' around Bagong House only' : ''}; the workshop runs as planned.`,
    ),
    notify: text('决定写进 24 小时提醒，由系统发给每位报名者', 'The decision goes into the 24-hour reminder that the system sends to everyone'),
  } : null;
  return { risks, rainPlan };
}

export function buildPlan(rawInput, { now = Date.now() } = {}) {
  const input = normalizeInput(rawInput);
  const formats = detectFormats(input.theme);
  const route = routeFor(input.theme, formats);
  const roles = buildRoles(input, formats);
  const timeline = buildTimeline(input, formats, route, roles);
  const guestBlocks = timeline.filter((block) => !block.isStaffOnly);
  const startAt = input.startAt;
  const endAt = guestBlocks[guestBlocks.length - 1].endAt;
  const staff = staffCount(roles);
  const materials = buildMaterials(input, formats, staff);
  const budget = buildBudget(input, formats, roles, materials);
  const { risks, rainPlan } = buildRisks(formats, route);
  const prep = buildPrep(input, formats, startAt, endAt);
  const signupDeadlineAt = prep.find((task) => task.key === 'deadline').dueAt;
  const signupOpensAt = Math.min(now, signupDeadlineAt);
  const meetingPoint = route?.isLocal ? text(`${route.stops[0].nameZh}门前（${route.stops[0].addressZh.replace('武汉市', '').replace(/（(.*)）/, '，$1')}）`, `Outside ${route.stops[0].nameEn} (${route.stops[0].addressEn})`) : text(input.venue, input.venue);
  return {
    input,
    formats,
    formatNames: formats.map((key) => formatName(key, themeEntry(input.theme))),
    startAt,
    endAt,
    guestMinutes: Math.round((endAt - startAt) / MINUTE_MS),
    meetingPoint,
    route,
    roles,
    staff,
    timeline,
    materials,
    budget,
    risks,
    rainPlan,
    prep,
    signupOpensAt,
    signupDeadlineAt,
    purgeAt: endAt + RETENTION_HOURS * HOUR_MS,
    highlights: buildHighlights(input, formats, route),
    createdAt: now,
  };
}

function formatName(key, themed) {
  if (themed && key === 'workshop') return themed.workshop;
  if (themed && key === 'talk') return themed.talk;
  return FORMATS[key].name;
}

function buildHighlights(input, formats, route) {
  const list = [];
  const themed = themeEntry(input.theme);
  const hasThemedHighlight = Boolean(themed) && formats.includes('workshop') && !/明信片|postcard|扎染|tie.?dye/i.test(input.theme);
  if (hasThemedHighlight) list.push(themed.highlight);
  if (route?.isLocal) list.push(text(`走读 ${route.stops.length} 处江岸老建筑，听讲解员讲它们的来历`, `Walk past ${route.stops.length} Jiang'an heritage sites with a local guide`));
  else if (formats.includes('walk')) list.push(text(`${WALK_MINUTES} 分钟城市漫步，讲解员带队`, `${WALK_MINUTES}-minute guided walk`));
  if (formats.includes('talk')) list.push(text('嘉宾分享 + 现场问答', 'Guest talk with live Q&A'));
  if (formats.includes('workshop') && !hasThemedHighlight) list.push(text('动手做一件自己的作品带回家，材料全包', 'Make your own piece to take home; all materials included'));
  else if (formats.includes('workshop')) list.push(text('材料全包，不用带任何东西', 'All materials included; bring nothing'));
  list.push(text(`小团 ${input.capacity} 人，满额自动候补`, `Small group of ${input.capacity}; a waitlist opens when full`));
  if (list.length < 3) list.push(text('活动前 24 小时和 2 小时自动提醒', 'Automatic reminders 24 h and 2 h before'));
  return list.slice(0, 3);
}
