import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ask, type Deps } from "../server/answer.ts";
import { AnswerCache } from "../server/cache.ts";
import { Caps } from "../server/caps.ts";
import { loadKnowledge } from "../server/kb.ts";
import { llmFromEnv } from "../server/llm.ts";
import type { Turn } from "../server/types.ts";

type Conv = { id: string; lang?: string; turns: string[] };
type Step = { q: string; answer: string; tier: string; ms: number; costUsd: number; trip?: string; facts?: string[] };

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const file = process.argv[2];
if (!file) throw new Error("usage: conv.ts <file.jsonl>");
const name = (file.split("/").pop() ?? "conv").replace(/\.jsonl$/, "");
const convs = readFileSync(file, "utf8")
  .split("\n")
  .filter((l) => l.trim())
  .map((l) => JSON.parse(l) as Conv);

const know = loadKnowledge();
const deps: Deps = {
  know,
  cache: new AnswerCache(know.kb.faq),
  llm: llmFromEnv(),
  caps: new Caps({ perPersonDay: 1e6, perPersonMinute: 1e6, perIpDay: 1e6, perIpMinute: 1e6, siteDay: 1e6, voiceSecondsPerPersonDay: 0, voiceSecondsSiteDay: 0 }),
  stats: null,
};

const out: { id: string; lang?: string; steps: Step[] }[] = [];
const queue = [...convs];
const worker = async () => {
  for (let c = queue.shift(); c; c = queue.shift()) {
    const history: Turn[] = [];
    const steps: Step[] = [];
    for (const q of c.turns) {
      const a = await ask(deps, { q, person: `conv-${c.id}`, history: history.slice(-6), withFacts: true });
      steps.push({
        q,
        answer: a.text,
        tier: a.tier,
        ms: a.ms,
        costUsd: a.costUsd ?? 0,
        ...(a.trip ? { trip: a.trip.days.map((d) => `Day ${d.day} ${(d.areas?.length ? d.areas : [d.area]).join(" → ")}: ${d.stops.map((s) => `${s.time} ${s.nameZh || s.nameEn}`).join(", ")}`).join(" | ") } : {}),
        facts: a.facts,
      });
      history.push({ role: "user", content: q }, { role: "assistant", content: a.text.replace(/\[\d+\]/g, "") });
    }
    out.push({ id: c.id, lang: c.lang, steps });
    console.log(`${c.id}: ${steps.map((s) => s.tier).join(" → ")}`);
  }
};
await Promise.all(Array.from({ length: 4 }, worker));
out.sort((a, b) => a.id.localeCompare(b.id));
mkdirSync(here("./results"), { recursive: true });
const at = new Date().toISOString();
const path = here(`./results/${name}-${at.replace(/[:.]/g, "-")}.json`);
writeFileSync(path, JSON.stringify({ at, kb: know.kb.version, convs: out }, null, 1));
console.log(path);
