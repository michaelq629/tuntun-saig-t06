import type { Menu, Order, SoldOutHit } from "./types.ts";
import { priceCart, type CartLine } from "./pricing.ts";

export const SAMPLE_DAYS = 14;
const DAY_MS = 24 * 3600_000;
const CST_OFFSET_MS = 8 * 3600_000;
const HOUR_WEIGHTS: Record<number, number> = { 6: 0.4, 7: 3, 8: 3.6, 9: 1.2, 10: 0.6, 11: 3.2, 12: 3.9, 13: 1.5, 14: 0.4, 15: 0.3, 16: 0.6, 17: 2.4, 18: 2.9, 19: 1.3, 20: 0.4 };
const MAIN_WEIGHTS: [string, string, number][] = [
  ["yuzi-zhajiang", "s", 18], ["yuzi-zhajiang", "l", 12], ["set-solo", "std", 18], ["reganmian-yuzi", "std", 12], ["double-yuzi", "l", 6],
  ["beef-yuzi", "s", 4], ["beef-yuzi", "l", 4], ["plain-zhajiang", "s", 3], ["plain-zhajiang", "l", 2], ["set-duo", "std", 4],
];
const SIDE_WEIGHTS: [string, number][] = [
  ["lu-egg", 14], ["egg-wine", 10], ["seaweed-soup", 9], ["soy-milk", 8], ["shaomai", 6], ["lotus-sandwich", 4],
  ["lu-lotus", 3], ["cucumber", 2], ["mung-bean", 3], ["add-yuzi", 3], ["add-noodle", 3],
];
const SOLD_OUT_PRONE: [string, number][] = [["beef-yuzi", 5], ["lotus-sandwich", 3], ["egg-wine", 2], ["shaomai", 2]];
const NOTE_WEIGHTS: [string, number][] = [["no-scallion", 4], ["less-spicy", 4], ["no-spicy", 3], ["no-cilantro", 2], ["more-spicy", 2], ["extra-bowl", 1]];

function generator(seedText: string) {
  let s = 2166136261;
  for (const ch of seedText) s = Math.imul(s ^ ch.charCodeAt(0), 16777619) >>> 0;
  const next = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const between = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  const weighted = <T>(xs: [T, number][]) => { let r = next() * xs.reduce((a, x) => a + x[1], 0); for (const [v, w] of xs) { r -= w; if (r <= 0) return v; } return xs[xs.length - 1][0]; };
  return { next, between, weighted };
}

export const cstDayOf = (ms: number) => new Date(ms + CST_OFFSET_MS).toISOString().slice(0, 10);
export const cstDayStart = (day: string) => Date.parse(`${day}T00:00:00Z`) - CST_OFFSET_MS;

function sampleDay(menu: Menu, day: string, now: number): { orders: Order[]; hits: SoldOutHit[] } {
  const rnd = generator(`taoxianju-sample-${day}`);
  const start = cstDayStart(day);
  const weekend = [0, 6].includes(new Date(start + CST_OFFSET_MS).getUTCDay());
  const target = weekend ? rnd.between(150, 185) : rnd.between(115, 150);
  const totalWeight = Object.values(HOUR_WEIGHTS).reduce((a, b) => a + b, 0);
  const orders: Order[] = [];
  const hits: SoldOutHit[] = [];
  let n = 0;
  const lastAtTable = new Map<number, number>();
  for (const [hourText, weight] of Object.entries(HOUR_WEIGHTS)) {
    const hour = Number(hourText);
    const count = Math.round((target * weight) / totalWeight + (rnd.next() - 0.5) * 3);
    for (let k = 0; k < count; k++) {
      const placedAt = start + hour * 3600_000 + Math.floor(rnd.next() * 3600_000);
      if (placedAt > now) continue;
      const breakfast = hour < 10;
      const mode: Order["mode"] = rnd.next() < (breakfast ? 0.5 : 0.3) ? "take" : "dine";
      const table = mode === "dine" ? rnd.between(1, menu.shop.tables) : null;
      const again = table !== null && (lastAtTable.get(table) ?? 0) > placedAt - 40 * 60_000 && rnd.next() < 0.35;
      const lines: CartLine[] = [];
      if (!again) { const [itemId, specId] = rnd.weighted(MAIN_WEIGHTS.map(([i, sp, w]) => [[i, sp], w] as [[string, string], number])); lines.push({ itemId, specId, qty: mode === "dine" && rnd.next() < 0.18 ? 2 : 1 }); }
      const sides = again ? rnd.between(1, 2) : rnd.next() < 0.55 ? rnd.between(1, 2) : 0;
      for (let j = 0; j < sides; j++) lines.push({ itemId: rnd.weighted(SIDE_WEIGHTS), specId: "std", qty: 1 });
      const priced = priceCart({ ...menu, items: menu.items.map((i) => ({ ...i, soldOut: false, hidden: false })) }, lines);
      if (!priced.ok) continue;
      if (table !== null) lastAtTable.set(table, placedAt);
      const scannedAt = placedAt - rnd.between(35, 150) * 1000;
      const kitchenAt = placedAt + rnd.between(60, 420);
      const source = rnd.next() < 0.12 ? "voice" : rnd.next() < 0.15 ? "chat" : "tap";
      n++;
      orders.push({
        id: `sample-${day}-${n}`, no: `S${String(n).padStart(3, "0")}`, day, createdAt: new Date(placedAt).toISOString(), mode, table,
        lines: priced.lines, total: priced.total, count: priced.count, menuVersion: 0,
        notes: rnd.next() < 0.25 ? [rnd.weighted(NOTE_WEIGHTS)] : [],
        scannedAt, scanSource: again ? "again" : "qr", placedAt, pushedAt: placedAt + 40, kitchenAt,
        status: "ready", cookingAt: kitchenAt + 2000, readyAt: kitchenAt + rnd.between(200, 520) * 1000,
        source, bigMode: rnd.next() < 0.08, taps: null, lang: rnd.next() < 0.06 ? "en" : "zh",
        secret: "", customerRef: null, sample: true,
      });
    }
  }
  const hitCount = rnd.between(2, 9);
  for (let k = 0; k < hitCount; k++) {
    const at = start + rnd.between(12, 19) * 3600_000 + Math.floor(rnd.next() * 3600_000);
    if (at <= now) hits.push({ at, itemId: rnd.weighted(SOLD_OUT_PRONE), via: rnd.next() < 0.6 ? "tap" : rnd.next() < 0.5 ? "voice" : "order", sample: true });
  }
  return { orders: orders.sort((a, b) => a.placedAt - b.placedAt), hits };
}

const cache = new Map<string, { orders: Order[]; hits: SoldOutHit[] }>();
export function sampleHistory(menu: Menu, now: number): { orders: Order[]; hits: SoldOutHit[] } {
  const key = `${cstDayOf(now)}|${Math.floor(now / 600_000)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const orders: Order[] = [], hits: SoldOutHit[] = [];
  for (let d = SAMPLE_DAYS; d >= 0; d--) {
    const day = cstDayOf(now - d * DAY_MS);
    const part = sampleDay(menu, day, now);
    orders.push(...part.orders); hits.push(...part.hits);
  }
  cache.clear();
  const result = { orders, hits };
  cache.set(key, result);
  return result;
}
