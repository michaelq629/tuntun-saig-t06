import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store, sha } from "../lib/store.mjs";

let store;
beforeEach(() => {
  store = new Store(join(mkdtempSync(join(tmpdir(), "r19-")), "state.json"));
  store.load(() => ({ reviews: [
    { id: "a", platform: "美团外卖", text: "面坨了，我住阳光小区7号楼", nick: "小***鱼", cls: { label: "差评" }, draft: { text: "面坨了是我们没做好，出餐流程我们今天就查。" }, status: "pending" },
    { id: "b", platform: "饿了么", text: "好吃", nick: "匿名用户", cls: { label: "好评" }, draft: { text: "鱼籽合口味就好！" }, status: "pending" },
  ], sent: [], audit: [], alerts: [], settings: {} }));
});

test("没有 confirm=true 不发", () => {
  for (const body of [{}, { text: "x" }, { text: "鱼籽合口味就好！", confirm: "true" }, { text: "鱼籽合口味就好！", confirm: 1 }, null]) {
    const r = store.approve("b", body);
    assert.equal(r.ok, false);
    assert.equal(r.status, 403);
  }
  assert.equal(store.sent.length, 0);
});

test("店主确认后才发，发出记录带确认人、时间和文字指纹", () => {
  const r = store.approve("b", { text: "鱼籽合口味就好！", confirm: true });
  assert.equal(r.ok, true);
  assert.equal(store.sent.length, 1);
  const s = store.sent[0];
  assert.equal(s.approvedBy, "店主");
  assert.ok(s.approvedAt);
  assert.equal(s.textHash, sha("鱼籽合口味就好！"));
  assert.equal(s.edited, false);
  assert.equal(store.find("b").status, "sent");
});

test("店主改过的文字照样要过安全闸", () => {
  assert.equal(store.approve("a", { text: "阳光小区7号楼的订单我们查了", confirm: true }).code, "pii");
  assert.equal(store.approve("a", { text: "麻烦给个好评", confirm: true }).code, "induce");
  assert.equal(store.approve("a", { text: "", confirm: true }).code, "empty");
  assert.equal(store.sent.length, 0);
});

test("店主手写补偿：第一次 428 要求再确认，确认后才发", () => {
  const r1 = store.approve("a", { text: "这单给您退款，抱歉。", confirm: true });
  assert.equal(r1.status, 428);
  assert.equal(store.sent.length, 0);
  const r2 = store.approve("a", { text: "这单给您退款，抱歉。", confirm: true, ownerAck: ["promise"] });
  assert.equal(r2.ok, true);
  assert.equal(store.sent[0].edited, true);
});

test("不能重复发，不存在的评价不能发", () => {
  store.approve("b", { text: "鱼籽合口味就好！", confirm: true });
  assert.equal(store.approve("b", { text: "鱼籽合口味就好！", confirm: true }).status, 409);
  assert.equal(store.approve("zzz", { text: "x", confirm: true }).status, 404);
  assert.equal(store.sent.length, 1);
});

test("sendToPlatform 绕过 approve 直接调用会被拒绝", () => {
  const r = store.find("b");
  assert.throws(() => store.sendToPlatform({ text: "hi", approvedBy: "AI", approvedAt: new Date().toISOString(), textHash: sha("hi") }, r));
  assert.throws(() => store.sendToPlatform({ text: "hi", approvedBy: "店主", textHash: sha("hi") }, r));
  assert.throws(() => store.sendToPlatform({ text: "hi", approvedBy: "店主", approvedAt: "x", textHash: sha("tampered") }, r));
  assert.equal(store.sent.length, 0);
});

test("每次被拦都记进审计日志", () => {
  store.approve("a", {});
  store.approve("a", { text: "13800138000", confirm: true });
  assert.equal(store.audit.filter((x) => x.type === "refused").length, 2);
});

test("一键确认好评：没带 confirm=true 一条都不发", () => {
  const out = store.approvePositiveBatch({ items: [{ id: "b", text: "鱼籽合口味就好！" }] });
  assert.equal(out.status, 403);
  assert.equal(store.sent.length, 0);
  assert.equal(store.find("b").status, "pending");
});

test("一键确认好评：混进来的差评被拒，好评逐条走 approve() 发出", () => {
  const out = store.approvePositiveBatch({ confirm: true, items: [{ id: "a", text: "面坨了是我们没做好，出餐流程我们今天就查。" }, { id: "b", text: "鱼籽合口味就好！" }] });
  assert.equal(out.sent, 1);
  assert.equal(out.results.find((x) => x.id === "a").code, "batch_only_good");
  assert.equal(store.find("a").status, "pending");
  assert.equal(store.sent[0].reviewId, "b");
  assert.equal(store.sent[0].approvedBy, "店主");
});

test("一键确认好评：每条仍过安全闸，夹带手机号的那条发不出去", () => {
  const out = store.approvePositiveBatch({ confirm: true, items: [{ id: "b", text: "鱼籽合口味就好！有事打13800138000" }] });
  assert.equal(out.sent, 0);
  assert.equal(out.results[0].status, 422);
});
