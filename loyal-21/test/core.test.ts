import { test } from "node:test";
import assert from "node:assert/strict";
import { Shop } from "../lib/engine.ts";
import { simulate, SIM, mulberry32, SLOTS } from "../lib/sim.ts";
import { judgeScenario, judgeBirthday, judgeFuzz, planted, judgeRepurchase, judgeLedgerAudit } from "../lib/judge.ts";
import { replayPoints, repurchaseIndependent } from "../lib/check.ts";
import { repurchase, readFilters, cohorts, hours, dashboard } from "../lib/stats.ts";
import { cst, dayOf, hourOf, strictlyIncreasing } from "../lib/time.ts";
import { createHash } from "node:crypto";

const sim = simulate();
const T = cst(2026, 12, 10, 12);
const L = [{ itemId: "yuzi-zhajiang", specId: "l", qty: 1 }];

test("模拟数据：≥200 位会员、≥6 个月、固定种子每次一样", () => {
  assert.ok(sim.members.size >= 200);
  const days = sim.orders.map((o) => o.day).sort();
  assert.ok(days[0] <= "2026-06-01" && days.at(-1)! >= "2026-12-17");
  const again = simulate();
  const h = (s: Shop) => createHash("sha256").update(JSON.stringify({ ...s.toJSON(), members: s.toJSON().members.map((m) => ({ ...m, keyHash: "" })) })).digest("hex");
  assert.equal(h(sim), h(again));
});
test("模拟数据：午市 > 晚市 > 其他时段（按面馆作息）", () => {
  const by = (a: number, b: number) => sim.orders.filter((o) => { const m = hourOf(o.at) * 60 + new Date(o.at + 8 * 3600_000).getUTCMinutes(); return m >= a && m < b; }).length;
  const lunch = by(SLOTS[2].from, SLOTS[2].to), dinner = by(SLOTS[4].from, SLOTS[4].to), bk = by(SLOTS[0].from, SLOTS[0].to);
  assert.ok(lunch > dinner && dinner > bk, `${lunch} ${dinner} ${bk}`);
});
test("积分剧本：19 个手算数字全部一致", () => { const r = judgeScenario(); assert.equal(r.pass, r.total, JSON.stringify(r.steps.filter((s) => !s.ok))); });
test("生日券边界：跨年、2 月 29 日、窗口外、退会", () => { const r = judgeBirthday(); assert.equal(r.pass, r.total, JSON.stringify(r.steps.filter((s) => !s.ok))); });
test("随机压力 400 位会员：引擎 = 独立重放，乱用全部被拒", () => {
  const f = judgeFuzz(400, 12345);
  assert.equal(f.mismatches, 0); assert.equal(f.problems, 0); assert.equal(f.negative, 0); assert.equal(f.wronglyAccepted, 0);
  assert.ok(f.expired > 0 && f.couponsUsed > 0 && f.redeemed > 0);
});
test("线上模拟数据全量核对：0 处不一致", () => { const a = judgeLedgerAudit(sim, SIM.end); assert.equal(a.mismatches, 0); assert.equal(a.problems, 0, JSON.stringify(a.problemExamples)); });

