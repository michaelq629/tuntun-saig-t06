import { getLang } from '/i18n.js';

const ZONE = 'Asia/Shanghai';

function parts(epoch) {
  const formatter = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' });
  const raw = Object.fromEntries(formatter.formatToParts(new Date(epoch)).map((part) => [part.type, part.value]));
  return { ...raw, month: Number(raw.month), day: Number(raw.day) };
}

const WEEKDAY_ZH = { Sun: '周日', Mon: '周一', Tue: '周二', Wed: '周三', Thu: '周四', Fri: '周五', Sat: '周六' };
const MONTH_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function clockSeconds(epoch) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(epoch));
}

export function clock(epoch) {
  const p = parts(epoch);
  return `${p.hour}:${p.minute}`;
}

export function day(epoch) {
  const p = parts(epoch);
  return getLang() === 'en' ? `${p.weekday} ${p.day} ${MONTH_EN[p.month - 1]}` : `${p.month}月${p.day}日${WEEKDAY_ZH[p.weekday]}`;
}

export function fullDay(epoch) {
  const p = parts(epoch);
  return getLang() === 'en' ? `${p.weekday} ${p.day} ${MONTH_EN[p.month - 1]} ${p.year}` : `${p.year}年${p.month}月${p.day}日 ${WEEKDAY_ZH[p.weekday]}`;
}

export function dayTime(epoch) {
  return `${day(epoch)} ${clock(epoch)}`;
}

export function fullDayTime(epoch) {
  return `${fullDay(epoch)} ${clock(epoch)}`;
}

export function inputDate(epoch) {
  const p = parts(epoch);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function money(value) {
  return `¥${Number(value).toLocaleString('en-US')}`;
}

export function duration(ms) {
  const hours = Math.round(Math.abs(ms) / 3_600_000);
  if (hours < 48) return getLang() === 'en' ? `${hours} h` : `${hours} 小时`;
  const days = Math.round(hours / 24);
  return getLang() === 'en' ? `${days} days` : `${days} 天`;
}
