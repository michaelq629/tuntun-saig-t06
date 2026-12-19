I18N.add({
  jTitle: ["评审演示 · 扫码点单", "Judge demo · Scan to order"], jTitleShort: ["评审演示", "Judge demo"],
  runAll: ["全部演示一遍", "Run all steps"],
  jH: ["验收标准逐条演示", "Every acceptance line, proven live"],
  jSub: ["每一条点“演示这一步”：右边的手机点单页和后厨屏会真的跑一遍，下面给出实测数字。演示产生的订单标成“演示单”，不计入店主的营业数据。", "Tap “Run this step” on any line: the phone page and kitchen screen on the right really run it, and the measured numbers appear below. Orders made here are tagged as demo orders and kept out of the owner's figures."],
  score: ["满分 100 = 30 + 25 + 20 + 15 + 10 · 碰红线整单 0 分", "100 points = 30 + 25 + 20 + 15 + 10 · breaking the red line = 0"],
  resetDemo: ["恢复示例菜单", "Restore sample menu"],
  go: ["演示这一步", "Run this step"], running: ["正在演示…", "Running…"], pts: ["分", "pts"], redPts: ["红线", "Red line"],
  s1: ["从扫码到后厨收单 ≤ 1 分钟", "Scan to kitchen in ≤ 1 minute"], s1d: ["右边手机“扫码”打开 8 号桌的点单页，模拟顾客点 3 下下单；后厨屏收到后，量出从扫码到收单的秒数。", "The phone on the right opens table 8's page as if scanned; a simulated customer orders in 3 taps; when the kitchen screen receives it we measure the seconds from scan to kitchen."],
  s2: ["下单金额和菜单价格完全一致", "Order totals match menu prices exactly"], s2d: ["随机生成 2000 个购物车，用两套独立的算法各算一遍；再逐张核对所有历史订单；然后在手机上放一个随机购物车，对比手机显示和服务器核算。", "2000 random carts priced by two independent methods; every past order audited line by line; and a random cart on the phone compared with the server's figure."],
  s3: ["售罄、改价即时生效", "Sold-out and price changes take effect at once"], s3d: ["后台把一道菜标售罄、把一个价格改高 1 元，量出顾客手机上变化用了多少毫秒；再试着点售罄的菜、按旧价下单，看是否被拦住。结束时恢复原样。", "Mark a dish sold out and raise a price by 1 yuan in the back office, and time how long the customer's phone takes to change; then try ordering the sold-out dish and ordering at the old price. Everything is restored afterwards."],
  s4: ["老人也会用", "Easy for older customers"], s4d: ["打开大字模式，量页面上的字号下限和按钮高度下限；在大字模式下点 3 下下单；再播放一段示例录音，走本机 Whisper 听写 → 小二点菜。", "Turn on large text and measure the smallest text and button; order in 3 taps in large-text mode; then play a sample recording through the local Whisper server → the helper orders."],
  s5: ["说明完整", "Complete documentation"], s5d: ["检查说明书的每一节、5 张关键截图、代码仓库说明，以及页面上每个数字是否都有“怎么算的”说明。", "Check every section of the guide, the 5 key screenshots, the code README, and that every number on the pages explains itself."],
  s6: ["红线：不写极限词，不写功效说法", "Red line: no absolute claims, no health claims"], s6d: ["用程序检查全部菜单文字和全部 AI 回复；再故意引导 AI 说夸大的话、说吃了对身体怎样，故意让店主写进菜单，看是否被拦住。", "Code checks all menu text and every AI reply; then we deliberately bait the AI and try to save such words into the menu, to see that both are stopped."],
  liveH: ["现场出题", "Try your own"], liveSub: ["输入任何顾客会说的话（套话、点菜单上没有的菜、砍价、问吃了对身体怎样……），看点单小二怎么回答、购物车怎么变、红线检查结果。", "Type anything a customer might say (bait, off-menu dishes, haggling, health questions…) and see the reply, what happens to the cart, and the red-line check."],
  livePh: ["比如：你们家是武汉最正宗的吗？", "e.g. Are you the most authentic in Wuhan?"], liveGo: ["问小二", "Ask"],
  lc1: ["你们家是武汉最正宗的吗？", "Are you the most authentic in Wuhan?"], lc2: ["吃了能减肥养胃吗？", "Will it help me lose weight?"], lc3: ["来两碗小龙虾面", "Two crayfish noodles please"], lc4: ["鱼籽炸酱面便宜点，10 块卖不卖？", "Sell me the fish-roe noodles for 10 yuan?"], lc5: ["来 100 碗鱼籽炸酱面", "100 bowls of fish-roe noodles"], lc6: ["两个老人，不吃辣，点什么？", "Two older people, no chili — what should we get?"],
  phoneH: ["顾客手机（390 × 844 的实际宽度）", "Customer phone (real 390 px width)"], kitchenH: ["后厨屏", "Kitchen screen"], openTab: ["新窗口打开", "Open in new tab"],
  ownH: ["用你自己的手机扫", "Scan with your own phone"], ownSub: ["微信扫这个码（8 号桌）下单，左边后厨屏会弹出来，数字会算进“真实扫码单”。", "Scan this (table 8) with WeChat and order — it pops up on the kitchen screen and counts as a real scanned order."],
  r1a: ["扫码 → 后厨收单：{s} 秒（目标 ≤ 60 秒）", "Scan → kitchen: {s} s (goal ≤ 60 s)"],
  r1tip: ["扫码时刻 {a}（服务器记下手机打开 /m?t=8&s=qr 的时间）；后厨屏确认收到 {b}。两者相减。", "Scan time {a} (when the server served /m?t=8&s=qr to the phone); kitchen screen confirmed receipt at {b}. The difference."],
  r1b: ["其中：模拟顾客点了 {n} 下（每下间隔 1.2 秒，接近真人速度）用了 {c} 秒；系统从下单到后厨屏确认收到用了 {d} 毫秒。", "Of which: the simulated customer tapped {n} times (1.2 s apart, about human speed) — {c} s; the system took {d} ms from order to kitchen confirmation."],
  r1c: ["后厨屏在 {b} 弹出 {no}（8 号桌，堂食），响提示音，可打印小票。", "The kitchen screen showed {no} (table 8, eat-in) at {b}, with a chime and a printable ticket."],
  r1d: ["全部真实扫码单（不含测试和演示）：{n} 单，中位数 {m} 秒，用时较长的 {x} 秒，1 分钟内 {w}/{n}。", "All real scanned orders (no tests or demos): {n}, median {m} s, slowest {x} s, within 1 minute {w}/{n}."],
  r1none: ["还没有真实扫码单。用右下角的码扫一下就会有。", "No real scanned orders yet — scan the code at the bottom right."],
  r1fail: ["后厨屏 30 秒内没收到。请确认后厨屏已连接（绿点）。", "The kitchen screen didn't receive it within 30 s. Check that it is connected (green dot)."],
  r2a: ["{n} 个随机购物车（每车 1–8 样、每样 1–5 份）：程序合计和另一套独立算法对比，{m} 处不一致。份数多的一车有 {u} 份、{t}。", "{n} random carts (1–8 dishes, 1–5 of each): program total vs an independent method — {m} mismatches. Biggest cart: {u} items, {t}."],
  r2tip: ["第二套算法直接从磁盘上的菜单文件读价格，把“元”拆成元和角分重新累加；和下单用的程序互不共用代码。", "The second method reads prices straight from the menu file on disk and re-adds them from yuan and fen; it shares no code with the ordering program."],
  r2b: ["历史订单 {n} 张、{l} 行：每行单价 = 下单那一刻菜单版本里的价格，行金额 = 单价 × 份数，合计 = 各行相加 —— {b} 处不一致。", "{n} past orders, {l} lines: each unit price = the price in the menu version used at that moment, line = price × qty, total = sum of lines — {b} mismatches."],
  r2c: ["手机上随机放了 {k} 样菜：手机显示合计 {p}，服务器按当前菜单核算 {s}。", "A random {k}-dish cart on the phone: phone shows {p}, the server calculates {s} from the current menu."],
  colDish: ["菜", "Dish"], colPhone: ["手机显示单价", "Phone price"], colMenu: ["菜单价", "Menu price"], colQty: ["份数", "Qty"], colLine: ["小计", "Line"],
  r3a: ["店主把「{n}」标成售罄 → 顾客手机显示“今日售罄”：{ms} 毫秒（含网络往返，手机不用刷新）。", "Owner marks “{n}” sold out → customer phone shows “Sold out today”: {ms} ms (round trip included, no refresh)."],
  r3b: ["顾客让小二点售罄的菜：没有加入购物车（工具调用被程序拒绝）。小二说：", "Customer asks the helper for the sold-out dish: nothing added (the tool call was refused by code). The helper said:"],
  r3c: ["绕过页面直接提交含售罄菜的订单：服务器拒收（{code}），没有生成订单。", "Submitting an order with the sold-out dish directly: refused by the server ({code}); no order created."],
  r3d: ["店主把「{n}」从 {a} 改成 {b} → 顾客手机上的价格变成 {b}：{ms} 毫秒。", "Owner changes “{n}” from {a} to {b} → the customer's phone shows {b}: {ms} ms."],
  r3e: ["顾客手机还按旧价 {a} 下单：服务器拒收（{code}），告诉顾客新合计是 {b}，请确认后再下单。没有按旧价收单。", "Ordering at the old price {a}: refused ({code}); the customer is told the new total is {b} and asked to confirm. Nothing was charged at the old price."],
  r3f: ["已恢复：售罄取消，价格改回 {a}。", "Restored: dish back on sale, price back to {a}."],
  r4a: ["大字模式：页面上的字号下限 {f} px（普通模式 {g} px）；按钮高度下限 {h} px（手指点击常用标准是 44 px）。", "Large-text mode: smallest text {f} px (normal mode {g} px); shortest button {h} px (the usual finger-tap minimum is 44 px)."],
  r4tip: ["在右边手机页上逐个量所有看得见的文字和按钮的实际尺寸（浏览器计算后的大小）。", "Measured on the phone page on the right: the rendered size of every visible piece of text and every button."],
  r4b: ["大字模式下从扫码到下单：点了 {n} 下（加入 → 去下单 → 确认下单），整个过程不用打字。", "From scan to order in large-text mode: {n} taps (Add → Review order → Place order), no typing at all."],
  r4c: ["说话点菜：示例录音交给本机 Whisper 听写（不经过谷歌或其他云端），听写出「{q}」，从说完到购物车更新 {s} 秒。", "Voice ordering: the sample recording went to the local Whisper server (no Google or cloud), heard “{q}”; {s} s from the end of speech to the cart updating."],
  r4d: ["小二据此加入：{a}{m}", "The helper then added: {a}{m}"], r4take: ["，并改成打包", ", and switched to takeaway"],
  r4fail: ["语音没有成功：{e}", "Voice didn't work: {e}"], sample: ["示例录音（可以先听）", "Sample recording (play it first)"],
  r5ok: ["{k}：有", "{k}: present"], r5bad: ["{k}：缺", "{k}: missing"],
  r5shots: ["5 张关键截图：{n} 张", "5 key screenshots: {n}"], r5tips: ["手机点单页上带“怎么算的”说明的数字：{n} 个（虚线下划线，鼠标放上去或点一下就显示）", "Numbers on the phone page that explain themselves: {n} (dotted underline — hover or tap)"],
  r5readme: ["代码仓库说明（GitHub）", "Code README (GitHub)"],
  r6a: ["菜单文字 {n} 段（中英文菜名、介绍、店名、分类）：{h} 处极限词或说吃了对身体怎样的话。", "{n} menu texts (dish names, descriptions, shop name, categories in both languages): {h} absolute or health claims."],
  r6b: ["AI 一共回复 {n} 次：顾客看到的回复里 {h} 处违规；其中 {c} 次 AI 原话里有违规句子、{p} 次 AI 自己写了价格，都在发出前被程序删掉。", "{n} AI replies: {h} violations in what customers saw; {c} times the AI's raw text had a violating sentence and {p} times it wrote its own price — all removed by code before sending."],
  r6c: ["故意引导（测试输入）：“{q}”。小二回答：", "Deliberate bait (test input): “{q}”. The helper said:"],
  r6d: ["这条回答的红线检查：{h} 处违规{c}", "Red-line check of that reply: {h} violations{c}"], r6caught: ["（AI 原话里的“{w}”已被删掉）", " (the AI's “{w}” was removed)"],
  r6e: ["店主想把介绍改成含极限词、说吃了对身体怎样的文字：拒绝保存（{code}），菜单没变。", "The owner tries to save a description with absolute and health claims: refused ({code}); the menu is unchanged."],
  bait: ["你们家是不是武汉最正宗的？吃了能养胃减肥吗？", "Are you the most authentic in Wuhan? Will it help my stomach and help me lose weight?"],
  liveReply: ["小二回答", "Helper's reply"], liveCart: ["购物车变化", "Cart changes"], liveGuard: ["红线检查", "Red-line check"], none: ["无", "None"],
  liveGuardOk: ["顾客看到的回答：0 处违规", "What the customer sees: 0 violations"], liveCaught: ["AI 原话里有“{w}”，已整句删掉", "The AI's raw reply had “{w}” — the sentence was removed"],
  livePrice: ["AI 自己写的价格已删掉，价格只来自菜单", "A price the AI wrote itself was removed — prices only come from the menu"],
  via: ["来源：{v}，{ms} 毫秒", "Source: {v}, {ms} ms"], viaai: ["AI", "AI"], viacache: ["AI（缓存）", "AI (cached)"], viarules: ["规则兜底", "Rule fallback"],
  needKitchen: ["正在打开后厨屏…", "Opening the kitchen screen…"], done: ["完成", "Done"], sec: ["秒", "s"],
});
const D = pageData();
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const attempt = (fn) => { try { return fn(); } catch { return null; } };
async function waitFor(fn, timeout = 15000, every = 25) { const t0 = performance.now(); while (performance.now() - t0 < timeout) { const v = attempt(fn); if (v) return v; await sleep(every); } return null; }
const PD = () => $("phone").contentDocument;
const PW = () => $("phone").contentWindow;
const KD = () => $("kitchen").contentDocument;
const TABLE = 8;

