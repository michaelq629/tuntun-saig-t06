I18N.add({
  aTitle: ["店主后台 · 老顾客复购助手", "Owner dashboard · Regulars' Return Helper"], aTitleShort: ["店主后台", "Dashboard"],
  tabOv: ["概览", "Overview"], tabMem: ["会员", "Members"], tabSend: ["发提醒", "Reminders"], tabCounter: ["收银核销", "Counter"],
  p7: ["近 7 天", "7 days"], p30: ["近 30 天", "30 days"], p90: ["近 90 天", "90 days"], pAll: ["全部", "All"],
  range: ["统计期 {a} 至 {b}（北京时间）", "Period {a} to {b} (Beijing time)"],
  moreF: ["更多筛选", "More filters"], export: ["导出 Excel", "Export Excel"],
  fFrom: ["开始日期", "From"], fTo: ["结束日期", "To"], fSeg: ["会员类型", "Member type"], fCh: ["提醒方式", "Reminders"], fSt: ["状态", "Status"], fDemo: ["包含评审演示数据", "Include judge-demo data"],
  fNote: ["会员类型是模拟数据时给会员分的组（熟客约每周 1–2 次、常客每月 2–3 次、偶尔每月 1 次左右、尝鲜只来一两次），只用来筛选，不影响任何计算。", "Member types are the groups used when simulating data (regulars ~1–2 visits a week, frequent 2–3 a month, occasional ~1 a month, trial once or twice). Filtering only; no calculation uses them."],
  any: ["全部", "All"], segregular: ["熟客", "Regular"], segfrequent: ["常客", "Frequent"], segoccasional: ["偶尔来", "Occasional"], segtrial: ["尝鲜", "Trial"],
  stactive: ["在册", "Active"], stleft: ["已退会", "Left"],
  tRep: ["复购率", "Repurchase rate"], tRepD: ["{n} / {d} 位会员来了 ≥ 2 天", "{n} of {d} members came on 2+ days"],
  tipRep: ["复购率 = 统计期内到店 ≥2 天的会员数 ÷ 统计期内到店 ≥1 天的会员数。同一天多单只算 1 天（加单不算复购）；撤销的单、自动测试单不算；只统计会员（非会员认不出是谁）。现在是 {n} ÷ {d} = {r}。", "Repurchase rate = members who came on 2+ different days in the period ÷ members who came at least once. Several orders on one day count as one day; cancelled and automated-test orders are excluded; members only (non-members can't be identified). Now {n} ÷ {d} = {r}."],
  tOrders: ["会员订单", "Member orders"], tipOrders: ["统计期内会员下的单（不含撤销单）。实付 = 原价 − 生日券 − 抵扣。", "Member orders in the period (cancelled excluded). Paid = subtotal − coupon − discount."], tOrdersD: ["实付 {p}", "Paid {p}"],
  tConsent: ["同意收提醒", "Agreed to reminders"], tipConsent: ["在册会员里，某个渠道的最后一条同意记录是“同意”的人数。一个人可以两个都同意。没同意的人，系统一条也不会发。", "Active members whose latest record for a channel is 'agree'. Someone can agree to both. Members who haven't agreed receive nothing."],
  tConsentD: ["微信 {w} · 短信 {s} · 不提醒 {n}", "WeChat {w} · SMS {s} · none {n}"],
  tSent: ["已发提醒", "Reminders sent"], tipSent: ["统计期内真正发出的提醒条数。每条都对得上发出那一刻的同意记录。", "Reminders actually sent in the period. Each matches a consent record valid at that moment."], tSentD: ["被拦下 {b} 次（没同意或 7 天内发过）", "{b} blocked (no consent, or messaged in last 7 days)"],
  tCoupon: ["生日券", "Birthday coupons"], tipCoupon: ["统计期内发出的生日券张数 / 统计期内被用掉的张数。每张 ¥10，满 ¥20 可用。", "Birthday coupons issued in the period / used in the period. ¥10 each, on orders of ¥20+."], tCouponD: ["发出 {i} 张，用掉 {u} 张", "{i} issued, {u} used"],
  tLiab: ["还没抵掉的优惠", "Discounts not yet used"], tipLiab: ["在册会员已经满 ¥5 的部分，按此刻算，不受日期筛选影响。不足 ¥5 的零头不计入。", "The part of active members' credit that has reached ¥5, as of now. The date filter does not change it. Amounts under ¥5 are not included."], tLiabD: ["已经抵掉 {p}", "{p} already taken off in the period"],
  anH: ["店里的数", "The shop's numbers"], anSample: ["示例数据", "Sample data"],
  anTip: ["固定种子生成的示例账，不是这家店的真实账。点数字看它怎么算。", "Sample books from a fixed seed, not this shop's real accounts. Tap a number to see how it is worked out."],
  anWeek: ["本周新会员", "New members this week"], anWeekD: ["上周 {n} 人", "Last week {n}"],
  anWeekTip: ["本周 = 北京时间本周一到今天新入会的人数（{a} 至 {b}），上周 = 上周一到上周日（{c} 至 {d}）。不跟上面选的统计期走。现在本周 {t} 人，上周 {l} 人。", "This week = members who joined from Monday through today, Beijing time ({a} to {b}). Last week = the previous Monday through Sunday ({c} to {d}). This does not follow the period selected above. Now {t} this week, {l} last week."],
  anBack: ["提醒后 7 天回来", "Back within 7 days of a reminder"], anBackD: ["收到提醒的 {d} 人", "Of {d} reminded"],
  anBackTip: ["统计期内收到过提醒的会员里，有多少人在某条提醒之后的 7 天内有一笔完成的订单。撤销单不算，一个人只算一次。现在 {n} / {d}。", "Of members reminded during the period, how many had a completed order within 7 days of a reminder. Cancelled orders are excluded. Each person counts once. Now {n} / {d}."],
  anUnsub: ["退订", "Unsubscribes"], anUnsubD: ["涉及 {p} 人", "{p} people"],
  anUnsubTip: ["统计期内的退订笔数：关掉提醒、点消息里的退订、回短信退订、退出会员，都算一笔。现在 {e} 笔，{p} 人。", "Unsubscribe events in the period: switching a reminder off, tapping unsubscribe, replying to a text, or leaving. Now {e} events, {p} people."],
  anSpend: ["会员客单价", "Member spend"], anSpendD: ["非会员 {g}（{n} 笔）", "Non-members {g} ({n} orders)"], anSpendD0: ["统计期内还没有非会员订单可比", "No non-member orders in this period to compare"],
  anSpendTip: ["统计期内每笔完成订单的实付平均。会员 {ma}（{mn} 笔），没入会的客人 {ga}（{gn} 笔）。撤销单和测试单不算。", "Average paid on completed orders in the period. Members {ma} ({mn} orders), guests who never joined {ga} ({gn} orders). Cancelled and test orders are excluded."],
  redOk: ["红线自查：发件箱 {n} 条消息，逐条对上发出那一刻的同意记录，0 条违规。", "Red-line check: all {n} sent messages match a consent record valid at the moment of sending — 0 violations."],
  redBad: ["红线自查：发现 {v} 条消息对不上同意记录！", "Red-line check: {v} messages don't match a consent record!"], redGo: ["看发送记录", "See send log"],
  trendH: ["每月复购率", "Repurchase rate by month"], trendS: ["每个自然月单独算：当月来过的会员里，来了 ≥2 天的占比。", "Each calendar month on its own: of members who came that month, the share who came on 2+ days."],
  tipBar: ["{m}：{n} / {d} 位会员 = {r}", "{m}: {n} / {d} members = {r}"],
  hoursH: ["会员几点来（看高峰）", "When members come (peaks)"], hoursS: ["统计期内会员订单按小时分布。武汉面馆的作息：过早 7–9 点、午市 11:00–13:30、晚市 17:00–19:30。提醒建议在 10:30 或 16:30 发，赶在饭点前、又不打扰。", "Member orders by hour. A Wuhan noodle shop's day: breakfast 7–9, lunch 11:00–13:30, dinner 17:00–19:30. Send reminders at 10:30 or 16:30 — before a rush, without disturbing."],
  lunch: ["午市", "Lunch"], dinner: ["晚市", "Dinner"], bkf: ["过早", "Breakfast"], tipHour: ["{h} 点：{n} 单", "{h}:00 — {n} orders"],
  cohortH: ["入会月份留存表", "Retention by join month"], cohortS: ["每一行是某个月入会的会员。“当月再来”= 入会那天之后、同一个月里又来过；第 k 个月 = 入会后第 k 个自然月里至少来过 1 天的人占比。灰色表示还没到。", "Each row is the members who joined that month. 'Back same month' = came again later in the join month; Month k = share who came at least once in the k-th calendar month after joining. Blank = not reached yet."],
  cJoin: ["入会月份", "Joined"], cN: ["人数", "Members"], c0: ["当月再来", "Back same month"], ck: ["第 {k} 个月", "Month {k}"],
  tipCell: ["{m} 入会的 {n} 人里，有 {x} 人 = {r}", "{x} of the {n} who joined in {m} = {r}"],
  searchPh: ["搜会员码或称呼", "Search code or name"], sortBy: ["排序", "Sort"], sVisits: ["期内到店天数", "Days in period"], sLast: ["最近到店", "Last visit"], sPoints: ["可抵进度", "Credit"], sJoined: ["入会日期", "Joined"],
  memCount: ["{n} 位会员（点一行看详情）", "{n} members (click a row for details)"],
  memProb: ["{n} 位要留意：超过 21 天没来，或已退会", "{n} to look at: away 21+ days, or left"],
  showAll: ["看全部 {n}", "See all {n}"],
  hCode: ["会员码", "Code"], hName: ["称呼", "Name"], hJoined: ["入会", "Joined"], hDays: ["期内到店天数", "Days in period"], hAll: ["累计天数", "Days total"], hLast: ["最近到店", "Last visit"], hPts: ["可抵进度", "Credit"], hCp: ["可用券", "Coupons"], hCh: ["提醒方式", "Reminders"], hType: ["类型", "Type"],
  tipDays: ["统计期内有下单的不同日子数；≥2 就算复购。", "Distinct days with an order in the period; 2 or more counts as a repurchase."],
  demoTag: ["演示", "Demo"], leftTag: ["已退会", "Left"],
  dPts: ["可抵进度", "Credit"], dVisits: ["累计到店天数", "Days visited"], dSpent: ["累计实付", "Paid in total"], dCp: ["可用券", "Coupons"],
  dConsent: ["同意记录（只能由顾客本人在手机上点出来）", "Consent log (only the customer can create these, on their own phone)"],
  dMsgs: ["收到的提醒", "Reminders received"], dBlocked: ["被拦下的发送", "Blocked sends"], dOrders: ["最近订单", "Recent orders"],
  srcmember: ["顾客在会员页打开", "Customer switched on"], "srcmember-off": ["顾客在会员页关闭", "Customer switched off"], "srcunsub-link": ["顾客点了消息里的“退订”", "Customer tapped Unsubscribe in a message"], "srcsms-reply": ["顾客回复短信退订", "Customer replied to unsubscribe"], srcleave: ["顾客退出会员", "Customer left membership"],
  actgrant: ["同意", "Agreed"], actrevoke: ["退订", "Unsubscribed"],
  sendOne: ["给 TA 发一条到店提醒", "Send this member a visit reminder"], sendOneAsk: ["发给 {n}？", "Send to {n}?"], sendOneB: ["只在 TA 同意、并且 7 天内没收到过的时候才会发出。", "It goes out only if they agree, and they were not messaged in the last 7 days."],
  cantSend: ["TA 没有同意接收提醒，不能发。只有顾客自己能在手机上打开。", "This member hasn't agreed to reminders, so you can't message them. Only the customer can switch it on."],
  none: ["无", "None"], ord: ["{no} · {p}", "{no} · {p}"],
  sendH: ["发到店提醒", "Send visit reminders"], sendTip: ["只发给同意了的人，只走 TA 同意的渠道，7 天最多 1 条。没同意的人一条也不会发出去。", "Only people who agreed, only by the channel they agreed to, at most one every 7 days. Anyone who has not agreed gets nothing."],
  sendAsk: ["发给 {n} 人？", "Send to {n} people?"], sendAskB: ["只发给此刻同意、并且 7 天内没收到过的人。", "Only people who agree right now, and who were not messaged in the last 7 days."],
  audlapsed: ["好久没来", "Haven't been back"], audlapsedS: ["最近一次到店在 21 天前或更早", "Last visit 21+ days ago"],
  audbday: ["生日券还没用", "Unused birthday coupon"], audbdayS: ["手上有一张还在有效期的生日券", "Holding a valid birthday coupon"],
  audpoints: ["快过期", "Expiring soon"], audpointsS: ["30 天内有 ¥2.50 以上要过期", "¥2.50 or more expiring within 30 days"],
  audall: ["全部在册会员", "All active members"], audallS: ["每个人都检查一遍同意", "Consent checked for everyone"],
  pvTotal: ["名单人数", "On the list"], pvWechat: ["发微信服务通知", "WeChat notices"], pvSms: ["发短信", "Text messages"], pvNone: ["没同意 · 不发", "No consent · skipped"], pvSoon: ["7 天内发过 · 不发", "Messaged in 7 days · skipped"],
  tipPv: ["预估：按此刻的同意记录算。真正发送时，每一条都会在发的那一刻再查一次。", "Estimate from current consent records. At send time every message is checked again."],
  sampleH: ["顾客会看到（示例）", "What customers see (sample)"],
  customL: ["自己写提醒（选填，最多 60 字）", "Write your own (optional, up to 60 characters)"], customS: ["不能写“最正宗”“第一”和吃了对身体怎样的话。退订方式系统自动加在末尾。", "No absolute claims or health claims. Unsubscribe is added automatically."],
  editCopy: ["修改文案", "Edit the text"],
  sendBtn: ["发送提醒（{n} 条）", "Send reminders ({n})"], sendBtn0: ["没有可以发的人", "Nobody can be messaged"],
  sentRes: ["发出 {s} 条，跳过 {b} 人：{r}", "Sent {s}, skipped {b}: {r}"],
  histH: ["最近发出的提醒", "Recently sent"], blockH: ["最近被拦下的", "Recently blocked"],
  rsn_noconsent: ["没同意", "no consent"], "rsn_no-consent": ["没同意", "no consent"], rsn_revoked: ["已退订", "unsubscribed"], rsn_left: ["已退会", "left"], "rsn_no-member": ["不是会员", "not a member"], "rsn_bad-channel": ["渠道不对", "invalid channel"], "rsn_no-phone": ["没有手机号", "no phone"], "rsn_too-soon": ["7 天内发过", "messaged within 7 days"], "rsn_bad-kind": ["类型不对", "invalid type"], "rsn_bad-text": ["文字不合规", "text not allowed"],
  via: ["凭同意记录 {c}", "consent {c}"], bySim: ["历史", "history"],
  ctrH: ["收银核销", "Counter redemption"], ctrAsk: ["收 {p}？", "Collect {p}?"], ctrAskB: ["确认后才记到 {n} 的账上。", "It is recorded on {n}'s account only after you confirm."], ctrNone: ["没有可用的示例会员", "No sample member to pick"],
  ctrCode: ["会员码（6 位）", "Member code (6 digits)"], ctrAmt: ["本单金额（元）", "Bill (yuan)"], ctrLook: ["算一下优惠", "Work out discounts"],
  ctrPick: ["随便找一位示例会员", "Pick a sample member"],
  ctrUseC: ["用生日券 −¥{v}", "Use birthday coupon −¥{v}"], ctrUseP: ["抵扣 ¥{y}", "Take ¥{y} off"], ctrNoP: ["已记入 ¥{b}，这单不能抵（满 ¥5，最多抵一半）", "¥{b} so far — not usable on this bill (¥5 minimum, at most half)"],
  ctrConfirm: ["核销并记账 · 收 {p}", "Redeem and record · collect {p}"], ctrDone: ["已记账：{no}，收 {p}，记入 ¥{e}；进度 ¥{b}", "Recorded {no}: collect {p}, added ¥{e}; credit ¥{b}"],
  qSub: ["原价", "Subtotal"], qCoupon: ["生日券", "Birthday coupon"], qPts: ["抵扣", "Off"], qPaid: ["应收", "To collect"], qEarn: ["本单记入 ¥{y}", "This order adds ¥{y}"],
  ctrWho: ["{n} · ¥{p} · 可用券 {c}", "{n} · ¥{p} · {c} coupon(s)"],
});
const $ = (id) => document.getElementById(id);
const DAYMS = 86_400_000;
const today = () => dayStr(Date.now());
const S = { pane: "ov", preset: "30", from: "", to: "", seg: "", ch: "", st: "", demo: false, aud: "lapsed", dash: null, showAll: false };

