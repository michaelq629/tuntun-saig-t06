import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import https from "node:https";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// OpenAI-compatible client. Default: xAI Grok. The SAIG event endpoint is off unless CHECKUP_USE_SAIG=1, because
// (measured 2026-12-18) it runs one request per model at a time, drops half of all connections and sometimes hangs.
// Keys live outside the repo.
// Measured from this machine (2026-12-18):
// - about half of all new connections fail, but the ones that connect do so in under a second,
//   so each attempt gets a 3 s connect timeout and quick retries, and sockets are kept alive;
// - every model thinks before answering and the endpoint ignores enable_thinking=false;
// - one request per model at a time per key; a second one gets 429 ACTIVITY_BUSY.
const here = dirname(fileURLToPath(import.meta.url));
const SAIG = new URL(process.env.SAIG_BASE_URL ?? "https://llm.markyin.com/v1/");
const XAI = new URL(process.env.XAI_BASE_URL ?? "https://api.x.ai/v1/");
export const USE_SAIG = process.env.CHECKUP_USE_SAIG === "1";
// grok-4.20 non-reasoning writes a report in about 10 s (grok-4.7: about 80 s); grok-4.7 is the fallback
const DEFAULT_MODELS = USE_SAIG ? "deepseek-v4.1-flash,grok-4.7,qwen4-max" : "grok-4.20-0309-non-reasoning,grok-4.7";
export const MODELS = (process.env.CHECKUP_MODELS ?? DEFAULT_MODELS).split(",").map((s) => s.trim()).filter(Boolean);
const isXai = (model: string) => model.startsWith("grok-");
const PER_TRY_MS = Number(process.env.CHECKUP_TRY_MS ?? 150_000);
const CONNECT_MS = 3_000;
const CONNECT_TRIES = 8;
const agent = new https.Agent({ keepAlive: true, keepAliveMsecs: 15_000, maxSockets: 16 });

function key(model: string): string {
  if (isXai(model)) {
    if (process.env.XAI_API_KEY) return process.env.XAI_API_KEY;
    // the xAI token is refreshed outside this app, so read it fresh each call
    if (process.env.XAI_TOKEN_CMD) return execFileSync("/bin/sh", ["-c", process.env.XAI_TOKEN_CMD], { timeout: 30_000 }).toString().trim().split("\n").pop()!;
    return readFileSync(process.env.XAI_TOKEN_FILE ?? resolve(here, "../../data/xai-token"), "utf8").trim();
  }
  if (process.env.SAIG_API_KEY) return process.env.SAIG_API_KEY;
  const file = process.env.SAIG_KEY_FILE ?? resolve(here, "../../data/saig-key");
  return readFileSync(file, "utf8").trim();
}

export type Msg = { role: "system" | "user" | "assistant"; content: string };
export type Reply = {
  text: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  ms: number;
  finish: string;
  connectTries: number;
  attempts: string[];
};

class ConnectError extends Error {}
class Busy extends Error {}

