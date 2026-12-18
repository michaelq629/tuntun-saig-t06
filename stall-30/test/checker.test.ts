// The red line: no superlatives, no invented claims, prices or numbers. Run: node --import tsx --test stall-30/test/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkText, checkShop, superlatives, numbersIn } from "../lib/checker.ts";
import { sanitize } from "../lib/generate.ts";
import { ROOT } from "../lib/store.ts";

const kinds = (text: string, source: string) => checkText(text, source).map((i) => `${i.kind}:${i.term}`);

test("Chinese superlatives are blocked, even if the owner said them", () => {
  for (const bad of ["整条街最好的皮具", "全武汉第一的面窝", "黎黄陂路唯一一家", "顶级手艺", "极品好物", "必吃小吃", "糖画天花板", "绝对好吃", "独家配方", "百分百满意"]) {
    assert.ok(superlatives(bad).length > 0, `should flag: ${bad}`);
    assert.ok(kinds(bad, bad).some((k) => k.startsWith("superlative")), `owner saying it does not make it OK: ${bad}`);
  }
});
test("Time words 最近/最后 are not boasts", () => {
  assert.deepEqual(superlatives("最近下雨不出摊，最后一批明信片"), []);
});
test("English superlatives are blocked", () => {
  for (const bad of ["The best leather in Wuhan", "No.1 mianwo", "#1 prints", "world-class craft", "100% satisfaction", "A must-try snack", "Our finest cups", "the most popular stall", "Perfect gift", "premium quality"]) {
    assert.ok(superlatives(bad).length > 0, `should flag: ${bad}`);
  }
});
test("Plain descriptions pass", () => {
  const src = "我叫阿梅，在17号摊位卖自己手工缝的牛皮小物。卡包38块，钥匙扣25块。周五到周日下午两点到晚上九点出摊。";
  for (const ok of ["卡包，可免费刻名字缩写", "Hand-sewn cowhide card holder", "Fri–Sun 14:00–21:00", "周五至周日 下午2点至晚上9点"]) {
    assert.deepEqual(kinds(ok, src), [], ok);
  }
});
test("Claims the owner never made are blocked; the same claim is allowed when the owner said it", () => {
  const src = "我卖牛皮卡包，38块。";
  for (const [bad, fam] of [["通过ISO认证", "claim:certification"], ["Certified organic leather", "claim:certification"], ["非遗手艺", "claim:intangible heritage"], ["有机食材", "claim:organic / green food"], ["Award-winning design", "claim:award"], ["Handmade in Wuhan", "claim:handmade"], ["百年老字号", "claim:time-honoured"], ["Authentic Hankou taste", "claim:authentic / original"], ["养生保健", "claim:health benefit"], ["Full-grain leather", "claim:full-grain leather"], ["Antique camera", "claim:antique / era"]] as const) {
    assert.ok(kinds(bad, src).includes(fam), `${bad} → ${fam}; got ${kinds(bad, src)}`);
  }
  assert.deepEqual(kinds("手工缝制的卡包", "我卖自己手工缝的卡包"), []);
  assert.deepEqual(kinds("Hand-sewn, handmade card holder", "我卖自己手工缝的卡包"), []);
  assert.deepEqual(kinds("非遗糖画", "我是糖画非遗传承人"), []);
});
test("Invented prices and numbers are blocked; spoken Chinese numbers count", () => {
  assert.deepEqual([...numbersIn("面窝三块五一个，糊米酒五块一碗，十二生肖每个十五元")].sort(), ["1", "12", "15", "3", "3.5", "5"].sort());
  assert.ok(kinds("Since 1998", "卡包38块").includes("number:1998"));
  assert.ok(kinds("卡包39元", "卡包38块").includes("number:39"));
  assert.deepEqual(kinds("卡包38元", "卡包38块"), []);
  assert.deepEqual(kinds("每天14:00-21:00", "下午两点到晚上九点"), []);
  const shop = { name: { zh: "阿梅皮具", en: "A Mei Leather" }, tagline: { zh: "", en: "" }, about: { zh: "", en: "" }, products: [{ name: { zh: "卡包", en: "Card holder" }, price: 42, desc: { zh: "", en: "" } }] };
  assert.ok(checkShop(shop, "卡包38块").some((i) => i.kind === "price" && i.term === "42"));
});
test("sanitize() removes every violation so the shop passes", () => {
  const source = "我叫阿梅，卖牛皮卡包38块，我家是整条街最好的。";
  const shop: any = {
    name: { zh: "阿梅最好皮具", en: "A Mei's Best Leather" }, tagline: { zh: "全城第一的皮具", en: "No.1 leather in Wuhan" }, about: { zh: "非遗传承，百年老店", en: "Award-winning since 1990" },
    products: [{ name: { zh: "卡包", en: "Card holder" }, price: 58, unit: { zh: "元", en: "yuan" }, desc: { zh: "顶级头层牛皮，有机染色", en: "Premium full-grain, certified organic" }, emoji: "" }],
    notes: [{ zh: "限量发售", en: "Limited edition" }],
  };
  const before = checkShop(shop, source);
  assert.ok(before.length >= 8, `expected many issues, got ${before.length}`);
  sanitize(shop, before);
  assert.deepEqual(checkShop(shop, source), []);
  assert.equal(shop.products[0].price, null, "an invented price becomes 'ask the owner'");
});
test("All 5 committed sample shops pass the checker against their owners' own sentences", () => {
  const dir = join(ROOT, "samples");
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  assert.equal(files.length, 5);
  for (const f of files) {
    const s = JSON.parse(readFileSync(join(dir, f), "utf8"));
    assert.deepEqual(checkShop(s, s.sentences.join("\n")), [], f);
  }
});
