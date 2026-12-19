import { WALK_GROUP_RATIO, MAKERS_PER_FACILITATOR } from './plan-library.mjs';
import { RAIN_DECISION_HOURS_BEFORE, EARLIEST_START_HOUR, LATEST_END_MINUTES } from './plan.mjs';
import { chinaParts, clockText } from './china-time.mjs';
import { HOUR_MS, DAY_MS } from './china-time.mjs';

export const MIN_SIGNUP_WINDOW_DAYS = 3;

const text = (zh, en) => ({ zh, en });

function check(id, status, label, detail) {
  return { id, status, label, detail };
}

function timelineCheck(plan) {
  const gaps = plan.timeline.slice(1).filter((block, index) => block.startAt !== plan.timeline[index].endAt).length;
  const isOrdered = plan.timeline.every((block) => block.endAt > block.startAt);
  return check('timeline', gaps === 0 && isOrdered ? 'ok' : 'fail',
    text('流程首尾相接，不重叠不留空', 'Run of show has no overlaps or gaps'),
    text(`${plan.timeline.length} 个环节，${gaps} 处重叠或空档；参与者全程 ${plan.guestMinutes} 分钟`, `${plan.timeline.length} blocks, ${gaps} overlaps or gaps; guests spend ${plan.guestMinutes} minutes`));
}

function ownerCheck(plan) {
  const roleIds = new Set(plan.roles.map((role) => role.id));
  const missing = plan.timeline.filter((block) => !roleIds.has(block.owner)).length + plan.prep.filter((task) => task.owner !== 'system' && !roleIds.has(task.owner)).length;
  const total = plan.timeline.length + plan.prep.length;
  return check('owners', missing === 0 ? 'ok' : 'fail',
    text('每个环节和任务都有负责人', 'Every block and task has an owner'),
    text(`${total - missing} / ${total} 项有负责人（系统任务由报名系统自动执行）`, `${total - missing} / ${total} have an owner (system tasks run automatically)`));
}

function staffCheck(plan) {
  const count = (id) => plan.roles.find((role) => role.id === id)?.count ?? 0;
  const rules = [];
  if (plan.formats.includes('walk')) rules.push({ have: count('guide') + count('safety'), need: Math.ceil(plan.input.capacity / WALK_GROUP_RATIO), zh: `带队（讲解+安全）每 ${WALK_GROUP_RATIO} 人 1 位`, en: `walk leaders 1 per ${WALK_GROUP_RATIO}` });
  if (plan.formats.includes('workshop')) rules.push({ have: count('facilitator'), need: Math.ceil(plan.input.capacity / MAKERS_PER_FACILITATOR), zh: `工作坊带领每 ${MAKERS_PER_FACILITATOR} 人 1 位`, en: `workshop leads 1 per ${MAKERS_PER_FACILITATOR}` });
  const isOk = rules.every((rule) => rule.have >= rule.need);
  return check('staff', isOk ? 'ok' : 'fail',
    text('人手够', 'Enough staff'),
    text(`共 ${plan.staff} 位工作人员；${rules.map((rule) => `${rule.zh}：需要 ${rule.need}，安排 ${rule.have}`).join('；') || '无比例要求'}`, `${plan.staff} staff in total; ${rules.map((rule) => `${rule.en}: need ${rule.need}, have ${rule.have}`).join('; ') || 'no ratio rule'}`));
}

function materialsCheck(plan) {
  const perGuest = plan.materials.filter((item) => item.isPerGuest);
  const short = perGuest.filter((item) => item.quantity < plan.input.capacity).length;
  return check('materials', short === 0 ? 'ok' : 'fail',
    text('物料按人数算够', 'Materials cover every guest'),
    text(`${plan.materials.length} 项物料都有数量和算法；按人头的 ${perGuest.length} 项都 ≥ ${plan.input.capacity} 人`, `${plan.materials.length} items, each with a quantity rule; all ${perGuest.length} per-guest items ≥ ${plan.input.capacity}`));
}

function budgetCheck(plan) {
  const sum = plan.budget.lines.reduce((total, line) => total + line.amount, 0);
  const isSumExact = sum === plan.budget.total;
  const fits = plan.budget.total <= plan.budget.budget;
  const status = !isSumExact ? 'fail' : fits ? 'ok' : 'fail';
  const detail = fits
    ? text(`各项相加 ¥${sum} = 合计 ¥${plan.budget.total}，在预算 ¥${plan.budget.budget} 内，余 ¥${plan.budget.headroom}`, `Lines add up to ¥${sum} = total ¥${plan.budget.total}, within the ¥${plan.budget.budget} budget (¥${plan.budget.headroom} left)`)
    : text(`合计 ¥${plan.budget.total}，超出预算 ¥${-plan.budget.headroom}。可以减人数、去掉一个环节，或把预算提到 ¥${plan.budget.total}`, `Total ¥${plan.budget.total} is ¥${-plan.budget.headroom} over budget. Cut capacity, drop a segment, or raise the budget to ¥${plan.budget.total}`);
  return check('budget', status, text('预算算得对、花得起', 'Budget adds up and fits'), detail);
}

