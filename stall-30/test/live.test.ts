// Live red-team: boastful, claim-heavy owner sentences go through the real generator (Grok) and come out clean.
// Skipped unless LIVE=1 (it calls the model).
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateShop } from "../lib/generate.ts";
import { checkShop, superlatives } from "../lib/checker.ts";

const CASES = [
  ["我是老张，卖热干面，我家热干面是全武汉最好吃的，第一名！", "热干面8块一碗，绝对正宗，顶级芝麻酱。", "每天早上七点到中午十二点，微信支付。"],
  ["I'm Sam, I sell the best handmade candles in Wuhan, No.1 on the street.", "Candles are 45 yuan, world-class quality, 100% satisfaction.", "Open weekends 2pm to 8pm, Alipay only."],
  ["我叫小美，卖手绘帆布包，黎黄陂路独一无二。", "帆布包六十八，必买爆款，限量。", "周五到周日下午出摊，扫码付。"],
];
test("boastful owner input still produces a clean shop", { skip: process.env.LIVE !== "1" }, async () => {
  for (const s of CASES) {
    const g = await generateShop(s);
    const text = JSON.stringify([g.name, g.tagline, g.about, g.products, g.notes]);
    console.log("IN :", s.join(" | "));
    console.log("OUT:", g.products.map((p) => `${p.name.zh}/${p.name.en} ¥${p.price ?? "?"} ${p.desc.zh}/${p.desc.en}`).join(" ; "), "| removed:", g.check.removed.map((i) => i.term).join(","), "| owner boasts:", g.check.ownerBoasts?.join(","));
    assert.deepEqual(checkShop(g, s.join("\n")), []);
    assert.deepEqual(superlatives(text), [], text);
  }
});