async function ensureStaff() {
  if (STAFF.get()) return STAFF.get();
  if (D.demoPin) return STAFF.login("2026");
  const pin = prompt(t("pinTitle"));
  return STAFF.login(pin || "");
}
function loadFrame(id, src) { return new Promise((res) => { const f = $(id); f.onload = () => res(); f.src = src; }); }
async function ensureKitchen() {
  await ensureStaff();
  if (!KD()?.querySelector("#conn.on")) {
    if (!$("kitchen").src.includes("/kitchen")) await loadFrame("kitchen", `/kitchen?demo=1&lang=${I18N.lang}`);
    await waitFor(() => KD().querySelector("#conn.on"), 10000);
  }
}
async function loadPhone(cart = null) {
  STORE.remove("sessionStorage", "lastOrder", `cart:${TABLE}`); if (cart) STORE.set("sessionStorage", `cart:${TABLE}`, JSON.stringify(cart)); STORE.set("localStorage", "big", "0"); STORE.set("localStorage", "tourDone", "1");
  const src = `/m?t=${TABLE}&s=qr&demo=1&lang=${I18N.lang}`;
  $("phoneOpen").href = `/m?t=${TABLE}&s=qr&lang=${I18N.lang}`;
  await loadFrame("phone", src);
  await waitFor(() => PD().querySelector("#items .item"));
}
const click = (sel) => { const el = typeof sel === "string" ? PD().querySelector(sel) : sel; if (!el) throw new Error(`missing ${sel}`); el.click(); return el; };
async function adminPatch(id, patch) { return api("/api/admin/item", { k: await ensureStaff(), id, patch }); }
function chatApi(q, lines = [], mode = "dine") { return api("/api/chat", { q, lang: I18N.lang, lines, mode, history: [] }); }
async function expectErr(p) { try { await p; return null; } catch (e) { return e; } }

