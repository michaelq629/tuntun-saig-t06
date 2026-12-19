import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TOKEN_FILE = process.env.XAI_TOKEN_FILE || '';
const MAX_CONCURRENT_REQUESTS = 3;
const CACHE_WRITE_DEBOUNCE_MS = 300;
const DEFAULT_TIMEOUT_MS = 20000;
const XAI_URL = process.env.XAI_BASE_URL ? `${process.env.XAI_BASE_URL}/chat/completions` : 'https://api.x.ai/v1/chat/completions';
export const FAST = process.env.DIARY_MODEL_FAST || 'grok-4.20-0309-non-reasoning';
const CACHE_FILE = process.env.DIARY_LLM_CACHE || path.join(HERE, '..', 'data', 'llm-cache.json');

let cache = null;
const load = () => { if (cache) return cache; try { cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch { cache = {}; } return cache; };
let timer = null;
function persist() { clearTimeout(timer); timer = setTimeout(flushCache, CACHE_WRITE_DEBOUNCE_MS); }
export function flushCache() {
  if (!cache) return; clearTimeout(timer);
  fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
  if (fs.existsSync(CACHE_FILE)) { const disk = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); for (const k of Object.keys(disk)) if (!(k in cache)) cache[k] = disk[k]; }
  const tmp = `${CACHE_FILE}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(cache)); fs.renameSync(tmp, CACHE_FILE);
}
export const cacheGet = (k) => load()[k];
export const cacheSet = (k, v) => { load()[k] = v; persist(); };
export const cacheSize = () => Object.keys(load()).length;
export const stats = { calls: 0, hits: 0, fails: 0, ms: 0 };
const llmOff = () => process.env.DIARY_LLM_OFF === '1';
export const keyOf = (...parts) => crypto.createHash('sha256').update(parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join('␞')).digest('hex').slice(0, 24);

let active = 0; const waiting = [];
async function gate(fn) { if (active >= MAX_CONCURRENT_REQUESTS) await new Promise((r) => waiting.push(r)); active++; try { return await fn(); } finally { active--; waiting.shift()?.(); } }

function parseJson(text) { const s = text.indexOf('{'), e = text.lastIndexOf('}'); if (s < 0 || e <= s) throw new Error('no JSON in model reply'); return JSON.parse(text.slice(s, e + 1)); }

export async function askJson({ system, user, model = FAST, temperature = 0.7, cacheKey, timeoutMs = DEFAULT_TIMEOUT_MS, noCache = false, maxTokens = 1500 }) {
  const c = load();
  if (cacheKey && !noCache && c[cacheKey]) { stats.hits++; return { data: c[cacheKey], cached: true, ms: 0 }; }
  if (llmOff() || !TOKEN_FILE) throw new Error('LLM disabled: set XAI_TOKEN_FILE');
  return gate(async () => {
    const token = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs); const t0 = Date.now();
    stats.calls++;
    try {
      const res = await fetch(XAI_URL, {
        method: 'POST', signal: ctl.signal,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ model, temperature, max_tokens: maxTokens, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
      });
      if (!res.ok) throw new Error(`grok HTTP ${res.status}`);
      const body = await res.json();
      const data = parseJson(String(body.choices?.[0]?.message?.content ?? ''));
      const ms = Date.now() - t0; stats.ms += ms;
      if (cacheKey) { c[cacheKey] = data; persist(); }
      return { data, cached: false, ms };
    } catch (e) { stats.fails++; throw e; } finally { clearTimeout(t); }
  });
}
