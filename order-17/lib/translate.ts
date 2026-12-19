import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { chat } from "./llm.ts";
import { check } from "./guard.ts";
import { DATA, writeJson } from "./store.ts";

const CACHE_FILE = join(DATA, "translate-cache.json");
const TRANSLATE_TIMEOUT_MS = 4000;
const cache: Record<string, string> = existsSync(CACHE_FILE) ? (() => { try { return JSON.parse(readFileSync(CACHE_FILE, "utf8")); } catch { return {}; } })() : {};

const PROMPT = "Translate this Chinese noodle-shop menu text into short, plain English for a menu. Keep dish names natural (e.g. 鱼籽炸酱面 → Fish-roe zhajiang noodles). No superlatives, no health claims, no quotes. Reply with the translation only.";

export async function toEnglish(zh: string): Promise<string> {
  const text = zh.trim();
  if (!text || !/[一-龥]/.test(text)) return text;
  if (cache[text]) return cache[text];
  try {
    const r = await chat([{ role: "system", content: PROMPT }, { role: "user", content: text }], [], TRANSLATE_TIMEOUT_MS);
    const en = r.content.trim().replace(/^["“]|["”]$/g, "").slice(0, 160);
    if (!en || check(en).length) return text;
    cache[text] = en;
    writeJson(CACHE_FILE, cache);
    return en;
  } catch {
    return text;
  }
}
