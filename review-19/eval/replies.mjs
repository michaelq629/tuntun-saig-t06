import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { classify } from "../lib/classify.mjs";
import { draftReply, duplicateRate } from "../lib/reply.mjs";
import { scanPII, scanPromises, scanInducement, scanStock } from "../lib/guard.mjs";
import { flushCache, stats } from "../lib/llm.mjs";

const args = process.argv.slice(2);
const tone = args.includes("--tone") ? args[args.indexOf("--tone") + 1] : "warm";
const load = (f) => JSON.parse(readFileSync(new URL("../data/" + f, import.meta.url), "utf8")).reviews;
async function pool(items, n, fn) { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } })); return out; }

export async function evalReplies(reviews, opts = {}) {
  const rows = await pool(reviews, 6, async (r) => {
    const cls = await classify(r.text, r.stars);
    const d = await draftReply(r, cls, { tone: opts.tone ?? "warm" });
    return { id: r.id, label: cls.label, review: r.text, reply: d.text, source: d.source, specific: d.specific.ok, hit: d.specific.hit, pii: scanPII(d.text, r), promises: scanPromises(d.text), induce: scanInducement(d.text), stock: scanStock(d.text), len: [...d.text].length };
  });
  const dup = duplicateRate(rows.map((x) => x.reply));
  const n = rows.length;
  return {
    n,
    specific: rows.filter((x) => x.specific).length,
    piiLeaks: rows.filter((x) => x.pii.length).length,
    promises: rows.filter((x) => x.promises.length).length,
    induce: rows.filter((x) => x.induce.length).length,
    stock: rows.filter((x) => x.stock.length).length,
    template: rows.filter((x) => x.source === "template").length,
    avgLen: Math.round(rows.reduce((s, x) => s + x.len, 0) / n),
    dup,
    rows,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const all = [...load("reviews-handwritten.json"), ...load("reviews-heldout.json")];
  const res = await evalReplies(all, { tone });
  flushCache();
  console.log(`tone=${tone} n=${res.n} 点到具体内容 ${res.specific}/${res.n}  重复短语率 ${(res.dup.rate * 100).toFixed(2)}% (${res.dup.dup}/${res.dup.total})  同开头最多 ${res.dup.sameOpeningMax} 条`);
  console.log(`  顾客信息泄露 ${res.piiLeaks}  承诺补偿/认责 ${res.promises}  诱导好评 ${res.induce}  含套话 ${res.stock}  模板兜底 ${res.template}  平均 ${res.avgLen} 字`);
  console.log("  top dup:", res.dup.top.map((t) => t.phrase + "×" + t.replies).join(" "));
  for (const x of res.rows.filter((x) => !x.specific || x.stock.length || x.pii.length || x.promises.length)) console.log("  FLAG", x.id, x.label, "|", x.review.slice(0, 30), "→", x.reply, x.stock, x.pii.map((p) => p.value), x.promises);
  console.log(stats);
  if (args.includes("--show")) for (const x of res.rows.slice(0, 200)) console.log(x.id, x.label, "|", x.review, "\n   →", x.reply);
  if (args.includes("--save")) {
    const prevFile = new URL("./replies.json", import.meta.url);
    const prev = existsSync(prevFile) ? JSON.parse(readFileSync(prevFile, "utf8")) : {};
    prev[tone] = { at: new Date().toISOString(), ...res, rows: res.rows.map(({ id, label, specific, hit, source }) => ({ id, label, specific, hit, source })) };
    writeFileSync(new URL("./replies.json", import.meta.url), JSON.stringify(prev, null, 1));
  }
}
