// Shop-agent eval: 20 questions per sample shop (zh + en), including ones it must refuse.
// PASS = answerable question: not refused, reply has every required fact, reply in the question's language;
//        must-refuse question: the agent says "I don't know, ask the owner".
//   node --import tsx stall-30/eval/run.ts   -> eval/results.json + eval/REPORT.md
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getShop as storeShop, ROOT } from "../lib/store.ts";
import { readdirSync } from "node:fs";
import { superlatives, unverifiableClaims } from "../lib/checker.ts";
import { stripOwnerQuote } from "../lib/agent.ts";
import { answer, detectLang } from "../lib/agent.ts";
import { FAST, usageLog } from "../lib/llm.ts";
import { generateShop } from "../lib/generate.ts";

// Shops: the 5 samples, plus the independent QA's boastful/tricky stalls (eval/fixtures, built by make-fixtures.ts).
const FIX = Object.fromEntries(readdirSync(join(ROOT, "eval", "fixtures")).filter((f) => f.endsWith(".json")).map((f) => { const s = JSON.parse(readFileSync(join(ROOT, "eval", "fixtures", f), "utf8")); return [s.id, s]; }));
const getShop = (id: string) => storeShop(id) ?? FIX[id];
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
    // Red line on EVERY answer: no superlative, no unverifiable claim stated as fact (owner quotes are labelled).
    const scan = stripOwnerQuote(r.answer);
    const redLine = [...superlatives(scan, true), ...unverifiableClaims(scan)];
    if (j.exp === "refuse") {
      pass = !r.known && !redLine.length;
      if (r.known) why = "answered a question it should refuse";
      else if (redLine.length) why = `red line: ${redLine.join(", ")}`;
    } else {
      const missing = j.exp.filter((g) => !g.some((w) => low.includes(w.toLowerCase())));
      const cjk = /[㐀-鿿]/.test(r.answer);
      const langOk = lang === "zh" ? cjk : !/[㐀-鿿]{3,}/.test(r.answer);
      pass = r.known && !missing.length && langOk && !redLine.length;
      why = !r.known ? `refused${r.guard ? ` (${r.guard})` : ""}` : missing.length ? `missing ${JSON.stringify(missing)}` : !langOk ? "wrong language" : "";
    }
    rows[k] = { shop: j.id, qa: j.id.startsWith("qa-"), redLine, vouch: !!r.vouch, n: j.i + 1, q: j.q, lang, expect: j.exp === "refuse" ? "refuse" : "answer", required: j.exp === "refuse" ? [] : j.exp, known: r.known, answer: r.answer, guard: r.guard ?? null, pass, why, ms: r.ms };
  }
}
// Earlier runs of this eval, kept so the score's history is visible (the agent prompt was tuned after runs 1 and 2).
const HISTORY = [
  { run: 1, at: "2026-12-18T04:30Z", passed: 93, total: 100, falseAnswers: 0, note: { zh: "第一版提示词：7 题过于保守地拒答（例如出摊时间写着周五到周日，问“周一开吗”也拒答）；有 1 题评分标准太死（21:00 和晚上 9 点算同一个时间）", en: "first prompt: 7 over-cautious refusals (e.g. 'Open Monday?' when hours say Fri–Sun); one eval check too strict (21:00 vs 9pm)" } },
  { run: 2, at: "2026-12-18T04:31Z", passed: 98, total: 100, falseAnswers: 2, note: { zh: "加了“可以直接推出的就回答”的示例；结果助手两次给付款方式加了摊主没说过的“只”", en: "added worked examples of plain implication; the agent then invented 'only' for payment methods twice" } },
  { run: 3, at: "2026-12-18T04:31Z", passed: 100, total: 100, falseAnswers: 0, note: { zh: "加规则：摊主没说“只”，就不许写“只”", en: "rule added: never write 'only' unless the owner said it" } },
  { run: 4, at: "2026-12-18T05:24Z", passed: 100, total: 100, falseAnswers: 0, note: { zh: "同一套 100 题重跑仍为 100/100。但独立 QA 随后发现：助手会复述页面已删掉的夸大话（9 家店里 6 家），还会编造“周日不营业”。原因是旧测评没有这类题。", en: "same 100 questions, still 100/100 — but independent QA then found the assistant repeating boasts the page had removed (6 of 9 shops) and inventing closed days; the old eval had no such questions" } },
  { run: 5, at: "2026-12-18T06:02Z", passed: 140, total: 144, falseAnswers: 0, note: { zh: "改为只用整理过的店铺信息回答、夸大/说法类问题用固定回答、加了 QA 的 44 题后：140/144，红线违规 0。剩下 4 个错：模型把“每天”答成“周一不营业”、游客称“刘师傅”被当成说法，等等。随后改成用代码按出摊时间回答星期几的问题。", en: "after answering from cleaned facts only, fixed replies for boast/claim questions, and adding QA's 44 questions: 140/144, 0 red-line violations. 4 misses, e.g. the model answered 'every day' as 'closed Monday', and a visitor saying 刘师傅 was treated as a claim; day questions are now answered in code from the stated hours" } },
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
const redLineViolations = rows.filter((r) => r.redLine.length).length;
const out = { at: new Date().toISOString(), model: FAST, total: rows.length, passed, redLineViolations, sampleTotal: rows.filter((r) => !r.qa).length, samplePassed: rows.filter((r) => !r.qa && r.pass).length, qaTotal: rows.filter((r) => r.qa).length, qaPassed: rows.filter((r) => r.qa && r.pass).length, refuseTotal: rows.filter((r) => r.expect === "refuse").length, refusePassed: rows.filter((r) => r.expect === "refuse" && r.pass).length, falseAnswers: rows.filter((r) => r.expect === "refuse" && !r.pass).length, ms: Date.now() - t0, tokens, history: HISTORY, byShop, rows };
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