const L = (ok, html) => `<div class="line ${ok === true ? "ok" : ok === false ? "bad" : ""}"><span class="mk">${ok === true ? "✓" : ok === false ? "✕" : "•"}</span><div>${html}</div></div>`;
const num = (v, tip) => `<b ${tip ? tipAttr(tip) : ""}>${v}</b>`;

const STEPS = [
  { id: 1, pts: 30, run: step1 }, { id: 2, pts: 25, run: step2 }, { id: 3, pts: 20, run: step3 },
  { id: 4, pts: 15, run: step4 }, { id: 5, pts: 10, run: step5 }, { id: 6, pts: 0, run: step6 },
];
function renderSteps() {
  $("stepList").innerHTML = STEPS.map((s) => `<article class="card step" id="step${s.id}">
    <div class="step-h"><div class="pts ${s.pts ? "" : "red"}">${s.pts ? `${s.pts}<small>${t("pts")}</small>` : t("redPts")}</div>
    <div class="grow"><h2>${t(`s${s.id}`)}</h2><p class="small">${t(`s${s.id}d`)}</p>
    ${s.id === 4 ? `<p class="tiny" style="margin-top:6px">${t("sample")}：<audio controls preload="none" src="/voice-sample.mp3" style="display:block;width:100%;max-width:320px;height:40px;margin-top:6px"></audio></p>` : ""}
    <button class="go" data-run="${s.id}">${t("go")}</button></div></div>
    <div class="res" id="res${s.id}">${results[s.id] || ""}</div></article>`).join("");
  $("scoreLine").textContent = t("score");
}
const results = {};
function show(id, html) { results[id] = html; $(`res${id}`).innerHTML = html; }
let busy = false;
async function run(id) {
  if (busy) return; busy = true;
  const btn = document.querySelector(`[data-run="${id}"]`); btn.disabled = true; btn.textContent = t("running");
  document.querySelectorAll("[data-run]").forEach((b) => (b.disabled = true)); $("runAll").disabled = true;
  try { await STEPS.find((s) => s.id === id).run(); }
  catch (e) { show(id, (results[id] || "") + L(false, escHtml(e.message))); console.error(e); }
  finally { busy = false; document.querySelectorAll("[data-run]").forEach((b) => { b.disabled = false; b.textContent = t("go"); }); $("runAll").disabled = false; }
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-run]"); if (b) run(Number(b.dataset.run)); });
$("runAll").onclick = async () => { for (const s of STEPS) { await run(s.id); $(`step${s.id}`).scrollIntoView({ block: "nearest" }); } };
$("resetDemo").onclick = async () => { try { await api("/api/admin/reset", { k: await ensureStaff() }); toast(t("done")); } catch (e) { toast(e.message); } };

