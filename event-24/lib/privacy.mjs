import { RETENTION_HOURS } from './plan.mjs';
import { eventStats } from './stats.mjs';

export const RED_LINE = {
  zh: `报名信息（称呼、手机号）只用于本次活动的确认、提醒和签到，不导出、不转给任何人、不用于其他活动或营销；活动结束 ${RETENTION_HOURS} 小时后系统自动删除。`,
  en: `Your name and phone number are used only for this event's confirmation, reminders and check-in. They are never exported, shared, or used for other events or marketing, and are deleted automatically ${RETENTION_HOURS} hours after the event.`,
};

export const RED_LINE_SHORT = {
  zh: `报名信息仅用于本次活动，活动结束 ${RETENTION_HOURS} 小时后自动删除`,
  en: `Sign-up details are used for this event only and deleted ${RETENTION_HOURS} h after it ends`,
};

export function personalRecordCount(event) {
  return event.registrations.length + event.outbox.filter((item) => item.to || item.text).length;
}

export function purgePersonalData(event, now, reason) {
  if (event.purgedAt) return { purged: 0 };
  const purged = personalRecordCount(event);
  event.stats = eventStats(event);
  event.registrations = [];
  event.reminders = [];
  event.outbox = event.outbox.map((item) => ({ id: item.id, kind: item.kind, channel: item.channel, dueAt: item.dueAt, sentAt: item.sentAt, lateMs: item.lateMs, isSimulated: item.isSimulated }));
  event.purgedAt = now;
  event.purgeReason = reason;
  return { purged };
}

export function purgeIfDue(event, now) {
  if (event.purgedAt || now < event.plan.purgeAt) return { purged: 0 };
  return purgePersonalData(event, now, 'auto');
}
