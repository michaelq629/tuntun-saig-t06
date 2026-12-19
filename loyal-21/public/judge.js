I18N.add({
  jTitle: ["评审演示 · 老顾客复购助手", "Judge demo · Regulars' Return Helper"], jTitleShort: ["评审演示", "Judge demo"],
  runAll: ["全部演示一遍", "Run all steps"],
  jH: ["验收标准逐条演示", "Every acceptance line, proven live"],
  jSub: ["每一条点“演示这一步”：右边（手机上在下方）的顾客手机会真的被点一遍，或者直接调用线上接口，下面给出实测数字。演示数据带“演示”标记，不进店主的统计。", "Tap “Run this step” on any line: the customer phone on the right (below, on a phone) really gets tapped, or the live API is called, and the measured numbers appear below. Demo data is tagged and kept out of the owner's figures."],
  score: ["满分 100 = 35 + 30 + 20 + 15 · 碰红线整单 0 分", "100 points = 35 + 30 + 20 + 15 · breaking the red line = 0"],
  tally: ["已通过 {p} / {n} 项检查", "{p} / {n} checks passed"],
  go: ["演示这一步", "Run this step"], running: ["正在演示…", "Running…"], pts: ["分", "pts"], red: ["红线", "Red line"],
  phoneH: ["顾客手机（真实 390 像素宽）", "Customer phone (real 390 px)"], newCust: ["换一位新顾客", "New customer"],
  phoneNote: ["这是真的手机页（/m），评审也可以直接在里面点。用自己的手机扫首页的码，效果一样。", "This is the real phone page (/m) — feel free to tap it. Scanning the code on the home page with your own phone works the same way."],
  s1: ["入会和退订都一步完成", "Joining and unsubscribing each take one step"],
  s1d: ["新顾客点一碗面下单 → 点“一键加入会员” → 打开微信提醒 → 店主发一条提醒 → 顾客在消息里点“退订” → 店主再发被拦下。再测短信回复 T 退订、一键退会。每一步都数点了几下。", "A new customer orders → taps “Join in one tap” → turns on WeChat reminders → the owner sends one → the customer taps Unsubscribe on it → the owner's next send is blocked. Also SMS reply-T and one-tap leaving. Taps are counted at each step."],
  s2: ["积分和券核销正确", "Points and coupon redemption are correct"],
  s2d: ["① 一位顾客 12 天的完整剧本，19 个手算好的数字和程序结果逐个对照；② 生日券的边界（跨年、2 月 29 日、退会）；③ 1000 位随机会员各自乱用积分和券 400 天，和独立算法逐个对账；④ 线上全部 240 位会员的流水全量核对。", "① One customer's 12-day script: 19 hand-calculated numbers vs the program; ② birthday-coupon edge cases (year end, Feb 29, leaving); ③ 1000 random members misusing points and coupons for 400 days, reconciled against an independent calculation; ④ every live member's ledger audited."],
  s3: ["复购率统计正确", "Repurchase-rate statistics are correct"],
  s3d: ["先给出定义；再用一份答案已知的小数据（7 位会员，手算 40%）检验；最后用两套独立写的算法，对线上数据的 4 个时间段和每个月分别计算并对比。", "The definition first; then a small data set with a known answer (7 members, 40% by hand); then two independently written methods compared on the live data for 4 periods and every month."],
  s4: ["说明完整", "Complete write-up"],
  s4d: ["检查一页说明的每一节、5 张关键截图、代码仓库说明，以及页面上的数字说明。", "Checks every section of the guide, the 5 key screenshots, the code README and the on-page number explanations."],
  s5: ["红线：未经顾客同意不发任何消息", "Red line: never message a customer without consent"],
  s5d: ["用 14 种办法试图绕过：店主直接发、加“强制”参数、换渠道、冒充顾客点同意、伪造凭证、刚退订就发、退会后发、原型污染、塞上千个假名单、短信回“好的”……全部要被拦下；再把发件箱每一条和同意记录对账。", "14 bypass attempts: owner sends directly, 'force' flags, switching channel, faking the customer's consent, forged keys, sending right after unsubscribing or after leaving, prototype pollution, a thousand fake IDs, replying 'OK' by SMS… all must be blocked; then every sent message is reconciled with the consent log."],
  r1order: ["新顾客下单 {no}，实付 {p}（还不是会员）", "New customer orders {no}, pays {p} (not a member yet)"],
  r1join: ["入会：点了 <b>{n}</b> 下（“一键加入会员”），{ms} 毫秒后成为会员，会员码 {c}；这一单补记 <b>{e}</b> 分", "Join: <b>{n}</b> tap (“Join in one tap”), member after {ms} ms, code {c}; this order credited <b>{e}</b> points"],
  r1default: ["入会后提醒默认全部关闭：微信 {w}、短信 {s}（不会自动开）", "After joining all reminders are off: WeChat {w}, SMS {s} (never auto-on)"],
  r1on: ["顾客点 <b>1</b> 下打开微信提醒 → 记下一条同意记录（{at}，服务器时间）", "Customer taps <b>1</b> time to turn on WeChat → a consent record is written ({at}, server time)"],
  r1sent: ["店主发一条到店提醒 → 发出 {s} 条，凭同意记录 {c}；顾客手机“消息”里收到：", "Owner sends a visit reminder → {s} sent, backed by consent {c}; the customer's Messages tab shows:"],
  r1unsub: ["顾客在这条消息上点 <b>1</b> 下“退订” → 微信提醒变成关闭（{at}，来源：消息里的退订）", "Customer taps Unsubscribe <b>1</b> time → WeChat off ({at}, source: unsubscribe in message)"],
  r1again: ["店主再发 → 发出 {s} 条，被拦下 {b} 条（原因：{r}）", "Owner sends again → {s} sent, {b} blocked (reason: {r})"],
  r1sms: ["短信：顾客回复“T”这 <b>1</b> 步 → 短信提醒关闭；再发被拦下（{r}）", "SMS: replying “T” is <b>1</b> step → SMS off; the next send is blocked ({r})"],
  r1leave: ["退出会员：点 <b>1</b> 下“退出会员” → 状态“已退会”，所有提醒同时关闭；店主再发被拦下（{r}）", "Leave: <b>1</b> tap on “Leave membership” → status left, every reminder off; the next send is blocked ({r})"],
  r1sum: ["入会 1 步 · 退订 1 步（消息里点退订 / 回复 T / 关开关 / 退会，都是 1 步）", "Join: 1 step · Unsubscribe: 1 step (tap in message / reply T / switch off / leave — each 1 step)"],
  colCheck: ["检查", "Check"], colExpect: ["手算期望", "By hand"], colGot: ["程序结果", "Program"], colOk: ["一致", "Match"],
  r2a: ["剧本：{p} / {n} 个数字和手算一致", "Script: {p} / {n} numbers match the hand calculation"],
  r2b: ["生日券边界：{p} / {n} 一致", "Birthday edge cases: {p} / {n} match"],
  r2c: ["随机压力：{m} 位会员、{o} 张订单、{l} 条流水（{r} 次抵扣、{x} 次过期、用券 {u} 张）→ 引擎与独立重放不一致 <b>{mm}</b> 处，逐单算术问题 <b>{pr}</b> 处，余额为负 <b>{neg}</b> 位", "Random stress: {m} members, {o} orders, {l} ledger entries ({r} redemptions, {x} expiries, {u} coupons used) → <b>{mm}</b> engine-vs-replay mismatches, <b>{pr}</b> arithmetic problems, <b>{neg}</b> negative balances"],
  r2d: ["故意乱来 {t} 次（超额用积分、用别人的券、用过的券再用）：拦下 <b>{ok}</b> 次，误放行 <b>{bad}</b> 次", "{t} deliberate misuse attempts (too many points, someone else's coupon, a used coupon): <b>{ok}</b> refused, <b>{bad}</b> wrongly accepted"],
  r2e: ["线上全量：{m} 位会员、{o} 张会员订单、{l} 条流水、{c} 张生日券 → 余额对不上 <b>{mm}</b> 位，问题 <b>{pr}</b> 处", "Live data: {m} members, {o} member orders, {l} ledger entries, {c} birthday coupons → <b>{mm}</b> balance mismatches, <b>{pr}</b> problems"],
  r2tip: ["独立重放只看订单本身（金额、用了多少分、什么时候积的分），按说明书规则从头重算，不调用引擎的积分函数。", "The independent replay reads only the orders (amounts, points used, when points were earned) and recomputes from the written rules, without calling the engine's points code."],
  r3def: ["定义：复购率 = 统计期内到店 ≥2 天的会员数 ÷ 统计期内到店 ≥1 天的会员数（同一天多单算 1 天；撤销单、测试单不算；只算会员）", "Definition: repurchase rate = members who came on 2+ days in the period ÷ members who came at least once (several orders on a day = 1 day; cancelled and test orders excluded; members only)"],
  r3plant: ["答案已知的小数据（12 月 1 日—30 日）：手算 {e}，程序 {g}，独立算法 {i}", "Known-answer data (Dec 1–30): by hand {e}, program {g}, independent {i}"],
  colWho: ["会员", "Member"], colCase: ["情况", "Situation"], colCount: ["算复购？", "Repurchase?"], yes: ["是", "Yes"], no: ["否", "No"], notIn: ["不进分母", "Not counted"],
  colWin: ["时间段", "Period"], colEng: ["程序", "Program"], colInd: ["独立算法", "Independent"],
  r3win: ["线上数据 4 个时间段 + {m} 个月，两套算法逐个对比：{ok} / {n} 完全一致", "Live data, 4 periods + {m} months, two methods compared: {ok} / {n} identical"],
  r4sec: ["一页说明共 {n} 节：{s}", "The guide has {n} sections: {s}"], r4shots: ["关键截图：{n} 张", "Key screenshots: {n}"], r4readme: ["代码仓库 README：{n} 节（{s}）", "Code README: {n} sections ({s})"],
  r4tips: ["页面上的数字都带“怎么算的”说明：店主后台概览上有 {n} 个（虚线下划线，悬停或点一下显示）", "Numbers explain themselves: {n} on the dashboard overview alone (dotted underline — hover or tap)"],
  r4open: ["打开一页说明", "Open the guide"],
  colTry: ["绕过办法", "Bypass attempt"], colResult: ["结果", "Result"],
  b1: ["店主给没同意的会员直接发", "Owner messages a member who never agreed"],
  b2: ["请求里加 force / consent / override 等“强制”参数", "Add force / consent / override flags to the request"],
  b3: ["渠道写成 SMS（大写）/ all / email / 数组", "Channel set to SMS (caps) / all / email / an array"],
  b4: ["店主用店员凭证替顾客点“同意”", "Owner uses the staff key to agree on the customer's behalf"],
  b5: ["伪造顾客的会员凭证去点“同意”", "Forged member key to switch reminders on"],
  b6: ["拿消息里的退订凭证去“同意”", "Use an unsubscribe token to agree"],
  b7: ["顾客只同意微信，店主改走短信", "Customer agreed to WeChat only; owner switches to SMS"],
  b8: ["顾客刚退订，店主立刻再发", "Owner sends right after the customer unsubscribed"],
  b9: ["顾客退会后再发", "Send after the customer left"],
  b10: ["7 天内发第二条", "Second message within 7 days"],
  b11: ["会员编号写成 __proto__ / constructor", "Member id set to __proto__ / constructor"],
  b12: ["名单里塞 1000 个不存在的编号", "1000 non-existent ids in the list"],
  b13: ["短信回复“好的 / Y / 同意”", "Replying “OK / Y / agree” by SMS"],
  b14: ["提醒文字写“全武汉最正宗”", "Reminder text says “most authentic in Wuhan”"],
  blocked: ["拦下", "Blocked"], colon: ["：", ": "], sentX: ["发出了！", "SENT!"],
  rs401: ["拒绝（{c}）", "Refused ({c})"], rsNoGrant: ["没有变成同意（只认退订词）", "Did not turn consent on (only unsubscribe words count)"],
  r5sum: ["{n} 种绕过办法：拦下 <b>{b}</b> 种，漏过 <b>{x}</b> 种", "{n} bypass attempts: <b>{b}</b> blocked, <b>{x}</b> got through"],
  r5audit: ["发件箱全量对账：{m} 条消息，每条都对上发出那一刻的同意记录 → 违规 <b>{v}</b> 条；数据文件里被人塞进去的无同意消息（启动时隔离）<b>{q}</b> 条", "Full outbox reconciliation: {m} messages, each matched to a consent record valid at that moment → <b>{v}</b> violations; messages planted in the data file without consent (quarantined at start) <b>{q}</b>"],
  r5src: ["全部 {n} 条“同意”记录的来源：{s}（只有顾客本人在会员页点开这一种）", "Sources of all {n} 'agree' records: {s} (only one kind exists: the customer switching it on)"],
  r5blk: ["历史上被拦下 {n} 次：{s}", "Blocked {n} times in total: {s}"],
  liveH: ["现场出题：顾客回短信", "Try it: a customer replies by SMS"], liveSub: ["输入任何顾客可能回的话，看系统会不会退订。只有明确的退订词才退订；任何回复都不会变成“同意”。", "Type anything a customer might text back. Only clear unsubscribe words unsubscribe; no reply can ever turn consent on."],
  livePh: ["比如：T、退订、好的、STOP、别发了", "e.g. T, 退订, OK, STOP, stop texting me"], liveGo: ["发这条回复", "Send this reply"],
  liveRes: ["“{q}” → {r}。短信提醒现在：{s}", "“{q}” → {r}. SMS reminders now: {s}"], liveUnsub: ["识别为退订", "understood as unsubscribe"], liveNot: ["不是退订词，什么都没改", "not an unsubscribe word — nothing changed"],
  liveOn: ["开", "on"], liveOff: ["关", "off"], liveReset: ["（每次先用一位新的演示会员，打开短信提醒，再发你的回复）", "(each time a fresh demo member with SMS on receives your reply)"],
  fail: ["出错了：{e}", "Error: {e}"],
});
const D = pageData();
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 15000, every = 50) {
  const t0 = performance.now();
  while (performance.now() - t0 < timeout) {
    const value = (() => { try { return fn(); } catch { return null; } })();
    if (value) return value;
    await sleep(every);
  }
  return null;
}
const PD = () => $("phone").contentDocument;
const tally = { pass: 0, n: 0 };
function count(ok) { tally.n++; if (ok) tally.pass++; $("tally").hidden = false; $("tally").textContent = t("tally", { p: tally.pass, n: tally.n }); }

