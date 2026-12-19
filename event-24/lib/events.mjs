import { randomInt } from 'node:crypto';
import { buildPlan } from './plan.mjs';
import { planChecks } from './plan-checks.mjs';
import { buildTemplateCopy, copyChecks, signupLink, LIMITS } from './copy.mjs';
import { deliverDueReminders, reminderCounts, nextDueAt, scheduledTimes, rescheduleAll, SCHEDULER_TICK_MS } from './reminders.mjs';
import { signupState, seatsTaken, waitlist, organiserView, SignupError, MAX_PARTY_SIZE } from './signup.mjs';
import { purgeIfDue, purgePersonalData, personalRecordCount, RED_LINE } from './privacy.mjs';
import { eventStats } from './stats.mjs';
import { computeSummary, MAX_FEEDBACK_CHARS } from './summary.mjs';
import { POSTER_THEMES, DEFAULT_THEME } from './poster.mjs';
import { HOUR_MS, DAY_MS, MINUTE_MS } from './china-time.mjs';

export const SLUG_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export const MAX_OUTBOX_SHOWN = 120;
export const CLOCK_ACTIONS = ['hour', 'day', 't24', 't2', 'start', 'end', 'purge', 'reset'];

export function newSlug(existing) {
  for (;;) {
    const slug = Array.from({ length: 6 }, () => SLUG_ALPHABET[randomInt(SLUG_ALPHABET.length)]).join('');
    if (!existing.has(slug)) return slug;
  }
}

export function eventNow(event, realNow) {
  return realNow + (event.clockOffsetMs ?? 0);
}

export function createEvent(rawInput, { id, slug, now, publicUrl, kind = 'user', posterTheme = DEFAULT_THEME }) {
  const plan = buildPlan(rawInput, { now });
  const event = {
    id, slug, kind, publicUrl, createdAt: now, plan, posterTheme: POSTER_THEMES[posterTheme] ? posterTheme : DEFAULT_THEME,
    clockOffsetMs: 0, isRainPlanOn: false, registrations: [], reminders: [], outbox: [], feedback: [], actuals: {},
    peakWaitlist: 0, purgedAt: null, stats: null, lastTickAt: null,
  };
  event.copy = buildTemplateCopy(event);
  return event;
}

export function replan(event, rawInput, realNow) {
  if (event.purgedAt) throw new SignupError(409, '活动已结束且数据已删除，不能再改', 'This event is over and its data deleted; it can no longer be edited');
  const now = eventNow(event, realNow);
  const plan = buildPlan(rawInput, { now });
  if (plan.input.capacity < seatsTaken(event)) throw new SignupError(409, `已有 ${seatsTaken(event)} 人报名，名额不能少于这个数`, `${seatsTaken(event)} people already booked; capacity cannot go below that`);
  event.plan = plan;
  event.copy = buildTemplateCopy(event);
  rescheduleAll(event, now);
  return event;
}

export function tick(event, realNow) {
  const now = eventNow(event, realNow);
  const sent = deliverDueReminders(event, now);
  const { purged } = purgeIfDue(event, now);
  event.lastTickAt = realNow;
  return { sent, purged, changed: sent.length > 0 || purged > 0 };
}

function clockTarget(event, action, now) {
  const times = scheduledTimes(event.plan);
  const targets = {
    hour: now + HOUR_MS,
    day: now + DAY_MS,
    t24: times.t24 + MINUTE_MS,
    t2: times.t2 + MINUTE_MS,
    start: event.plan.startAt,
    end: times.thanks + MINUTE_MS,
    purge: event.plan.purgeAt + MINUTE_MS,
  };
  return targets[action];
}

export function moveClock(event, action, realNow, { onEventDay = null } = {}) {
  if (!CLOCK_ACTIONS.includes(action)) throw new SignupError(400, '不认识的时间操作', 'Unknown clock action');
  if (action === 'reset') {
    event.clockOffsetMs = 0;
    return { sent: [], purged: 0, now: realNow };
  }
  const now = eventNow(event, realNow);
  const target = clockTarget(event, action, now);
  if (target <= now) throw new SignupError(409, '这个时间点已经过了（模拟时间只能往前走，可以先「回到现在」）', 'That moment has already passed (simulated time only moves forward; use "Back to now" first)');
  event.clockOffsetMs = target - realNow;
  const sent = deliverDueReminders(event, target, { isCatchUp: true });
  if (onEventDay && target >= event.plan.startAt && !event.purgedAt) onEventDay(event);
  const { purged } = purgeIfDue(event, target);
  return { sent, purged, now: target };
}

