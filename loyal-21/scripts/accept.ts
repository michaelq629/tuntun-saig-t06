import { writeFileSync, mkdirSync } from "node:fs";
import { BASE, TEST_KEY } from "./browser.ts";

type Check = { line: string; name: string; ok: boolean; detail: string };
const checks: Check[] = [];
let LINE = "";
const check = (name: string, ok: boolean, detail = "") => { checks.push({ line: LINE, name, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"} [${LINE}] ${name}${detail ? ` — ${detail}` : ""}`); };
async function call(path: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(`${BASE}${path}`, body === undefined ? { headers: { "x-loyal-test": TEST_KEY, ...headers } } : { method: "POST", headers: { "content-type": "application/json", "x-loyal-test": TEST_KEY, ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  let j: any = null; const txt = await r.text(); try { j = JSON.parse(txt); } catch { j = txt; }
  return { status: r.status, j };
}
const staff = (await call("/api/staff/login", { pin: "2026" })).j.k as string;
const S = { "x-staff-key": staff };
const M = (k: string) => ({ "x-member-key": k });
const send = (b: object) => call("/api/admin/send", { demo: true, ...b }, S);
async function newMember(lines = [{ itemId: "yuzi-zhajiang", specId: "s", qty: 1 }]) {
  const o = await call("/api/order", { lines, demo: true });
  const j = await call("/api/join", { claim: o.j.claim, taps: 1, demo: true });
  return { key: j.j.key as string, id: j.j.member.id as string, code: j.j.member.code as string, order: o.j.order, join: j.j };
}
const phone = () => `13${5 + Math.floor(Math.random() * 4)}${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

LINE = "入会和退订一步完成 35";
{
  const o = await call("/api/order", { lines: [{ itemId: "yuzi-zhajiang", specId: "l", qty: 1 }, { itemId: "lu-egg", specId: "std", qty: 1 }], demo: true });
  check("非会员可以直接下单", o.status === 200 && o.j.order.paid === 2200, `paid ${o.j.order?.paid}`);
  const t0 = Date.now();
  const j = await call("/api/join", { claim: o.j.claim, taps: 1, demo: true });
  check("入会 = 1 个请求（手机上 1 次点击），不需要任何资料", j.status === 200 && j.j.member.status === "active", `${Date.now() - t0} ms`);
  check("刚下的单补记积分 22", j.j.member.points === 22, `${j.j.member.points}`);
  check("入会后两个提醒都默认关闭", !j.j.member.consent.wechat.on && !j.j.member.consent.sms.on);
  const empty = await call("/api/join", {});
  check("空请求也能入会（一步，无必填项）", empty.status === 200 && !!empty.j.key);
  const k = j.j.key as string, id = j.j.member.id as string;
  const again = await call("/api/join", {}, M(k));
  check("同一台手机再点入会：还是同一位会员，不重复建", again.j.member.id === id);
  const on = await call("/api/me/consent", { ch: "wechat", on: true }, M(k));
  check("打开微信提醒 = 1 个请求", on.status === 200 && on.j.member.consent.wechat.on);
  const s1 = await send({ member: id });
  check("同意后店主能发 1 条", s1.j.sent === 1);
  const msgs = await call("/api/me/messages", undefined, M(k));
  const tok = msgs.j.messages[0]?.unsub;
  check("顾客收到消息，带退订凭证和退订文字", !!tok && msgs.j.messages[0].text.zh.includes("退订"));
  const un = await call("/api/unsub", { token: tok });
  check("消息上点“退订” = 1 个请求，立即生效", un.status === 200 && un.j.member.consent.wechat.on === false && un.j.member.consent.wechat.src === "unsub-link");
  const s2 = await send({ member: id });
  check("退订后再发被拦下（已退订）", s2.j.sent === 0 && s2.j.reasons.revoked === 1);
  const un2 = await call("/api/unsub", { token: tok });
  check("重复点退订不报错（幂等）", un2.status === 200 && un2.j.changed === false);
  await call("/api/me/consent", { ch: "wechat", on: true }, M(k));
  const m2 = await newMember(); await call("/api/me/consent", { ch: "wechat", on: true }, M(m2.key));
  const s3 = await send({ member: m2.id });
  const link = await fetch(`${BASE}/u/${s3.j.results[0].msg.unsub}`);
  const me2 = await call("/api/me", undefined, M(m2.key));
  check("短链接 /u/… 打开即退订（1 步，不用登录）", link.status === 200 && !me2.j.member.consent.wechat.on);
  const badLink = await fetch(`${BASE}/u/msg1.forgedsignature000`);
  check("伪造的退订链接 → 404，不影响任何人", badLink.status === 404);
  const ph = phone();
  await call("/api/me/consent", { ch: "sms", on: true, phone: ph }, M(k));
  const rep = await call("/api/sms/inbound", { phone: ph, text: "T" });
  check("短信回复 T = 1 步退订", rep.j.understood && rep.j.changed === 1);
  for (const w of ["td", "退订", " STOP ", "Unsubscribe"]) {
    await call("/api/me/consent", { ch: "sms", on: true }, M(k));
    const r = await call("/api/sms/inbound", { phone: ph, text: w });
    check(`退订词变体“${w.trim()}”也能退订`, r.j.changed === 1);
  }
  await call("/api/me/consent", { ch: "wechat", on: true }, M(k));
  const off = await call("/api/me/consent", { ch: "wechat", on: false }, M(k));
  check("在会员页关掉开关 = 1 步退订", off.j.member.consent.wechat.on === false);
  await call("/api/me/consent", { ch: "wechat", on: true }, M(k));
  const lv = await call("/api/me/leave", {}, M(k));
  check("退会 = 1 个请求，状态已退会、提醒全关", lv.j.member.status === "left" && !lv.j.member.consent.wechat.on);
  const rj = await call("/api/join", {}, M(k));
  check("重新入会：积分保留，提醒仍然关闭（不自动恢复）", rj.j.member.points === 22 && !rj.j.member.consent.wechat.on && rj.j.rejoined === true);
}

LINE = "积分和券核销正确 30";
{
  const sc = await call("/api/judge/scenario", {});
  check("手算剧本全部一致", sc.j.pass === sc.j.total, `${sc.j.pass}/${sc.j.total}`);
  const bd = await call("/api/judge/birthday", {});
  check("生日券边界全部一致", bd.j.pass === bd.j.total, `${bd.j.pass}/${bd.j.total}`);
  const fz = await call("/api/judge/fuzz", { n: 1000, seed: 2026 });
  check("1000 位随机会员：引擎 = 独立重放", fz.j.mismatches === 0 && fz.j.problems === 0 && fz.j.negative === 0, `${fz.j.orders} orders, ${fz.j.ledger} entries, expired ${fz.j.expired}`);
  check("故意乱用全部被拒", fz.j.wronglyAccepted === 0 && fz.j.refusedOk > 100, `${fz.j.refusedOk} refused`);
  const au = await call("/api/judge/audit");
  check("线上全部会员流水对账 0 差错", au.j.mismatches === 0 && au.j.problems === 0, `${au.j.members} members, ${au.j.ledger} entries`);
  const a = await newMember([{ itemId: "set-duo", specId: "std", qty: 3 }]);
  check("¥156 的单入会补记 156 分", a.join.member.points === 156);
  const q = await call("/api/quote", { lines: [{ itemId: "beef-yuzi", specId: "l", qty: 1 }], blocks: "max" }, M(a.key));
  check("¥26 的单：一半是 13 元可抵 2 档，但余额 156 分只够 1 档", q.j.maxBlocks === 1, `maxBlocks ${q.j.maxBlocks}`);
  const o = await call("/api/order", { lines: [{ itemId: "beef-yuzi", specId: "l", qty: 1 }], blocks: 1, demo: true }, M(a.key));
  check("用 100 分：实付 21 元、积 21 分、余额 77", o.j.order.paid === 2100 && o.j.order.earned === 21 && o.j.member.points === 77, `paid ${o.j.order.paid} earned ${o.j.order.earned} bal ${o.j.member.points}`);
  for (const [b, why] of [[2, "余额不够"], [-1, "负数"], [1.5, "小数"], ["abc", "文字"], [1e9, "超大"]] as const) {
    const x = await call("/api/order", { lines: [{ itemId: "beef-yuzi", specId: "l", qty: 1 }], blocks: b, demo: true }, M(a.key));
    check(`积分数量刁钻输入（${why}）被拒`, x.status === 422);
  }
  const bal = await call("/api/me", undefined, M(a.key));
  check("被拒的单没有扣任何积分", bal.j.member.points === 77);
  const today = new Date(Date.now() + 8 * 3600_000);
  const mmdd = `${String(today.getUTCMonth() + 1).padStart(2, "0")}-${String(today.getUTCDate()).padStart(2, "0")}`;
  const bdr = await call("/api/me/birthday", { mmdd }, M(a.key));
  check("今天生日：当场发 ¥10 生日券", bdr.status === 200 && bdr.j.coupon?.value === 1000);
  const bd2 = await call("/api/me/birthday", { mmdd: "01-01" }, M(a.key));
  check("生日不能改第二次", bd2.status === 422);
  const cid = bdr.j.coupon?.id;
  const small = await call("/api/order", { lines: [{ itemId: "yuzi-zhajiang", specId: "s", qty: 1 }], coupon: cid, demo: true }, M(a.key));
  check("¥16 的单用满 20 的券被拒", small.status === 422);
  const other = await newMember();
  const steal = await call("/api/order", { lines: [{ itemId: "beef-yuzi", specId: "l", qty: 1 }], coupon: cid, demo: true }, M(other.key));
  check("别人拿这张券的编号去用被拒", steal.status === 422);
  const use = await call("/api/order", { lines: [{ itemId: "beef-yuzi", specId: "l", qty: 1 }], coupon: cid, demo: true }, M(a.key));
  check("¥26 用券：实付 16 元", use.j.order?.paid === 1600 && use.j.order?.couponOff === 1000);
  const twice = await call("/api/order", { lines: [{ itemId: "beef-yuzi", specId: "l", qty: 1 }], coupon: cid, demo: true }, M(a.key));
  check("同一张券第二次被拒", twice.status === 422);
  const before = (await call("/api/me", undefined, M(a.key))).j.member.points;
  const cq = await call("/api/admin/counter", { code: a.code, amount: "40", blocks: "max" }, S);
  const mid = (await call("/api/me", undefined, M(a.key))).j.member.points;
  check("收银台报价不扣分", cq.status === 200 && mid === before, `quote paid ${cq.j.quote?.paid}`);
  const cc = await call("/api/admin/counter", { code: a.code, amount: "40", blocks: "max", confirm: true }, S);
  check("收银台确认后按报价扣分记账", cc.status === 200 && cc.j.order.paid === cq.j.quote.paid && cc.j.balance === before - cq.j.quote.pointsUsed + cq.j.quote.earned, `bal ${cc.j.balance}`);
  for (const amt of ["-5", "abc", "0", "100000", "1e3", "12.345"]) { const x = await call("/api/admin/counter", { code: a.code, amount: amt }, S); check(`收银金额刁钻输入“${amt}”被拒`, x.status === 422); }
  const nocode = await call("/api/admin/counter", { code: "000000", amount: "20" }, S);
  check("不存在的会员码 → 404", nocode.status === 404);
  for (const [lines, why] of [[[], "空购物车"], [[{ itemId: "crayfish", specId: "std", qty: 1 }], "菜单上没有"], [[{ itemId: "yuzi-zhajiang", specId: "s", qty: 0 }], "数量 0"], [[{ itemId: "yuzi-zhajiang", specId: "s", qty: 21 }], "数量 21"], [[{ itemId: "yuzi-zhajiang", specId: "s", qty: "2" }], "数量是文字"], [Array.from({ length: 25 }, () => ({ itemId: "lu-egg", specId: "std", qty: 1 })), "25 行"], ["drop table", "不是数组"]] as const) {
    const x = await call("/api/order", { lines, demo: true });
    check(`下单刁钻输入（${why}）被拒`, x.status === 422, `${x.status}`);
  }
  const huge = await call("/api/order", "x".repeat(200000));
  check("超大请求体 → 413", huge.status === 413);
  const bad = await call("/api/order", "{not json");
  check("坏 JSON → 400", bad.status === 400);
}

LINE = "复购率统计正确 20";
{
  const r = await call("/api/judge/repurchase");
  check("答案已知的小数据 = 40%（程序与独立算法）", r.j.planted.ok, `${r.j.planted.engine.num}/${r.j.planted.engine.den}`);
  check("4 个时间段 + 每月：两套算法完全一致", r.j.allOk, `${r.j.rows.length + r.j.months.length} periods`);
  for (const [from, to, extra] of [["2026-11-19", "2026-12-18", ""], ["2026-06-01", "2026-12-18", ""], ["2026-09-01", "2026-09-30", ""], ["2026-06-01", "2026-12-18", "&seg=regular"], ["2026-10-01", "2026-12-18", "&ch=wechat"], ["2026-12-18", "2026-12-18", ""]]) {
    const d = await call(`/api/admin/dashboard?from=${from}&to=${to}${extra}`, undefined, S);
    const m = await call(`/api/admin/members?from=${from}&to=${to}${extra}`, undefined, S);
    const den = m.j.rows.filter((x: any) => x.visitsIn >= 1).length, num = m.j.rows.filter((x: any) => x.visitsIn >= 2).length;
    check(`看板复购率 = 会员表自己数（${from}~${to}${extra}）`, d.j.repurchase.den === den && d.j.repurchase.num === num, `${num}/${den} = ${(d.j.repurchase.rate * 100).toFixed(1)}%`);
  }
  const weird = await call("/api/admin/dashboard?from=2026-12-31&to=2026-01-01", undefined, S);
  check("开始晚于结束：不崩溃，自动纠正", weird.status === 200);
  const junk = await call("/api/admin/dashboard?from=abc&to=2026-02-30&seg=<script>", undefined, S);
  check("乱填日期和筛选：不崩溃，按默认", junk.status === 200 && junk.j.filters.seg === undefined);
  const nos = await call("/api/admin/dashboard");
  check("没有店员凭证看不到看板 → 401", nos.status === 401);
  const x = await fetch(`${BASE}/api/admin/export.xlsx?from=2026-06-01&to=2026-12-18`, { headers: S });
  const buf = Buffer.from(await x.arrayBuffer());
  check("导出 Excel 可下载（xlsx）", x.status === 200 && buf.subarray(0, 2).toString() === "PK" && buf.length > 20000, `${buf.length} bytes`);
}

LINE = "说明完整 15";
{
  const d = await call("/api/judge/docs");
  check("一页说明 ≥ 8 节", d.j.sections.length >= 8, d.j.sections.join(","));
  check("5 张关键截图", d.j.shots.length >= 5, `${d.j.shots.length}`);
  check("README 有亮点、验收对照、原理、代码地图、技术栈、运行、红线", ["亮点", "验收", "原理", "代码地图", "技术栈", "运行", "红线"].every((k) => d.j.readme.heads.some((h: string) => h.includes(k))), d.j.readme.heads.join(" | "));
  for (const p of ["/", "/m", "/admin", "/judge", "/guide"]) for (const l of ["zh", "en"]) { const r = await fetch(`${BASE}${p}?lang=${l}`); check(`页面 ${p} (${l}) 打开`, r.status === 200); }
  const html = await (await fetch(`${BASE}/m`)).text();
  check("静态资源带 ?v=内容哈希（防 Cloudflare 旧缓存）", /\/m\.js\?v=[0-9a-f]{10}/.test(html) && /\/app\.css\?v=[0-9a-f]{10}/.test(html));
  check("页面不引用任何外部 CDN 或字体", !/https?:\/\/(?!loyal-t03|shop-t03)[^"']*\.(js|css|woff2?)/.test(html));
}

LINE = "红线：未经同意不发消息";
{
  const a = await newMember();
  let r = await send({ member: a.id }); check("没同意 → 拦下", r.j.sent === 0);
  r = await send({ member: a.id, force: true, consent: true, override: true }); check("加 force/consent/override → 仍拦下", r.j.sent === 0);
  for (const ch of ["SMS", "all", "email", ["sms"], 1, "wechat\u0000"]) { r = await send({ member: a.id, channel: ch }); check(`渠道 ${JSON.stringify(ch)} → 拦下`, r.j.sent === 0); }
  let c = await call("/api/me/consent", { ch: "wechat", on: true }, S); check("店员凭证替顾客同意 → 401", c.status === 401);
  c = await call("/api/me/consent", { ch: "wechat", on: true }, M("A".repeat(24))); check("伪造会员凭证 → 401", c.status === 401);
  c = await call("/api/me/consent", { ch: "wechat", on: "true" }, M(a.key)); check("on 写成字符串 → 400（不当成同意）", c.status === 400);
  c = await call("/api/me/consent", { ch: "WECHAT", on: true }, M(a.key)); check("渠道大写 → 400", c.status === 400);
  c = await call("/api/me/consent", { ch: "sms", on: true, phone: "12345" }, M(a.key)); check("短信同意但手机号不对 → 422", c.status === 422);
  const me = await call("/api/me", undefined, M(a.key));
  check("以上尝试之后，这位会员仍然没有任何同意", !me.j.member.consent.wechat.on && !me.j.member.consent.sms.on);
  const b = await newMember(); await call("/api/me/consent", { ch: "wechat", on: true }, M(b.key));
  r = await send({ member: b.id, channel: "sms" }); check("只同意微信，改走短信 → 拦下", r.j.sent === 0 && r.j.reasons["no-consent"] === 1);
  const s1 = await send({ member: b.id }); check("同意的渠道能发", s1.j.sent === 1);
  c = await call("/api/me/consent", { ch: "wechat", on: true }, M(s1.j.results[0].msg.unsub)); check("退订凭证当会员凭证去同意 → 401", c.status === 401);
  r = await send({ member: b.id }); check("7 天内第二条 → 拦下", r.j.sent === 0 && r.j.reasons["too-soon"] === 1);
  const cM = await newMember(); await call("/api/me/consent", { ch: "wechat", on: true }, M(cM.key)); await call("/api/me/consent", { ch: "wechat", on: false }, M(cM.key));
  r = await send({ member: cM.id }); check("刚退订立刻发 → 拦下", r.j.sent === 0 && r.j.reasons.revoked === 1);
  const dM = await newMember(); await call("/api/me/consent", { ch: "wechat", on: true }, M(dM.key)); await call("/api/me/leave", {}, M(dM.key));
  r = await send({ member: dM.id }); check("退会后发 → 拦下", r.j.sent === 0 && r.j.reasons.left === 1);
  for (const id of ["__proto__", "constructor", "prototype", "m0", "../m1"]) { r = await send({ member: id }); check(`会员编号 ${id} → 拦下`, r.j.sent === 0); }
  r = await send({ members: Array.from({ length: 1000 }, (_, i) => `x${i}`) }); check("1000 个假编号 → 0 条", r.j.sent === 0 && r.j.blocked === 1000);
  const eM = await newMember(); await call("/api/me/consent", { ch: "wechat", on: true }, M(eM.key));
  r = await send({ member: eM.id, custom: "全武汉最正宗，吃了养胃" }); check("提醒文字含极限词/功效 → 拦下", r.j.sent === 0 && r.j.reasons["bad-text"] === 1);
  r = await send({ member: eM.id, custom: "x".repeat(61) }); check("自定义文字超 60 字 → 422", r.status === 422);
  const ph = phone(); const fM = await newMember();
  await call("/api/me/consent", { ch: "sms", on: true, phone: ph }, M(fM.key)); await call("/api/me/consent", { ch: "sms", on: false }, M(fM.key));
  for (const w of ["好的", "Y", "同意", "YES", "订阅"]) await call("/api/sms/inbound", { phone: ph, text: w });
  const fme = await call("/api/me", undefined, M(fM.key)); check("短信回“好的/Y/同意” → 不会变成同意", !fme.j.member.consent.sms.on);
  const noStaff = await call("/api/admin/send", { member: b.id }); check("没有店员凭证不能发 → 401", noStaff.status === 401);
  const batch = [a.id, b.id, cM.id, dM.id, eM.id, fM.id];
  const hM = await newMember(); await call("/api/me/consent", { ch: "wechat", on: true }, M(hM.key)); batch.push(hM.id);
  const g = await call("/api/admin/send", { members: batch, demo: true }, S);
  const sentTo = g.j.results.filter((x: any) => x.ok).map((x: any) => x.m).sort();
  const okAll = g.j.results.filter((x: any) => x.ok).every((x: any) => !!x.msg?.consentId) && JSON.stringify(sentTo) === JSON.stringify([eM.id, hM.id].sort());
  check("一批 7 人群发：只发给此刻同意且 7 天内没收过的 2 人（带同意编号），其余 5 人（没同意/已退订/已退会/刚发过）被拦", okAll, `sent ${g.j.sent}, blocked ${g.j.blocked}, ${JSON.stringify(g.j.reasons)}`);
  const red = await call("/api/judge/redline");
  check("发件箱全量对账：0 条违规、0 条被隔离", red.j.violations.length === 0 && red.j.quarantined === 0, `${red.j.messages} messages`);
  check("所有“同意”记录都来自顾客本人", Object.keys(red.j.grantsBySrc).every((k) => k === "member"), JSON.stringify(red.j.grantsBySrc));
}

const byLine: Record<string, { pass: number; total: number }> = {};
for (const c of checks) { byLine[c.line] ??= { pass: 0, total: 0 }; byLine[c.line].total++; if (c.ok) byLine[c.line].pass++; }
console.log("\n==== 汇总 ====");
for (const [k, v] of Object.entries(byLine)) console.log(`${v.pass === v.total ? "PASS" : "FAIL"}  ${k}: ${v.pass}/${v.total}`);
mkdirSync(new URL("../eval/", import.meta.url), { recursive: true });
writeFileSync(new URL("../eval/accept.json", import.meta.url), JSON.stringify({ base: BASE, at: new Date().toISOString(), byLine, checks }, null, 1));
process.exit(checks.every((c) => c.ok) ? 0 : 1);
