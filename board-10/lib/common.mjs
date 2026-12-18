// Shared constants: alert types (#01-#09), levels, cameras on the schematic block map.
export const TYPES = {
  '01': { zh: '大客流', en: 'Crowd density' },
  '02': { zh: '车辆穿行', en: 'Vehicle intrusion' },
  '03': { zh: '倒地', en: 'Person down' },
  '04': { zh: '肢体冲突', en: 'Physical conflict' },
  '05': { zh: '异常聚集', en: 'Abnormal gathering' },
  '06': { zh: '疑似刀具', en: 'Possible blade' },
  '07': { zh: '轨迹溯源', en: 'Cross-camera trace' },
  '08': { zh: '遮面/超大包裹', en: 'Full-face cover / oversize bundle' },
  '09': { zh: '一句话查图', en: 'Text-to-photo search' },
};
export const LEVELS = {
  red: { zh: '红', en: 'Red', rank: 4 },
  orange: { zh: '橙', en: 'Orange', rank: 3 },
  yellow: { zh: '黄', en: 'Yellow', rank: 2 },
  blue: { zh: '蓝', en: 'Blue', rank: 1 },
  info: { zh: '信息', en: 'Info', rank: 0 },
};
export const STATUS = {
  open: { zh: '待复核', en: 'Awaiting review' },
  confirmed: { zh: '已确认', en: 'Confirmed' },
  false_alarm: { zh: '误报', en: 'False alarm' },
  handled: { zh: '已处置', en: 'Handled' },
};
// Review actions a human can take. action -> resulting status.
export const ACTIONS = { confirm: 'confirmed', false_alarm: 'false_alarm', handled: 'handled', note: null };

// Schematic map of the 巴公房子 / 黎黄陂路 block (not to scale). x,y are 0-1 of the map box.
export const CAMERAS = [
  { id: 'C01', zh: '黎黄陂路·中山大道口', en: 'Li Huangpi Rd / Zhongshan Ave', x: 0.50, y: 0.08 },
  { id: 'C02', zh: '黎黄陂路·胜利街口', en: 'Li Huangpi Rd / Shengli St', x: 0.50, y: 0.27 },
  { id: 'C03', zh: '巴公房子正门', en: 'Bagong House main gate', x: 0.62, y: 0.44 },
  { id: 'C04', zh: '黎黄陂路·鄱阳街口', en: 'Li Huangpi Rd / Poyang St', x: 0.50, y: 0.52 },
  { id: 'C05', zh: '鄱阳街东段', en: 'Poyang St east', x: 0.80, y: 0.52 },
  { id: 'C06', zh: '黎黄陂路·洞庭街口', en: 'Li Huangpi Rd / Dongting St', x: 0.50, y: 0.72 },
  { id: 'C07', zh: '黎黄陂路·沿江大道口', en: 'Li Huangpi Rd / Riverside Ave', x: 0.50, y: 0.90 },
  { id: 'C08', zh: '洞庭街西段', en: 'Dongting St west', x: 0.20, y: 0.72 },
  { id: 'C09', zh: '胜利街西段', en: 'Shengli St west', x: 0.20, y: 0.27 },
  { id: 'C10', zh: '巴公房子后巷', en: 'Bagong House back lane', x: 0.72, y: 0.34 },
];

// Times are shown in Beijing time. Duty day = 08:30 to next day 08:30 (24-hour duty, handover at 08:30 — assumption, configurable).
export const TZ_OFFSET_MS = 8 * 3600 * 1000;
export const DUTY_START_MIN = 8 * 60 + 30;
export function bj(d) { // Date -> {y,m,d,hh,mm,ss} in Beijing
  const t = new Date(new Date(d).getTime() + TZ_OFFSET_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), hh: t.getUTCHours(), mm: t.getUTCMinutes(), ss: t.getUTCSeconds() };
}
const p2 = (n) => String(n).padStart(2, '0');
export function fmtBj(d, withDate = true) {
  const b = bj(d);
  return (withDate ? `${b.y}-${p2(b.m)}-${p2(b.d)} ` : '') + `${p2(b.hh)}:${p2(b.mm)}:${p2(b.ss)}`;
}
// Duty day label (YYYY-MM-DD) that a timestamp belongs to.
export function dutyDayOf(d) {
  const t = new Date(new Date(d).getTime() + TZ_OFFSET_MS - DUTY_START_MIN * 60000);
  return `${t.getUTCFullYear()}-${p2(t.getUTCMonth() + 1)}-${p2(t.getUTCDate())}`;
}
export function dutyWindow(day) { // 'YYYY-MM-DD' -> [startMs, endMs)
  const [y, m, d] = day.split('-').map(Number);
  const start = Date.UTC(y, m - 1, d) - TZ_OFFSET_MS + DUTY_START_MIN * 60000;
  return [start, start + 24 * 3600 * 1000];
}
