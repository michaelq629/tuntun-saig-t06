// Shops on disk: committed samples in samples/, shops opened at runtime in data/shops/.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync, appendFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sanitize, type Shop } from "./generate.ts";
import { checkShop } from "./checker.ts";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SAMPLES = join(ROOT, "samples");
const DATA = join(ROOT, "data", "shops");
const QLOG = join(ROOT, "data", "questions");
mkdirSync(DATA, { recursive: true });
mkdirSync(QLOG, { recursive: true });

const cache = new Map<string, Shop>();
for (const dir of [SAMPLES, DATA]) {
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    const s = JSON.parse(readFileSync(join(dir, f), "utf8")) as Shop;
    s.claims ??= [];
    // Shops built before a checker rule existed are re-checked on load; anything that now breaks the red line
    // is removed (the same sanitize step a new shop gets), so old pages can't keep showing it.
    if (dir === DATA) {
      const src = [...(s.sentences ?? []), ...(s.extraFacts ?? []).map((f) => f.a)].join("\n");
      const issues = checkShop(s, src);
      if (issues.length) {
        sanitize(s, issues);
        s.check = { ...s.check, removed: [...(s.check?.removed ?? []), ...issues] };
        writeFileSync(join(dir, f), JSON.stringify(s, null, 2));
      }
    }
    cache.set(s.id, s);
  }
}

export const getShop = (id: string) => cache.get(id);
export const allShops = () => [...cache.values()];
export const samples = () => allShops().filter((s) => s.sample).sort((a, b) => a.id.localeCompare(b.id));

export function saveShop(s: Shop) {
  cache.set(s.id, s);
  writeFileSync(join(s.sample ? SAMPLES : DATA, `${s.id}.json`), JSON.stringify(s, null, 2));
}

export function logQuestion(id: string, row: object) {
  appendFileSync(join(QLOG, `${id}.jsonl`), JSON.stringify({ at: new Date().toISOString(), ...row }) + "\n");
}
export function questionsOf(id: string): any[] {
  const f = join(QLOG, `${id}.jsonl`);
  if (!existsSync(f)) return [];
  return readFileSync(f, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
}