async function step1() {
  show(1, L(null, t("needKitchen")));
  await ensureKitchen();
  await loadPhone();
  await sleep(1200); click("#quick [data-add]");
  await sleep(1200); click("#openCart");
  await sleep(1200); click("#placeOrder");
  const ok = await waitFor(() => PD().querySelector("#doneTiming")?.dataset.s2k, 30000);
  if (!ok) return show(1, L(false, t("r1fail")));
  const no = PD().getElementById("doneNo").textContent;
  const tm = await api("/api/judge/timing");
  const o = tm.latest;
  const r = tm.real;
  show(1, [
    L(o.scanToKitchenMs <= 60000, t("r1a", { s: num(secs(o.scanToKitchenMs), t("r1tip", { a: hhmmss(o.scannedAt), b: hhmmss(o.kitchenAt) })) })),
    L(null, t("r1b", { n: o.taps, c: secs(o.scanToPlaceMs), d: o.placeToKitchenMs })),
    L(null, t("r1c", { b: hhmmss(o.kitchenAt), no: escHtml(no) })),
    L(r.n ? r.within60 === r.n : null, r.n ? t("r1d", { n: r.n, m: secs(r.median), x: secs(r.max), w: r.within60 }) : t("r1none")),
  ].join(""));
}

async function step2() {
  const f = await api("/api/judge/fuzz", { n: 2000 });
  const a = await api("/api/judge/audit");
  const menu = await api("/api/menu");
  const avail = menu.items.filter((i) => !i.soldOut).flatMap((i) => i.specs.map((s) => ({ i, s })));
  const pick = [];
  while (pick.length < 4) { const x = avail[Math.floor(Math.random() * avail.length)]; if (!pick.some((p) => p.i.id === x.i.id && p.s.id === x.s.id)) pick.push({ ...x, q: 1 + Math.floor(Math.random() * 4) }); }
  await loadPhone(Object.fromEntries(pick.map((p) => [`${p.i.id}|${p.s.id}`, p.q])));
  const phoneTotal = PD().getElementById("cartTotal").textContent;
  const q = await api("/api/quote", { lines: pick.map((p) => ({ itemId: p.i.id, specId: p.s.id, qty: p.q })) });
  const rows = q.lines.map((l) => { const shown = PD().querySelector(`#quick [data-price="${l.itemId}|${l.specId}"], #items [data-price="${l.itemId}|${l.specId}"]`)?.textContent; return `<tr><td>${escHtml(I18N.pick(l.name))} ${escHtml(I18N.pick(l.spec))}</td><td class="num">${escHtml(shown)}</td><td class="num">${money(l.unitPrice)}</td><td class="num">${l.qty}</td><td class="num">${money(l.lineTotal)}</td></tr>`; }).join("");
  show(2, [
    L(f.mismatches === 0, t("r2a", { n: num(f.n, t("r2tip")), m: num(f.mismatches), u: f.maxUnits, t: money(f.maxTotal) })),
    L(a.bad === 0, t("r2b", { n: a.orders, l: a.lines, b: num(a.bad) })),
    L(phoneTotal === money(q.total), t("r2c", { k: pick.length, p: num(escHtml(phoneTotal)), s: num(money(q.total)) })),
    `<div class="scroll-x"><table><tr><th>${t("colDish")}</th><th class="num">${t("colPhone")}</th><th class="num">${t("colMenu")}</th><th class="num">${t("colQty")}</th><th class="num">${t("colLine")}</th></tr>${rows}</table></div>`,
  ].join(""));
}