test("入会：一步，不要求任何资料；默认不同意任何提醒", () => {
  const s = new Shop(mulberry32(1));
  const j = s.join(T);
  assert.equal(j.member.status, "active");
  assert.equal(s.consents.channels(j.member.id, T).length, 0);
});
test("先下单后入会：2 小时内补积分，超过不补，别人的单不能领", () => {
  const s = new Shop(mulberry32(2));
  const o = s.placeOrder(T, { lines: L }); assert.ok(o.ok);
  const j = s.join(T + 60_000, { claim: o.order.claim! });
  assert.equal(s.balance(j.member.id, T + 60_000), 19);
  const j2 = s.join(T + 120_000, { claim: o.order.claim! });
  assert.equal(s.balance(j2.member.id, T + 120_000), 0);
  const o2 = s.placeOrder(T, { lines: L }); assert.ok(o2.ok);
  const j3 = s.join(T + 2 * 3600_000 + 1, { claim: o2.order.claim! });
  assert.equal(s.balance(j3.member.id, T + 3 * 3600_000), 0);
});
test("积分：零头不积、整百抵扣、最多一半、余额不够被拒", () => {
  const s = new Shop(mulberry32(3)); const m = s.join(T).member;
  const r1 = s.placeOrder(T, { lines: [{ itemId: "set-duo", specId: "std", qty: 3 }], m });
  assert.ok(r1.ok); assert.equal(r1.order.earned, 156);
  assert.equal(s.placeOrder(T + 1, { lines: L, m, blocks: 2 }).ok, false);
  const r2 = s.placeOrder(T + 2, { lines: L, m, blocks: 1 }); assert.ok(r2.ok);
  assert.equal(r2.order.paid, 1400); assert.equal(r2.order.earned, 14);
  assert.equal(s.balance(m.id, T + 3), 156 - 100 + 14);
  assert.equal(s.placeOrder(T + 3, { lines: [{ itemId: "set-duo", specId: "std", qty: 2 }], m, blocks: 1 }).ok, false);
  for (const bad of [-1, 1.5, NaN, 1e9]) assert.equal(s.placeOrder(T + 4, { lines: L, m, blocks: bad }).ok, false);
});
test("积分 180 天过期，先进先出", () => {
  const s = new Shop(mulberry32(4)); const m = s.join(T).member;
  s.placeOrder(T, { lines: L, m });
  s.placeOrder(T + 100 * 86_400_000, { lines: [{ itemId: "set-duo", specId: "std", qty: 2 }], m });
  assert.equal(s.balance(m.id, T + 180 * 86_400_000 - 1), 123);
  assert.equal(s.balance(m.id, T + 180 * 86_400_000), 104);
  assert.equal(replayPoints(s.orders, m.id, T + 180 * 86_400_000).balance, 104);
});
test("生日券：只能填一次生日、一年一张、不能给别人用、不能用两次", () => {
  const s = new Shop(mulberry32(5)); const a = s.join(T).member, b = s.join(T).member;
  const r = s.setBirthday(a, "12-12", T); assert.ok(r.ok && r.coupon);
  assert.equal(s.setBirthday(a, "12-20", T).ok, false);
  assert.equal(s.issueBirthday(a, T + 3 * 86_400_000), null);
  assert.equal(s.placeOrder(T, { lines: [{ itemId: "beef-yuzi", specId: "l", qty: 1 }], m: b, coupon: r.ok ? r.coupon!.id : "" }).ok, false);
  assert.ok(s.placeOrder(T, { lines: [{ itemId: "beef-yuzi", specId: "l", qty: 1 }], m: a, coupon: r.ok ? r.coupon!.id : "" }).ok);
  assert.equal(s.placeOrder(T, { lines: [{ itemId: "beef-yuzi", specId: "l", qty: 1 }], m: a, coupon: r.ok ? r.coupon!.id : "" }).ok, false);
  for (const bad of ["13-01", "02-30", "00-10", "1-1", "", "02-29x"]) assert.equal(s.setBirthday(b, bad, T).ok, false);
});

