import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { Shop, type State } from "./engine.ts";
import { simulate } from "./sim.ts";
import { ROOT } from "./menu.ts";

export const DATA = process.env.LOYAL_DATA ?? join(ROOT, "data");
mkdirSync(DATA, { recursive: true });
const FILE = join(DATA, "state.json");
export const SECRET = (() => {
  const f = join(DATA, "secret");
  if (!existsSync(f)) writeFileSync(f, randomBytes(32).toString("hex"), { mode: 0o600 });
  return readFileSync(f, "utf8").trim();
})();

export function load(): Shop {
  if (existsSync(FILE)) {
    try { return Shop.from(JSON.parse(readFileSync(FILE, "utf8")) as State); } catch (e) { console.error("state.json unreadable, regenerating:", (e as Error).message); }
  }
  const s = simulate();
  saveNow(s);
  return s;
}
export function saveNow(shop: Shop) {
  const tmp = `${FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(shop.toJSON()));
  renameSync(tmp, FILE);
}
const SAVE_DEBOUNCE_MS = 400;
let timer: NodeJS.Timeout | null = null;
export function save(shop: Shop) {
  if (timer) return;
  timer = setTimeout(() => { timer = null; saveNow(shop); }, SAVE_DEBOUNCE_MS);
}
export function stripDemo(shop: Shop): Shop {
  const j = shop.toJSON();
  const demoMembers = new Set(j.members.filter((m) => m.demo).map((m) => m.id));
  const keep = <T extends { demo?: boolean; m?: string | null }>(x: T) => !x.demo && !(x.m && demoMembers.has(x.m));
  return Shop.from({
    ...j,
    members: j.members.filter((m) => !m.demo),
    orders: j.orders.filter((o) => keep(o) && !o.test),
    ledger: j.ledger.filter(keep), coupons: j.coupons.filter(keep), consents: j.consents.filter(keep),
    messages: j.messages.filter(keep), blocked: j.blocked.filter((b) => !b.demo && !demoMembers.has(b.m)), campaigns: j.campaigns.filter((c) => !c.demo),
  });
}
