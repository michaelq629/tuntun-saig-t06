import { readFileSync, writeFileSync, existsSync, renameSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const TOKEN_FILE = process.env.XAI_TOKEN_FILE;
const CACHE_SAVE_DELAY_MS = 300;
const REQUEST_TIMEOUT_MS = 25000;
export const FAST = process.env.REVIEW_MODEL_FAST ?? "grok-4.20-0309-non-reasoning";
export const SMART = process.env.REVIEW_MODEL_SMART ?? "grok-4.7";
const CACHE_FILE = process.env.REVIEW_LLM_CACHE ?? join(HERE, "..", "data", "llm-cache.json");

let cache = null;
function loadCache() {
  if (cache) return cache;
  try { cache = existsSync(CACHE_FILE) ? JSON.parse(readFileSync(CACHE_FILE, "utf8")) : {}; } catch { cache = {}; }
  return cache;
}
let saveTimer = null;
function saveCache() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = CACHE_FILE + ".tmp";
    writeFileSync(tmp, JSON.stringify(cache, null, 0));
    renameSync(tmp, CACHE_FILE);
  }, CACHE_SAVE_DELAY_MS);
}
export function flushCache() {
  if (!cache) return;
  clearTimeout(saveTimer);
  const tmp = CACHE_FILE + ".tmp";
  writeFileSync(tmp, JSON.stringify(cache, null, 0));
  renameSync(tmp, CACHE_FILE);
}

export const stats = { calls: 0, cacheHits: 0, failures: 0, ms: 0 };
const llmOff = () => process.env.REVIEW_LLM_OFF === "1";

export function keyOf(...parts) {
  return createHash("sha256").update(parts.map((p) => (typeof p === "string" ? p : JSON.stringify(p))).join("␞")).digest("hex").slice(0, 24);
}

function parseJson(text) {
  const s = text.indexOf("{");
  const e = text.lastIndexOf("}");
  if (s < 0 || e <= s) throw new Error("no JSON object in model reply");
  return JSON.parse(text.slice(s, e + 1));
}

export async function askJson({ system, user, model = FAST, temperature = 0, cacheKey, timeoutMs = REQUEST_TIMEOUT_MS, noCache = false }) {
  const c = loadCache();
  if (cacheKey && !noCache && c[cacheKey]) { stats.cacheHits++; return { data: c[cacheKey], cached: true, ms: 0 }; }
  if (llmOff()) throw new Error("LLM disabled (REVIEW_LLM_OFF=1)");
  const token = process.env.XAI_API_KEY || (TOKEN_FILE ? readFileSync(TOKEN_FILE, "utf8").trim() : "");
  if (!token) throw new Error("XAI_API_KEY or XAI_TOKEN_FILE is not set");
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  const startedAt = Date.now();
  stats.calls++;
  try {
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      signal: ctl.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ model, temperature, response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
    });
    if (!res.ok) throw new Error(`grok HTTP ${res.status}`);
    const body = await res.json();
    const data = parseJson(String(body.choices?.[0]?.message?.content ?? ""));
    const ms = Date.now() - startedAt;
    stats.ms += ms;
    if (cacheKey) { c[cacheKey] = data; saveCache(); }
    return { data, cached: false, ms };
  } catch (e) {
    stats.failures++;
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