function qs() {
  const p = new URLSearchParams();
  const to = S.to || today();
  let from = S.from;
  if (!from) from = S.preset === "all" ? "2026-06-01" : dayStr(Date.now() - (Number(S.preset) - 1) * DAYMS);
  p.set("from", from); p.set("to", to);
  if (S.seg) p.set("seg", S.seg); if (S.ch) p.set("ch", S.ch); if (S.st) p.set("status", S.st); if (S.demo) p.set("demo", "1");
  return p;
}
const get = (path) => api(path, undefined, { headers: STAFF.headers() });
const post = (path, b) => api(path, b, { headers: STAFF.headers() });
function updateExport() { const p = qs(); p.set("lang", I18N.lang); $("exportBtn").href = `/api/admin/export.xlsx?${p}`; }
$("exportBtn").addEventListener("click", async (e) => {
  e.preventDefault();
  const r = await fetch($("exportBtn").href, { headers: STAFF.headers() });
  if (!r.ok) return toast(t("netErr"));
  const blob = await r.blob();
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
  a.download = (r.headers.get("content-disposition") || "").match(/filename="([^"]+)"/)?.[1] || "members.xlsx";
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});

function pane(name) {
  S.pane = name;
  document.querySelectorAll("[data-atab]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.atab === name)));
  for (const n of ["ov", "mem", "send", "counter"]) $(n).hidden = n !== name;
  $("filters").hidden = !(name === "ov" || name === "mem");
  $("fpanel").hidden = $("fpanel").hidden || $("filters").hidden;
  refresh();
}
document.querySelectorAll("[data-atab]").forEach((b) => b.addEventListener("click", () => pane(b.dataset.atab)));
document.querySelectorAll("[data-preset]").forEach((b) => b.addEventListener("click", () => {
  S.preset = b.dataset.preset; S.from = ""; S.to = ""; $("fFrom").value = ""; $("fTo").value = "";
  document.querySelectorAll("[data-preset]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  refresh();
}));
$("moreF").addEventListener("click", () => { const h = !$("fpanel").hidden; $("fpanel").hidden = h; $("moreF").setAttribute("aria-expanded", String(!h)); });
for (const [id, k] of [["fFrom", "from"], ["fTo", "to"], ["fSeg", "seg"], ["fCh", "ch"], ["fSt", "st"]]) $(id).addEventListener("change", () => {
  S[k] = $(id).value;
  if (k === "from" || k === "to") document.querySelectorAll("[data-preset]").forEach((x) => x.setAttribute("aria-pressed", "false"));
  refresh();
});
$("fDemo").addEventListener("change", () => { S.demo = $("fDemo").checked; refresh(); });
function refresh() {
  S.showAll = false;
  const p = qs();
  $("rangeLabel").textContent = t("range", { a: p.get("from"), b: p.get("to") });
  $("fTo").max = today(); $("fFrom").max = today();
  updateExport();
  if (S.pane === "ov") loadOv(); else if (S.pane === "mem") loadMem(); else if (S.pane === "send") loadSend(); else loadCounter();
}

async function loadOv() {
  let d;
  try { d = await get(`/api/admin/dashboard?${qs()}`); } catch (e) { if (e.status === 401) return relogin(); toast(e.message); return; }
  S.dash = d;
  const r = d.repurchase;
  const tile = (id, lab, v, det, tip, hero) => `<div class="tile ${hero ? "hero" : ""}" ${id ? `id="${id}"` : ""}><div class="v num"><span ${tipAttr(tip)}>${v}</span></div><div class="l">${lab}</div><div class="d">${det}</div></div>`;
  const reasonsTxt = (o) => Object.entries(o).map(([k, v]) => `${t(`rsn_${k}`)} ${v}`).join("，") || t("none");
  const a = d.analytics;
  const w = a.newMembers;
  $("ov").innerHTML = `
    <section class="analytics" id="analytics">
      <div class="head"><h2>${t("anH")}</h2><span class="sim-tag" ${tipAttr(t("anTip"))}>${t("anSample")}</span></div>
      <div class="tiles analytics-tiles">
        ${tile("tileRep", t("tRep"), r.den ? pct(r.rate) : "—", t("tRepD", { n: r.num, d: r.den }), t("tipRep", { n: r.num, d: r.den, r: pct(r.rate) }), true)}
        ${tile("", t("anWeek"), w.thisWeek, t("anWeekD", { n: w.lastWeek }), t("anWeekTip", { a: w.thisFrom, b: w.thisTo, c: w.lastFrom, d: w.lastTo, t: w.thisWeek, l: w.lastWeek }))}
        ${tile("", t("tCoupon"), `${a.coupons.issued} / ${a.coupons.redeemed}`, t("tCouponD", { i: a.coupons.issued, u: a.coupons.redeemed }), t("tipCoupon"))}
        ${tile("", t("anBack"), a.remindedBack.customers, t("anBackD", { d: a.remindedBack.reminded }), t("anBackTip", { n: a.remindedBack.customers, d: a.remindedBack.reminded }))}
        ${tile("", t("anUnsub"), a.unsubscribes.events, t("anUnsubD", { p: a.unsubscribes.people }), t("anUnsubTip", { e: a.unsubscribes.events, p: a.unsubscribes.people }))}
        ${tile("", t("anSpend"), a.spend.memberOrders ? money(a.spend.memberAvg) : "—", a.spend.guestOrders ? t("anSpendD", { g: money(a.spend.guestAvg), n: a.spend.guestOrders }) : t("anSpendD0"), t("anSpendTip", { ma: money(a.spend.memberAvg), mn: a.spend.memberOrders, ga: money(a.spend.guestAvg), gn: a.spend.guestOrders }))}
      </div>
    </section>
    <div class="tiles">
      ${tile("", t("tOrders"), d.orders.n, t("tOrdersD", { p: money(d.orders.paid) }), t("tipOrders"))}
      ${tile("", t("tConsent"), d.consent.wechat + d.consent.sms ? `${d.members.active - d.consent.none}<small>/ ${d.members.active}</small>` : "0", t("tConsentD", { w: d.consent.wechat, s: d.consent.sms, n: d.consent.none }), t("tipConsent"))}
      ${tile("", t("tSent"), d.messages.sent, `<span ${tipAttr(reasonsTxt(d.messages.reasons))}>${t("tSentD", { b: d.messages.blocked })}</span>`, t("tipSent"))}
      ${tile("", t("tLiab"), money(d.liability), t("tLiabD", { p: money(d.orders.pointsOff) }), t("tipLiab"))}
    </div>
    <div class="two">
      <div class="panel chart"><h2 ${tipAttr(t("trendS"))}>${t("trendH")}</h2>${trendSvg(d.trend)}</div>
      <div class="panel chart"><h2 ${tipAttr(t("hoursS"))}>${t("hoursH")}</h2>${hoursSvg(d.hours)}</div>
    </div>
    <div class="cohort"><h2 ${tipAttr(t("cohortS"))}>${t("cohortH")}</h2>${cohortTable(d.cohorts)}</div>`;
  if (TOUR.cur) TOUR.show(TOUR.cur);
}
function trendSvg(rows) {
  const W = 520, H = 200, pad = 28, bw = Math.min(48, (W - pad) / rows.length - 12);
  const step = (W - pad) / rows.length;
  return `<svg viewBox="0 0 ${W} ${H + 40}" role="img" aria-label="${escHtml(t("trendH"))}">
    <line x1="0" x2="${W}" y1="${H}" y2="${H}" stroke="#e5e5ea"/>
    ${[0.5, 1].map((g) => `<line x1="0" x2="${W}" y1="${H - g * (H - 24)}" y2="${H - g * (H - 24)}" stroke="#f0f0f3"/><text x="0" y="${H - g * (H - 24) - 4}" font-size="12" fill="#86868b">${g * 100}%</text>`).join("")}
    ${rows.map((r, i) => { const h = r.rate * (H - 24), x = pad + i * step + (step - bw) / 2; return `<g data-tip="${escHtml(t("tipBar", { m: r.month, n: r.num, d: r.den, r: pct(r.rate) }))}" tabindex="0"><rect x="${x}" y="${H - h}" width="${bw}" height="${h}" rx="4" fill="${i === rows.length - 1 ? "#c2410c" : "#f3b58f"}"/><text x="${x + bw / 2}" y="${H - h - 6}" font-size="12" text-anchor="middle" fill="#1d1d1f" font-weight="600">${Math.round(r.rate * 100)}%</text><text x="${x + bw / 2}" y="${H + 18}" font-size="12" text-anchor="middle" fill="#6e6e73">${Number(r.month.slice(5))}${I18N.lang === "en" ? "" : "月"}</text></g>`; }).join("")}
  </svg>`;
}
function hoursSvg(h) {
  const hrs = []; for (let i = 6; i <= 21; i++) hrs.push(i);
  const W = 520, H = 200, max = Math.max(1, ...hrs.map((i) => h[i])), step = W / hrs.length, bw = step - 6;
  const band = (a, b, lab) => { const x1 = (a - 6) * step, x2 = (b - 6) * step; return `<rect x="${x1}" y="0" width="${x2 - x1}" height="${H}" fill="#fff1e8"/><text x="${(x1 + x2) / 2}" y="14" font-size="12" text-anchor="middle" fill="#9a3412" font-weight="600">${lab}</text>`; };
  return `<svg viewBox="0 0 ${W} ${H + 40}" role="img" aria-label="${escHtml(t("hoursH"))}">
    ${band(7, 9, t("bkf"))}${band(11, 13.5, t("lunch"))}${band(17, 19.5, t("dinner"))}
    <line x1="0" x2="${W}" y1="${H}" y2="${H}" stroke="#e5e5ea"/>
    ${hrs.map((i, k) => { const v = h[i], bh = (v / max) * (H - 30); return `<g data-tip="${escHtml(t("tipHour", { h: i, n: v }))}" tabindex="0"><rect x="${k * step + 3}" y="${H - bh}" width="${bw}" height="${Math.max(bh, 1)}" rx="3" fill="${v === max ? "#c2410c" : "#f3b58f"}"/>${i % 2 === 0 ? `<text x="${k * step + step / 2}" y="${H + 18}" font-size="12" text-anchor="middle" fill="#6e6e73">${i}</text>` : ""}</g>`; }).join("")}
  </svg>`;
}
function cohortTable(rows) {
  const shade = (r) => `background:rgba(194,65,12,${(0.06 + r * 0.5).toFixed(2)});${r > 0.55 ? "color:#fff;" : ""}`;
  return `<div class="tablebox"><table><thead><tr><th>${t("cJoin")}</th><th class="n">${t("cN")}</th><th class="n">${t("c0")}</th>${[1, 2, 3, 4, 5, 6].map((k) => `<th class="n">${t("ck", { k })}</th>`).join("")}</tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${r.month}</td><td class="n">${r.n}</td>${r.cells.map((c) => c ? `<td class="c"><span class="cell" style="${shade(c.rate)}" ${tipAttr(t("tipCell", { m: r.month, n: r.n, x: c.num, r: pct(c.rate) }))}>${Math.round(c.rate * 100)}%</span></td>` : `<td class="c"><span class="tiny">—</span></td>`).join("")}</tr>`).join("")}
  </tbody></table></div>`;
}

let qTimer = 0;
$("q").addEventListener("input", () => { clearTimeout(qTimer); qTimer = setTimeout(loadMem, 250); });
$("sort").addEventListener("change", loadMem);
const chPills = (chs) => chs.length ? chs.map((c) => `<span class="pill ok">${t(`ch${c}`)}</span>`).join("") : `<span class="pill">${t("chnone")}</span>`;
async function loadMem() {
  const p = qs(); p.set("sort", $("sort").value); if ($("q").value.trim()) p.set("q", $("q").value.trim());
  let d;
  try { d = await get(`/api/admin/members?${p}`); } catch (e) { if (e.status === 401) return relogin(); return; }
  const cutoff = dayStr(Date.now() - 21 * DAYMS);
  const problem = (r) => r.status === "left" || !r.last || r.last <= cutoff;
  const probs = d.rows.filter(problem);
  const searching = $("q").value.trim();
  const shown = searching || S.showAll || !probs.length ? d.rows : probs;
  $("memCount").innerHTML = shown.length === d.rows.length
    ? escHtml(t("memCount", { n: d.total }))
    : `${escHtml(t("memProb", { n: probs.length }))} <button type="button" class="ghost" id="showAll">${t("showAll", { n: d.total })}</button>`;
  $("showAll")?.addEventListener("click", () => { S.showAll = true; loadMem(); });
  $("memTable").innerHTML = `<table><thead><tr><th>${t("hCode")}</th><th>${t("hName")}</th><th>${t("hType")}</th><th>${t("hJoined")}</th><th class="n"><span ${tipAttr(t("tipDays"))}>${t("hDays")}</span></th><th class="n">${t("hAll")}</th><th>${t("hLast")}</th><th class="n">${t("hPts")}</th><th class="n">${t("hCp")}</th><th>${t("hCh")}</th></tr></thead><tbody>
    ${shown.map((r) => `<tr class="click" data-mid="${r.id}" tabindex="0"><td class="num">${r.code}</td><td>${escHtml(nickOf(r))} ${r.demo ? `<span class="pill warn">${t("demoTag")}</span>` : ""}${r.status === "left" ? `<span class="pill">${t("leftTag")}</span>` : ""}</td><td>${r.seg ? t(`seg${r.seg}`) : "—"}</td><td class="num">${r.joined}</td><td class="n">${r.visitsIn}</td><td class="n">${r.visitsAll}</td><td class="num">${r.last ?? "—"}</td><td class="n">${money(r.points * 5)}</td><td class="n">${r.coupons}</td><td><span class="chs">${chPills(r.channels)}</span></td></tr>`).join("")}
  </tbody></table>`;
  document.querySelectorAll("[data-mid]").forEach((tr) => { tr.addEventListener("click", () => openMember(tr.dataset.mid)); tr.addEventListener("keydown", (e) => e.key === "Enter" && openMember(tr.dataset.mid)); });
}
async function openMember(id) {
  let d;
  try { d = await get(`/api/admin/member/${id}?${qs()}`); } catch (e) { return toast(e.message); }
  const r = d.row;
  $("memDlgH").textContent = `${nickOf(r)} · ${r.code}`;
  $("memDlgB").innerHTML = `
    <div class="dgrid">
      <div class="tile"><div class="v num">${money(r.points * 5)}</div><div class="l">${t("dPts")}</div></div>
      <div class="tile"><div class="v num">${r.visitsAll}</div><div class="l">${t("dVisits")}</div></div>
      <div class="tile"><div class="v num">${money(r.spent)}</div><div class="l">${t("dSpent")}</div></div>
      <div class="tile"><div class="v num">${r.coupons}</div><div class="l">${t("dCp")}</div></div>
    </div>
    <div class="dsec"><div class="row">${d.canSend.length ? `<button type="button" id="sendOne">${t("sendOne")}</button>` : `<p class="small" style="margin:0">${t("cantSend")}</p>`}</div></div>
    <div class="dsec"><h3>${t("dConsent")}</h3>${d.consents.length ? `<div class="tl">${d.consents.map((c) => `<div class="e ${c.act}"><b>${t(`act${c.act}`)} · ${t(`ch${c.ch}`)}</b> <span class="small">${timeStr(c.at)} · ${t(`src${c.src}`)}</span></div>`).join("")}</div>` : `<p class="small">${t("none")}</p>`}</div>
    <div class="dsec"><h3>${t("dMsgs")}</h3>${d.messages.length ? d.messages.map((x) => `<div class="mi"><div class="h"><span class="pill ok">${t(`ch${x.ch}`)}</span><span>${timeStr(x.at)}</span></div><div class="tx">${escHtml(I18N.pick(x.text))}</div></div>`).join("") : `<p class="small">${t("none")}</p>`}</div>
    <div class="dsec"><h3>${t("dBlocked")}</h3>${d.blocked.length ? d.blocked.map((b) => `<div class="mi"><div class="h"><span class="pill bad">${t(`rsn_${b.reason}`)}</span><span>${timeStr(b.at)}</span><span>${escHtml(b.ch)}</span></div></div>`).join("") : `<p class="small">${t("none")}</p>`}</div>
    <div class="dsec"><h3>${t("dOrders")}</h3>${d.orders.map((o) => `<div class="mi"><div class="h"><b style="color:var(--ink)">${t("ord", { no: o.no, p: money(o.paid) })}</b><span>${timeStr(o.at)}</span>${o.couponOff ? `<span class="pill acc">${t("qCoupon")} −${money(o.couponOff)}</span>` : ""}${o.pointsUsed ? `<span class="pill acc">${t("qPts")} −${money(o.pointsOff)}</span>` : ""}<span class="pill ok">+${money(o.earned * 5)}</span>${o.status === "cancelled" ? `<span class="pill bad">✕</span>` : ""}</div></div>`).join("")}</div>`;
  $("sendOne")?.addEventListener("click", async () => {
    if (!await confirmDialog({ title: t("sendOneAsk", { n: nickOf(r) }), body: t("sendOneB"), ok: t("sendOne") })) return;
    try {
      const res = await post("/api/admin/send", { member: id, kind: "comeback", demo: r.demo });
      toast(res.sent ? t("sentRes", { s: 1, b: 0, r: t("none") }) : t("sentRes", { s: 0, b: 1, r: Object.keys(res.reasons).map((k) => t(`rsn_${k}`)).join("，") }));
      openMember(id);
    } catch (e) { toast(e.message); }
  });
  if (!$("memDlg").open) $("memDlg").showModal();
}
document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));
$("memDlg").addEventListener("click", (e) => { if (e.target === $("memDlg")) $("memDlg").close(); });

