import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.ORDER17_DATA = mkdtempSync(join(tmpdir(), "o17wa-"));
const { seedMenu } = await import("../lib/store.ts");
const { priceCart, yuan } = await import("../lib/pricing.ts");
const { rules } = await import("../lib/agent.ts");
const { waiterTurn, intentOf, readBack, spokenMoney } = await import("../lib/waiter.ts");
const { ownerAnalytics, totalsOf } = await import("../lib/analytics.ts");
const { sampleHistory, cstDayOf, cstDayStart } = await import("../lib/sample.ts");
const { check } = await import("../lib/guard.ts");
import type { ChatIn } from "../lib/agent.ts";
import type { Order } from "../lib/types.ts";

const menu = seedMenu();
const picks = { recommended: ["yuzi-zhajiang", "set-solo"], popular: ["lu-egg"] };
const offline = async (c: ChatIn) => rules(menu, c);
const turn = (q: string, extra: Record<string, unknown> = {}) => waiterTurn(menu, { q, lang: "zh", lines: [], mode: "dine", modeSet: false, stage: "order", expectedTotal: null, table: 4, history: [], ...extra } as any, picks, offline);

let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

test("服务员：念出来的合计 = 程序按菜单算的合计（2000 个随机购物车）", () => {
  const avail = menu.items.flatMap((i) => i.specs.map((s) => ({ itemId: i.id, specId: s.id })));
  for (let k = 0; k < 2000; k++) {
    const lines = Array.from({ length: 1 + Math.floor(rnd() * 5) }, () => ({ ...avail[Math.floor(rnd() * avail.length)], qty: 1 + Math.floor(rnd() * 3) }));
    const quote = priceCart(menu, lines);
    const rb = readBack(menu, lines, "dine", 4, "zh");
    assert.ok(quote.ok && rb);
    if (!quote.ok || !rb) continue;
    assert.equal(rb.total, quote.total);
    assert.ok(rb.say.includes(`一共${spokenMoney(quote.total, "zh")}`), rb.say);
    const said = rb.say.match(/一共([\d.]+)元/)![1];
    assert.equal(said, yuan(quote.total));
  }
});
test("服务员：完整对话（断网规则兜底）加菜 → 就这些 → 问堂食打包 → 念总价 → 说“对”才下单", async () => {
  const a = await turn("来一碗鱼籽炸酱面大碗，再来两个卤蛋");
  assert.deepEqual(a.lines, [{ itemId: "yuzi-zhajiang", specId: "l", qty: 1 }, { itemId: "lu-egg", specId: "std", qty: 2 }]);
  assert.ok(a.say.includes("25元"), a.say);
  assert.equal(a.place, false);
  const b = await turn("就这些", { lines: a.lines });
  assert.equal(b.stage, "mode");
  const c = await turn("在店里吃", { lines: a.lines, stage: "mode" });
  assert.equal(c.stage, "confirm"); assert.equal(c.expectedTotal, 2500); assert.ok(c.say.includes("一共25元") && c.say.includes("4号桌"), c.say);
  const d = await turn("对", { lines: a.lines, stage: "confirm", modeSet: true, expectedTotal: c.expectedTotal });
  assert.equal(d.place, true); assert.equal(d.expectedTotal, 2500);
});
test("服务员：没说“对”不下单；价格变了先重新念一遍新合计", async () => {
  const lines = [{ itemId: "lu-egg", specId: "std", qty: 1 }];
  for (const q of ["不对", "等一下", "再加一个卤蛋"]) assert.equal((await turn(q, { lines, stage: "confirm", modeSet: true, expectedTotal: 300 })).place, false, q);
  const moved = await turn("对", { lines, stage: "confirm", modeSet: true, expectedTotal: 250 });
  assert.equal(moved.place, false); assert.equal(moved.stage, "confirm"); assert.equal(moved.expectedTotal, 300); assert.ok(moved.say.includes("3元"), moved.say);
});
test("服务员：推荐先说店长推荐，再说热卖；购物车空时不能下单；说的话过红线", async () => {
  const r = await turn("有什么推荐的");
  assert.ok(r.say.startsWith("店长推荐鱼籽炸酱面和一人套餐"), r.say);
  assert.ok(r.say.includes("卤蛋"));
  assert.deepEqual(r.suggest.map((s) => s.itemId), ["yuzi-zhajiang", "set-solo", "lu-egg"]);
  assert.equal((await turn("就这些")).place, false);
  for (const x of [r, await turn("就这些")]) assert.deepEqual(check(x.say), []);
});
test("服务员：听懂的意图（中英文）", () => {
  assert.equal(intentOf("对，下单", "confirm"), "yes");
  assert.equal(intentOf("Yes, place it", "confirm"), "yes");
  assert.equal(intentOf("不对，要改", "confirm"), "no");
  assert.equal(intentOf("就这些，下单", "order"), "done");
  assert.equal(intentOf("That's all, place it", "order"), "done");
  assert.equal(intentOf("我点了什么？", "order"), "readback");
  assert.equal(intentOf("Eating here", "mode"), "mode");
  assert.equal(intentOf("来一碗鱼籽炸酱面", "order"), "ask");
  assert.equal(intentOf("对", "order"), "ask");
});

