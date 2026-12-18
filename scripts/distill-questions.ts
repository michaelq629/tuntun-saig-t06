import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { llmFromEnv, MODELS } from "../server/llm.ts";

type Post = { question: string; body?: string; lang?: string; source?: string; source_url?: string };
type Out = { keep: boolean; q: string; needs: string[] };

const root = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const files = ["data/dell/out-b/ta_questions.jsonl", "data/dell/out-b/reddit_questions.jsonl", "data/phone/dianping_qa.jsonl"];

const posts = new Map<string, Post>();
for (const f of files) {
  if (!existsSync(root(f))) continue;
  for (const line of readFileSync(root(f), "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      const p = JSON.parse(line) as Post & { place?: string };
      const title = (p.question ?? "").replace(/\s*-\s*Wuhan Forum$/, "").replace(/^Title:\s*/, "").trim();
      if (!title) continue;
      const key = title.toLowerCase();
      if (!posts.has(key)) posts.set(key, { ...p, question: p.place ? `${p.place}: ${title}` : title });
    } catch {}
  }
}

const out = root("eval/real.jsonl");
const done = new Map<string, unknown>();
if (existsSync(out)) for (const l of readFileSync(out, "utf8").split("\n").filter(Boolean)) done.set((JSON.parse(l) as { from: string }).from, l);

const llm = llmFromEnv();
const rows: string[] = [...done.values()].map(String);
for (const [key, p] of posts) {
  const from = createHash("sha1").update(key).digest("hex").slice(0, 10);
  if (done.has(from)) continue;
  const prompt = `A visitor posted this on a travel forum. Rewrite it as ONE short question they would ask a Wuhan city receptionist chatbot, in the language they wrote in, keeping their real constraints (dates, budget, who they travel with, where they are). Drop names and personal details. keep=false if it is not a question a city/visitor receptionist could help with (spam, admissions fraud checks, phonebooks, news, trip reports with no question, outside Hubei).

TITLE: ${p.question}
POST: ${(p.body ?? "").slice(0, 1500)}

Reply JSON only: {"keep": bool, "q": "the question", "needs": ["short tags of the knowledge needed, e.g. airport-transfer, hotels-area, bars, visa, food, metro, sights, emergency"]}`;
  try {
    const r = await llm.chat(MODELS.fast, [{ role: "user", content: prompt }], { maxTokens: 200, temperature: 0, json: true });
    const m = r.text.match(/\{[\s\S]*\}/);
    if (!m) continue;
    const o = JSON.parse(m[0]) as Out;
    if (!o.keep || !o.q) continue;
    const row = JSON.stringify({ id: `real-${from}`, from, topic: "real", q: o.q, needs: o.needs, source: p.source ?? "", source_url: p.source_url ?? "" });
    rows.push(row);
    process.stdout.write(".");
  } catch {
    process.stdout.write("x");
  }
}
writeFileSync(out, rows.join("\n") + "\n");
console.log(`\n${rows.length} real questions in eval/real.jsonl`);
