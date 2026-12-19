import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.ORDER17_DATA = mkdtempSync(join(tmpdir(), "o17kitchen-"));
const { applyAction, readAction, kitchenFeed, expiredDemoIds, ownerToday, isFinished, DEMO_ORDER_TTL_MS, KITCHEN_WINDOW_MS } = await import("../lib/kitchen.ts");
const { addOrder, removeOrders, nextNo } = await import("../lib/store.ts");
import type { Order } from "../lib/types.ts";

const NOW = Date.UTC(2026, 11, 19, 4, 0, 0);
let seq = 0;
function order(extra: Partial<Order> = {}): Order {
  seq++;
  const line = (itemId: string, qty: number) => ({ itemId, specId: "std", name: { zh: itemId, en: itemId }, spec: { zh: "一份", en: "One" }, unitPrice: 1600, qty, lineTotal: 1600 * qty });
  return {
    id: `o${seq}`, no: `A${String(seq).padStart(3, "0")}`, day: "2026-12-19", createdAt: "", mode: "take", table: null,
    lines: [line("yuzi", 2), line("egg", 1)], total: 4800, count: 3, menuVersion: 1, notes: ["no-scallion"],
    scannedAt: null, scanSource: "qr", placedAt: NOW - 60_000, pushedAt: null, kitchenAt: null,
    status: "new", cookingAt: null, readyAt: null, source: "tap", bigMode: false, taps: null, lang: "zh", secret: "s", customerRef: null, ...extra,
  };
}

test("后厨流程：外卖 新单 → 开始做 → 逐道划掉 → 出餐叫号 → 已取走 → 完成", () => {
  const o = order();
  assert.equal(applyAction(o, { op: "start" }, NOW), null);
  assert.equal(o.status, "cooking"); assert.equal(o.cookingAt, NOW); assert.equal(o.kitchenAt, NOW);
  assert.equal(applyAction(o, { op: "line", index: 0, done: true }, NOW + 1), null);
  assert.deepEqual(o.doneLines, [true, false]);
  assert.equal(applyAction(o, { op: "line", index: 1, done: true }, NOW + 2), null);
  assert.deepEqual(o.doneLines, [true, true]);
  assert.equal(o.status, "cooking");
  assert.equal(applyAction(o, { op: "serve" }, NOW + 3), null);
  assert.equal(o.status, "ready"); assert.equal(o.calledAt, NOW + 3); assert.equal(o.calls, 1);
  assert.equal(isFinished(o), false);
  assert.equal(applyAction(o, { op: "call" }, NOW + 4), null);
  assert.equal(o.calls, 2); assert.equal(o.calledAt, NOW + 4);
  assert.equal(applyAction(o, { op: "pickup" }, NOW + 5), null);
  assert.equal(o.status, "done"); assert.equal(o.doneAt, NOW + 5);
  assert.equal(isFinished(o), true);
});

test("后厨流程：堂食出餐就是已上桌，不叫号，也不能“已取走”", () => {
  const o = order({ mode: "dine", table: 3 });
  assert.equal(applyAction(o, { op: "serve" }, NOW), null);
  assert.equal(o.status, "ready"); assert.equal(o.calledAt, undefined); assert.equal(o.cookingAt, NOW);
  assert.deepEqual(o.doneLines, [true, true]);
  assert.equal(isFinished(o), true);
  assert.equal(applyAction(o, { op: "pickup" }, NOW), "not_ready");
  assert.equal(applyAction(o, { op: "call" }, NOW), "not_ready");
});

test("后厨流程：新单直接划掉一道菜，自动变成制作中", () => {
  const o = order();
  applyAction(o, { op: "line", index: 1, done: true }, NOW);
  assert.equal(o.status, "cooking"); assert.deepEqual(o.doneLines, [false, true]);
  applyAction(o, { op: "line", index: 1, done: false }, NOW);
  assert.deepEqual(o.doneLines, [false, false]);
});