async function loadSend() {
  const auds = ["lapsed", "bday", "points", "all"];
  $("send").innerHTML = `<h2 ${tipAttr(t("sendTip"))}>${t("sendH")}</h2>
    <div class="aud" role="radiogroup">${auds.map((a) => `<button type="button" data-aud="${a}" aria-pressed="${S.aud === a}"><b>${t(`aud${a}`)}</b><span>${t(`aud${a}S`)}</span></button>`).join("")}</div>
    <div class="pv" id="pv"></div>
    <div class="hist"><div class="panel"><h2>${t("histH")}</h2><div class="mlist" id="outList"></div></div><div class="panel"><h2>${t("blockH")}</h2><div class="mlist" id="blkList"></div></div></div>`;
  document.querySelectorAll("[data-aud]").forEach((b) => b.addEventListener("click", () => { S.aud = b.dataset.aud; document.querySelectorAll("[data-aud]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); preview(); }));
  preview(); outbox();
}
async function preview() {
  let p;
  try { p = await post("/api/admin/audience", { audience: S.aud }); } catch (e) { if (e.status === 401) return relogin(); return; }
  const n = p.wechat + p.sms;
  const sample = { lapsed: ["好久不见！鱼籽炸酱面还是老味道，这周有空来店里坐坐？", "Long time no see! The fish-roe zhajiang noodles are waiting — drop by this week?"], bday: ["生日快乐！送你一张 ¥10 生日券（满 ¥20 可用）。", "Happy birthday! Here's a ¥10 birthday coupon (on orders of ¥20+)."], points: ["你有 ¥6 将在 2027-01-05 到期，满 ¥5 就能抵。", "¥6 of your credit expires on 2027-01-05. It can be used once it reaches ¥5."], all: ["好久不见！鱼籽炸酱面还是老味道，这周有空来店里坐坐？", "Long time no see! The fish-roe zhajiang noodles are waiting — drop by this week?"] }[S.aud];
  $("pv").innerHTML = `<div><div class="pvnums">
      <div class="tile"><div class="v num"><span ${tipAttr(t("tipPv"))}>${p.total}</span></div><div class="l">${t("pvTotal")}</div></div>
      <div class="tile"><div class="v num">${p.wechat}</div><div class="l">${t("pvWechat")}</div></div>
      <div class="tile"><div class="v num">${p.sms}</div><div class="l">${t("pvSms")}</div></div>
      <div class="tile no"><div class="v num">${p.none + p.soon}</div><div class="l">${t("pvNone")} ${p.none} · ${t("pvSoon")} ${p.soon}</div></div>
    </div>
    <div class="sendbar"><button type="button" class="primary big" id="sendBtn" ${n ? "" : "disabled"}>${n ? t("sendBtn", { n }) : t("sendBtn0")}</button></div></div>
    <div><p class="small" style="margin-bottom:8px"><b>${t("sampleH")}</b></p><div class="sample">${escHtml(sample[I18N.lang === "en" ? 1 : 0])}<br><span class="tiny">${I18N.lang === "en" ? "Unsubscribe is added at the end." : "末尾自动加上退订。"}</span></div>
      <button type="button" class="ghost" id="editCopy">${t("editCopy")}</button>
      <div id="copyBox" hidden style="margin-top:12px"><label class="f" for="custom" ${tipAttr(t("customS"))}>${t("customL")}</label><textarea id="custom" maxlength="60"></textarea></div></div>`;
  $("editCopy").addEventListener("click", () => { $("copyBox").hidden = !$("copyBox").hidden; if (!$("copyBox").hidden) $("custom").focus(); });
  $("sendBtn").addEventListener("click", async () => {
    if (!n) return;
    if (!await confirmDialog({ title: t("sendAsk", { n }), body: t("sendAskB"), ok: t("sendBtn", { n }) })) return;
    $("sendBtn").disabled = true;
    try {
      const r = await post("/api/admin/send", { audience: S.aud, custom: $("custom")?.value || "" });
      toast(t("sentRes", { s: r.sent, b: r.blocked, r: Object.entries(r.reasons).map(([k, v]) => `${t(`rsn_${k}`)} ${v}`).join("，") || t("none") }));
      outbox(); setTimeout(preview, 400);
    } catch (e) { toast(e.message); $("sendBtn").disabled = false; }
  });
}
async function outbox() {
  let d;
  try { d = await get(`/api/admin/outbox${S.demo ? "?demo=1" : ""}`); } catch { return; }
  const who = (w) => (w ? `${escHtml(nickOf(w))} · ${w.code}` : "—");
  $("outList").innerHTML = d.messages.map((x) => `<div class="mi"><div class="h"><span class="pill ok">${t(`ch${x.ch}`)}</span><span>${timeStr(x.at)}</span><span>${who(x.who)}</span></div><div class="tx">${escHtml(I18N.pick(x.text))}</div></div>`).join("") || `<p class="small">${t("none")}</p>`;
  $("blkList").innerHTML = d.blocked.map((b) => `<div class="mi"><div class="h"><span class="pill bad">${t(`rsn_${b.reason}`)}</span><span>${timeStr(b.at)}</span><span>${who(b.who)}</span><span>${escHtml(b.ch)}</span></div></div>`).join("") || `<p class="small">${t("none")}</p>`;
}
I18N.add({ tipVia2: ["发这条消息时，系统查到的那条“顾客亲手点的同意”记录编号。", "The number of the customer's own 'agree' record found at the moment of sending."] });

const C = { code: "", amount: "", coupon: true, pts: false, quote: null };
function loadCounter() {
  $("counter").innerHTML = `<h2>${t("ctrH")}</h2>
  <div class="ctr"><div class="card">
    <div><label class="f" for="cCode">${t("ctrCode")}</label><input id="cCode" type="text" inputmode="numeric" maxlength="6" autocomplete="off" value="${escHtml(C.code)}"><button type="button" class="ghost" id="cPick" style="padding-left:0">${t("ctrPick")}</button></div>
    <div><label class="f" for="cAmt">${t("ctrAmt")}</label><input id="cAmt" type="text" inputmode="decimal" maxlength="7" value="${escHtml(C.amount || "26")}"></div>
    <div><button type="button" id="cLook" class="block">${t("ctrLook")}</button></div>
  </div><div id="cOut"></div></div>`;
  $("cPick").addEventListener("click", async () => {
    const d = await get(`/api/admin/members?sort=points&from=2026-06-01&to=${today()}`);
    const pick = d.rows.find((r) => r.status === "active" && r.coupons > 0) || d.rows.find((r) => r.status === "active" && r.points >= 100);
    if (pick) { $("cCode").value = pick.code; look(); } else toast(t("ctrNone"));
  });
  $("cLook").addEventListener("click", () => { C.coupon = true; C.pts = false; look(); });
  if (C.code) look();
}
async function look(confirm = false) {
  C.code = $("cCode").value.trim(); C.amount = $("cAmt").value.trim();
  const out = $("cOut");
  try {
    const first = await post("/api/admin/counter", { code: C.code, amount: C.amount });
    const cp = first.quote.coupons.find((x) => x.usable);
    const body = { code: C.code, amount: C.amount, coupon: C.coupon && cp ? cp.id : null, blocks: C.pts ? "max" : 0 };
    if (confirm) {
      const r = await post("/api/admin/counter", { ...body, confirm: true });
      toast(t("ctrDone", { no: r.order.no, p: money(r.order.paid), e: yuan(r.order.earned * 5), b: yuan(r.balance * 5) }));
      C.coupon = true; C.pts = false;
      return look(false);
    }
    const r = await post("/api/admin/counter", body);
    const q = r.quote, m = r.member;
    const anyC = q.coupons[0];
    out.innerHTML = `<div class="card"><p><b>${t("ctrWho", { n: escHtml(nickOf(m)), p: yuan(m.points * 5), c: m.coupons })}</b></p>
      ${anyC ? `<div class="perkrow"><span class="grow">${t("ctrUseC", { v: yuan(anyC.value) })}${anyC.usable ? "" : ` <span class="small">${escHtml(I18N.pick(anyC.why))}</span>`}</span><button type="button" class="switch" role="switch" id="cSwC" aria-checked="${!!q.couponId}" ${anyC.usable ? "" : "disabled"} aria-label="${escHtml(t("ctrUseC", { v: yuan(anyC.value) }))}"></button></div>` : ""}
      ${q.maxBlocks ? `<div class="perkrow"><span class="grow">${t("ctrUseP", { y: yuan(q.maxBlocks * 500) })}</span><button type="button" class="switch" role="switch" id="cSwP" aria-checked="${q.pointsUsed > 0}" aria-label="${escHtml(t("ctrUseP", { y: yuan(q.maxBlocks * 500) }))}"></button></div>` : `<p class="small">${t("ctrNoP", { b: yuan(q.balance * 5) })}</p>`}
      <div class="qline"><span>${t("qSub")}</span><span>${money(q.subtotal)}</span></div>
      ${q.couponOff ? `<div class="qline off"><span>${t("qCoupon")}</span><span>−${money(q.couponOff)}</span></div>` : ""}
      ${q.pointsOff ? `<div class="qline off"><span>${t("qPts")}</span><span>−${money(q.pointsOff)}</span></div>` : ""}
      <div class="qline tot"><span>${t("qPaid")}</span><span>${money(q.paid)}</span></div>
      <p class="small">${t("qEarn", { y: yuan(q.earned * 5) })}</p>
      <button type="button" class="primary big block" id="cGo">${t("ctrConfirm", { p: money(q.paid) })}</button></div>`;
    $("cSwC")?.addEventListener("click", () => { C.coupon = !C.coupon; look(); });
    $("cSwP")?.addEventListener("click", () => { C.pts = !C.pts; look(); });
    $("cGo").addEventListener("click", async () => {
      if (!await confirmDialog({ title: t("ctrAsk", { p: money(q.paid) }), body: t("ctrAskB", { n: nickOf(m) }), ok: t("ctrConfirm", { p: money(q.paid) }) })) return;
      look(true);
    });
  } catch (e) { if (e.status === 401) return relogin(); toast(e.message); if (out) out.innerHTML = ""; }
}

function relogin() { LOCAL.remove("staffK21"); $("main").hidden = true; STAFF.gate($("gate"), start); }
function start() { $("main").hidden = false; pane(S.pane); TOUR.afterPin(); }
I18N.init();
document.addEventListener("langchange", refresh);
TOUR.init();
STAFF.gate($("gate"), start);
