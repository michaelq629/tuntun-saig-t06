import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export const wholeChars = (s: string): string => s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");

export type LlmResult = {
  text: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  tokensCached: number;
};

export type ChatOpts = { maxTokens?: number; temperature?: number; json?: boolean; timeoutMs?: number; effort?: string };

export interface Llm {
  chat(model: string, messages: ChatMessage[], opts?: ChatOpts): Promise<LlmResult>;
}

export const MODELS = {
  fast: process.env.TUNTUN_MODEL_FAST ?? "grok-4.7",
  smart: process.env.TUNTUN_MODEL_SMART ?? "grok-4.7",
  backup: process.env.TUNTUN_MODEL_BACKUP ?? "grok-4.20-0309-non-reasoning",
  judge: process.env.TUNTUN_MODEL_JUDGE ?? "grok-4.7",
};

type Price = { in: number; out: number; cached: number };

const PUBLISHED: Record<string, Price> = {
  "grok-4.20-0309-non-reasoning": { in: 1.25, out: 2.5, cached: 0.2 },
  "grok-4.20-0309-reasoning": { in: 1.25, out: 2.5, cached: 0.2 },
  "grok-4.7": { in: 2, out: 6, cached: 0.5 },
};

function prices(): Record<string, Price> {
  try {
    return { ...PUBLISHED, ...(JSON.parse(process.env.TUNTUN_PRICES ?? "{}") as Record<string, Price>) };
  } catch {
    return PUBLISHED;
  }
}

export function costUsd(model: string, tokensIn: number, tokensOut: number, tokensCached: number): number | null {
  const p = prices()[model];
  if (!p) return null;
  const fresh = Math.max(0, tokensIn - tokensCached);
  return (fresh * p.in + tokensCached * p.cached + tokensOut * p.out) / 1_000_000;
}

export function tokenSource(env = process.env): (() => Promise<string>) | null {
  if (env.XAI_API_KEY) {
    const key = env.XAI_API_KEY;
    return async () => key;
  }
  const cmd = env.XAI_TOKEN_CMD;
  if (!cmd) return null;
  let cached: { token: string; at: number } | null = null;
  return async () => {
    if (cached && Date.now() - cached.at < 10 * 60_000) return cached.token;
    const { stdout } = await run("/bin/sh", ["-c", cmd], { timeout: 30_000 });
    const token = stdout.trim().split("\n").pop() ?? "";
    if (!token) throw new Error("token command returned nothing");
    cached = { token, at: Date.now() };
    return token;
  };
}

export class Gate {
  private active = 0;
  private waiting: (() => void)[] = [];
  constructor(private readonly max: number) {}

  async run<T>(job: () => Promise<T>): Promise<T> {
    if (this.active >= this.max) await new Promise<void>((go) => this.waiting.push(go));
    this.active++;
    try {
      return await job();
    } finally {
      this.active--;
      this.waiting.shift()?.();
    }
  }
}

const gate = new Gate(Math.max(1, Number(process.env.TUNTUN_LLM_CONCURRENCY ?? 12)));
const pause = (ms: number) => new Promise((go) => setTimeout(go, ms));

export class XaiLlm implements Llm {
  constructor(
    private readonly token: () => Promise<string>,
    private readonly base = process.env.XAI_BASE_URL ?? "https://api.x.ai/v1",
    private readonly timeoutMs = Number(process.env.TUNTUN_LLM_TIMEOUT_MS ?? 25_000),
  ) {}

  async chat(model: string, messages: ChatMessage[], opts: ChatOpts = {}): Promise<LlmResult> {
    const body: Record<string, unknown> = {
      model,
      messages,
      max_tokens: opts.maxTokens ?? 400,
      temperature: opts.temperature ?? 0.3,
    };
    if (opts.json) body.response_format = { type: "json_object" };
    const effort = opts.effort;
    if (effort && /^grok-4\.(?:[3-9]|1\d)\b/.test(model)) body.reasoning_effort = effort;
    const deadline = Date.now() + (opts.timeoutMs ?? this.timeoutMs);
    const res = await gate.run(async () => {
      for (let tries = 0; ; tries++) {
        const r = await fetch(`${this.base}/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${await this.token()}` },
          body: JSON.stringify(body, (_k, v: unknown) => (typeof v === "string" ? wholeChars(v) : v)),
          signal: AbortSignal.timeout(Math.max(1000, deadline - Date.now())),
        });
        const wait = 300 * 2 ** tries + Math.random() * 300;
        if (r.status !== 429 || tries >= 4 || Date.now() + wait > deadline - 2000) return r;
        await r.body?.cancel();
        await pause(wait);
      }
    });
    if (!res.ok) throw new Error(`llm ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = (await res.json()) as {
      model?: string;
      choices?: { message?: { content?: string } }[];
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        prompt_tokens_details?: { cached_tokens?: number };
        completion_tokens_details?: { reasoning_tokens?: number };
      };
    };
    return {
      text: data.choices?.[0]?.message?.content?.trim() ?? "",
      model: data.model ?? model,
      tokensIn: data.usage?.prompt_tokens ?? 0,
      tokensOut: (data.usage?.completion_tokens ?? 0) + (data.usage?.completion_tokens_details?.reasoning_tokens ?? 0),
      tokensCached: data.usage?.prompt_tokens_details?.cached_tokens ?? 0,
    };
  }
}

export class NoLlm implements Llm {
  async chat(): Promise<LlmResult> {
    throw new Error("no model configured");
  }
}

export function llmFromEnv(): Llm {
  const src = tokenSource();
  return src ? new XaiLlm(src) : new NoLlm();
}
