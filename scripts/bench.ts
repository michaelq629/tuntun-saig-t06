import { loadKnowledge } from "../server/kb.ts";
import { XaiLlm, tokenSource } from "../server/llm.ts";

const know = loadKnowledge();
const llm = new XaiLlm(tokenSource()!);
const q = "How do I get to the SPU community and what can I do there?";
const facts = know.retrieve(q, 6);
const sys = "You are Tuntun, a Wuhan AI receptionist. Answer in 2-4 sentences using the numbered FACTS; put [n] after sentences that use fact n.";
for (const model of (process.argv[2] ?? "grok-4.20-0309-non-reasoning,grok-4.3,grok-4.7").split(",")) {
  const t0 = performance.now();
  try {
    const r = await llm.chat(model, [
      { role: "system", content: sys },
      { role: "system", content: "FACTS:\n" + facts.map((f, i) => `[${i + 1}] ${f.text}`).join("\n") },
      { role: "user", content: q },
    ]);
    console.log(`${model} ${Math.round(performance.now() - t0)}ms in=${r.tokensIn} cached=${r.tokensCached} out=${r.tokensOut}\n  ${r.text.replace(/\n/g, " ").slice(0, 300)}`);
  } catch (e) {
    console.log(`${model} ERR ${(e as Error).message.slice(0, 200)}`);
  }
}