function post(model: string, path: string, body: string, timeoutMs: number, signal?: AbortSignal): Promise<{ status: number; text: string }> {
  return new Promise((ok, fail) => {
    if (signal?.aborted) return fail(new Error("aborted"));
    const req = https.request(new URL(path, isXai(model) ? XAI : SAIG), {
      method: "POST",
      agent,
      headers: { Authorization: `Bearer ${key(model)}`, "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) },
    });
    const total = setTimeout(() => req.destroy(new Error(`no reply in ${timeoutMs / 1000}s`)), timeoutMs);
    const onAbort = () => req.destroy(new Error("aborted"));
    signal?.addEventListener("abort", onAbort, { once: true });
    const end = () => {
      clearTimeout(total);
      signal?.removeEventListener("abort", onAbort);
    };
    req.on("socket", (sock) => {
      if (!sock.connecting) return;
      const t = setTimeout(() => req.destroy(new ConnectError(`connect timeout ${CONNECT_MS}ms`)), CONNECT_MS);
      sock.once("connect", () => clearTimeout(t));
      sock.once("close", () => clearTimeout(t));
    });
    req.on("response", (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => {
        end();
        ok({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") });
      });
      res.on("error", (e) => {
        end();
        fail(e);
      });
    });
    req.on("error", (e) => {
      end();
      const code = (e as NodeJS.ErrnoException).code ?? "";
      const connect = e instanceof ConnectError || ["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "EHOSTUNREACH", "ENETUNREACH"].includes(code);
      fail(connect ? new ConnectError(e.message) : e);
    });
    req.end(body);
  });
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((ok, fail) => {
    const t = setTimeout(ok, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), fail(new Error("aborted"))), { once: true });
  });

export async function call(model: string, messages: Msg[], maxTokens = 8000, timeoutMs = 180_000, signal?: AbortSignal, json = false): Promise<Reply> {
  if (!isXai(model) && !USE_SAIG) throw new Error(`${model} is on the SAIG endpoint, which is off (set CHECKUP_USE_SAIG=1 to use it)`);
  const start = Date.now();
  const payload = JSON.stringify({ model, messages, max_tokens: maxTokens, temperature: 0.4, ...(/^grok-4\.[3-9]\b/.test(model) ? { reasoning_effort: "low" } : {}), ...(json && isXai(model) ? { response_format: { type: "json_object" } } : {}) });
  let res: { status: number; text: string } | null = null;
  let tries = 0;
  while (!res) {
    tries++;
    try {
      res = await post(model, "chat/completions", payload, timeoutMs, signal);
    } catch (err) {
      if (!(err instanceof ConnectError) || tries >= CONNECT_TRIES) throw err;
    }
  }
  if (res.status === 429 || res.status === 502 || res.status === 503) throw new Busy(`${model} HTTP ${res.status}: ${res.text.slice(0, 200)}`);
  if (res.status !== 200) throw new Error(`${model} HTTP ${res.status}: ${res.text.slice(0, 300)}`);
  const body = JSON.parse(res.text) as {
    choices?: { message?: { content?: string }; finish_reason?: string }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const text = body.choices?.[0]?.message?.content ?? "";
  const finish = body.choices?.[0]?.finish_reason ?? "";
  if (!text.trim()) throw new Error(`${model} returned no text (finish_reason=${finish}, out=${body.usage?.completion_tokens})`);
  return {
    text,
    model,
    tokensIn: body.usage?.prompt_tokens ?? 0,
    tokensOut: body.usage?.completion_tokens ?? 0,
    ms: Date.now() - start,
    finish,
    connectTries: tries,
    attempts: [model],
  };
}

// The key runs one request per model at a time (HTTP 429 "ACTIVITY_BUSY: 该选手同类请求正在处理"), and a cancelled request
// keeps its slot until the server finishes it. So there is no racing: try the models in order, move on at once when one
// is busy, wait a little when all are busy, and drop a model after 2 real failures (timeout, error, or a reply `accept` rejects).
export async function chat(
  messages: Msg[],
  opts: { models?: string[]; accept?: (text: string) => void; maxTokens?: number; budgetMs?: number; json?: boolean } = {},
): Promise<Reply> {
  const models = opts.models ?? MODELS;
  const started = Date.now();
  const deadline = started + (opts.budgetMs ?? 360_000);
  const attempts: string[] = [];
  const errors: string[] = [];
  const fails = new Map<string, number>();
  while (Date.now() < deadline) {
    const live = models.filter((m) => (fails.get(m) ?? 0) < 2);
    if (!live.length) break;
    let allBusy = true;
    for (const model of live) {
      if (Date.now() >= deadline) break;
      attempts.push(model);
      try {
        const reply = await call(model, messages, opts.maxTokens, Math.min(PER_TRY_MS, deadline - Date.now()), undefined, opts.json);
        opts.accept?.(reply.text);
        return { ...reply, ms: Date.now() - started, attempts };
      } catch (err) {
        const msg = (err as Error).message;
        if (err instanceof Busy) continue;
        allBusy = false;
        fails.set(model, (fails.get(model) ?? 0) + 1);
        errors.push(`${model}: ${msg.slice(0, 160)}`);
        console.warn(`[checkup] ${model} failed: ${msg.slice(0, 200)}`);
      }
    }
    if (allBusy) await sleep(4_000 + Math.random() * 3_000);
  }
  throw new Error(`no model answered (${attempts.join(" → ")}): ${errors.join(" | ") || "all busy"}`);
}

export function parseJson<T>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = (fenced?.[1] ?? text).trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("no JSON object in reply");
  return JSON.parse(raw.slice(start, end + 1)) as T;
}