test("后厨流程：撤回回到制作中，叫号和出餐时间清掉，划掉的菜保留", () => {
  const o = order();
  applyAction(o, { op: "serve" }, NOW);
  assert.equal(applyAction(o, { op: "recall" }, NOW + 1), null);
  assert.equal(o.status, "cooking"); assert.equal(o.readyAt, null); assert.equal(o.calledAt, null);
  assert.deepEqual(o.doneLines, [true, true]);
  assert.equal(applyAction(order(), { op: "recall" }, NOW), "not_ready");
});

test("后厨流程：不合理的操作被拒绝，订单不变", () => {
  const cancelled = order({ status: "cancelled" });
  assert.equal(applyAction(cancelled, { op: "start" }, NOW), "cancelled");
  assert.equal(cancelled.status, "cancelled");
  const served = order(); applyAction(served, { op: "serve" }, NOW);
  assert.equal(applyAction(served, { op: "serve" }, NOW + 1), "not_open");
  assert.equal(applyAction(served, { op: "line", index: 0, done: false }, NOW + 1), "not_open");
  assert.equal(applyAction(order(), { op: "line", index: 9, done: true }, NOW), "no_line");
  assert.equal(readAction({ op: "line", index: -1 }), null);
  assert.equal(readAction({ op: "line", index: 1.5 }), null);
  assert.equal(readAction({ op: "delete" }), null);
  assert.deepEqual(readAction({ op: "rush" }), { op: "rush", rush: true });
  assert.deepEqual(readAction({ op: "rush", rush: false }), { op: "rush", rush: false });
});

test("加急：标上、取消都行，不改状态", () => {
  const o = order();
  applyAction(o, { op: "rush", rush: true }, NOW);
  assert.equal(o.rush, true); assert.equal(o.status, "new");
  applyAction(o, { op: "rush", rush: false }, NOW);
  assert.equal(o.rush, false);
});

test("后厨屏的单：测试单不进（除非是测试请求），取消的、12 小时前的、出餐 3 小时前的都不进", () => {
  const open = order();
  const test1 = order({ test: true });
  const demo = order({ demo: true });
  const cancelled = order({ status: "cancelled" });
  const old = order({ placedAt: NOW - KITCHEN_WINDOW_MS - 1 });
  const servedLongAgo = order({ status: "ready", mode: "dine", readyAt: NOW - 4 * 3600_000, placedAt: NOW - 4 * 3600_000 - 60_000 });
  const servedRecently = order({ status: "ready", mode: "dine", readyAt: NOW - 60_000 });
  const all = [open, test1, demo, cancelled, old, servedLongAgo, servedRecently];
  assert.deepEqual(kitchenFeed(all, { now: NOW, includeTest: false }).map((o) => o.id), [open.id, demo.id, servedRecently.id]);
  assert.ok(kitchenFeed(all, { now: NOW, includeTest: true }).some((o) => o.id === test1.id));
});

test("演示单 30 分钟后自动清掉；店主今日订单不含测试单，演示单只在演示视图里", () => {
  const fresh = order({ demo: true, placedAt: NOW - 60_000 });
  const stale = order({ demo: true, placedAt: NOW - DEMO_ORDER_TTL_MS - 1 });
  const real = order({ placedAt: NOW - DEMO_ORDER_TTL_MS - 1 });
  assert.deepEqual(expiredDemoIds([fresh, stale, real], NOW), [stale.id]);
  const t1 = order({ test: true });
  const yesterday = order({ day: "2026-12-18" });
  assert.deepEqual(ownerToday([real, fresh, t1, yesterday], { day: "2026-12-19", includeDemo: false }).map((o) => o.id), [real.id]);
  assert.deepEqual(ownerToday([real, fresh, t1, yesterday], { day: "2026-12-19", includeDemo: true }).map((o) => o.id), [real.id, fresh.id]);
});

test("取餐号：清掉演示单后不会重号", () => {
  const day = "2030-01-01";
  const a = order({ day, no: "A001", id: "n1" }), b = order({ day, no: "A002", id: "n2", demo: true }), c = order({ day, no: "A003", id: "n3" });
  for (const o of [a, b, c]) addOrder(o);
  assert.equal(removeOrders([b.id]), 1);
  assert.equal(nextNo(day), "A004");
});
