import { PREP_ITEMS, portionsFor } from './recipes.js';
import { addDays, weekdayIndex, WEEKDAY_ZH, WEEKDAY_EN } from './dates.js';
import { weatherById, simulatedWeather } from './weather.js';

export const ASSUMED_WEATHER_FACTOR = { sunny: 1.0, cloudy: 1.0, overcast: 0.97, 'light-rain': 0.9, 'heavy-rain': 0.75 };
export const MIN_WEATHER_DAYS = 3;
export const WEATHER_FACTOR_RANGE = [0.6, 1.15];
export const TREND_RANGE = [0.9, 1.1];
export const MIN_TREND_DAYS = 5;
export const COLD_DAY_C = 3;
export const HOT_DAY_C = 30;
export const TEMPERATURE_FACTOR = { coldHot: 1.15, coldCold: 0.7, hotCold: 1.4, hotHot: 0.85 };
export const DEFAULT_BUFFER_PCT = 10;
export const DEFAULT_WEEKS = 4;

const clamp = (value, [low, high]) => Math.min(high, Math.max(low, value));
const round2 = (value) => Math.round(value * 100) / 100;
const round1 = (value) => Math.round(value * 10) / 10;

function dailyPortions(book, beforeDay) {
  const byDay = new Map();
  for (const entry of book.entries) {
    if (entry.kind !== 'sale' || entry.day >= beforeDay) continue;
    byDay.set(entry.day, [...(byDay.get(entry.day) ?? []), entry]);
  }
  return new Map([...byDay].map(([day, entries]) => [day, portionsFor(entries)]));
}

function trendFactor(history, targetDay) {
  const window = (from, to) => [...history].filter(([day]) => day >= addDays(targetDay, from) && day <= addDays(targetDay, to)).map(([, p]) => p.noodle ?? 0);
  const recent = window(-7, -1);
  const earlier = window(-14, -8);
  const average = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  if (recent.length < MIN_TREND_DAYS || earlier.length < MIN_TREND_DAYS) return { value: 1, recentAvg: null, earlierAvg: null, enoughData: false };
  const recentAvg = average(recent);
  const earlierAvg = average(earlier);
  return { value: round2(clamp(recentAvg / earlierAvg, TREND_RANGE)), recentAvg: round1(recentAvg), earlierAvg: round1(earlierAvg), enoughData: true };
}

function weatherFactor(book, history, weatherId) {
  const weekdayAverage = new Map();
  for (const [day, portions] of history) {
    const w = weekdayIndex(day);
    const list = weekdayAverage.get(w) ?? [];
    list.push(portions.noodle ?? 0);
    weekdayAverage.set(w, list);
  }
  const ratios = [];
  for (const [day, portions] of history) {
    if (book.days[day]?.weather !== weatherId) continue;
    const same = weekdayAverage.get(weekdayIndex(day));
    const mean = same.reduce((a, b) => a + b, 0) / same.length;
    if (mean > 0) ratios.push((portions.noodle ?? 0) / mean);
  }
  if (ratios.length >= MIN_WEATHER_DAYS) {
    const measured = ratios.reduce((a, b) => a + b, 0) / ratios.length;
    return { value: round2(clamp(measured, WEATHER_FACTOR_RANGE)), source: 'measured', days: ratios.length };
  }
  return { value: ASSUMED_WEATHER_FACTOR[weatherId] ?? 1, source: 'assumed', days: ratios.length };
}

function temperatureFactor(item, tempC) {
  if (tempC <= COLD_DAY_C) return item.hot ? TEMPERATURE_FACTOR.coldHot : item.cold ? TEMPERATURE_FACTOR.coldCold : 1;
  if (tempC >= HOT_DAY_C) return item.cold ? TEMPERATURE_FACTOR.hotCold : item.hot ? TEMPERATURE_FACTOR.hotHot : 1;
  return 1;
}

function reasonFor({ item, weekday, weather, tempC, base, baseDays, factors, suggestion, rawAmount }) {
  const wzh = WEEKDAY_ZH[weekday];
  const wen = WEEKDAY_EN[weekday];
  const tempZh = factors.temp !== 1 ? ` × 气温 ${factors.temp}` : '';
  const tempEn = factors.temp !== 1 ? ` x temperature ${factors.temp}` : '';
  const rawZh = rawAmount ? `（约 ${rawAmount} ${item.rawUnit.zh}）` : '';
  const rawEn = rawAmount ? ` (about ${rawAmount} ${item.rawUnit.en})` : '';
  return {
    zh: `${wzh} + ${weather.zh}：近 ${baseDays.length} 个${wzh}平均 ${base} ${item.unit.zh} × 天气 ${factors.weather} × 趋势 ${factors.trend}${tempZh} × 余量 ${factors.buffer} → 建议备${item.name.zh} ${suggestion} ${item.unit.zh}${rawZh}`,
    en: `${wen} + ${weather.en.toLowerCase()}: the last ${baseDays.length} ${wen}s averaged ${base} ${item.unit.en} x weather ${factors.weather} x trend ${factors.trend}${tempEn} x buffer ${factors.buffer} -> prepare ${suggestion} ${item.unit.en}${rawEn} of ${item.name.en.toLowerCase()}`,
  };
}

export function prepSuggestions(book, { targetDay, weatherId, tempC, bufferPct = DEFAULT_BUFFER_PCT, weeks = DEFAULT_WEEKS }) {
  const forecast = simulatedWeather(targetDay);
  const weather = weatherById(weatherId ?? forecast.weather) ?? weatherById(forecast.weather);
  const temperature = Number.isFinite(tempC) ? tempC : forecast.tempC;
  const isForecast = weather.id === forecast.weather && temperature === forecast.tempC;
  const history = dailyPortions(book, targetDay);
  const weekday = weekdayIndex(targetDay);
  const sameWeekdays = [...history.keys()].filter((day) => weekdayIndex(day) === weekday).sort().slice(-weeks);
  const trend = trendFactor(history, targetDay);
  const weatherInfo = weatherFactor(book, history, weather.id);
  const buffer = round2(1 + bufferPct / 100);
  const items = sameWeekdays.length === 0 ? [] : PREP_ITEMS.map((item) => {
    const baseDays = sameWeekdays.map((day) => ({ day, value: round1(history.get(day)[item.id] ?? 0) }));
    const base = round1(baseDays.reduce((sum, d) => sum + d.value, 0) / baseDays.length);
    const factors = { weather: weatherInfo.value, trend: trend.value, temp: temperatureFactor(item, temperature), buffer };
    const suggestion = Math.ceil(round2(base * factors.weather * factors.trend * factors.temp * factors.buffer));
    const rawAmount = item.rawPerUnit ? round1(suggestion * item.rawPerUnit) : null;
    return { id: item.id, name: item.name, unit: item.unit, main: Boolean(item.main), base, baseDays, factors, suggestion, rawAmount, rawUnit: item.rawUnit ?? null, reason: reasonFor({ item, weekday, weather, tempC: temperature, base, baseDays, factors, suggestion, rawAmount }) };
  });
  return {
    targetDay,
    weekday,
    weather: { id: weather.id, zh: weather.zh, en: weather.en, tempC: temperature, simulated: true, isForecast, forecast },
    weatherFactor: weatherInfo,
    trend,
    bufferPct,
    weeks,
    historyDays: history.size,
    items,
  };
}
