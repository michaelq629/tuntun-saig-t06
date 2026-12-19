import { readFileSync, existsSync } from 'node:fs';

const BASE_URL = process.env.XAI_BASE_URL ?? 'https://api.x.ai/v1';
export const MODEL = process.env.BOOKS18_MODEL ?? 'grok-4.20-0309-non-reasoning';
const TIMEOUT_MS = Number(process.env.BOOKS18_LLM_TIMEOUT_MS ?? 15000);

function apiKey() {
  if (process.env.XAI_API_KEY) return process.env.XAI_API_KEY;
  const file = process.env.XAI_TOKEN_FILE;
  return file && existsSync(file) ? readFileSync(file, 'utf8').trim() : '';
}

export const hasLlm = () => process.env.BOOKS18_NO_LLM !== '1' && Boolean(apiKey());

export const usage = { calls: 0, failures: 0, promptTokens: 0, completionTokens: 0 };

export async function chatJson(system, user) {
  const key = apiKey();
  if (!key) throw new Error('no xAI key');
  usage.calls += 1;
  try {
    const response = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
    });
    if (!response.ok) throw new Error(`xAI HTTP ${response.status}`);
    const data = await response.json();
    usage.promptTokens += data.usage?.prompt_tokens ?? 0;
    usage.completionTokens += data.usage?.completion_tokens ?? 0;
    return JSON.parse(String(data.choices?.[0]?.message?.content ?? '{}'));
  } catch (error) {
    usage.failures += 1;
    throw error;
  }
}

export async function speak(text, voice = 'ara') {
  const key = apiKey();
  const response = await fetch(`${BASE_URL}/tts`, {
    method: 'POST',
    signal: AbortSignal.timeout(30000),
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ text, language: 'zh', voice }),
  });
  if (!response.ok) throw new Error(`xAI TTS HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}
