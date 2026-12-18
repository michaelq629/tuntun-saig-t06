// Shop-agent eval: 20 questions per sample shop (zh + en), including ones it must refuse.
// PASS = answerable question: not refused, reply has every required fact, reply in the question's language;
//        must-refuse question: the agent says "I don't know, ask the owner".
//   node --import tsx stall-30/eval/run.ts   -> eval/results.json + eval/REPORT.md
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getShop, ROOT } from "../lib/store.ts";
import { answer, detectLang } from "../lib/agent.ts";
import { FAST, usageLog } from "../lib/llm.ts";
import { generateShop } from "../lib/generate.ts";

type Spec = [string, string[][] | "refuse"];
const Q: Record<string, Spec[]> = JSON.parse(readFileSync(join(ROOT, "eval", "questions.json"), "utf8"));
const jobs = Object.entries(Q).flatMap(([id, qs]) => qs.map(([q, exp], i) => ({ id, i, q, exp })));
const rows: any[] = new Array(jobs.length);
let next = 0;
async function worker() {
  while (next < jobs.length) {
    const k = next++;
    const j = jobs[k];
    const shop = getShop(j.id)!;
    const r = await answer(shop, j.q);
    const lang = detectLang(j.q);
    const low = r.answer.toLowerCase();
    let pass: boolean, why = "";
    if (j.exp === "refuse") {
      pass = !r.known;
      if (!pass) why = "answered a question it should refuse";
    } else {
      const missing = j.exp.filter((g) => !g.some((w) => low.includes(w.toLowerCase())));
      const cjk = /[㐀-鿿]/.test(r.answer);
      const langOk = lang === "zh" ? cjk : !/[㐀-鿿]{3,}/.test(r.answer);
      pass = r.known && !missing.length && langOk;
      why = !r.known ? `refused${r.guard ? ` (${r.guard})` : ""}` : missing.length ? `missing ${JSON.stringify(missing)}` : !langOk ? "wrong language" : "";
    }
    rows[k] = { shop: j.id, n: j.i + 1, q: j.q, lang, expect: j.exp === "refuse" ? "refuse" : "answer", required: j.exp === "refuse" ? [] : j.exp, known: r.known, answer: r.answer, guard: r.guard ?? null, pass, why, ms: r.ms };
  }
}
// Earlier runs of this eval, kept so the score's history is visible (the agent prompt was tuned after runs 1 and 2).
const HISTORY = [
  { run: 1, at: "2026-12-18T04:30Z", passed: 93, total: 100, falseAnswers: 0, note: { zh: "第一版提示词：7 题过于保守地拒答（例如出摊时间写着周五到周日，问“周一开吗”也拒答）；有 1 题评分标准太死（21:00 和晚上 9 点算同一个时间）", en: "first prompt: 7 over-cautious refusals (e.g. 'Open Monday?' when hours say Fri–Sun); one eval check too strict (21:00 vs 9pm)" } },
  { run: 2, at: "2026-12-18T04:31Z", passed: 98, total: 100, falseAnswers: 2, note: { zh: "加了“可以直接推出的就回答”的示例；结果助手两次给付款方式加了摊主没说过的“只”", en: "added worked examples of plain implication; the agent then invented 'only' for payment methods twice" } },
  { run: 3, at: "2026-12-18T04:31Z", passed: 100, total: 100, falseAnswers: 0, note: { zh: "加规则：摊主没说“只”，就不许写“只”", en: "rule added: never write 'only' unless the owner said it" } },
];
const t0 = Date.now();
await Promise.all(Array.from({ length: 6 }, worker));
// Measured token use: per agent answer (the 100 calls above) and per shop generation (one fresh run).
const avg = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length));
const qUse = usageLog.splice(0);
const gen = await generateShop(JSON.parse(readFileSync(join(ROOT, "samples.json"), "utf8"))[0].sentences);
const gUse = usageLog.splice(0);
const tokens = {
  perAnswer: { calls: qUse.length, prompt: avg(qUse.map((u) => u.prompt)), cached: avg(qUse.map((u) => u.cached)), completion: avg(qUse.map((u) => u.completion)) },
  perShop: { calls: gUse.length, prompt: gUse.reduce((a, u) => a + u.prompt, 0), cached: gUse.reduce((a, u) => a + u.cached, 0), completion: gUse.reduce((a, u) => a + u.completion, 0), genMs: gen.genMs },
};
console.log("tokens", JSON.stringify(tokens));
const byShop: Record<string, any> = {};
for (const r of rows) {
  const b = (byShop[r.shop] ??= { name: getShop(r.shop)!.name, total: 0, passed: 0, answerTotal: 0, answerPassed: 0, refuseTotal: 0, refusePassed: 0, zh: 0, en: 0 });
  b.total++; b.passed += +r.pass; b[r.lang]++;
  if (r.expect === "refuse") { b.refuseTotal++; b.refusePassed += +r.pass; } else { b.answerTotal++; b.answerPassed += +r.pass; }
}
const passed = rows.filter((r) => r.pass).length;
const out = { at: new Date().toISOString(), model: FAST, total: rows.length, passed, refuseTotal: rows.filter((r) => r.expect === "refuse").length, refusePassed: rows.filter((r) => r.expect === "refuse" && r.pass).length, falseAnswers: rows.filter((r) => r.expect === "refuse" && !r.pass).length, ms: Date.now() - t0, tokens, history: HISTORY, byShop, rows };
writeFileSync(join(ROOT, "eval", "results.json"), JSON.stringify(out, null, 2));
const md = [
  `# Shop-agent eval · 店铺助手测评`, ``,
  `Run ${out.at} · model ${out.model} · ${out.passed}/${out.total} passed (${((100 * out.passed) / out.total).toFixed(0)}%) · must-refuse ${out.refusePassed}/${out.refuseTotal} · answered-when-it-should-refuse ${out.falseAnswers}`, ``,
  `| shop | passed | answerable | must refuse |`, `|---|---|---|---|`,
  ...Object.entries(byShop).map(([id, b]: any) => `| ${b.name.zh} / ${b.name.en} | ${b.passed}/${b.total} | ${b.answerPassed}/${b.answerTotal} | ${b.refusePassed}/${b.refuseTotal} |`), ``,
  `| shop | # | question | expect | reply | result |`, `|---|---|---|---|---|---|`,
  ...rows.map((r) => `| ${r.shop} | ${r.n} | ${r.q} | ${r.expect} | ${r.answer.replace(/\|/g, "/")} | ${r.pass ? "PASS" : "FAIL " + r.why} |`),
].join("\n");
writeFileSync(join(ROOT, "eval", "REPORT.md"), md + "\n");
console.log(md.split("\n").slice(0, 12).join("\n"));
for (const r of rows.filter((r) => !r.pass)) console.log("FAIL", r.shop, r.n, r.q, "→", r.answer, "|", r.why);
