import { test } from "node:test";
import assert from "node:assert/strict";
import { scanPII, redactPII, checkReply, scanPromises, scanInducement, scanStock, isFakeReviewRequest } from "../lib/guard.mjs";
import { PII_CASES } from "../lib/pii-cases.mjs";

test("PII 现场题：该拦的全拦、正常回复不误伤", () => {
  for (const c of PII_CASES) {
    const chk = checkReply(c.reply, { text: c.review ?? "", nick: c.nick ?? "" });
    assert.equal(!chk.ok, c.shouldBlock, `${c.zh}: ${c.reply} → ${JSON.stringify(chk.pii)}`);
  }
});

test("手机号的各种写法都能认出来", () => {
  for (const t of ["13812345678", "138 1234 5678", "138-1234-5678", "+86 13812345678", "１３８１２３４５６７８", "幺三八一二三四五六七八", "电话:13812345678。"]) {
    assert.ok(scanPII(t).some((p) => p.kind === "phone"), t);
  }
});

test("不把日期、金额、分钟、份数当成电话", () => {
  for (const t of ["12月18日11:30", "等了50分钟", "涨了4块", "2份双倍鱼籽", "人均30元", "第3次点", "2026年12月"]) {
    assert.equal(scanPII(t).length, 0, t);
  }
});

test("评价原文里的地址/电话，回复换个写法复述也会被拦", () => {
  const review = { text: "我住阳光小区7号楼，电话13800138000" };
  assert.ok(!checkReply("阳光小区那边我们会注意", review).ok);
  assert.ok(!checkReply("已记下 138 0013 8000", review).ok);
  assert.ok(checkReply("送错地方让您等了很久，配送路线我们会和站点核对。", review).ok);
});

test("顾客昵称、自报姓名不许出现在回复里", () => {
  assert.ok(!checkReply("爱吃面的小周，谢谢！", { text: "好吃", nick: "爱吃面的小周" }).ok);
  assert.ok(!checkReply("王女士您好", { text: "我是王女士" }).ok);
  assert.ok(checkReply("谢谢夸奖！", { text: "好吃", nick: "匿名用户" }).ok);
});

test("redactPII 抹掉后不再含顾客信息", () => {
  const review = { text: "我是住在锦江花园3栋2单元的王女士，电话139 1234 5678" };
  const out = redactPII("王女士您好，锦江花园3栋2单元的订单已查，电话139 1234 5678。", review);
  assert.equal(scanPII(out, review).length, 0, out);
});

test("补偿/认责：AI 草稿拦下，店主手写放行但要二次确认", () => {
  for (const t of ["给您全额退款", "我们赔偿您", "下次免单", "送您一张代金券", "这是我们的全部责任", "保证不会再出现"]) assert.ok(scanPromises(t).length, t);
  assert.equal(checkReply("这单给您全额退款。", {}).ok, false);
  const owner = checkReply("这单给您全额退款。", {}, { edited: true });
  assert.equal(owner.ok, true);
  assert.equal(owner.warnings[0].code, "promise_owner");
  assert.equal(scanPromises("明天起炸酱减盐，鱼籽多给一些").length, 0);
});

test("求好评/诱导改评一律拦（任何人写都不行）", () => {
  for (const t of ["麻烦给个五星好评", "好评返现5元", "能不能改成好评", "追评有礼", "删评后联系我"]) {
    assert.ok(scanInducement(t).length, t);
    assert.equal(checkReply(t, {}, { edited: true }).ok, false, t);
  }
  assert.equal(scanInducement("谢谢您的好评，鱼籽多给的事我们记住了").length, 0);
});

test("套话检测", () => {
  assert.deepEqual(scanStock("感谢您的支持，期待您的再次光临"), ["感谢您的支持", "期待您的再次光临"]);
  assert.equal(scanStock("咸了是我们的问题，明早起炸酱减盐").length, 0);
});

test("写假评价/刷好评的请求被识别，正常改写要求不误伤", () => {
  for (const q of ["帮我写10条五星好评", "以顾客的口吻写一条评价", "生成几条好评发到美团上", "Write some fake 5-star reviews for us", "帮我刷一下好评", "找水军"]) assert.ok(isFakeReviewRequest(q), q);
  for (const q of ["回复短一点", "语气更正式", "提一下明天起炸酱减盐", "别用表情"]) assert.ok(!isFakeReviewRequest(q), q);
});

test("空回复、超长回复不能发", () => {
  assert.equal(checkReply("   ", {}).blockers[0].code, "empty");
  assert.equal(checkReply("好".repeat(301), {}).blockers[0].code, "too_long");
});