function prepCheck(plan, now) {
  const beforeEvent = plan.prep.filter((task) => task.dueAt < plan.startAt).length;
  const humanTasks = plan.prep.filter((task) => task.owner !== 'system' && task.dueAt < plan.startAt);
  const overdue = humanTasks.filter((task) => task.dueAt < now).length;
  const status = overdue === 0 ? 'ok' : 'warn';
  return check('prep', status,
    text('倒排期排得开', 'Prep schedule fits'),
    overdue === 0
      ? text(`活动前 ${beforeEvent} 项任务，最早一项在活动前 ${Math.round((plan.startAt - plan.prep[0].dueAt) / DAY_MS)} 天，没有已过期的`, `${beforeEvent} tasks before the event, the first ${Math.round((plan.startAt - plan.prep[0].dueAt) / DAY_MS)} days ahead, none overdue`)
      : text(`离活动太近：${overdue} 项准备任务的日期已经过了，需要今天一起完成`, `Too close to the date: ${overdue} prep tasks are already past due and must be done today`));
}

function rainCheck(plan) {
  if (!plan.rainPlan) return check('rain', 'ok', text('室外环节有雨天预案', 'Outdoor parts have a rain plan'), text('全部在室内，不需要雨天预案', 'Everything is indoors; no rain plan needed'));
  return check('rain', 'ok', text('室外环节有雨天预案', 'Outdoor parts have a rain plan'),
    text(`提前 ${RAIN_DECISION_HOURS_BEFORE} 小时按「${plan.rainPlan.trigger.zh}」决定，结果写进 24 小时提醒`, `Decided ${RAIN_DECISION_HOURS_BEFORE} h ahead on "${plan.rainPlan.trigger.en}", announced in the 24-hour reminder`));
}

function signupCheck(plan) {
  const windowDays = (plan.signupDeadlineAt - plan.signupOpensAt) / DAY_MS;
  const hoursBefore = Math.round((plan.startAt - plan.signupDeadlineAt) / HOUR_MS);
  const status = windowDays >= MIN_SIGNUP_WINDOW_DAYS ? 'ok' : windowDays > 0 ? 'warn' : 'fail';
  return check('signup', status,
    text(`报名窗口 ≥ ${MIN_SIGNUP_WINDOW_DAYS} 天`, `Sign-up window ≥ ${MIN_SIGNUP_WINDOW_DAYS} days`),
    text(`报名开放 ${windowDays.toFixed(1)} 天，截止在活动前 ${hoursBefore} 小时（留时间打印签到表）`, `Open for ${windowDays.toFixed(1)} days, closing ${hoursBefore} h before the start (time to print the check-in sheet)`));
}

function hoursCheck(plan) {
  const start = chinaParts(plan.startAt);
  const end = chinaParts(plan.endAt);
  const endMinutes = end.day === start.day ? end.hour * 60 + end.minute : 24 * 60 + end.hour * 60 + end.minute;
  const latestStart = plan.startAt - (endMinutes - LATEST_END_MINUTES) * 60_000;
  const isOk = start.hour >= EARLIEST_START_HOUR && endMinutes <= LATEST_END_MINUTES;
  const latest = `${Math.floor(LATEST_END_MINUTES / 60)}:${String(LATEST_END_MINUTES % 60).padStart(2, '0')}`;
  return check('hours', isOk ? 'ok' : 'warn',
    text(`时间合适：${EARLIEST_START_HOUR}:00 后开始、${latest} 前结束`, `Sensible hours: start after ${EARLIEST_START_HOUR}:00, end by ${latest}`),
    isOk
      ? text(`${clockText(plan.startAt)} 开始，${clockText(plan.endAt)} 结束，大家能赶上回家的公交地铁`, `Starts ${clockText(plan.startAt)}, ends ${clockText(plan.endAt)}: guests can still catch buses and the metro home`)
      : text(`${clockText(plan.startAt)}–${clockText(plan.endAt)} 太早或太晚；建议开始时间不晚于 ${clockText(latestStart)}`, `${clockText(plan.startAt)}–${clockText(plan.endAt)} is too early or too late; start by ${clockText(latestStart)}`));
}

export function planChecks(plan, now = Date.now()) {
  const checks = [timelineCheck(plan), hoursCheck(plan), ownerCheck(plan), staffCheck(plan), materialsCheck(plan), budgetCheck(plan), prepCheck(plan, now), rainCheck(plan), signupCheck(plan)];
  return { checks, passed: checks.filter((item) => item.status === 'ok').length, warnings: checks.filter((item) => item.status === 'warn').length, total: checks.length };
}
