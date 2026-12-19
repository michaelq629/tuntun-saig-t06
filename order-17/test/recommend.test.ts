import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.ORDER17_DATA = mkdtempSync(join(tmpdir(), "o17rec-"));
const { seedMenu } = await import("../lib/store.ts");
const { recommendedIds, cleanRecommended, popularIds, topPicks, MAX_RECOMMENDED } = await import("../lib/recommend.ts");
const { priceCart } = await import("../lib/pricing.ts");
import type { Menu, Order } from "../lib/types.ts";

const NOW = Date.parse("2026-12-18T12:00:00Z");
function order(lines: [string, string, number][], extra: Partial<Order> = {}): Order {
  const p = priceCart(seedMenu(), lines.map(([itemId, specId, qty]) => ({ itemId, specId, qty })));
  if (!p.ok) throw new Error("bad test order");
  return { id: Math.random().toString(36), no: "A001", day: "2026-12-18", createdAt: "", mode: "dine", table: 1, lines: p.lines, total: p.total, count: p.count, menuVersion: 1, notes: [], scannedAt: null, scanSource: "qr", placedAt: NOW - 3600_000, pushedAt: null, kitchenAt: null, status: "ready", cookingAt: null, readyAt: null, source: "tap", bigMode: false, taps: null, lang: "zh", secret: "", customerRef: null, ...extra };
}

test("店长推荐：按店主排的顺序；下架、售罄、重复的去掉", () => {
  const menu: Menu = { ...seedMenu(), recommended: ["lu-egg", "set-solo", "lu-egg", "beef-yuzi", "plain-zhajiang"] };
  menu.items = menu.items.map((i) => (i.id === "beef-yuzi" ? { ...i, soldOut: true } : i.id === "plain-zhajiang" ? { ...i, hidden: true } : i));
  assert.deepEqual(recommendedIds(menu), ["lu-egg", "set-solo"]);
});
test("店长推荐：旧菜单文件没有这一项时用默认三道", () => {
  const menu: Menu = { ...seedMenu() };
  delete menu.recommended;
  assert.deepEqual(recommendedIds(menu), ["yuzi-zhajiang", "set-solo", "egg-wine"]);
});
test("店长推荐：保存时校验（最多 6 道、只能是菜单上的菜、格式要对）", () => {
  const menu = seedMenu();
  assert.deepEqual(cleanRecommended(menu, ["set-duo", "set-duo", "lu-egg"]), { ok: true, ids: ["set-duo", "lu-egg"] });
  assert.equal(cleanRecommended(menu, ["crayfish"]).ok, false);
  assert.equal(cleanRecommended(menu, "lu-egg").ok, false);
  assert.equal(cleanRecommended(menu, menu.items.slice(0, MAX_RECOMMENDED + 1).map((i) => i.id)).ok, false);
});
test("热卖：最近 7 天份数排前 3，至少 3 份；测试单、演示单、取消的单、7 天前的单和加料都不算", () => {
  const menu = seedMenu();
  const orders = [
    order([["reganmian-yuzi", "std", 5]]), order([["lu-egg", "std", 4]]), order([["shaomai", "std", 3]]), order([["cucumber", "std", 2]]),
    order([["set-duo", "std", 20]], { test: true }), order([["set-solo", "std", 20]], { demo: true }), order([["double-yuzi", "l", 20]], { status: "cancelled" }),
    order([["beef-yuzi", "s", 20]], { placedAt: NOW - 8 * 24 * 3600_000 }), order([["add-yuzi", "std", 9]]),
  ];
  assert.deepEqual(popularIds(menu, orders, NOW), ["reganmian-yuzi", "lu-egg", "shaomai"]);
});
test("热卖：份数一样时按菜品 id 排，结果每次一样；售罄的菜不标热卖", () => {
  const menu = seedMenu();
  const orders = [order([["shaomai", "std", 4]]), order([["lu-egg", "std", 4]])];
  assert.deepEqual(popularIds(menu, orders, NOW), ["lu-egg", "shaomai"]);
  const sold: Menu = { ...menu, items: menu.items.map((i) => (i.id === "lu-egg" ? { ...i, soldOut: true } : i)) };
  assert.deepEqual(popularIds(sold, orders, NOW), ["shaomai"]);
});
test("顾客菜单最上面：先店长推荐（店主顺序），再补不重复的热卖", () => {
  const menu: Menu = { ...seedMenu(), recommended: ["egg-wine", "yuzi-zhajiang"] };
  assert.deepEqual(topPicks(menu, ["yuzi-zhajiang", "lu-egg"]), [
    { itemId: "egg-wine", recommended: true, popular: false },
    { itemId: "yuzi-zhajiang", recommended: true, popular: true },
    { itemId: "lu-egg", recommended: false, popular: true },
  ]);
});
