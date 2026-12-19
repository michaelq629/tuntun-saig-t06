export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;
const CHINA_OFFSET_MS = 8 * HOUR_MS;
const WEEKDAYS_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function chinaTimeToEpoch(dateText, timeText) {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateText ?? ''));
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(String(timeText ?? ''));
  if (!dateMatch || !timeMatch) return null;
  const [year, month, day] = dateMatch.slice(1).map(Number);
  const [hour, minute] = timeMatch.slice(1).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  const epoch = Date.UTC(year, month - 1, day, hour, minute) - CHINA_OFFSET_MS;
  const check = chinaParts(epoch);
  return check.day === day && check.month === month ? epoch : null;
}

export function chinaParts(epoch) {
  const shifted = new Date(epoch + CHINA_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay(),
  };
}

const pad = (value) => String(value).padStart(2, '0');

export function clockText(epoch) {
  const parts = chinaParts(epoch);
  return `${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function dateInputText(epoch) {
  const parts = chinaParts(epoch);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

export function dateText(epoch) {
  const parts = chinaParts(epoch);
  return {
    zh: `${parts.year}年${parts.month}月${parts.day}日 ${WEEKDAYS_ZH[parts.weekday]}`,
    en: `${WEEKDAYS_EN[parts.weekday]} ${parts.day} ${MONTHS_EN[parts.month - 1]} ${parts.year}`,
  };
}

export function shortDateText(epoch) {
  const parts = chinaParts(epoch);
  return {
    zh: `${parts.month}月${parts.day}日${WEEKDAYS_ZH[parts.weekday]}`,
    en: `${WEEKDAYS_EN[parts.weekday]} ${parts.day} ${MONTHS_EN[parts.month - 1]}`,
  };
}

export function dateTimeText(epoch) {
  const date = dateText(epoch);
  const clock = clockText(epoch);
  return { zh: `${date.zh} ${clock}`, en: `${date.en}, ${clock}` };
}

export function startOfChinaDay(epoch) {
  const parts = chinaParts(epoch);
  return Date.UTC(parts.year, parts.month - 1, parts.day) - CHINA_OFFSET_MS;
}

export function atChinaClock(dayEpoch, hour, minute = 0) {
  return startOfChinaDay(dayEpoch) + hour * HOUR_MS + minute * MINUTE_MS;
}
