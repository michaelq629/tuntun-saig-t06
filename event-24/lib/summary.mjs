import { eventStats } from './stats.mjs';
import { DocWriter } from './pdf-doc.mjs';
import { dateTimeText, clockText } from './china-time.mjs';
import { POSTER_THEMES, DEFAULT_THEME } from './poster.mjs';

export const GOOD_ATTENDANCE = 0.85;
export const GOOD_RATING = 4.5;
export const MAX_FEEDBACK_CHARS = 200;

const text = (zh, en) => ({ zh, en });
const percent = (value) => Math.round(value * 100);

export function isSummaryReady(event, now) {
  return now >= event.plan.endAt;
}

function feedbackSummary(feedback) {
  const count = feedback.length;
  const average = count ? feedback.reduce((sum, item) => sum + item.rating, 0) / count : null;
  const distribution = [1, 2, 3, 4, 5].map((rating) => feedback.filter((item) => item.rating === rating).length);
  const withComments = feedback.filter((item) => item.comment);
  const praise = [...withComments].filter((item) => item.rating >= 4).sort((a, b) => b.rating - a.rating || b.comment.length - a.comment.length).slice(0, 2).map((item) => item.comment);
  const critique = [...withComments].filter((item) => item.rating <= 3).sort((a, b) => a.rating - b.rating)[0]?.comment ?? null;
  return { count, average: average === null ? null : Math.round(average * 10) / 10, distribution, praise, critique };
}

function budgetSummary(event) {
  const lines = event.plan.budget.lines.map((line) => {
    const entered = event.actuals?.[line.id];
    const isEntered = Number.isFinite(entered);
    return { id: line.id, name: line.name, planned: line.amount, actual: isEntered ? entered : line.amount, isEntered };
  });
  const planned = lines.reduce((sum, line) => sum + line.planned, 0);
  const actual = lines.reduce((sum, line) => sum + line.actual, 0);
  return { lines, planned, actual, difference: actual - planned, entered: lines.filter((line) => line.isEntered).length, organiserBudget: event.plan.input.budget };
}

function insights(stats, feedback, budget) {
  const good = [];
  const improve = [];
  const attendance = stats.confirmedSeats ? stats.checkedInSeats / stats.confirmedSeats : 0;
  if (stats.checkedInSeats === 0) improve.push(text('还没有签到数据：活动当天用确认码签到后，这里会算出到场率', 'No check-ins recorded yet: check guests in with their codes on the day to get the turnout'));
  else if (attendance >= GOOD_ATTENDANCE) good.push(text(`到场率 ${percent(attendance)}%：两次自动提醒有效`, `Turnout ${percent(attendance)}%: the two automatic reminders worked`));
  else improve.push(text(`到场率 ${percent(attendance)}%：下次在 2 小时提醒里加集合点地图，并提前一天再开放候补`, `Turnout ${percent(attendance)}%: add a map to the 2-hour reminder and release seats to the waitlist a day earlier`));
  if (stats.peakWaitlist > 0) improve.push(text(`需求超过名额：候补最多 ${stats.peakWaitlist} 组，可以加开一场`, `Demand beat capacity: up to ${stats.peakWaitlist} parties waited; consider a second session`));
  if (stats.promotedParties > 0) good.push(text(`${stats.promotedParties} 组候补自动递补成功，空位没有浪费`, `${stats.promotedParties} waitlisted parties were moved up automatically; no seat went empty`));
  if (budget.entered === 0) improve.push(text(`还没填实际花费，小结暂按策划预算 ¥${budget.planned} 计`, `No actual costs entered yet; the planned ¥${budget.planned} is used`));
  else if (budget.difference < 0) good.push(text(`实际花费 ¥${budget.actual}，比策划预算省 ¥${-budget.difference}`, `Spent ¥${budget.actual}, ¥${-budget.difference} under plan`));
  else if (budget.difference === 0) good.push(text(`实际花费 ¥${budget.actual}，和策划预算一致`, `Spent ¥${budget.actual}, exactly as planned`));
  else {
    const worst = [...budget.lines].sort((a, b) => (b.actual - b.planned) - (a.actual - a.planned))[0];
    improve.push(text(`超支 ¥${budget.difference}，主要在「${worst.name.zh}」`, `¥${budget.difference} over budget, mostly on "${worst.name.en}"`));
  }
  if (budget.organiserBudget > 0 && budget.actual > budget.organiserBudget) improve.push(text(`花费 ¥${budget.actual} 超出主办方给的预算 ¥${budget.organiserBudget} 共 ¥${budget.actual - budget.organiserBudget}`, `Spending of ¥${budget.actual} is ¥${budget.actual - budget.organiserBudget} over the organiser's budget of ¥${budget.organiserBudget}`));
  if (feedback.average !== null && feedback.average >= GOOD_RATING) good.push(text(`满意度 ${feedback.average}/5（${feedback.count} 份反馈）`, `Rated ${feedback.average}/5 (${feedback.count} responses)`));
  else if (feedback.average !== null) improve.push(text(`满意度 ${feedback.average}/5，看看下面的意见`, `Rated ${feedback.average}/5; see the comments below`));
  if (feedback.critique) improve.push(text(`参与者建议：「${feedback.critique}」`, `A guest suggested: "${feedback.critique}"`));
  return { good, improve };
}

export function computeSummary(event, now) {
  const stats = eventStats(event);
  const feedback = feedbackSummary(event.feedback ?? []);
  const budget = budgetSummary(event);
  return {
    isReady: isSummaryReady(event, now),
    stats,
    attendancePercent: stats.confirmedSeats && stats.checkedInSeats ? percent(stats.checkedInSeats / stats.confirmedSeats) : null,
    onTimePercent: stats.sent ? percent(stats.onTime / stats.sent) : 100,
    feedback,
    budget,
    insights: insights(stats, feedback, budget),
    purgeAt: event.plan.purgeAt,
    purgedAt: event.purgedAt ?? null,
  };
}