export function addFeedback(event, raw, realNow) {
  const rating = Number(raw.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new SignupError(400, '请选 1–5 颗星', 'Please pick 1–5 stars', 'rating');
  const comment = String(raw.comment ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, MAX_FEEDBACK_CHARS);
  const now = eventNow(event, realNow);
  if (now < event.plan.startAt) throw new SignupError(409, '活动开始后才能写反馈', 'Feedback opens once the event has started');
  event.feedback.push({ rating, comment, createdAt: now });
  return { count: event.feedback.length };
}

export function setActuals(event, lines) {
  const known = new Set(event.plan.budget.lines.map((line) => line.id));
  const actuals = {};
  for (const [id, value] of Object.entries(lines ?? {})) {
    if (!known.has(id)) continue;
    if (value === null || value === '') continue;
    const amount = Math.round(Number(value));
    if (!Number.isFinite(amount) || amount < 0 || amount > 10_000_000) throw new SignupError(400, '实际花费请填 0 或正整数', 'Actual costs must be 0 or a whole number');
    actuals[id] = amount;
  }
  event.actuals = actuals;
  return actuals;
}

export function deleteNow(event, realNow) {
  return purgePersonalData(event, eventNow(event, realNow), 'manual');
}

export function publicSnapshot(event, realNow) {
  const now = eventNow(event, realNow);
  const plan = event.plan;
  return {
    slug: event.slug,
    theme: plan.input.theme,
    organiser: plan.input.organiser,
    startAt: plan.startAt,
    endAt: plan.endAt,
    meetingPoint: plan.meetingPoint,
    venue: plan.input.venue,
    capacity: plan.input.capacity,
    seatsLeft: Math.max(0, plan.input.capacity - seatsTaken(event)),
    waitlistParties: waitlist(event).length,
    signupDeadlineAt: plan.signupDeadlineAt,
    state: signupState(event, now),
    hasStarted: now >= plan.startAt,
    maxPartySize: MAX_PARTY_SIZE,
    highlights: plan.highlights,
    redLine: RED_LINE,
    purgeAt: plan.purgeAt,
    now,
    isSimulated: Boolean(event.clockOffsetMs),
  };
}

export function organiserSnapshot(event, realNow, { schedulerLastRunAt } = {}) {
  const now = eventNow(event, realNow);
  const counts = reminderCounts(event);
  return {
    id: event.id,
    slug: event.slug,
    kind: event.kind,
    signupUrl: signupLink(event),
    posterTheme: event.posterTheme,
    posterThemes: Object.fromEntries(Object.entries(POSTER_THEMES).map(([key, value]) => [key, { name: value.name, accent: value.accent }])),
    plan: event.plan,
    planChecks: planChecks(event.plan, event.plan.createdAt),
    copy: event.copy,
    copyChecks: copyChecks(event, event.copy),
    copyLimits: LIMITS,
    signupState: signupState(event, now),
    isRainPlanOn: event.isRainPlanOn,
    clock: { now, realNow, offsetMs: event.clockOffsetMs, isSimulated: Boolean(event.clockOffsetMs), tickMs: SCHEDULER_TICK_MS, lastRunAt: schedulerLastRunAt ?? null },
    reminderTimes: scheduledTimes(event.plan),
    reminderCounts: counts,
    nextDueAt: nextDueAt(event),
    registrations: event.registrations.map((item) => organiserView(item, event)).reverse(),
    outbox: event.outbox.slice(-MAX_OUTBOX_SHOWN).reverse(),
    outboxTotal: event.outbox.length,
    stats: eventStats(event),
    seatsTaken: event.purgedAt ? event.stats.confirmedSeats : seatsTaken(event),
    personalRecords: personalRecordCount(event),
    purgedAt: event.purgedAt,
    purgeReason: event.purgeReason ?? null,
    summary: computeSummary(event, now),
    feedbackCount: event.feedback.length,
    actuals: event.actuals,
  };
}