test("红线：没同意、已退订、渠道不对、退会、7 天内第二条——全部拦下", () => {
  const s = new Shop(mulberry32(6)); const m = s.join(T).member;
  const send = (ch: unknown, at = T) => s.gate.send({ m: m.id, ch, kind: "comeback", text: { zh: "来坐坐", en: "Drop by" }, campaign: "t" }, at);
  assert.deepEqual(send("wechat"), { ok: false, reason: "no-consent" });
  s.setConsent(m, "wechat", true, T);
  for (const ch of ["sms", "SMS", "all", "", null, ["wechat"], { toString: () => "wechat" }]) assert.equal(send(ch).ok, false);
  const ok = send("wechat", T + 1); assert.ok(ok.ok);
  assert.equal(send("wechat", T + 2).ok, false);
  s.setConsent(m, "wechat", false, T + 3, "unsub-link");
  assert.deepEqual(send("wechat", T + 8 * 86_400_000), { ok: false, reason: "revoked" });
  s.setConsent(m, "sms", true, T + 4, "member", "13800001111");
  s.leave(m, T + 5);
  assert.deepEqual(send("sms", T + 9 * 86_400_000), { ok: false, reason: "left" });
  s.join(T + 6, { key: undefined });
  assert.equal(s.consents.channels(m.id, T + 10 * 86_400_000).length, 0);
});
test("红线：“同意”只能来自顾客本人（src=member），别的来源直接抛错", () => {
  const s = new Shop(mulberry32(7)); const m = s.join(T).member;
  for (const src of ["owner", "unsub-link", "sms-reply", "leave", "import"]) assert.throws(() => s.consents.record(m.id, "wechat", "grant", src as any, T));
});
test("红线：同一毫秒里发送和退订分不清先后，对账按违规算", () => {
  const s = new Shop(mulberry32(11));
  const m = s.join(T).member;
  s.setConsent(m, "wechat", true, T);
  assert.equal(s.gate.send({ m: m.id, ch: "wechat", kind: "comeback", text: { zh: "来坐坐", en: "Drop by" }, campaign: "t" }, T).ok, true);
  s.setConsent(m, "wechat", false, T, "unsub-link");
  assert.equal(s.gate.audit().violations.length, 1);
});
test("红线：服务器时钟每次都比上一次大，发送和退订不会落在同一毫秒", () => {
  const frozen = strictlyIncreasing(() => T);
  const a = frozen(), b = frozen(), c = frozen();
  assert.ok(a < b && b < c);
  let wall = T + 5000;
  const backwards = strictlyIncreasing(() => wall, T + 9000);
  const first = backwards();
  wall = T;
  assert.ok(first > T + 9000 && backwards() > first);
  const s = new Shop(mulberry32(11));
  const now = strictlyIncreasing(() => T);
  const m = s.join(now()).member;
  s.setConsent(m, "wechat", true, now());
  assert.equal(s.gate.send({ m: m.id, ch: "wechat", kind: "comeback", text: { zh: "来坐坐", en: "Drop by" }, campaign: "t" }, now()).ok, true);
  s.setConsent(m, "wechat", false, now(), "unsub-link");
  assert.equal(s.gate.audit().violations.length, 0);
  assert.equal(s.gate.send({ m: m.id, ch: "wechat", kind: "comeback", text: { zh: "来坐坐", en: "Drop by" }, campaign: "t" }, now() + 8 * 86_400_000).ok, false);
});
test("红线：发件箱只读——拿到的副本和消息都改不了", () => {
  const s = new Shop(mulberry32(8)); const m = s.join(T).member;
  s.setConsent(m, "wechat", true, T);
  s.gate.send({ m: m.id, ch: "wechat", kind: "comeback", text: { zh: "来坐坐", en: "Drop by" }, campaign: "t" }, T + 1);
  const list = s.gate.messages() as any[];
  list.push({ id: "fake" });
  assert.equal(s.gate.messages().length, 1);
  assert.throws(() => { (s.gate.messages()[0] as any).m = "other"; });
  assert.throws(() => { (s.gate.messages()[0].text as any).zh = "x"; });
  assert.ok(s.gate.messages()[0].text.zh.endsWith("（不想再收？点“退订”，一下就好）"));
});
test("红线：有人往数据文件里塞一条没同意的消息 → 启动时被隔离，不进发件箱", () => {
  const s = new Shop(mulberry32(9)); const m = s.join(T).member;
  const j = s.toJSON();
  j.messages.push({ id: "msg999", m: m.id, ch: "wechat", at: T + 5, kind: "comeback", text: { zh: "x", en: "x" }, campaign: "planted", consentId: "c1" });
  const s2 = Shop.from(j);
  assert.equal(s2.gate.messages().length, 0);
  assert.equal(s2.gate.audit().quarantined, 1);
});
test("红线：模拟数据里每一条历史消息都对得上同意记录", () => {
  const a = sim.gate.audit();
  assert.ok(a.messages > 500); assert.equal(a.violations.length, 0); assert.equal(a.quarantined, 0);
  assert.ok(sim.consents.all().filter((c) => c.act === "grant").every((c) => c.src === "member"));
});
test("短信回复：退订词退订；“好的/同意/Y”不会变成同意", () => {
  const s = new Shop(mulberry32(10)); const m = s.join(T).member;
  for (const w of ["T", "td", " TD ", "退订", "STOP", "unsubscribe", "退订谢谢"]) {
    s.setConsent(m, "sms", true, T, "member", "13900002222");
    const r = s.smsReply("13900002222", w, T + 1); assert.ok(r.understood && r.changed === 1, w);
  }
  for (const w of ["好的", "Y", "同意", "yes", "订阅", ""]) { const r = s.smsReply("13900002222", w, T + 2); assert.equal(r.changed, 0); assert.equal(s.consents.grantAt(m.id, "sms", T + 3), null); }
});