const NOW = Date.parse("2026-12-18T06:30:00Z");
const { orders: sample, hits } = sampleHistory(menu, NOW);
test("示例历史：每张单的金额都等于菜单单价 × 份数，可重复生成", () => {
  for (const o of sample) {
    for (const l of o.lines) { const sp = menu.items.find((i) => i.id === l.itemId)!.specs.find((s) => s.id === l.specId)!; assert.equal(l.unitPrice, sp.price); assert.equal(l.lineTotal, l.unitPrice * l.qty); }
    assert.equal(o.total, o.lines.reduce((s, l) => s + l.lineTotal, 0));
    assert.ok(o.sample && o.placedAt <= NOW);
  }
  assert.deepEqual(sampleHistory(menu, NOW + 1).orders.length, sample.length);
});
test("店主数据：每个数字都能从原始订单重新加出来", () => {
  const real: Order[] = [{ ...sample[sample.length - 1], id: "t1", sample: undefined, test: true, total: 999999 }, { ...sample[sample.length - 2], id: "d1", sample: undefined, demo: true }];
  const a = ownerAnalytics({ menu, orders: [...sample, ...real], hits, timingOrders: real, now: NOW });
  const today = cstDayOf(NOW), start = cstDayStart(today);
  const todayList = sample.filter((o) => o.placedAt >= start && o.placedAt <= NOW && o.status !== "cancelled");
  const revenue = todayList.reduce((s, o) => s + o.lines.reduce((t, l) => t + l.unitPrice * l.qty, 0), 0);
  assert.equal(a.todaySoFar.revenue, revenue);
  assert.equal(a.todaySoFar.orders, todayList.length);
  assert.equal(a.todaySoFar.avg, Math.round(revenue / todayList.length));
  const yStart = start - 86400_000;
  assert.deepEqual(a.yesterdaySameTime, totalsOf(sample.filter((o) => o.placedAt >= yStart && o.placedAt <= yStart + (NOW - start))));
  assert.equal(a.daily.reduce((s, d) => s + d.orders, 0), sample.filter((o) => o.placedAt >= start - 13 * 86400_000).length);
  assert.equal(a.hoursToday.reduce((s, n) => s + n, 0), todayList.length);
  const week = sample.filter((o) => o.placedAt >= start - 7 * 86400_000 && o.placedAt < start);
  const qty = new Map<string, number>(); for (const o of week) for (const l of o.lines) qty.set(l.itemId, (qty.get(l.itemId) ?? 0) + l.qty);
  assert.equal(a.best[0].qty, Math.max(...qty.values()));
  assert.equal(a.best[0].revenue, week.flatMap((o) => o.lines).filter((l) => l.itemId === a.best[0].itemId).reduce((s, l) => s + l.unitPrice * l.qty, 0));
  assert.equal(a.mixWeek.dine + a.mixWeek.take, week.length);
  assert.equal(a.soldOut.week, hits.filter((h) => h.at >= start - 7 * 86400_000 && h.at < start).length);
  assert.equal(a.counts.real, 0, "测试单和演示单不算真实订单");
  assert.equal(a.timing.n, 0, "扫码到后厨只算真实订单");
});
