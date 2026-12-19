const CST_OFFSET_MS = 8 * 3600_000;
const DAY_MS = 86_400_000;

export const WEEKDAY_ZH = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
export const WEEKDAY_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const isDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export function todayCst(now = Date.now()) {
  return new Date(now + CST_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(day, n) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

export function weekdayIndex(day) {
  return (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
}

export const weekStart = (day) => addDays(day, -weekdayIndex(day));

export function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

export function dayRange(from, count) {
  return Array.from({ length: count }, (_, i) => addDays(from, i));
}
