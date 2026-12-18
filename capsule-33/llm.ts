import { readFileSync } from "node:fs";
import https from "node:https";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// OpenAI-compatible client for the SAIG event endpoint (copied from checkup-31 and trimmed).
// - The key is read from a file outside the repo at call time; it is never logged.
// - The endpoint serves one request at a time and new connections often hang, so every call goes
//   through a single queue, gets a short connect timeout with quick retries, and a hard total timeout.
const BASE = new URL(process.env.SAIG_BASE_URL ?? "https://llm.markyin.com/v1/");
// outside the repo: <repo>/../data/saig-key (same place as the other event tokens)
const KEY_FILE = process.env.SAIG_KEY_FILE ?? resolve(dirname(fileURLToPath(import.meta.url)), "../../data/saig-key");
export const FAST = process.env.CAPSULE_FAST ?? "qwen3.8-flash";
export const MAIN = process.env.CAPSULE_MAIN ?? "deepseek-v4-pro";
export const IMAGE = process.env.CAPSULE_IMAGE ?? "qwen-image-2.0";
const CONNECT_MS = 3_000;
const CONNECT_TRIES = 6;
const agent = new https.Agent({ keepAlive: true, keepAliveMsecs: 15_000, maxSockets: 4 });

function key(): string {
  if (process.env.SAIG_API_KEY) return process.env.SAIG_API_KEY;
  return readFileSync(KEY_FILE, "utf8").trim();
}

export type Msg = { role: "system" | "user" | "assistant"; content: string };

class ConnectError extends Error {}

// One request in flight at a time (the event server only allows one per key).
let tail: Promise<unknown> = Promise.resolve();
function queued<T>(fn: () => Promise<T>): Promise<T> {
  const run = tail.then(fn, fn);
  tail = run.catch(() => undefined);
  return run;
}

function post(path: string, body: string, timeoutMs: number): Promise<{ status: number; text: string }> {
  return new Promise((ok, fail) => {
    const url = new URL(path, BASE);
    const req = https.request(url, {
      method: "POST",
      agent,
      headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) },
    });
    const total = setTimeout(() => req.destroy(new Error(`no reply in ${timeoutMs / 1000}s`)), timeoutMs);
    req.on("socket", (sock) => {
      if (!sock.connecting) return;
      const t = setTimeout(() => req.destroy(new ConnectError(`connect timeout ${CONNECT_MS}ms`)), CONNECT_MS);
      sock.once("secureConnect", () => clearTimeout(t));
      sock.once("close", () => clearTimeout(t));
    });
    req.on("response", (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => {
        clearTimeout(total);
        ok({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") });
      });
      res.on("error", (e) => {
        clearTimeout(total);
        fail(e);
      });
    });
    req.on("error", (e) => {
      clearTimeout(total);
      const code = (e as NodeJS.ErrnoException).code ?? "";
      fail(e instanceof ConnectError || ["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "EHOSTUNREACH", "ENETUNREACH", "EPIPE"].includes(code) ? new ConnectError(e.message) : e);
    });
    req.end(body);
  });
}

async function postRetry(path: string, payload: string, timeoutMs: number): Promise<{ status: number; text: string; tries: number }> {
  // One deadline for the whole call. Connect failures retry at once; 429 (ACTIVITY_BUSY: another request on the same
  // event key is running, e.g. another team tool) and 5xx back off and retry until the deadline.
  const deadline = Date.now() + timeoutMs;
  let tries = 0;
  let connectFails = 0;
  for (;;) {
    tries++;
    const left = deadline - Date.now();
    try {
      const res = await post(path, payload, Math.max(1_000, left));
      if ((res.status === 429 || res.status >= 500) && deadline - Date.now() > 2_000) {
        await new Promise((r) => setTimeout(r, Math.min(600 * tries, 2_500)));
        continue;
      }
      return { ...res, tries };
    } catch (err) {
      if (!(err instanceof ConnectError) || ++connectFails >= CONNECT_TRIES || deadline - Date.now() < 1_000) throw err;
    }
  }
}

export type Reply = { text: string; model: string; ms: number; tries: number };

async function callChat(model: string, messages: Msg[], maxTokens: number, timeoutMs: number, json: boolean): Promise<Reply> {
  const start = Date.now();
  const body: Record<string, unknown> = { model, messages, max_tokens: maxTokens, temperature: 0.6, enable_thinking: false, reasoning_effort: "none" };
  if (json) body.response_format = { type: "json_object" };
  const res = await postRetry("chat/completions", JSON.stringify(body), timeoutMs);
  if (res.status !== 200) throw new Error(`${model} HTTP ${res.status}: ${res.text.slice(0, 200)}`);
  const parsed = JSON.parse(res.text) as { choices?: { message?: { content?: string }; finish_reason?: string }[] };
  const text = parsed.choices?.[0]?.message?.content ?? "";
  if (!text.trim()) throw new Error(`${model} returned no text (finish=${parsed.choices?.[0]?.finish_reason})`);
  return { text, model, ms: Date.now() - start, tries: res.tries };
}

/** Chat completion with model fallback. Each model gets its own timeout. */
export function chat(messages: Msg[], opts: { models: string[]; maxTokens?: number; timeoutMs?: number; json?: boolean }): Promise<Reply> {
  return queued(async () => {
    let last: unknown;
    for (const m of opts.models) {
      try {
        return await callChat(m, messages, opts.maxTokens ?? 800, opts.timeoutMs ?? 30_000, !!opts.json);
      } catch (err) {
        last = err;
        console.warn(`[llm] ${m} failed: ${(err as Error).message}`);
      }
    }
    throw last;
  });
}

/** Text-to-image. Returns PNG/JPEG bytes. */
export function image(prompt: string, timeoutMs = 90_000): Promise<{ bytes: Buffer; mime: string; model: string; ms: number }> {
  return queued(async () => {
    const start = Date.now();
    const payload = JSON.stringify({ model: IMAGE, prompt, n: 1, size: "1024x1024", response_format: "b64_json" });
    const res = await postRetry("images/generations", payload, timeoutMs);
    if (res.status !== 200) throw new Error(`${IMAGE} HTTP ${res.status}: ${res.text.slice(0, 300)}`);
    const parsed = JSON.parse(res.text) as { data?: { b64_json?: string; url?: string }[] };
    const item = parsed.data?.[0];
    if (item?.b64_json) return { bytes: Buffer.from(item.b64_json, "base64"), mime: sniff(item.b64_json), model: IMAGE, ms: Date.now() - start };
    if (item?.url) {
      const r = await fetch(item.url, { signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error(`image download HTTP ${r.status}`);
      const bytes = Buffer.from(await r.arrayBuffer());
      return { bytes, mime: r.headers.get("content-type") ?? "image/png", model: IMAGE, ms: Date.now() - start };
    }
    throw new Error(`image: no data in reply: ${res.text.slice(0, 200)}`);
  });
}

function sniff(b64: string): string {
  if (b64.startsWith("/9j/")) return "image/jpeg";
  if (b64.startsWith("UklG")) return "image/webp";
  return "image/png";
}

export function parseJson<T>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = (fenced?.[1] ?? text).trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("no JSON object in reply");
  return JSON.parse(raw.slice(start, end + 1)) as T;
}