const LABELS = {
  zh: { title: '活动小结', signups: '报名人数', turnout: '到场率', waitlist: '候补最多', reminders: '自动提醒', rating: '满意度', curve: '每天报名人数', budget: '预算 vs 实际', item: '项目', planned: '预算', actual: '实际', diff: '差额', total: '合计', good: '做得好', improve: '下次改进', voices: '参与者说', photos: '活动照片', photo: ['照片位 1：签到与开场', '照片位 2：活动过程', '照片位 3：作品与合影'], privacy: '报名数据', deleted: '已于 {at} 删除全部报名个人信息（自动删除，未导出）', willDelete: '将于 {at} 自动删除全部报名个人信息（不导出）', estimated: '（未填实际，按预算）', groups: '组', seats: '人', none: '暂无', onTime: '准时', noCheckIn: '未签到' },
  en: { title: 'Event wrap-up', signups: 'Signed up', turnout: 'Turnout', waitlist: 'Peak waitlist', reminders: 'Reminders', rating: 'Rating', curve: 'Sign-ups per day', budget: 'Budget vs actual', item: 'Item', planned: 'Planned', actual: 'Actual', diff: 'Diff', total: 'Total', good: 'What worked', improve: 'Do better next time', voices: 'What guests said', photos: 'Photos', photo: ['Photo 1: check-in and welcome', 'Photo 2: the activity', 'Photo 3: work and group photo'], privacy: 'Sign-up data', deleted: 'All personal sign-up data was deleted on {at} (automatic, never exported)', willDelete: 'All personal sign-up data will be deleted automatically on {at} (never exported)', estimated: ' (no actual entered; planned used)', groups: 'parties', seats: 'people', none: 'None yet', onTime: 'on time', noCheckIn: 'No check-in' },
};

export async function buildSummaryPdf(event, summary, lang = 'zh') {
  const label = LABELS[lang];
  const plan = event.plan;
  const accent = (POSTER_THEMES[event.posterTheme] ?? POSTER_THEMES[DEFAULT_THEME]).accent;
  const writer = await DocWriter.create({ title: `${plan.input.theme} · ${label.title}`, author: plan.input.organiser, createdAt: plan.endAt, accent });
  writer.title(`${label.title} · ${plan.input.theme}`, `${dateTimeText(plan.startAt)[lang]}–${clockText(plan.endAt)} · ${plan.meetingPoint[lang]} · ${plan.input.organiser}`, { size: 16 });
  const stats = summary.stats;
  writer.tiles([
    { value: `${stats.confirmedSeats}/${plan.input.capacity}`, label: `${label.signups} (${stats.confirmedParties} ${label.groups})` },
    { value: summary.attendancePercent === null ? label.noCheckIn : `${summary.attendancePercent}%`, label: `${label.turnout} (${stats.checkedInSeats} ${label.seats})` },
    { value: String(stats.peakWaitlist), label: label.waitlist },
    { value: String(stats.sent), label: `${label.reminders} (${label.onTime} ${summary.onTimePercent}%)` },
    { value: summary.feedback.average === null ? '–' : `${summary.feedback.average}/5`, label: `${label.rating} (n=${summary.feedback.count})` },
  ]);
  if (stats.signupsByDay.length) writer.bars(stats.signupsByDay.map((point) => ({ value: point.seats, label: point.day.slice(5) })), { label: label.curve, height: 16 });
  writer.heading(label.budget, { size: 11 });
  writer.table(
    [{ label: label.item, width: 86 }, { label: label.planned, width: 32, align: 'right' }, { label: label.actual, width: 32, align: 'right' }, { label: label.diff, width: 28, align: 'right' }],
    [
      ...summary.budget.lines.map((line) => [`${line.name[lang]}${line.isEntered ? '' : label.estimated}`, `¥${line.planned}`, `¥${line.actual}`, `${line.actual - line.planned >= 0 ? '+' : ''}${line.actual - line.planned}`]),
      Object.assign([label.total, `¥${summary.budget.planned}`, `¥${summary.budget.actual}`, `${summary.budget.difference >= 0 ? '+' : ''}${summary.budget.difference}`], { isTotal: true }),
    ],
    { size: 8 },
  );
  writer.heading(label.good, { size: 11 });
  for (const item of summary.insights.good) writer.textBlock(`• ${item[lang]}`, { size: 9, gapAfter: 0.5 });
  writer.heading(label.improve, { size: 11 });
  for (const item of summary.insights.improve.length ? summary.insights.improve : [{ zh: label.none, en: label.none }]) writer.textBlock(`• ${item[lang]}`, { size: 9, gapAfter: 0.5 });
  if (summary.feedback.praise.length) {
    writer.heading(label.voices, { size: 11 });
    for (const quote of summary.feedback.praise) writer.textBlock(`“${quote}”`, { size: 9, color: '#6E6E73', gapAfter: 0.5 });
  }
  writer.heading(label.photos, { size: 11 });
  writer.placeholders(label.photo, 18);
  const at = dateTimeText(summary.purgedAt ?? summary.purgeAt)[lang];
  writer.textBlock(`${label.privacy}: ${(summary.purgedAt ? label.deleted : label.willDelete).replace('{at}', at)}`, { size: 8, color: '#6E6E73' });
  const bytes = await writer.save();
  return { bytes, pages: writer.doc.getPageCount() };
}