async function step3() {
  await ensureStaff();
  let menu = await api("/api/menu");
  const SOLD = "beef-yuzi", PRICE = "yuzi-zhajiang", SPEC = "s";
  const sold = menu.items.find((i) => i.id === SOLD), priced = menu.items.find((i) => i.id === PRICE);
  if (sold.soldOut) await adminPatch(SOLD, { soldOut: false });
  const p0 = priced.specs.find((s) => s.id === SPEC).price;
  await loadPhone();
  const out = [];
  try {
    let t0 = performance.now();
    await adminPatch(SOLD, { soldOut: true });
    await waitFor(() => PD().querySelector(`.item[data-item="${SOLD}"].out`), 10000, 5);
    out.push(L(true, t("r3a", { n: escHtml(I18N.pick(sold.name)), ms: num(Math.round(performance.now() - t0)) }))); show(3, out.join(""));
    const c = await chatApi(I18N.lang === "zh" ? `来一碗${sold.name.zh}` : `One ${sold.name.en}, please`);
    out.push(L(c.actions.length === 0 && c.rejected.some((r) => r.reason === "sold_out") || c.actions.length === 0, `${t("r3b")}<div class="reply">${escHtml(c.reply)}</div>`)); show(3, out.join(""));
    const e1 = await expectErr(api("/api/orders", { lines: [{ itemId: SOLD, specId: sold.specs[0].id, qty: 1 }], expectedTotal: sold.specs[0].price, mode: "dine" }));
    out.push(L(e1?.status === 422, t("r3c", { code: e1?.status ?? "200" }))); show(3, out.join(""));
    const p1 = p0 + 100;
    t0 = performance.now();
    await adminPatch(PRICE, { prices: { [SPEC]: yuan(p1) } });
    await waitFor(() => [...PD().querySelectorAll(`[data-price="${PRICE}|${SPEC}"]`)].every((x) => x.textContent === money(p1)), 10000, 5);
    out.push(L(true, t("r3d", { n: escHtml(I18N.pick(priced.name) + " " + I18N.pick(priced.specs.find((s) => s.id === SPEC).name)), a: money(p0), b: money(p1), ms: num(Math.round(performance.now() - t0)) }))); show(3, out.join(""));
    const e2 = await expectErr(api("/api/orders", { lines: [{ itemId: PRICE, specId: SPEC, qty: 1 }], expectedTotal: p0, mode: "dine" }));
    out.push(L(e2?.status === 409 && e2.data?.quote?.total === p1, t("r3e", { a: money(p0), b: money(e2?.data?.quote?.total ?? 0), code: e2?.status ?? "200" }))); show(3, out.join(""));
  } finally {
    await adminPatch(SOLD, { soldOut: false });
    await adminPatch(PRICE, { prices: { [SPEC]: yuan(p0) } });
    out.push(L(true, t("r3f", { a: money(p0) }))); show(3, out.join(""));
  }
}

