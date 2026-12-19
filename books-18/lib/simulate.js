import { randomUUID } from 'node:crypto';
import { SALE_ITEMS, saleItemById, ingredientById } from './catalog.js';
import { addDays, weekdayIndex } from './dates.js';
import { simulatedWeather, seededRandom } from './weather.js';
import { portionsFor } from './recipes.js';

export const SIM_DAYS = 30;
const WEEKDAY_DEMAND = [0.9, 0.9, 0.95, 1.0, 1.1, 1.35, 1.25];
const WEATHER_DEMAND = { sunny: 1.0, cloudy: 1.0, overcast: 0.97, 'light-rain': 0.88, 'heavy-rain': 0.72 };
const DAILY_GROWTH = 0.004;
const NOISE = 0.08;
const HOT_DRINKS = new Set(['egg-wine', 'soy-milk', 'seaweed-soup']);
const COLD_DRINKS = new Set(['mung-bean']);

const BASE_DEMAND = {
  'yuzi-zhajiang:s': 42, 'yuzi-zhajiang:l': 30, 'double-yuzi:l': 8, 'beef-yuzi:s': 10, 'beef-yuzi:l': 9,
  'reganmian-yuzi:std': 22, 'plain-zhajiang:s': 6, 'plain-zhajiang:l': 4, 'set-solo:std': 12, 'set-duo:std': 4,
  'add-yuzi:std': 9, 'add-noodle:std': 11, 'lu-egg:std': 38, 'lotus-sandwich:std': 14, 'lu-lotus:std': 9,
  'shaomai:std': 12, 'cucumber:std': 10, 'egg-wine:std': 18, 'seaweed-soup:std': 16, 'mung-bean:std': 6, 'soy-milk:std': 20,
};

const PURCHASE_PLAN = [
  { id: 'noodle', every: 1, unit: '斤', perPortion: { noodle: 0.3 }, price: [280, 320], round: 5 },
  { id: 'roe', every: 2, unit: '斤', perPortion: { roeSauce: 0.06 }, price: [2600, 3000], round: 0.5 },
  { id: 'pork', every: 2, unit: '斤', perPortion: { roeSauce: 0.08 }, price: [1500, 1700], round: 0.5 },
  { id: 'beef', every: 2, unit: '斤', perPortion: { beef: 0.15 }, price: [3800, 4200], round: 0.5 },
  { id: 'egg', every: 3, unit: '箱', perPortion: { egg: 1 / 200, eggWine: 1 / 200, seaweedSoup: 1 / 400 }, price: [11500, 12500], round: 1 },
  { id: 'lotus', every: 2, unit: '斤', perPortion: { lotusSandwich: 0.25, luLotus: 0.2 }, price: [400, 500], round: 1 },
  { id: 'cucumber', every: 1, unit: '斤', perPortion: { cucumber: 0.4 }, price: [300, 400], round: 1 },
  { id: 'rice', every: 7, unit: '斤', perPortion: { shaomai: 0.05 }, price: [380, 420], round: 5 },
  { id: 'soy', every: 3, unit: '斤', perPortion: { soyMilk: 0.1 }, price: [380, 420], round: 1 },
  { id: 'ricewine', every: 3, unit: '桶', perPortion: { eggWine: 1 / 60 }, price: [5500, 6500], round: 1 },
  { id: 'box', every: 7, unit: '箱', perPortion: { noodle: 0.35 / 300 }, price: [8000, 9000], round: 1 },
  { id: 'gas', every: 5, unit: '罐', fixed: 1, price: [12500, 13500], round: 1 },
];

const CN_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

export function chineseNumber(n) {
  if (!Number.isInteger(n) || n < 0 || n > 9999) return String(n);
  if (n < 10) return CN_DIGITS[n];
  if (n < 20) return `十${n % 10 ? CN_DIGITS[n % 10] : ''}`;
  const parts = [];
  const units = [[1000, '千'], [100, '百'], [10, '十']];
  let rest = n;
  let pendingZero = false;
  for (const [value, word] of units) {
    const digit = Math.floor(rest / value);
    rest %= value;
    if (digit) {
      if (pendingZero) parts.push('零');
      parts.push((digit === 2 && value >= 100 ? '两' : CN_DIGITS[digit]) + word);
      pendingZero = false;
    } else if (parts.length) {
      pendingZero = true;
    }
  }
  if (rest) parts.push((pendingZero ? '零' : '') + CN_DIGITS[rest]);
  return parts.join('');
}

