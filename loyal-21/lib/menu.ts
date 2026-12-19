import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { Menu, OrderLine } from "./types.ts";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const MENU: Menu = JSON.parse(readFileSync(join(ROOT, "seed", "menu.json"), "utf8"));
const MAX_QTY = 20, MAX_LINES = 20;

export function priceCart(raw: unknown): { ok: true; lines: OrderLine[]; subtotal: number } | { ok: false; zh: string; en: string } {
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, zh: "购物车是空的", en: "Your cart is empty" };
  if (raw.length > MAX_LINES) return { ok: false, zh: "一单最多 20 样", en: "At most 20 different dishes per order" };
  const merged = new Map<string, OrderLine>();
  for (const x of raw as any[]) {
    const item = MENU.items.find((i) => i.id === String(x?.itemId ?? "") && !i.hidden);
    const spec = item?.specs.find((s) => s.id === String(x?.specId ?? ""));
    const qty = x?.qty;
    if (!item || !spec) return { ok: false, zh: "购物车里有菜单上没有的菜", en: "Something in your cart is not on the menu" };
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return { ok: false, zh: "每样数量要在 1 到 20 之间", en: "Each quantity must be 1 to 20" };
    const k = `${item.id}|${spec.id}`;
    const prev = merged.get(k);
    const q = (prev?.qty ?? 0) + qty;
    if (q > MAX_QTY) return { ok: false, zh: "每样数量要在 1 到 20 之间", en: "Each quantity must be 1 to 20" };
    merged.set(k, { itemId: item.id, specId: spec.id, name: item.name, spec: spec.name, unitPrice: spec.price, qty: q, lineTotal: spec.price * q });
  }
  const lines = [...merged.values()];
  return { ok: true, lines, subtotal: lines.reduce((s, l) => s + l.lineTotal, 0) };
}
export const yuan = (fen: number) => (fen % 100 === 0 ? String(fen / 100) : (fen / 100).toFixed(fen % 10 === 0 ? 1 : 2));