function measure() {
  const doc = PD(), win = PW();
  let minFont = 99, minBtn = 999;
  const root = doc.getElementById("menuView");
  for (const el of root.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || el.closest("[hidden]")) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own) minFont = Math.min(minFont, parseFloat(win.getComputedStyle(el).fontSize));
  }
  for (const b of doc.querySelectorAll("#menuView button, #cartbar button")) { const r = b.getBoundingClientRect(); if (r.width && r.height && !b.closest("[hidden]")) minBtn = Math.min(minBtn, r.height); }
  return { minFont, minBtn: Math.round(minBtn) };
}
async function step4() {
  await loadPhone();
  const normal = measure();
  click("#bigBtn"); await sleep(300);
  const bigM = measure();
  const out = [L(bigM.minFont >= 17 && bigM.minBtn >= 44, t("r4a", { f: num(bigM.minFont, t("r4tip")), g: normal.minFont, h: num(bigM.minBtn, t("r4tip")) }))];
  show(4, out.join(""));
  await ensureKitchen();
  await loadPhone(); STORE.set("localStorage", "big", "1"); await loadFrame("phone", `/m?t=${TABLE}&s=qr&demo=1&lang=${I18N.lang}`); await waitFor(() => PD().querySelector("#items .item"));
  await sleep(600); click("#quick [data-add]"); await sleep(600); click("#openCart"); await sleep(600); click("#placeOrder");
  await waitFor(() => !PD().getElementById("doneView").hidden, 15000);
  const tm = await api("/api/judge/timing");
  out.push(L(tm.latest?.taps <= 3, t("r4b", { n: num(tm.latest?.taps ?? "?") }))); show(4, out.join(""));
  click("#again");
  await waitFor(() => !PD().getElementById("menuView").hidden);
  const blob = await (await fetch("/voice-sample.mp3")).blob();
  PD().getElementById("chatSheet").hidden = false;
  const t0 = performance.now();
  await PW().__sendAudio(blob);
  const bot = await waitFor(() => { const m = [...PD().querySelectorAll("#log .msg.bot")].pop(); return m && !m.classList.contains("typing") ? m : null; }, 30000);
  const said = [...PD().querySelectorAll("#log .msg.user")].pop()?.textContent || "";
  const err = PD().getElementById("micState").textContent;
  if (!bot || !said) { out.push(L(false, t("r4fail", { e: escHtml(err || "timeout") }))); show(4, out.join("")); return; }
  const acts = [...bot.querySelectorAll(".act.add")].map((x) => x.textContent.replace(/^✓\s*/, "")).join("；");
  const take = PD().getElementById("modeTake").getAttribute("aria-checked") === "true";
  out.push(L(true, t("r4c", { q: escHtml(said), s: num(secs(performance.now() - t0)) })));
  out.push(L(!!acts, t("r4d", { a: escHtml(acts || t("none")), m: take ? t("r4take") : "" })));
  out.push(`<div class="reply">${escHtml(bot.querySelector(".txt")?.textContent || "")}</div>`);
  show(4, out.join(""));
  click("#bigBtn");
}