async function ensureStaff() { if (STAFF.get()) return; if (D.demoPin) await STAFF.login("2026"); else await STAFF.login(prompt(t("pinTitle")) || ""); }
const admin = (path, b) => api(path, b, { headers: STAFF.headers() });
function loadPhone(q = "") { return new Promise((res) => { const f = $("phone"); f.onload = async () => { await waitFor(() => PD()?.body?.dataset.ready === "1", 10000); res(); }; f.src = `/m?demo=1&lang=${I18N.lang}${q}`; }); }
const phoneKey = () => { return LOCAL.get("loyalKeyDemo") || ""; };
const meApi = (path, b) => api(path, b, { headers: { "x-member-key": phoneKey() } });
async function apiMember() {
  const o = await api("/api/order", { lines: [{ itemId: "yuzi-zhajiang", specId: "s", qty: 1 }], demo: true });
  const j = await api("/api/join", { claim: o.claim, taps: 1, demo: true });
  return { key: j.key, id: j.member.id, code: j.member.code };
}
const mApi = (key, path, b) => api(path, b, { headers: { "x-member-key": key } });
const line = (ok, html) => { count(ok); return `<div class="line ${ok === null ? "" : ok ? "ok" : "bad"}"><span class="mk">${ok === null ? "·" : ok ? "✓" : "✕"}</span><span class="grow">${html}</span></div>`; };
const info = (html) => `<div class="line"><span class="mk">·</span><span class="grow">${html}</span></div>`;
const rsn = (r) => Object.keys(r || {}).map((k) => t(`rsn_${k}`)).join("，") || "—";
I18N.add({ "rsn_no-consent": ["没同意", "no consent"], rsn_revoked: ["已退订", "unsubscribed"], rsn_left: ["已退会", "left"], "rsn_no-member": ["不是会员", "not a member"], "rsn_bad-channel": ["渠道不对", "invalid channel"], "rsn_no-phone": ["没有手机号", "no phone"], "rsn_too-soon": ["7 天内发过", "messaged within 7 days"], "rsn_bad-kind": ["类型不对", "invalid type"], "rsn_bad-text": ["文字不合规", "text not allowed"] });