test("复购率：答案已知的小数据 = 40%", () => { const p = planted(); assert.ok(p.ok, JSON.stringify(p)); });
test("复购率：50 个随机时间段，程序 = 独立算法", () => {
  const r = mulberry32(77);
  for (let i = 0; i < 50; i++) {
    const a = cst(2026, 6, 1) + Math.floor(r() * 190) * 86_400_000, b = a + Math.floor(r() * 120) * 86_400_000;
    const f = readFilters(new URLSearchParams({ from: dayOf(a), to: dayOf(Math.min(b, SIM.end)) }), SIM.end);
    const x = repurchase(sim, f, SIM.end), y = repurchaseIndependent(sim.orders, f.from, f.to, () => true);
    assert.deepEqual([x.num, x.den], [y.num, y.den], `${f.from}~${f.to}`);
  }
  assert.ok(judgeRepurchase(sim, SIM.end).allOk);
});
test("复购率：筛选（会员类型）后仍和独立算法一致", () => {
  for (const seg of ["regular", "frequent", "occasional", "trial"]) {
    const f = readFilters(new URLSearchParams({ seg, from: "2026-06-01", to: "2026-12-18" }), SIM.end);
    const x = repurchase(sim, f, SIM.end), y = repurchaseIndependent(sim.orders, f.from, f.to, (id) => sim.members.get(id)!.seg === seg);
    assert.deepEqual([x.num, x.den], [y.num, y.den], seg);
  }
});
test("留存表和小时分布：合计对得上", () => {
  const f = readFilters(new URLSearchParams({ from: "2026-06-01", to: "2026-12-18" }), SIM.end);
  assert.equal(cohorts(sim, f, SIM.end).reduce((s, r) => s + r.n, 0), sim.members.size);
  assert.equal(hours(sim, f, SIM.end).reduce((a, b) => a + b, 0), sim.orders.filter((o) => o.status === "done" && o.m).length);
});
test("看板分析：本周与上周新会员、券、提醒回店、退订、会员和非会员客单价都有数", () => {
  const f = readFilters(new URLSearchParams({ from: "2026-06-01", to: "2026-12-18" }), SIM.end);
  const d = dashboard(sim, f, SIM.end);
  assert.ok(d.analytics.sample);
  assert.ok(d.analytics.newMembers.thisWeek > 0 && d.analytics.newMembers.lastWeek > 0, JSON.stringify(d.analytics.newMembers));
  assert.ok(d.analytics.coupons.issued > 0 && d.analytics.coupons.redeemed > 0, JSON.stringify(d.analytics.coupons));
  assert.ok(d.analytics.remindedBack.customers > 0 && d.analytics.remindedBack.reminded >= d.analytics.remindedBack.customers, JSON.stringify(d.analytics.remindedBack));
  assert.ok(d.analytics.unsubscribes.events > 0 && d.analytics.unsubscribes.people > 0, JSON.stringify(d.analytics.unsubscribes));
  assert.ok(d.analytics.spend.memberOrders > 0 && d.analytics.spend.guestOrders > 0, JSON.stringify(d.analytics.spend));
  assert.ok(d.analytics.spend.memberAvg > 0 && d.analytics.spend.guestAvg > 0);
  assert.ok(d.repurchase.den > 0);
});