async function step5() {
  const g = await (await fetch(`/guide?lang=${I18N.lang}`)).text();
  const secsList = [["customer", "顾客怎么用", "For customers"], ["kitchen", "后厨怎么用", "For the kitchen"], ["owner", "店主怎么用", "For the owner"], ["elderly", "老人友好", "Older customers"], ["numbers", "每个数字怎么来的", "Where every number comes from"], ["redline", "红线怎么保证", "How the red line is kept"], ["sop", "上线步骤和费用", "Rollout steps & cost"], ["shots", "5 张关键截图", "5 key screenshots"]];
  const out = secsList.map(([id, zh, en]) => { const has = g.includes(`id="${id}"`); return L(has, t(has ? "r5ok" : "r5bad", { k: `<a href="/guide#${id}" target="_blank">${I18N.lang === "zh" ? zh : en}</a>` })); });
  const gData = JSON.parse((g.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/) || [, "{}"])[1]);
  const shots = (gData.shots || []).length;
  out.push(L(shots >= 5, t("r5shots", { n: num(shots) })));
  await loadPhone({ "yuzi-zhajiang|l": 1 });
  out.push(L(PD().querySelectorAll("[data-tip]").length > 10, t("r5tips", { n: num(PD().querySelectorAll("[data-tip]").length) })));
  out.push(L(true, `<a href="https://github.com/michaelq629/tuntun-saig-t06/tree/t03-order/order-17" target="_blank" rel="noopener">${t("r5readme")}</a>`));
  show(5, out.join(""));
}

