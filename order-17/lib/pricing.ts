import type { Menu, Item, Spec, L10n } from "./types.ts";

export type CartLine = { itemId: string; specId: string; qty: number };
export type PricedLine = { itemId: string; specId: string; name: L10n; spec: L10n; unitPrice: number; qty: number; lineTotal: number };
export type PriceError = { itemId: string; specId: string; code: "unknown" | "unknown_spec" | "sold_out" | "bad_qty"; name?: L10n };
export type Priced = { ok: true; lines: PricedLine[]; total: number; count: number; menuVersion: number } | { ok: false; errors: PriceError[]; menuVersion: number };

export const MAX_QTY = 20, MAX_LINES = 30, MAX_UNITS = 60;

export const findItem = (menu: Menu, id: string): Item | undefined => menu.items.find((i) => i.id === id && !i.hidden);
export const findSpec = (item: Item, specId: string): Spec | undefined => item.specs.find((s) => s.id === specId) ?? (specId ? undefined : item.specs[0]);

export function mergeLines(lines: CartLine[]): CartLine[] {
  const m = new Map<string, CartLine>();
  for (const l of lines) {
    const k = `${l.itemId}|${l.specId}`;
    const prev = m.get(k);
    m.set(k, { itemId: l.itemId, specId: l.specId, qty: (prev?.qty ?? 0) + l.qty });
  }
  return [...m.values()].filter((l) => l.qty !== 0);
}

export function readLines(raw: unknown): CartLine[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 100).map((x: any) => ({ itemId: String(x?.itemId ?? "").slice(0, 60), specId: String(x?.specId ?? "").slice(0, 30), qty: Number(x?.qty) }));
}

export function priceCart(menu: Menu, input: CartLine[]): Priced {
  const errors: PriceError[] = [];
  const lines: PricedLine[] = [];
  const merged = mergeLines(input.filter((l) => Number.isFinite(l.qty)));
  if (input.some((l) => !Number.isInteger(l.qty) || l.qty < 1)) {
    const bad = input.find((l) => !Number.isInteger(l.qty) || l.qty < 1)!;
    errors.push({ itemId: bad.itemId, specId: bad.specId, code: "bad_qty" });
  }
  for (const l of merged) {
    const item = findItem(menu, l.itemId);
    if (!item) { errors.push({ itemId: l.itemId, specId: l.specId, code: "unknown" }); continue; }
    const spec = findSpec(item, l.specId);
    if (!spec) { errors.push({ itemId: l.itemId, specId: l.specId, code: "unknown_spec", name: item.name }); continue; }
    if (item.soldOut) { errors.push({ itemId: l.itemId, specId: spec.id, code: "sold_out", name: item.name }); continue; }
    if (l.qty > MAX_QTY) { errors.push({ itemId: l.itemId, specId: spec.id, code: "bad_qty", name: item.name }); continue; }
    lines.push({ itemId: item.id, specId: spec.id, name: item.name, spec: spec.name, unitPrice: spec.price, qty: l.qty, lineTotal: spec.price * l.qty });
  }
  const count = lines.reduce((s, l) => s + l.qty, 0);
  if (lines.length > MAX_LINES || count > MAX_UNITS) errors.push({ itemId: "", specId: "", code: "bad_qty" });
  if (errors.length) return { ok: false, errors, menuVersion: menu.version };
  return { ok: true, lines, total: lines.reduce((s, l) => s + l.lineTotal, 0), count, menuVersion: menu.version };
}

export const yuan = (fen: number) => (fen % 100 === 0 ? String(fen / 100) : (fen / 100).toFixed(fen % 10 === 0 ? 1 : 2));
export function parseYuan(v: unknown): number | null {
  const s = String(v ?? "").trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  const fen = Math.round(Number(s) * 100);
  return fen >= 1 && fen <= 99900 ? fen : null;
}
