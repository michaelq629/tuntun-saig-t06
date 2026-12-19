import { createHash } from 'node:crypto';

export const WEATHER_KINDS = [
  { id: 'sunny', zh: '晴', en: 'Sunny', chance: 0.35, rain: false },
  { id: 'cloudy', zh: '多云', en: 'Cloudy', chance: 0.25, rain: false },
  { id: 'overcast', zh: '阴', en: 'Overcast', chance: 0.15, rain: false },
  { id: 'light-rain', zh: '小雨', en: 'Light rain', chance: 0.17, rain: true },
  { id: 'heavy-rain', zh: '大雨', en: 'Heavy rain', chance: 0.08, rain: true },
];

export const weatherById = (id) => WEATHER_KINDS.find((w) => w.id === id) ?? null;

export function seededRandom(seedText) {
  let state = createHash('sha256').update(seedText).digest().readUInt32LE(0);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MONTHLY_MEAN_TEMP_C = [5, 7, 12, 18, 23, 27, 30, 30, 25, 19, 13, 7];

export function simulatedWeather(day) {
  const random = seededRandom(`weather:${day}`);
  let roll = random();
  const kind = WEATHER_KINDS.find((w) => (roll -= w.chance) < 0) ?? WEATHER_KINDS[0];
  const month = Number(day.slice(5, 7)) - 1;
  const tempC = Math.round(MONTHLY_MEAN_TEMP_C[month] + (random() * 6 - 3) - (kind.rain ? 2 : 0));
  return { weather: kind.id, tempC, simulated: true };
}
