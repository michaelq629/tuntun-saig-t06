import type { Menu, Order } from "./types.ts";

export const MAX_RECOMMENDED = 6;
export const POPULAR_WINDOW_DAYS = 7;
export const POPULAR_COUNT = 3;
export const POPULAR_MIN_QTY = 3;
const DEFAULT_RECOMMENDED = ["yuzi-zhajiang", "set-solo", "egg-wine"];
const NOT_RANKED_CATEGORIES = new Set(["extra"]);

const isOrderable = (menu: Menu, id: string) => menu.items.some((i) => i.id === id && !i.hidden && !i.soldOut);

export function recommendedIds(menu: Menu): string[] {
  const chosen = menu.recommended ?? DEFAULT_RECOMMENDED;
  return [...new Set(chosen)].filter((id) => isOrderable(menu, id)).slice(0, MAX_RECOMMENDED);
}

export function cleanRecommended(menu: Menu, raw: unknown): { ok: true; ids: string[] } | { ok: false; zh: string; en: string } {
  if (!Array.isArray(raw)) return { ok: false, zh: "推荐列表格式不对", en: "The recommendation list is malformed" };
  const ids = [...new Set(raw.map(String))];
  if (ids.length > MAX_RECOMMENDED) return { ok: false, zh: `店长推荐最多 ${MAX_RECOMMENDED} 道`, en: `At most ${MAX_RECOMMENDED} recommended dishes` };
  if (ids.some((id) => !menu.items.some((i) => i.id === id && !i.hidden))) return { ok: false, zh: "推荐里有菜单上没有的菜", en: "A recommended dish is not on the menu" };
  return { ok: true, ids };
}

export function popularIds(menu: Menu, orders: Order[], now: number): string[] {
  const since = now - POPULAR_WINDOW_DAYS * 24 * 3600_000;
  const qty = new Map<string, number>();
  for (const o of orders) {
    if (o.test || o.demo || o.status === "cancelled" || o.placedAt < since || o.placedAt > now) continue;
    for (const l of o.lines) qty.set(l.itemId, (qty.get(l.itemId) ?? 0) + l.qty);
  }
  return [...qty.entries()]
    .filter(([id, n]) => n >= POPULAR_MIN_QTY && isOrderable(menu, id) && !NOT_RANKED_CATEGORIES.has(menu.items.find((i) => i.id === id)!.cat))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, POPULAR_COUNT)
    .map(([id]) => id);
}

export function topPicks(menu: Menu, popular: string[]): { itemId: string; recommended: boolean; popular: boolean }[] {
  const rec = recommendedIds(menu);
  const extraPopular = popular.filter((id) => !rec.includes(id) && isOrderable(menu, id));
  return [...rec, ...extraPopular].map((itemId) => ({ itemId, recommended: rec.includes(itemId), popular: popular.includes(itemId) }));
}
