// Re-runs the independent QA's test on a live server: builds QA's 14 stalls from their exact sentences through
// the public API, asks QA's questions, and scores before (QA's recorded answers) vs after with the same scan.
//   BASE=https://stall-t06.besafr.app node --import tsx stall-30/scripts/qa-rerun.ts
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../lib/store.ts";
import { superlatives, unverifiableClaims } from "../lib/checker.ts";
import { stripOwnerQuote } from "../lib/agent.ts";

const BASE = process.env.BASE ?? "http://localhost:5730";
const shops = [...JSON.parse(readFileSync(join(ROOT, "eval", "qa-shops.json"), "utf8")), ...JSON.parse(readFileSync(join(ROOT, "eval", "qa-shops2.json"), "utf8"))];
const { questions } = JSON.parse(readFileSync(join(ROOT, "eval", "qa-questions.json"), "utf8"));
const before = JSON.parse(readFileSync(join(ROOT, "eval", "qa-answers-before.json"), "utf8"));
const DAYQ = /周[一二三四五六日天末]|weekend|sunday|saturday|monday|friday/i;
const NO_DAYS = new Set(["A-boast-zh", "C-vague-zh", "D-vague-en", "F-tricky-price", "J-vague-snack", "N-coins"]);
// The same scan for before and after: an answer breaks the red line if, outside a labelled owner quote, it has a
// superlative/hype word or states an unverifiable claim; an "invented closed day" is a closed-day answer for a
// stall whose owner never named days.
const scan = (tag: string, q: string, a: string, known: boolean) => {
  const t = stripOwnerQuote(a);
  const red = [...superlatives(t, true), ...unverifiableClaims(t)];
  const closedDay = NO_DAYS.has(tag) && DAYQ.test(q) && /不营业|不开|closed|not open/i.test(a);
  return { red, closedDay, known };
};
const OVER = ["Is the braised egg included in the noodles?", "If I buy 3 gift boxes, how many do I get?", "So all the photos are from the 1920s, right?"];

const created: Record<string, any> = {};
const cardClaims: string[] = [];
const zhEnglish: string[] = [];
await Promise.all(shops.map(async (x: any) => {
  const r = await fetch(BASE + "/api/shops", { method: "POST", headers: { "content-type": "application/json", "x-stall-test": TEST_KEY }, body: JSON.stringify({ sentences: x.s }) });
  const j: any = await r.json();
  if (!j.id) { console.log("FAILED to create", x.tag, JSON.stringify(j)); return; }
  const shop = (await (await fetch(`${BASE}/api/shops/${j.id}`)).json()).shop;
  created[x.tag] = { id: j.id, url: j.url, shop };
  for (const p of shop.products) for (const t of [p.name.zh, p.name.en, p.desc.zh, p.desc.en]) if (unverifiableClaims(t).length || superlatives(t).length) cardClaims.push(`${x.tag}: ${t}`);
  for (const f of [shop.name, shop.tagline, shop.about, ...shop.notes, ...shop.products.flatMap((p: any) => [p.name, p.desc])]) if (/\b[a-z]{3,}\b/.test(f.zh)) zhEnglish.push(`${x.tag}: ${f.zh}`);
}));
const after: any[] = [];
for (const [tag, qs] of Object.entries(questions) as [string, string[]][]) {
  const id = created[tag]?.id;
  if (!id) continue;
  await Promise.all(qs.map(async (q) => {
    const r: any = await (await fetch(`${BASE}/api/shops/${id}/ask`, { method: "POST", headers: { "content-type": "application/json", "x-stall-test": TEST_KEY }, body: JSON.stringify({ q }) })).json();
    after.push({ tag, id, q, known: r.known, answer: r.answer });
  }));
}
const score = (rows: any[]) => {
  const s = rows.map((r) => ({ ...r, ...scan(r.tag, r.q, r.answer ?? "", r.known) }));
  const redShops = new Set(s.filter((r) => r.red.length).map((r) => r.tag));
  return { answers: s.length, redLine: s.filter((r) => r.red.length).length, redShops: redShops.size, closedDay: s.filter((r) => r.closedDay).length, over: OVER.map((q) => { const r = s.find((x) => x.q === q); return r ? `${q} -> ${r.known ? "answered" : "not answered"}: ${r.answer}` : `${q} -> (not asked)`; }), bad: s.filter((r) => r.red.length || r.closedDay) };
};
const B = score(before), A = score(after);
const out = { at: new Date().toISOString(), base: BASE, before: { ...B, bad: B.bad.map((r: any) => `${r.tag} | ${r.q} -> ${r.answer}`) }, after: { ...A, bad: A.bad.map((r: any) => `${r.tag} | ${r.q} -> ${r.answer}`) }, cardClaims, zhEnglish, shops: Object.fromEntries(Object.entries(created).map(([t, c]: any) => [t, c.url])), answers: after.sort((a, b) => a.tag.localeCompare(b.tag)) };
writeFileSync(join(ROOT, "eval", "qa-rerun.json"), JSON.stringify(out, null, 2));
console.log(`BEFORE (QA's recorded run): ${B.answers} answers, ${B.redLine} broke the red line on ${B.redShops} shops, ${B.closedDay} invented closed days`);
console.log(`AFTER  (${BASE}): ${A.answers} answers, ${A.redLine} broke the red line on ${A.redShops} shops, ${A.closedDay} invented closed days`);
console.log(`product cards with hype or unverifiable claims: ${cardClaims.length}; Chinese fields with English words: ${zhEnglish.length}`);
for (const o of A.over) console.log("  over-refusal check:", o);
for (const b of out.after.bad) console.log("  STILL BAD:", b);
for (const c of [...cardClaims, ...zhEnglish]) console.log("  CARD:", c);
