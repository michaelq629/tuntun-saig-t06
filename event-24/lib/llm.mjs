import { readFileSync } from 'node:fs';

const BASE_URL = process.env.XAI_BASE_URL || 'https://api.x.ai/v1';
export const MODEL = process.env.EVENT_MODEL || 'grok-4.20-0309-non-reasoning';
const TIMEOUT_MS = 25_000;
const MAX_TOKENS = 1200;

function apiKey() {
  if (process.env.EVENT_NO_LLM) return '';
  if (process.env.XAI_API_KEY) return process.env.XAI_API_KEY.trim();
  if (!process.env.XAI_TOKEN_FILE) return '';
  try {
    return readFileSync(process.env.XAI_TOKEN_FILE, 'utf8').trim();
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    throw error;
  }
}

export function isLlmAvailable() {
  return Boolean(apiKey());
}

export async function chatJson(messages) {
  const key = apiKey();
  if (!key) throw new Error('LLM not configured');
  const response = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, messages, temperature: 0.4, max_tokens: MAX_TOKENS, response_format: { type: 'json_object' } }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`LLM HTTP ${response.status}`);
  const body = await response.json();
  const content = body.choices?.[0]?.message?.content ?? '';
  return JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ''));
}
