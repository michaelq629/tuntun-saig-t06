import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { classify, ruleClassify, LABELS } from "../lib/classify.mjs";
import { flushCache, stats } from "../lib/llm.mjs";

const args = process.argv.slice(2);
const model = args.includes("--model") ? args[args.indexOf("--model") + 1] : undefined;
const noStars = args.includes("--nostars");
const ruleOnly = args.includes("--rule");
const load = (f) => JSON.parse(readFileSync(new URL("../data/" + f, import.meta.url), "utf8")).reviews;

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

export async function evaluate(reviews, opts = {}) {
  const rows = await pool(reviews, 6, async (r) => {
    const stars = opts.noStars ? null : r.stars;
    const c = opts.ruleOnly ? { label: ruleClassify(r.text, stars).label } : await classify(r.text, stars, { model: opts.model });
    return { id: r.id, text: r.text, stars: r.stars, truth: r.label, got: c.label, ok: c.label === r.label, tags: r.tags, reason: c.reason_zh, source: c.source };
  });
  const confusion = Object.fromEntries(LABELS.map((a) => [a, Object.fromEntries(LABELS.map((b) => [b, 0]))]));
  for (const x of rows) confusion[x.truth][x.got]++;
  const correct = rows.filter((x) => x.ok).length;
  const neg = rows.filter((x) => x.truth === "差评");
  const negCaught = neg.filter((x) => x.got === "差评").length;
  const byTag = {};
  for (const x of rows) for (const t of x.tags ?? []) { byTag[t] ??= { n: 0, ok: 0 }; byTag[t].n++; if (x.ok) byTag[t].ok++; }
  return { n: rows.length, correct, accuracy: correct / rows.length, negRecall: negCaught / (neg.length || 1), negN: neg.length, negCaught, confusion, byTag, misses: rows.filter((x) => !x.ok), rows };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const t0 = Date.now();
  const dev = await evaluate(load("reviews-handwritten.json"), { model, noStars, ruleOnly });
  const held = await evaluate(load("reviews-heldout.json"), { model, noStars, ruleOnly });
  flushCache();
  const tag = ruleOnly ? "rule" : (model ?? "default") + (noStars ? "-nostars" : "");
  const pct = (x) => (x * 100).toFixed(1) + "%";
  console.log(`[${tag}] 手写集 ${dev.correct}/${dev.n} = ${pct(dev.accuracy)}  差评召回 ${dev.negCaught}/${dev.negN}`);
  console.log(`[${tag}] 盲测集 ${held.correct}/${held.n} = ${pct(held.accuracy)}  差评召回 ${held.negCaught}/${held.negN}`);
  for (const m of [...dev.misses, ...held.misses]) console.log("  MISS", m.id, m.stars + "★", m.truth, "→", m.got, m.text.slice(0, 40));
  console.log("llm", stats, (Date.now() - t0) + "ms");
  if (args.includes("--save")) {
    const allFile = new URL("./accuracy.json", import.meta.url);
    const all = existsSync(allFile) ? JSON.parse(readFileSync(allFile, "utf8")) : {};
    const strip = (e) => ({ ...e, rows: e.rows.map(({ id, truth, got, ok }) => ({ id, truth, got, ok })) });
    all[tag] = { at: new Date().toISOString(), dev: strip(dev), heldout: strip(held) };
    writeFileSync(new URL("./accuracy.json", import.meta.url), JSON.stringify(all, null, 1));
  }
}