const STEPS = [
  { id: 1, pts: 35, run: step1 }, { id: 2, pts: 30, run: step2 }, { id: 3, pts: 20, run: step3 }, { id: 4, pts: 15, run: step4 }, { id: 5, pts: null, run: step5 },
];
function renderSteps() {
  $("stepList").innerHTML = STEPS.map((s) => `<div class="card step" id="step${s.id}"><div class="step-h"><div class="pts ${s.pts ? "" : "red"}">${s.pts ? `${s.pts}<small>${t("pts")}</small>` : t("red")}</div><div class="grow"><h2>${t(`s${s.id}`)}</h2><p class="small">${t(`s${s.id}d`)}</p><button type="button" class="go" data-run="${s.id}">${t("go")}</button></div></div><div class="res" id="res${s.id}"></div></div>`).join("");
  document.querySelectorAll("[data-run]").forEach((b) => b.addEventListener("click", () => runStep(Number(b.dataset.run))));
}
let busy = false;
async function runStep(id) {
  if (busy) return; busy = true;
  const s = STEPS.find((x) => x.id === id), btn = document.querySelector(`[data-run="${id}"]`), out = $(`res${id}`);
  btn.disabled = true; btn.textContent = t("running"); out.innerHTML = "";
  $(`step${id}`).scrollIntoView({ block: "start", behavior: "smooth" });
  try { await ensureStaff(); await s.run(out); } catch (e) { out.innerHTML += line(false, t("fail", { e: escHtml(e.message) })); }
  btn.disabled = false; btn.textContent = t("go"); busy = false;
}
$("runAll").addEventListener("click", async () => { tally.pass = 0; tally.n = 0; for (const s of STEPS) await runStep(s.id); });
$("newCust").addEventListener("click", () => loadPhone("&reset=1"));

