import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ModelCall } from "./assist.ts";

const XAI_TOKEN_FILE = process.env.XAI_TOKEN_FILE ?? join(homedir(), "tuntun-public/data/xai-token");
const ASSIST_MODEL = process.env.CAFE_INTENT_MODEL ?? "grok-4.20-0309-non-reasoning";
const MODEL_TIMEOUT_MS = 6000;

export const callGrok: ModelCall = (messages) => grok(messages, 160);
export const callGrokView: ModelCall = (messages) => grok(messages, 400);

async function grok(messages: Parameters<ModelCall>[0], maxTokens: number) {
  if (process.env.CAFE_LLM === "off") throw new Error("model off");
  const r = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${readFileSync(XAI_TOKEN_FILE, "utf8").trim()}` },
    body: JSON.stringify({ model: ASSIST_MODEL, messages, temperature: 0, max_tokens: maxTokens, response_format: { type: "json_object" } }),
    signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(`model ${r.status}`);
  const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
  return j.choices?.[0]?.message?.content ?? "";
}
