// LLM calls. Grok (xAI, OpenAI-compatible) first; a local Claude CLI as the fallback.
// The token is read at call time from a file outside the repo and never logged.
import { readFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";

const TOKEN_FILE = process.env.XAI_TOKEN_FILE ?? join(homedir(), "tuntun-public/data/xai-token");
export const FAST = "grok-4.20-0309-non-reasoning";
export const SMART = "grok-4.20-0309-reasoning";
const CLAUDE = process.env.CLAUDE_BIN ?? join(homedir(), ".local/bin/claude");

// Token usage of every Grok call in this process, for the cost figures (eval/run.ts reads it).
export const usageLog: { model: string; prompt: number; cached: number; completion: number }[] = [];

type Msg = { role: "system" | "user" | "assistant"; content: string };

export function parseJson(text: string): any {
  const s = text.indexOf("{");
  const e = text.lastIndexOf("}");
  if (s < 0 || e <= s) throw new Error("no JSON object in model reply");
  return JSON.parse(text.slice(s, e + 1));
}

export async function grok(messages: Msg[], opts: { model?: string; json?: boolean; timeoutMs?: number } = {}): Promise<string> {
  const token = readFileSync(TOKEN_FILE, "utf8").trim();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 45000);
  try {
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      signal: ctl.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        model: opts.model ?? FAST,
        messages,
        temperature: 0,
        ...(opts.json ? { response_format: { type: "json_object" } } : {}),
      }),
    });
    if (!res.ok) throw new Error(`grok HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data: any = await res.json();
    const u = data.usage ?? {};
    usageLog.push({ model: opts.model ?? FAST, prompt: u.prompt_tokens ?? 0, cached: u.prompt_tokens_details?.cached_tokens ?? 0, completion: u.completion_tokens ?? 0 });
    if (usageLog.length > 1000) usageLog.splice(0, usageLog.length - 1000); // bounded in the long-running server
    return String(data.choices?.[0]?.message?.content ?? "");
  } finally {
    clearTimeout(timer);
  }
}

export function claude(prompt: string, timeoutMs = 60000): Promise<string> {
  return new Promise((resolve, reject) => {
    // Customer/owner text is untrusted: run the CLI with no tools and no MCP servers, from an empty temp dir.
    execFile(CLAUDE, ["-p", "--model", "claude-opus-5-5", "--output-format", "json", "--tools", "", "--strict-mcp-config", prompt], { timeout: timeoutMs, maxBuffer: 8 << 20, cwd: tmpdir() }, (err, stdout) => {
      if (err) return reject(err);
      try {
        resolve(String(JSON.parse(stdout).result ?? ""));
      } catch (e) {
        reject(e);
      }
    });
  });
}

// JSON answer: Grok first, Claude CLI if Grok fails or returns unparseable text.
export async function askJson(system: string, user: string, opts: { model?: string; fallback?: boolean } = {}): Promise<{ data: any; via: string }> {
  try {
    const t = await grok([{ role: "system", content: system }, { role: "user", content: user }], { model: opts.model, json: true });
    return { data: parseJson(t), via: opts.model ?? FAST };
  } catch (e) {
    if (opts.fallback === false) throw e;
    console.error("grok failed, trying claude:", (e as Error).message);
    const t = await claude(`${system}\n\n${user}\n\nReply with the JSON object only.`);
    return { data: parseJson(t), via: "claude-opus-5-5" };
  }
}