function spokenQty(qty, random) {
  if (Number.isInteger(qty)) return random() < 0.5 ? chineseNumber(qty) : String(qty);
  if (qty % 1 === 0.5) return `${chineseNumber(Math.floor(qty))}斤半`;
  return String(qty);
}

const spokenYuan = (fen) => (fen % 100 === 0 ? `${chineseNumber(fen / 100)}块` : `${chineseNumber(Math.floor(fen / 100))}块${CN_DIGITS[Math.round((fen % 100) / 10)]}`);

function demandFactor(day, dayIndex, itemId, weather) {
  const temperature = weather.tempC <= 3 ? (HOT_DRINKS.has(itemId) ? 1.25 : COLD_DRINKS.has(itemId) ? 0.6 : 1) : 1;
  return WEEKDAY_DEMAND[weekdayIndex(day)] * WEATHER_DEMAND[weather.weather] * (1 + DAILY_GROWTH * dayIndex) * temperature;
}

function simulateSales(day, dayIndex, weather, random) {
  const lines = [];
  for (const item of SALE_ITEMS) {
    for (const spec of item.specs) {
      const base = BASE_DEMAND[`${item.id}:${spec.id}`] ?? 0;
      const qty = Math.max(0, Math.round(base * demandFactor(day, dayIndex, item.id, weather) * (1 + (random() * 2 - 1) * NOISE)));
      if (qty) lines.push({ kind: 'sale', itemId: item.id, specId: spec.id, qty, unit: item.unit, unitPrice: spec.price, amount: qty * spec.price });
    }
  }
  return lines;
}

function simulatePurchases(dayIndex, sales, random) {
  const portions = portionsFor(sales);
  const lines = [];
  for (const plan of PURCHASE_PLAN) {
    if (dayIndex % plan.every !== 0) continue;
    const need = plan.fixed ?? Object.entries(plan.perPortion).reduce((sum, [prep, per]) => sum + (portions[prep] ?? 0) * per * plan.every, 0);
    const qty = Math.max(plan.round, Math.ceil(need / plan.round) * plan.round);
    const unitPrice = Math.round((plan.price[0] + random() * (plan.price[1] - plan.price[0])) / 10) * 10;
    const amount = Math.round((qty * unitPrice) / 50) * 50;
    lines.push({ kind: 'purchase', itemId: plan.id, specId: null, qty, unit: plan.unit, unitPrice: Math.round(amount / qty), amount });
  }
  return lines;
}

function saleSentence(lines, random) {
  return lines.map((line, i) => {
    const item = saleItemById(line.itemId);
    const size = item.specs.length > 1 ? (line.specId === 'l' ? '大碗' : '小碗') : '';
    const qty = `${spokenQty(line.qty, random)}${item.unit}`;
    return i === 0 ? `今天${item.name.zh}${size}卖了${qty}` : `${item.name.zh}${size}${qty}`;
  }).join('，');
}

function purchaseSentence(lines, random) {
  return lines.map((line, i) => {
    const ing = ingredientById(line.itemId);
    const qty = line.unit === '斤' && line.qty % 1 === 0.5 ? spokenQty(line.qty, random) : `${spokenQty(line.qty, random)}${line.unit}`;
    return `${i === 0 ? '进了' : ''}${ing.name.zh}${qty}，${random() < 0.5 ? '一共' : '花了'}${spokenYuan(line.amount)}`;
  }).join('，');
}

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export function simulateDays(lastDay, count = SIM_DAYS) {
  const firstDay = addDays(lastDay, -(count - 1));
  const entries = [];
  const days = {};
  for (let i = 0; i < count; i++) {
    const day = addDays(firstDay, i);
    const random = seededRandom(`sim:${day}`);
    const weather = simulatedWeather(day);
    days[day] = weather;
    const sales = simulateSales(day, i, weather, random);
    const purchases = simulatePurchases(i, sales, random);
    const closeAt = Date.parse(`${day}T13:30:00Z`);
    const groups = [...chunk(sales, 5).map((g) => [g, saleSentence(g, random)]), ...chunk(purchases, 3).map((g) => [g, purchaseSentence(g, random)])];
    groups.forEach(([group, said], g) => {
      for (const line of group) entries.push({ id: randomUUID(), day, ...line, said, source: 'sim', at: closeAt + g * 60_000 });
    });
  }
  return { entries, days };
}

