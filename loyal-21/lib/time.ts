const CST = 8 * 3600_000;
export const dayOf = (ms: number) => new Date(ms + CST).toISOString().slice(0, 10);
export const monthOf = (ms: number) => dayOf(ms).slice(0, 7);
export const hourOf = (ms: number) => new Date(ms + CST).getUTCHours();
export const weekdayOf = (ms: number) => new Date(ms + CST).getUTCDay();
export const cst = (y: number, mo: number, d: number, h = 0, mi = 0, s = 0) => Date.UTC(y, mo - 1, d, h, mi, s) - CST;
export const dayStart = (day: string) => { const [y, m, d] = day.split("-").map(Number); return cst(y, m, d); };
export const addDays = (day: string, n: number) => dayOf(dayStart(day) + n * 86_400_000 + 3600_000);
export const yearOf = (ms: number) => Number(dayOf(ms).slice(0, 4));
export const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && dayOf(dayStart(s)) === s;
export const strictlyIncreasing = (read: () => number, floor = -Infinity) => {
  let last = floor;
  return () => (last = Math.max(read(), last + 1));
};
