import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync, appendFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import type { Menu, Order, SoldOutHit } from "./types.ts";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const DATA = process.env.ORDER17_DATA ?? join(ROOT, "data");
const MAX_ORDERS_KEPT = 20000;
mkdirSync(DATA, { recursive: true });

const MENU_FILE = join(DATA, "menu.json");
const ORDERS_FILE = join(DATA, "orders.json");
const HISTORY_FILE = join(DATA, "price-history.jsonl");
const SECRET_FILE = join(DATA, "secret");
const SOLD_OUT_HITS_FILE = join(DATA, "soldout-hits.jsonl");
const MAX_SOLD_OUT_HITS_KEPT = 5000;

export function writeJson(file: string, v: unknown) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(v, null, 1));
  renameSync(tmp, file);
}
const readJson = <T>(file: string, fallback: T): T => {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return fallback; }
};

export const SECRET: Buffer = (() => {
  if (!existsSync(SECRET_FILE)) writeFileSync(SECRET_FILE, randomBytes(32).toString("hex"), { mode: 0o600 });
  return Buffer.from(readFileSync(SECRET_FILE, "utf8").trim(), "hex");
})();

export const seedMenu = (): Menu => ({ ...JSON.parse(readFileSync(join(ROOT, "seed", "menu.json"), "utf8")), version: 1, updatedAt: new Date().toISOString() });

let menu: Menu = existsSync(MENU_FILE) ? readJson<Menu>(MENU_FILE, seedMenu()) : seedMenu();
if (!menu.recommended) menu.recommended = seedMenu().recommended;
type Snap = { v: number; at: string; prices: Record<string, number>; soldOut: string[] };
const snapOf = (m: Menu): Snap => ({
  v: m.version, at: m.updatedAt,
  prices: Object.fromEntries(m.items.filter((i) => !i.hidden).flatMap((i) => i.specs.map((s) => [`${i.id}|${s.id}`, s.price]))),
  soldOut: m.items.filter((i) => i.soldOut).map((i) => i.id),
});
const history = new Map<number, Snap>();
const parseSnap = (line: string): Snap | null => { try { return JSON.parse(line); } catch { return null; } };
for (const line of (existsSync(HISTORY_FILE) ? readFileSync(HISTORY_FILE, "utf8") : "").split("\n")) {
  const snap = line.trim() ? parseSnap(line) : null;
  if (snap) history.set(snap.v, snap);
}
if (!existsSync(MENU_FILE)) writeJson(MENU_FILE, menu);
if (!history.has(menu.version)) { const s = snapOf(menu); history.set(s.v, s); appendFileSync(HISTORY_FILE, JSON.stringify(s) + "\n"); }

export const getMenu = () => menu;
export const snapshot = (v: number) => history.get(v);

const menuListeners: ((m: Menu) => void)[] = [];
export const onMenu = (f: (m: Menu) => void) => menuListeners.push(f);
export function saveMenu(next: Omit<Menu, "version" | "updatedAt">): Menu {
  menu = { ...next, version: menu.version + 1, updatedAt: new Date().toISOString() } as Menu;
  writeJson(MENU_FILE, menu);
  const s = snapOf(menu);
  history.set(s.v, s);
  appendFileSync(HISTORY_FILE, JSON.stringify(s) + "\n");
  for (const f of menuListeners) f(menu);
  return menu;
}

let orders: Order[] = readJson<Order[]>(ORDERS_FILE, []);
let dirty = false, timer: NodeJS.Timeout | null = null;
const flush = () => { if (dirty) { writeJson(ORDERS_FILE, orders); dirty = false; } timer = null; };
export function saveOrders(now = false) {
  dirty = true;
  if (orders.length > MAX_ORDERS_KEPT) orders = orders.slice(-MAX_ORDERS_KEPT);
  if (now) { if (timer) clearTimeout(timer); flush(); } else if (!timer) timer = setTimeout(flush, 200);
}
export const allOrders = () => orders;
export const getOrder = (id: string) => orders.find((o) => o.id === id);
export function addOrder(o: Order) { orders.push(o); saveOrders(true); }
export function removeOrders(ids: string[]) {
  if (!ids.length) return 0;
  const drop = new Set(ids);
  const before = orders.length;
  orders = orders.filter((o) => !drop.has(o.id));
  saveOrders(true);
  return before - orders.length;
}

export const cstDay = (ms = Date.now()) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);
export function nextNo(day: string) {
  const used = orders.filter((o) => o.day === day).map((o) => Number(o.no.slice(1)) || 0);
  return `A${String(Math.max(0, ...used) + 1).padStart(3, "0")}`;
}

const parseHit = (line: string): SoldOutHit | null => { try { return JSON.parse(line); } catch { return null; } };
let soldOutHits: SoldOutHit[] = (existsSync(SOLD_OUT_HITS_FILE) ? readFileSync(SOLD_OUT_HITS_FILE, "utf8").split("\n") : [])
  .map((line) => (line.trim() ? parseHit(line) : null)).filter((h): h is SoldOutHit => !!h).slice(-MAX_SOLD_OUT_HITS_KEPT);
export const allSoldOutHits = () => soldOutHits;
export function addSoldOutHit(hit: SoldOutHit) {
  soldOutHits.push(hit);
  if (soldOutHits.length > MAX_SOLD_OUT_HITS_KEPT) soldOutHits = soldOutHits.slice(-MAX_SOLD_OUT_HITS_KEPT);
  appendFileSync(SOLD_OUT_HITS_FILE, JSON.stringify(hit) + "\n");
}
