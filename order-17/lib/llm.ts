import { readFileSync } from "node:fs";

const TOKEN_FILE = process.env.XAI_TOKEN_FILE;
function apiKey(): string {
  const key = process.env.XAI_API_KEY || (TOKEN_FILE ? readFileSync(TOKEN_FILE, "utf8").trim() : "");
  if (!key) throw new Error("XAI_API_KEY or XAI_TOKEN_FILE is not set");
  return key;
}
const BASE = process.env.XAI_BASE_URL ?? "https://api.x.ai/v1";
export const MODEL = process.env.ORDER17_MODEL ?? "grok-4.20-0309-non-reasoning";

export type Msg =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };
export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };

export const usage = { calls: 0, prompt: 0, completion: 0, cached: 0 };

export async function chat(messages: Msg[], tools: unknown[], timeoutMs = 12000): Promise<{ content: string; toolCalls: ToolCall[] }> {
  const token = apiKey();
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    signal: AbortSignal.timeout(timeoutMs),
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ model: MODEL, messages, tools, temperature: 0 }),
  });
  if (!res.ok) throw new Error(`grok HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data: any = await res.json();
  const u = data.usage ?? {};
  usage.calls++; usage.prompt += u.prompt_tokens ?? 0; usage.completion += u.completion_tokens ?? 0; usage.cached += u.prompt_tokens_details?.cached_tokens ?? 0;
  const m = data.choices?.[0]?.message ?? {};
  return { content: String(m.content ?? ""), toolCalls: Array.isArray(m.tool_calls) ? m.tool_calls : [] };
}

export async function tts(text: string, lang: "zh" | "en"): Promise<Buffer> {
  const token = apiKey();
  const r = await fetch(`${BASE}/tts`, {
    method: "POST",
    signal: AbortSignal.timeout(20000),
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ text, language: lang === "zh" ? "zh" : "en", voice: process.env.ORDER17_VOICE ?? "ara" }),
  });
  if (!r.ok) throw new Error(`tts HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
