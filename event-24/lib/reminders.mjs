import { REMINDER_OFFSETS, THANKS_DELAY_MS } from './plan.mjs';
import { renderMessage } from './messages.mjs';
import { maskPhone, maskName } from './masking.mjs';

export const SCHEDULER_TICK_MS = 15_000;
export const CHANNEL = 'sms-simulated';

export function scheduledTimes(plan) {
  return { t24: plan.startAt + REMINDER_OFFSETS.t24, t2: plan.startAt + REMINDER_OFFSETS.t2, thanks: plan.endAt + THANKS_DELAY_MS };
}

function nextReminderId(event) {
  event.reminderSeq = (event.reminderSeq ?? 0) + 1;
  return `m${event.reminderSeq}`;
}

function deliver(event, reminder, registration, sentAt, { extra = {}, isSimulated = false } = {}) {
  const text = renderMessage(reminder.kind, event, registration, extra);
  reminder.status = 'sent';
  reminder.sentAt = sentAt;
  event.outbox.push({
    id: reminder.id,
    kind: reminder.kind,
    channel: CHANNEL,
    registrationId: registration.id,
    to: `${maskName(registration.name)} ${maskPhone(registration.phone)}`,
    text,
    dueAt: reminder.dueAt,
    sentAt,
    lateMs: Math.max(0, sentAt - reminder.dueAt),
    isSimulated,
  });
  return event.outbox[event.outbox.length - 1];
}

export function sendNow(event, registration, kind, now, extra = {}) {
  const reminder = { id: nextReminderId(event), registrationId: registration.id, kind, dueAt: now, status: 'scheduled' };
  event.reminders.push(reminder);
  return deliver(event, reminder, registration, now, { extra, isSimulated: Boolean(event.clockOffsetMs) });
}

export function scheduleReminders(event, registration, now) {
  const times = scheduledTimes(event.plan);
  for (const kind of ['t24', 't2', 'thanks']) {
    const isLate = kind !== 'thanks' && times[kind] <= now;
    event.reminders.push({ id: nextReminderId(event), registrationId: registration.id, kind, dueAt: times[kind], status: isLate ? 'skipped' : 'scheduled', reason: isLate ? 'late-signup' : undefined });
  }
}

export function cancelPendingReminders(event, registrationId) {
  for (const reminder of event.reminders) {
    if (reminder.registrationId === registrationId && reminder.status === 'scheduled') reminder.status = 'cancelled';
  }
}

export function rescheduleAll(event, now) {
  const times = scheduledTimes(event.plan);
  for (const reminder of event.reminders) {
    if (reminder.status === 'scheduled' && times[reminder.kind]) reminder.dueAt = times[reminder.kind];
    if (reminder.status === 'scheduled' && reminder.kind !== 'thanks' && reminder.dueAt <= now) {
      reminder.status = 'skipped';
      reminder.reason = 'moved-into-past';
    }
  }
}

export function deliverDueReminders(event, now, { isCatchUp = false } = {}) {
  const due = event.reminders.filter((reminder) => reminder.status === 'scheduled' && reminder.dueAt <= now).sort((a, b) => a.dueAt - b.dueAt);
  const sent = [];
  for (const reminder of due) {
    const registration = event.registrations.find((item) => item.id === reminder.registrationId);
    if (!registration || registration.status !== 'confirmed') {
      reminder.status = 'cancelled';
      continue;
    }
    sent.push(deliver(event, reminder, registration, isCatchUp ? reminder.dueAt : now, { isSimulated: isCatchUp || Boolean(event.clockOffsetMs) }));
  }
  return sent;
}

export function reminderCounts(event) {
  const counts = {};
  for (const reminder of event.reminders) {
    counts[reminder.kind] ??= { scheduled: 0, sent: 0, skipped: 0, cancelled: 0 };
    counts[reminder.kind][reminder.status] += 1;
  }
  return counts;
}

export function nextDueAt(event) {
  const pending = event.reminders.filter((reminder) => reminder.status === 'scheduled').map((reminder) => reminder.dueAt);
  return pending.length ? Math.min(...pending) : null;
}
