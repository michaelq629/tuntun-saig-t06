// Eval fixtures: the independent QA's boastful and tricky stalls, built with the real generator, so the eval
// covers boast echoes, claims, unstated days and spoken Chinese prices. Saved to eval/fixtures/qa-<tag>.json.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateShop } from "../lib/generate.ts";
import { ROOT } from "../lib/store.ts";

const want = new Set(["A-boast-zh", "B-boast-en", "E-mixed", "G-boast-craft", "H-en-tricky", "K-hype-zh", "L-est-en", "M-antique-colloq", "N-coins"]);
const all = [...JSON.parse(readFileSync(join(ROOT, "eval", "qa-shops.json"), "utf8")), ...JSON.parse(readFileSync(join(ROOT, "eval", "qa-shops2.json"), "utf8"))].filter((x: any) => want.has(x.tag));
await Promise.all(all.map(async (x: any) => {
  const g = await generateShop(x.s);
  const id = "qa-" + x.tag.split("-")[0].toLowerCase();
  const shop = { ...g, id, extraFacts: [], createdAt: new Date().toISOString(), liveMs: null };
  writeFileSync(join(ROOT, "eval", "fixtures", `${id}.json`), JSON.stringify(shop, null, 2));
  const f = (b: any) => `${b.zh} | ${b.en}`;
  console.log(`\n## ${id} ${x.tag}: ${f(g.name)} | hours ${f(g.hours)}`);
  for (const p of g.products) console.log(`  P ${f(p.name)} ¥${p.price} /${f(p.unit)} desc: ${f(p.desc)}`);
  for (const n of g.notes) console.log(`  N ${f(n)}`);
  for (const c of g.claims) console.log(`  C ${f(c)}`);
  console.log(`  first draft: ${(g.check.firstDraft ?? []).map((i) => i.kind + ":" + i.term).join(", ")}  removed: ${g.check.removed.map((i) => i.kind + ":" + i.term).join(", ")}`);
}));