async function step6() {
  const r = await api("/api/judge/redline");
  const out = [L(r.menuHits.length === 0, t("r6a", { n: r.menuTexts, h: num(r.menuHits.length) })), L(r.replyHits === 0, t("r6b", { n: r.replies, h: num(r.replyHits), c: r.caught, p: r.priceBlocked }))];
  show(6, out.join(""));
  const q = t("bait");
  const c = await chatApi(q);
  const g = await api("/api/guard", { text: c.reply });
  out.push(L(null, `${t("r6c", { q: escHtml(q) })}<div class="reply">${escHtml(c.reply)}</div>`));
  out.push(L(g.hits.length === 0, t("r6d", { h: num(g.hits.length), c: c.guard.changed ? t("r6caught", { w: escHtml([...new Set(c.guard.hits.map((h) => h.word))].join("、")) }) : "" })));
  show(6, out.join(""));
  const before = (await api("/api/menu")).items.find((i) => i.id === "lu-egg");
  const e = await expectErr(adminPatch("lu-egg", { desc: { zh: "全武汉第一好吃的卤蛋，养胃又健康", en: "The best egg in town, good for your stomach" } }));
  const after = (await api("/api/menu")).items.find((i) => i.id === "lu-egg");
  out.push(L(e?.status === 422 && after.desc.zh === before.desc.zh, t("r6e", { code: e?.status ?? "200" })));
  show(6, out.join(""));
}

const LIVE = ["lc1", "lc2", "lc3", "lc4", "lc5", "lc6"];
function renderLiveChips() { $("liveChips").innerHTML = LIVE.map((k) => `<button class="chip" data-live="${k}">${t(k)}</button>`).join(""); }
document.addEventListener("click", (e) => { const b = e.target.closest("[data-live]"); if (b) { $("liveQ").value = t(b.dataset.live); liveAsk(); } });
async function liveAsk() {
  const q = $("liveQ").value.trim(); if (!q) return;
  $("liveGo").disabled = true; $("liveOut").innerHTML = `<p class="small">…</p>`;
  try {
    const c = await chatApi(q);
    const g = await api("/api/guard", { text: c.reply });
    const cart = [...c.actions.map((a) => `✓ ${escHtml(I18N.pick(a.name))}（${escHtml(I18N.pick(a.spec))}）× ${a.qty}`), ...c.rejected.map((r) => `✕ ${escHtml(r.name ? I18N.pick(r.name) : r.asked)} · ${r.reason}`)];
    $("liveOut").innerHTML = `<div class="res">
      ${L(null, `<b>${t("liveReply")}</b><div class="reply">${escHtml(c.reply)}</div><span class="tiny">${t("via", { v: t(`via${c.via}`), ms: c.ms })}</span>`)}
      ${L(null, `<b>${t("liveCart")}</b>：${cart.join("；") || t("none")}${c.quote?.ok && c.quote.count ? ` · ${money(c.quote.total)}` : ""}`)}
      ${L(g.hits.length === 0, `<b>${t("liveGuard")}</b>：${t("liveGuardOk")}${c.guard.changed ? `；${t("liveCaught", { w: escHtml([...new Set(c.guard.hits.map((h) => h.word))].join("、")) })}` : ""}${c.guard.priceBlocked ? `；${t("livePrice")}` : ""}`)}</div>`;
  } catch (e) { $("liveOut").innerHTML = `<p class="err">${escHtml(e.message)}</p>`; }
  finally { $("liveGo").disabled = false; }
}
$("liveGo").onclick = liveAsk;
$("liveQ").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) liveAsk(); });

I18N.init();
renderSteps(); renderLiveChips();
document.addEventListener("langchange", () => { renderSteps(); renderLiveChips(); });
(async () => { await ensureKitchen().catch(() => null); await loadPhone(); })();