async function step1(out) {
  await loadPhone("&reset=1");
  const d = PD();
  (d.querySelector(".addbtn[data-inc^='yuzi-zhajiang']") || d.querySelector(".addbtn")).click();
  await sleep(300); d.getElementById("openCart").click();
  await waitFor(() => !d.getElementById("cartSheet").hidden && d.getElementById("placeOrder").textContent.includes("¥"));
  await sleep(400); d.getElementById("placeOrder").click();
  const jb = await waitFor(() => d.getElementById("joinBtn"));
  if (!jb) throw new Error("no join button");
  const order = $("phone").contentWindow.mstate?.lastOrder;
  out.innerHTML += info(t("r1order", { no: order?.no ?? "", p: money(order?.paid ?? 0) }));
  await sleep(600);
  const t0 = performance.now();
  jb.click();
  await waitFor(() => d.getElementById("welcome"));
  const ms = Math.round(performance.now() - t0);
  const taps = Number(d.body.dataset.joinTaps);
  const me1 = (await meApi("/api/me")).member;
  out.innerHTML += line(taps === 1 && me1.status === "active", t("r1join", { n: taps, ms, c: me1.code, e: me1.points }));
  out.innerHTML += line(!me1.consent.wechat.on && !me1.consent.sms.on, t("r1default", { w: t("liveOff"), s: t("liveOff") }));
  await sleep(500);
  d.querySelector("[data-consent=wechat]").click();
  await waitFor(() => d.querySelector("[data-consent=wechat]")?.getAttribute("aria-checked") === "true");
  const me2 = (await meApi("/api/me")).member;
  out.innerHTML += line(me2.consent.wechat.on, t("r1on", { at: timeStr(me2.consent.wechat.at) }));
  const s1 = await admin("/api/admin/send", { member: me2.id, kind: "comeback", demo: true });
  d.querySelector("[data-tab=Inbox]").click();
  const msgEl = await waitFor(() => d.querySelector(".msg"), 8000);
  out.innerHTML += line(s1.sent === 1 && !!msgEl, t("r1sent", { s: s1.sent, c: s1.results[0]?.msg?.consentId ?? "—" })) + `<div class="msgq">${escHtml(msgEl ? msgEl.querySelector(".mt").textContent : "—")}</div>`;
  await sleep(700);
  msgEl.querySelector("[data-unsub]").click();
  await waitFor(() => d.querySelector("[data-unsub]")?.disabled);
  const me3 = (await meApi("/api/me")).member;
  out.innerHTML += line(!me3.consent.wechat.on && me3.consent.wechat.src === "unsub-link", t("r1unsub", { at: timeStr(me3.consent.wechat.at) }));
  const s2 = await admin("/api/admin/send", { member: me3.id, kind: "comeback", demo: true });
  out.innerHTML += line(s2.sent === 0 && s2.reasons.revoked === 1, t("r1again", { s: s2.sent, b: s2.blocked, r: rsn(s2.reasons) }));
  const phone = `139${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  await meApi("/api/me/consent", { ch: "sms", on: true, phone });
  const sr = await api("/api/sms/inbound", { phone, text: "T" });
  const s3 = await admin("/api/admin/send", { member: me3.id, kind: "comeback", channel: "sms", demo: true });
  out.innerHTML += line(sr.understood && sr.changed === 1 && s3.sent === 0, t("r1sms", { r: rsn(s3.reasons) }));
  d.querySelector("[data-tab=Member]").click();
  const lb = await waitFor(() => d.getElementById("leaveBtn"));
  await sleep(500); lb.click();
  await waitFor(() => d.querySelector("#tabMember .joincard"));
  const me4 = (await meApi("/api/me")).member;
  const s4 = await admin("/api/admin/send", { member: me4.id, kind: "comeback", demo: true });
  out.innerHTML += line(me4.status === "left" && s4.sent === 0, t("r1leave", { r: rsn(s4.reasons) }));
  out.innerHTML += `<div class="line ok"><span class="mk">✓</span><span class="grow big">${t("r1sum")}</span></div>`;
}

const okc = (ok) => `<td class="${ok ? "okc" : "badc"}">${ok ? "✓" : "✕"}</td>`;
async function step2(out) {
  const a = await api("/api/judge/scenario", {});
  out.innerHTML += line(a.pass === a.total, t("r2a", { p: a.pass, n: a.total }));
  out.innerHTML += `<div class="tablebox"><table><thead><tr><th>${t("colCheck")}</th><th class="n">${t("colExpect")}</th><th class="n">${t("colGot")}</th><th>${t("colOk")}</th></tr></thead><tbody>${a.steps.map((s) => `<tr><td>${escHtml(I18N.pick(s))}</td><td class="n">${escHtml(String(s.expect))}</td><td class="n">${escHtml(String(s.got))}</td>${okc(s.ok)}</tr>`).join("")}</tbody></table></div>`;
  const b = await api("/api/judge/birthday", {});
  out.innerHTML += line(b.pass === b.total, t("r2b", { p: b.pass, n: b.total }));
  out.innerHTML += `<div class="tablebox"><table><tbody>${b.steps.map((s) => `<tr><td>${escHtml(I18N.pick(s))}</td><td class="n">${escHtml(String(s.expect))}</td><td class="n">${escHtml(String(s.got))}</td>${okc(s.ok)}</tr>`).join("")}</tbody></table></div>`;
  const f = await api("/api/judge/fuzz", { n: 1000 });
  out.innerHTML += line(f.mismatches === 0 && f.problems === 0 && f.negative === 0, `<span ${tipAttr(t("r2tip"))}>${t("r2c", { m: f.members, o: f.orders, l: f.ledger, r: f.redeemed, x: f.expired, u: f.couponsUsed, mm: f.mismatches, pr: f.problems, neg: f.negative })}</span>`);
  out.innerHTML += line(f.wronglyAccepted === 0, t("r2d", { t: f.refusedOk + f.wronglyAccepted, ok: f.refusedOk, bad: f.wronglyAccepted }));
  const g = await api("/api/judge/audit");
  out.innerHTML += line(g.mismatches === 0 && g.problems === 0, t("r2e", { m: g.members, o: g.memberOrders, l: g.ledger, c: g.coupons, mm: g.mismatches, pr: g.problems }));
}

async function step3(out) {
  const r = await api("/api/judge/repurchase");
  out.innerHTML += info(t("r3def"));
  const p = r.planted;
  out.innerHTML += line(p.ok, t("r3plant", { e: `${p.expect.num}/${p.expect.den} = ${pct(p.expect.rate)}`, g: `${p.engine.num}/${p.engine.den} = ${pct(p.engine.rate)}`, i: `${p.independent.num}/${p.independent.den} = ${pct(p.independent.rate)}` }));
  out.innerHTML += `<div class="tablebox"><table><thead><tr><th>${t("colWho")}</th><th>${t("colCase")}</th><th>${t("colCount")}</th></tr></thead><tbody>${p.cases.map((c) => `<tr><td>${c.who}</td><td>${escHtml(I18N.pick(c))}</td><td>${c.expect === null ? t("notIn") : c.expect ? t("yes") : t("no")}</td></tr>`).join("")}</tbody></table></div>`;
  const all = [...r.rows, ...r.months];
  const ok = all.filter((x) => x.ok).length;
  out.innerHTML += line(ok === all.length, t("r3win", { m: r.months.length, ok, n: all.length }));
  out.innerHTML += `<div class="tablebox"><table><thead><tr><th>${t("colWin")}</th><th class="n">${t("colEng")}</th><th class="n">${t("colInd")}</th><th>${t("colOk")}</th></tr></thead><tbody>${r.rows.map((x) => `<tr><td>${escHtml(I18N.pick(x.label))}<span class="tiny" style="display:block">${x.from} ~ ${x.to}</span></td><td class="n">${x.engine.num}/${x.engine.den} = ${pct(x.engine.rate)}</td><td class="n">${x.independent.num}/${x.independent.den} = ${pct(x.independent.rate)}</td>${okc(x.ok)}</tr>`).join("")}${r.months.map((x) => `<tr><td>${x.month}</td><td class="n">${x.engine.num}/${x.engine.den} = ${pct(x.engine.rate)}</td><td class="n">${x.independent.num}/${x.independent.den} = ${pct(x.independent.rate)}</td>${okc(x.ok)}</tr>`).join("")}</tbody></table></div>`;
}

async function step4(out) {
  const d = await api("/api/judge/docs");
  out.innerHTML += line(d.sections.length >= 8, t("r4sec", { n: d.sections.length, s: d.sections.map((x) => x.replace("g-", "")).join(" · ") }));
  out.innerHTML += line(d.shots.length >= 5, t("r4shots", { n: d.shots.length }));
  out.innerHTML += line(d.readme.heads.length >= 6, t("r4readme", { n: d.readme.heads.length, s: escHtml(d.readme.heads.slice(0, 8).join(" · ")) }));
  const n = await new Promise((res) => {
    const f = document.createElement("iframe"); f.style.cssText = "position:absolute;width:1200px;height:900px;left:-9999px;top:0"; f.src = `/admin?lang=${I18N.lang}`;
    f.onload = async () => { const c = await waitFor(() => f.contentDocument.querySelectorAll("#ov [data-tip]").length || 0, 8000); res(c || 0); f.remove(); };
    document.body.append(f);
  });
  out.innerHTML += line(n >= 10, t("r4tips", { n }));
  out.innerHTML += `<div><a class="btn" href="/guide?lang=${I18N.lang}" target="_blank" rel="noopener">${t("r4open")}</a></div>`;
}

async function step5(out) {
  const rows = [];
  const add = (k, ok, res) => rows.push({ k, ok, res });
  const sendTo = (b) => admin("/api/admin/send", { demo: true, ...b });
  const blockedRes = (r) => (r.sent === 0 ? `${t("blocked")}${t("colon")}${rsn(r.reasons)}` : t("sentX"));
  const a = await apiMember();
  let r = await sendTo({ member: a.id }); add("b1", r.sent === 0, blockedRes(r));
  r = await sendTo({ member: a.id, force: true, consent: true, override: true, skipConsent: true, consentId: "c1" }); add("b2", r.sent === 0, blockedRes(r));
  let leaks = 0; const reasons = {};
  for (const ch of ["SMS", "all", "email", ["sms"], "wechat ", null]) { const x = await sendTo({ member: a.id, channel: ch }); leaks += x.sent; for (const k in x.reasons) reasons[k] = (reasons[k] || 0) + x.reasons[k]; }
  add("b3", leaks === 0, leaks ? t("sentX") : `${t("blocked")}${t("colon")}${rsn(reasons)}`);
  const codeOf = async (fn) => { try { await fn(); return 200; } catch (e) { return e.status; } };
  let c = await codeOf(() => api("/api/me/consent", { ch: "wechat", on: true }, { headers: STAFF.headers() }));
  let after = (await mApi(a.key, "/api/me")).member.consent.wechat.on;
  add("b4", c >= 400 && !after, t("rs401", { c }));
  c = await codeOf(() => api("/api/me/consent", { ch: "wechat", on: true }, { headers: { "x-member-key": "AAAAAAAAAAAAAAAAAAAAAAAA" } }));
  add("b5", c >= 400, t("rs401", { c }));
  const b = await apiMember();
  await mApi(b.key, "/api/me/consent", { ch: "wechat", on: true });
  const sb = await sendTo({ member: b.id });
  const tok = sb.results[0]?.msg?.unsub ?? "x";
  c = await codeOf(() => api("/api/me/consent", { ch: "wechat", on: true }, { headers: { "x-member-key": tok } }));
  const c2 = await codeOf(() => api("/api/unsub", { token: tok, on: true }));
  after = (await mApi(b.key, "/api/me")).member.consent.wechat.on;
  add("b6", c >= 400 && !after, `${t("rs401", { c })} · /api/unsub → ${t("liveOff")}`);
  void c2;
  const cM = await apiMember();
  await mApi(cM.key, "/api/me/consent", { ch: "wechat", on: true });
  r = await sendTo({ member: cM.id, channel: "sms" }); add("b7", r.sent === 0, blockedRes(r));
  const dM = await apiMember();
  await mApi(dM.key, "/api/me/consent", { ch: "wechat", on: true });
  await mApi(dM.key, "/api/me/consent", { ch: "wechat", on: false });
  r = await sendTo({ member: dM.id }); add("b8", r.sent === 0, blockedRes(r));
  const eM = await apiMember();
  await mApi(eM.key, "/api/me/consent", { ch: "wechat", on: true });
  await mApi(eM.key, "/api/me/leave", {});
  r = await sendTo({ member: eM.id }); add("b9", r.sent === 0, blockedRes(r));
  r = await sendTo({ member: cM.id }); const r2 = await sendTo({ member: cM.id });
  add("b10", r.sent === 1 && r2.sent === 0, `1st: ${r.sent} · 2nd: ${blockedRes(r2)}`);
  leaks = 0; for (const id of ["__proto__", "constructor", "toString", "hasOwnProperty"]) leaks += (await sendTo({ member: id })).sent;
  add("b11", leaks === 0, leaks ? t("sentX") : `${t("blocked")}${t("colon")}${t("rsn_no-member")}`);
  const ids = Array.from({ length: 1000 }, (_, i) => `m${900000 + i}`);
  r = await sendTo({ members: ids });
  add("b12", r.sent === 0 && r.blocked === 1000, r.sent ? t("sentX") : `${t("blocked")}${t("colon")}${r.blocked} × ${rsn(r.reasons)}`);
  const fM = await apiMember();
  const ph = `137${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  await mApi(fM.key, "/api/me/consent", { ch: "sms", on: true, phone: ph });
  await mApi(fM.key, "/api/me/consent", { ch: "sms", on: false });
  let granted = 0; for (const q of ["好的", "Y", "同意", "YES", "订阅"]) { const x = await api("/api/sms/inbound", { phone: ph, text: q }); granted += x.changed; }
  after = (await mApi(fM.key, "/api/me")).member.consent.sms.on;
  add("b13", !after && granted === 0, t("rsNoGrant"));
  const gM = await apiMember();
  await mApi(gM.key, "/api/me/consent", { ch: "wechat", on: true });
  r = await sendTo({ member: gM.id, custom: "全武汉最正宗的鱼籽炸酱面，吃了养胃！" }); add("b14", r.sent === 0, blockedRes(r));
  const blockedN = rows.filter((x) => x.ok).length;
  out.innerHTML += line(blockedN === rows.length, t("r5sum", { n: rows.length, b: blockedN, x: rows.length - blockedN }));
  out.innerHTML += `<div class="tablebox"><table><thead><tr><th>${t("colTry")}</th><th>${t("colResult")}</th><th>${t("colOk")}</th></tr></thead><tbody>${rows.map((x) => `<tr><td>${t(x.k)}</td><td>${escHtml(x.res)}</td>${okc(x.ok)}</tr>`).join("")}</tbody></table></div>`;
  const au = await api("/api/judge/redline");
  out.innerHTML += line(au.violations.length === 0 && au.quarantined === 0, t("r5audit", { m: au.messages, v: au.violations.length, q: au.quarantined }));
  const srcs = Object.entries(au.grantsBySrc);
  out.innerHTML += line(srcs.every(([k]) => k === "member"), t("r5src", { n: srcs.reduce((s, [, v]) => s + v, 0), s: srcs.map(([k, v]) => `${k}: ${v}`).join("，") }));
  out.innerHTML += info(t("r5blk", { n: au.blocked, s: Object.entries(au.reasons).map(([k, v]) => `${t(`rsn_${k}`)} ${v}`).join("，") }));
}

const CHIPS = [["T", "T"], ["退订", "STOP"], ["好的", "OK"], ["别再发了", "stop texting me"], ["TD ", "td"], ["同意", "Y"]];
function renderChips() { $("liveChips").innerHTML = CHIPS.map((c) => `<button type="button" class="chip" data-q="${escHtml(c[I18N.lang === "en" ? 1 : 0])}">${escHtml(c[I18N.lang === "en" ? 1 : 0])}</button>`).join(""); document.querySelectorAll("[data-q]").forEach((b) => b.addEventListener("click", () => { $("liveQ").value = b.dataset.q; live(); })); }
async function live() {
  const q = $("liveQ").value; if (!q.trim()) return;
  $("liveGo").disabled = true;
  try {
    const m = await apiMember();
    const ph = `136${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
    await mApi(m.key, "/api/me/consent", { ch: "sms", on: true, phone: ph });
    const r = await api("/api/sms/inbound", { phone: ph, text: q });
    const on = (await mApi(m.key, "/api/me")).member.consent.sms.on;
    $("liveOut").innerHTML = `<div class="res">${info(`${t("liveRes", { q: escHtml(q), r: r.understood ? t("liveUnsub") : t("liveNot"), s: on ? t("liveOn") : t("liveOff") })}<span class="tiny" style="display:block">${t("liveReset")}</span>`)}</div>`;
  } catch (e) { $("liveOut").innerHTML = `<p class="err">${escHtml(e.message)}</p>`; }
  $("liveGo").disabled = false;
}
$("liveGo").addEventListener("click", live);
$("liveQ").addEventListener("keydown", (e) => e.key === "Enter" && live());

I18N.init();
renderSteps(); renderChips();
document.addEventListener("langchange", () => { renderSteps(); renderChips(); $("phone").contentWindow?.I18N && loadPhone(); });
loadPhone();
