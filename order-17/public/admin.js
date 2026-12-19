I18N.add({
  aTitle: ["店主后台 · 陶仙居", "Back office · Taoxianju"], aTitleShort: ["店主后台", "Back office"],
  tMenu: ["菜单和价格", "Menu & prices"], tOrders: ["生意数据", "Business numbers"], tQr: ["桌贴二维码", "Table QR codes"],
  liveTitle: ["改了马上生效", "Changes go live at once"], liveSub: ["改价格：在框里改完按回车（或点别处）。卖完了：把右边的“在售”开关关掉。顾客手机上不用刷新就会变。", "To change a price: edit the box and press Enter (or click elsewhere). Sold out: switch “On sale” off. Customers' phones update without refreshing."],
  mPhones: ["台手机和后厨屏正开着，改了马上看到", "phones and kitchen screens open now — they see changes at once"],
  tipPhones: ["此刻开着点单页、和服务器保持实时连接的手机数量（包括后厨屏）。保存后它们会马上收到新菜单。", "Phones (and kitchen screens) with the order page open and a live connection right now. They get the new menu the moment you save."],
  menuFoot: ["菜单第 {v} 版 · 最后修改 {t}（每保存一次加 1，订单记下当时的版本，方便核对价格）", "Menu version {v} · last changed {t} (goes up by 1 on every save; orders record it so prices can be checked)"],
  addDish: ["＋ 新增菜品", "+ Add a dish"], resetMenu: ["恢复示例菜单", "Restore sample menu"],
  resetAsk: ["把菜单恢复成示例菜单（价格、售罄都恢复）？订单不受影响。", "Restore the sample menu (prices and sold-out states)? Orders are not affected."],
  soldLab: ["已售罄", "Sold out"], onLab: ["在售", "On sale"], hiddenTag: ["已下架", "Hidden"], fShow: ["在顾客菜单里显示（不勾 = 下架）", "Show on the customer menu (untick to hide)"], saleAria: ["{n} 在售", "{n} on sale"],
  savedV: ["已生效，已推送给 {n} 台手机和后厨屏", "Live now — pushed to {n} phones and kitchen screens"],
  priceBad: ["价格要写数字，比如 16 或 16.5", "Price must be a number, e.g. 16 or 16.5"],
  editDish: ["改菜品", "Edit dish"], newDish: ["新增菜品", "New dish"],
  fNameZh: ["菜名（中文）", "Name (Chinese)"], fNameEn: ["菜名（英文，可不填）", "Name (English, optional)"], fDescZh: ["介绍（中文）", "Description (Chinese)"], fDescEn: ["介绍（英文，可不填）", "Description (English, optional)"],
  fCat: ["分类", "Category"], fSpicy: ["辣度", "Spice level"], fEmoji: ["图标", "Icon"], fPrice: ["价格（元）", "Price (yuan)"],
  spicy0: ["不辣", "Not spicy"], spicy1: ["微辣", "Mild"], spicy2: ["中辣", "Medium hot"], spicy3: ["辣", "Hot"],
  redlineNote: ["保存前会自动检查：不能写夸大的极限词（带“最”字的说法、排名说法等），也不能写吃了对身体有什么好处。", "Checked before saving: no absolute claims (superlatives, rankings) and no claims about what the food does for your body."],
  fFrom: ["从", "From"], fTo: ["到", "To"], fMode: ["方式", "Mode"], fStatus: ["状态", "Status"], all: ["全部", "All"], dine: ["堂食", "Eat in"], take: ["打包", "Takeaway"],
  stNew: ["新单", "New"], stCooking: ["在做", "Cooking"], stReady: ["已出餐", "Ready"], stCancelled: ["已取消", "Cancelled"],
  fTest: ["包括测试单和演示单", "Include test & demo orders"], fToday: ["只看今天", "Today only"], export: ["导出 Excel", "Export Excel"],
  tipGuard: ["AI 一共回复了多少次，其中多少次含极限词、说吃了对身体怎样的话或自己写的价格，被程序删掉后才发给顾客。顾客看到的回复里一句都没有。", "How many AI replies there were, and how many contained an absolute claim, a health claim or a made-up price that code removed before the customer saw it. None reached a customer."], none: ["暂无", "None yet"], sec: ["秒", "s"],
  withSample: ["包含示例历史数据", "Include sample history"],
  sampleOn: ["这里的图表混入了 14 天的示例历史订单（{s} 单，程序按真实面馆的节奏生成，不是真实生意），让图表不空；真实订单 {r} 单。测试单和演示单一律不算。取消勾选就只看真实订单。", "These charts include 14 days of sample history ({s} orders generated in a noodle shop's daily rhythm — not real business) so they aren't empty; real orders: {r}. Test and demo orders never count. Untick to see real orders only."],
  sampleOff: ["只看真实订单（{r} 单）。测试单、演示单和示例历史数据都不算。", "Real orders only ({r}). Test orders, demo orders and sample history are excluded."],
  aRevenue: ["今天营业额（到现在）", "Revenue today (so far)"], aOrders: ["今天订单数", "Orders today"], aAvg: ["今天客单价", "Average ticket today"], aS2k: ["扫码→后厨收单（中位数）", "Scan → kitchen (median)"],
  vsYday: ["比昨天同一时间", "vs yesterday, same time"], vsWeek: ["比上周同一天同一时间", "vs same day last week"],
  tipARevenue: ["今天 0 点到现在，所有没取消的订单金额相加；每单金额 = 每行“菜单单价 × 份数”相加（程序算，不是 AI）。下面两行：和昨天、上周同一天在同一个钟点之前的营业额比，这样比才公平。", "From midnight to now, the totals of all non-cancelled orders added up; each total = “menu unit price × quantity” per line, added up (by code, not AI). Below: compared with yesterday and the same day last week up to the same clock time, so the comparison is fair."],
  tipAOrders: ["今天 0 点到现在、没取消的订单数，和昨天、上周同一天同一时间之前的单数比。", "Non-cancelled orders from midnight to now, compared with yesterday and the same day last week up to the same time."],
  tipAAvg: ["客单价 = 今天营业额 ÷ 今天订单数。营业额变了，看是单多了，还是每单花得多了。", "Average ticket = revenue today ÷ orders today. When revenue moves, this tells you whether it's more orders or bigger orders."],
  tipAS2k: ["每张真实扫码单：后厨屏收到的时刻 − 顾客扫码打开点单页的时刻（服务器时钟），排好后取中间值。只算真实订单，不算示例、测试和演示单。目标 1 分钟内。", "For each real scanned order: when the kitchen screen got it − when the customer opened the page from the QR code (server clock); the middle value. Real orders only — no sample, test or demo orders. Goal: within 1 minute."],
  s2kSub: ["{w}/{n} 单在 1 分钟内 · 最长 {m} 秒", "{w}/{n} within 1 min · longest {m} s"],
  dailyTitle: ["近 14 天营业额", "Revenue, last 14 days"], dailySub: ["每天所有没取消的订单金额相加。橙色是今天（到现在）。把鼠标放在柱子上看数字。", "Each day's non-cancelled order totals added up. Orange is today (so far). Hover a bar for the number."],
  hoursTitle: ["每小时订单：高峰在几点", "Orders by hour: when the rush is"],
  hoursSubT: ["柱子 = 过去 7 天每个钟点平均几单；把鼠标放在柱子上看今天这个钟点的单数。高峰是 {h}:00–{h2}:00（平均 {n} 单）。中国时间。", "Bars = average orders in each hour over the past 7 days; hover a bar for today's orders in that hour. The rush is {h}:00–{h2}:00 (avg {n}). China time."],
  hourTip: ["{h}:00–{h2}:00 · 过去 7 天平均 {a} 单 · 今天 {t} 单", "{h}:00–{h2}:00 · past 7 days avg {a} · today {t}"],
  dayTip: ["{d} · 营业额 {r} · {n} 单", "{d} · revenue {r} · {n} orders"],
  itemsTitle: ["卖得多的菜", "Selling well"], itemsSub: ["过去 7 天（不含今天）每道菜卖了几份、收了多少钱，按份数排。", "Portions and revenue per dish over the past 7 days (not counting today), ranked by portions."],
  worstTitle: ["卖得少的菜", "Selling slowly"], worstSub: ["过去 7 天份数排在后面的菜（不算加料）。可以考虑换个介绍、调价，或者下架。", "Dishes with the fewest portions over the past 7 days (add-ons excluded). Consider a new description, a new price, or taking them off."],
  moreTitle: ["过去 7 天还值得看的", "Also worth a look (past 7 days)"],
  fMix: ["堂食 / 打包", "Eat in / takeaway"], fMixTip: ["过去 7 天堂食单数 / 打包单数；下面是今天。", "Eat-in / takeaway orders over the past 7 days; today below."],
  fSrc: ["自己点 / 小二打字 / 说话点", "Tapped / helper / voice"], fSrcTip: ["过去 7 天的订单是怎么点的：顾客自己点按钮、用点单小二打字、或者跟服务员说话。", "How orders were placed over the past 7 days: tapping buttons, typing to the helper, or talking to the waiter."],
  fSold: ["想点但已售罄", "Tried a sold-out dish"], fSoldTip: ["顾客点了已售罄的菜的次数（点了售罄按钮、跟服务员或小二要、或者下单时刚好卖完）。次数多的菜说明可以多备一点。", "How often customers tried to order a sold-out dish (tapped it, asked the waiter or helper, or it sold out as they ordered). Frequent ones are worth preparing more of."],
  fSoldSub: ["今天 {t} 次 · {l}", "today {t} · {l}"],
  fRepeat: ["加单（同一桌吃着又点）", "Add-on orders (same table ordered again)"], fRepeatTip: ["堂食顾客下完一单后，在同一台手机上点“再点一单”又下的单数 / 堂食单数。", "Eat-in orders placed with “Order something else” on the same phone after a first order / all eat-in orders."],
  fGuard: ["AI 回复被红线拦下", "AI replies caught by the red line"],
  vsToday: ["今天", "today"], colDish: ["菜品", "Dish"], colQty: ["份数", "Qty"], colRev: ["金额", "Revenue"],
  ordersTitle: ["订单明细", "Orders"], ordersSub: ["点一行看详情：每样菜的单价、份数、金额，以及每个时间点。", "Click a row for details: unit prices, quantities, totals and every timestamp."],
  colNo: ["取餐号", "No."], colTime: ["时间", "Time"], colMode: ["方式", "Mode"], colTable: ["桌", "Table"], colItems: ["菜品", "Items"], colTotal: ["金额", "Total"], colS2k: ["扫码→收单", "Scan→kitchen"], colStatus: ["状态", "Status"],
  noOrders: ["这个范围里没有订单。", "No orders in this range."],
  dOrder: ["订单 {no}", "Order {no}"], dMenuV: ["用的菜单版本", "Menu version used"], dScan: ["扫码打开点单页", "Opened page from QR"], dPlaced: ["下单", "Placed"], dPushed: ["推送到后厨", "Pushed to kitchen"],
  dKitchen: ["后厨屏收单", "Kitchen received"], dCooking: ["开始做", "Started"], dReady: ["出餐", "Ready"], dSource: ["怎么点的", "How it was ordered"], dTaps: ["顾客点了几下", "Customer taps"], dBig: ["大字模式", "Large text"],
  srcTap: ["自己点", "Tapped"], srcChat: ["小二帮点", "Helper"], srcVoice: ["说话点", "Voice"], srcMixed: ["点 + 小二", "Mixed"], yes: ["是", "Yes"], no: ["否", "No"],
  lineCalc: ["{u} × {q} = {l}", "{u} × {q} = {l}"], cancelOrder: ["取消这单", "Cancel this order"],
  recTitle: ["店长推荐", "Owner's picks"], recSub: ["顾客菜单顶部按这个顺序显示，服务员也先推荐它们。点菜名右边的 ☆ 加入或取消，用 ↑ ↓ 排顺序，马上生效。", "Shown at the top of the customer menu in this order, and the waiter suggests them first. Tap ☆ next to a dish to add or remove it; use ↑ ↓ to reorder. Changes go live at once."],
  recEmpty: ["还没有店长推荐。点菜名右边的 ☆ 加一道。", "No picks yet. Tap ☆ next to a dish to add one."],
  recUp: ["上移 {n}", "Move {n} up"], recDown: ["下移 {n}", "Move {n} down"], recRemove: ["取消推荐 {n}", "Remove {n} from picks"], recToggle: ["设为店长推荐：{n}", "Owner's pick: {n}"],
  recFull: ["店长推荐最多 6 道", "At most 6 owner's picks"], recSold: ["（今日售罄，顾客暂时看不到）", " (sold out today — hidden from customers for now)"],
  hotLine: ["热卖（程序自动算）：{l}", "Popular (worked out by code): {l}"], hotTip: ["最近 7 天每道菜点的份数，排前 3 且至少 3 份的标“热卖”（不算加料，不算测试单和演示单；演示版含示例历史订单）。", "Portions ordered per dish in the last 7 days; the top 3 with at least 3 portions are marked “Popular” (add-ons, test and demo orders excluded; this demo includes sample history)."], hotNone: ["暂无", "none yet"],
  qrTitle: ["桌贴二维码", "Table QR codes"], qrSub: ["每张桌一个码（扫了就知道是几号桌），门口一个打包码。打印出来贴在桌角。", "One code per table (so we know the table) plus one at the door for takeaway. Print and stick them on the tables."],
  printQr: ["打印全部", "Print all"], tableN: ["{n} 号桌", "Table {n}"], takeQr: ["门口 · 打包", "Door · takeaway"], scanToOrder: ["微信扫一扫 · 点单", "Scan with WeChat to order"], open: ["打开", "Open"],
});
const D = pageData();
const $ = (id) => document.getElementById(id);
let K = "", menu = null, tab = "menu", statsTimer = 0;

function relogin() { STORE.remove("localStorage", "staffK"); location.reload(); }
async function call(path, body) {
  try { return await api(path, { k: K, ...body }); }
  catch (e) { if (e.status === 401) relogin(); throw e; }
}

function liveNums(r) {
  if (r?.version) $("mPhones").textContent = String(r.phones ?? "—");
  $("mPhones").dataset.tip = t("tipPhones"); $("mPhones").tabIndex = 0;
  if (menu) $("menuFoot").textContent = t("menuFoot", { v: menu.version, t: new Date(menu.updatedAt).toLocaleString(I18N.lang === "zh" ? "zh-CN" : "en-GB", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) });
}
let popular = [];
const MAX_PICKS = 6;
function renderRecs() {
  const rec = menu.recommended || [];
  const name = (id) => escHtml(I18N.pick(menu.items.find((i) => i.id === id)?.name));
  $("recList").innerHTML = rec.length ? rec.map((id, n) => {
    const it = menu.items.find((i) => i.id === id);
    return `<li><span class="rk">${n + 1}</span><span class="grow">${name(id)}${it?.soldOut ? `<span class="small">${t("recSold")}</span>` : ""}</span>
      <button class="icon" data-recmove="${id}|-1" aria-label="${t("recUp", { n: name(id) })}" ${n === 0 ? "disabled" : ""}>↑</button>
      <button class="icon" data-recmove="${id}|1" aria-label="${t("recDown", { n: name(id) })}" ${n === rec.length - 1 ? "disabled" : ""}>↓</button>
      <button class="icon" data-rec="${id}" aria-label="${t("recRemove", { n: name(id) })}">✕</button></li>`;
  }).join("") : `<li class="small">${t("recEmpty")}</li>`;
  $("hotLine").innerHTML = `<span ${tipAttr(t("hotTip"))}>${t("hotLine", { l: popular.length ? popular.map(name).join("、") : t("hotNone") })}</span>`;
}
async function saveRecs(ids) {
  try { const r = await call("/api/admin/recommend", { ids }); menu = r.menu; renderMenu(); liveNums(r); toast(t("savedV", { v: r.version, n: r.phones })); } catch (e) { toast(e.message, 5000); }
}
function toggleRec(id) {
  const rec = [...(menu.recommended || [])];
  if (rec.includes(id)) return saveRecs(rec.filter((x) => x !== id));
  if (rec.length >= MAX_PICKS) return toast(t("recFull"));
  saveRecs([...rec, id]);
}
function moveRec(id, step) {
  const rec = [...(menu.recommended || [])], i = rec.indexOf(id), j = i + step;
  if (i < 0 || j < 0 || j >= rec.length) return;
  [rec[i], rec[j]] = [rec[j], rec[i]];
  saveRecs(rec);
}
function renderMenu() {
  if (!menu) return;
  renderRecs();
  $("menuList").innerHTML = menu.categories.map((c) => {
    const items = menu.items.filter((i) => i.cat === c.id);
    if (!items.length) return "";
    return `<h3 class="cat-h">${escHtml(I18N.pick(c.name))}</h3>` + items.map((it) => `
      <div class="mrow ${it.soldOut ? "out" : ""} ${it.hidden ? "hid" : ""}" data-id="${it.id}">
        <span class="em" aria-hidden="true">${escHtml(it.emoji)}</span>
        <div class="nmrow"><button class="star" data-rec="${it.id}" aria-pressed="${(menu.recommended || []).includes(it.id)}" aria-label="${t("recToggle", { n: escHtml(I18N.pick(it.name)) })}">${(menu.recommended || []).includes(it.id) ? "★" : "☆"}</button><div><button class="nm" data-edit="${it.id}">${escHtml(I18N.pick(it.name))}${it.hidden ? ` <span class="pill">${t("hiddenTag")}</span>` : ""}</button><div class="ds">${escHtml(I18N.pick(it.desc))}</div></div></div>
        <div class="prices">${it.specs.map((s) => `<div class="price">${it.specs.length > 1 ? `<label for="p-${it.id}-${s.id}">${escHtml(I18N.pick(s.name))}</label>` : ""}<span class="yen"><input id="p-${it.id}-${s.id}" type="text" inputmode="decimal" value="${yuan(s.price)}" data-price="${it.id}|${s.id}" aria-label="${escHtml(I18N.pick(it.name))} ${escHtml(I18N.pick(s.name))}"></span></div>`).join("")}</div>
        <div class="acts"><span class="lab ${it.soldOut ? "" : "on"}">${it.soldOut ? t("soldLab") : t("onLab")}</span><button class="switch" role="switch" aria-checked="${!it.soldOut}" data-sold="${it.id}" aria-label="${t("saleAria", { n: escHtml(I18N.pick(it.name)) })}"></button></div>
      </div>`).join("");
  }).join("");
}
async function patch(id, p, inputEl) {
  try {
    const r = await call("/api/admin/item", { id, patch: p });
    menu = r.menu; renderMenu(); liveNums(r);
    toast(t("savedV", { v: r.version, n: r.phones }));
    if (inputEl) { const el = document.getElementById(inputEl); el?.classList.add("saved"); setTimeout(() => el?.classList.remove("saved"), 1500); }
    return true;
  } catch (e) { toast(e.message, 5000); if (inputEl) document.getElementById(inputEl)?.classList.add("bad"); return false; }
}
document.addEventListener("change", (e) => {
  const el = e.target.closest("[data-price]");
  if (!el) return;
  const [id, sid] = el.dataset.price.split("|");
  const v = el.value.trim().replace(/^¥/, "");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(v)) { el.classList.add("bad"); toast(t("priceBad")); return; }
  el.classList.remove("bad");
  const cur = menu.items.find((i) => i.id === id)?.specs.find((s) => s.id === sid);
  if (cur && yuan(cur.price) === String(Number(v))) return;
  patch(id, { prices: { [sid]: v } }, el.id);
});
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches?.("[data-price]")) e.target.blur(); });

const dlg = $("dlg");
function openDlg(title, html) { $("dlgH").textContent = title; $("dlgB").innerHTML = html; I18N.apply($("dlgB")); dlg.showModal(); }
document.addEventListener("click", (e) => { if (e.target.closest("[data-close-dlg]")) dlg.close(); });
dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
function dishForm(it) {
  const cats = menu.categories.map((c) => `<option value="${c.id}" ${it?.cat === c.id ? "selected" : ""}>${escHtml(I18N.pick(c.name))}</option>`).join("");
  return `<div class="form">
    <div class="two-col"><label>${t("fNameZh")}<input type="text" id="fNameZh" maxlength="30" value="${escHtml(it?.name.zh || "")}"></label><label>${t("fNameEn")}<input type="text" id="fNameEn" maxlength="30" value="${escHtml(it?.name.en || "")}"></label></div>
    <label>${t("fDescZh")}<input type="text" id="fDescZh" maxlength="120" value="${escHtml(it?.desc.zh || "")}"></label>
    <label>${t("fDescEn")}<input type="text" id="fDescEn" maxlength="120" value="${escHtml(it?.desc.en || "")}"></label>
    <div class="two-col"><label>${t("fCat")}<select id="fCat">${cats}</select></label><label>${t("fSpicy")}<select id="fSpicy">${[0, 1, 2, 3].map((n) => `<option value="${n}" ${it?.spicy === n ? "selected" : ""}>${t(`spicy${n}`)}</option>`).join("")}</select></label></div>
    <div class="two-col"><label>${t("fEmoji")}<input type="text" id="fEmoji" maxlength="4" value="${escHtml(it?.emoji || "🍜")}"></label>${it ? "" : `<label>${t("fPrice")}<input type="text" inputmode="decimal" id="fPrice" placeholder="16"></label>`}</div>
    ${it ? `<label class="chkline"><input type="checkbox" id="fShow" ${it.hidden ? "" : "checked"}> ${t("fShow")}</label>` : ""}
    <p class="tiny">${t("redlineNote")}</p><p id="fErr" class="err hidden" role="alert"></p>
    <div class="row"><button class="primary big" id="fSave">${t("save")}</button><button class="big" data-close-dlg>${t("cancel")}</button></div></div>`;
}
const formVals = () => ({ name: { zh: $("fNameZh").value, en: $("fNameEn").value }, desc: { zh: $("fDescZh").value, en: $("fDescEn").value }, cat: $("fCat").value, spicy: Number($("fSpicy").value), emoji: $("fEmoji").value, ...($("fShow") ? { hidden: !$("fShow").checked } : {}) });
function formErr(e) { const x = $("fErr"); x.textContent = e.message; x.classList.remove("hidden"); }
function editDish(id) {
  const it = menu.items.find((i) => i.id === id);
  openDlg(t("editDish"), dishForm(it));
  $("fSave").onclick = async () => {
    try { const r = await call("/api/admin/item", { id, patch: formVals() }); menu = r.menu; renderMenu(); liveNums(r); dlg.close(); toast(t("savedV", { v: r.version, n: r.phones })); } catch (e) { formErr(e); }
  };
}
$("addDish").onclick = () => {
  openDlg(t("newDish"), dishForm(null));
  $("fSave").onclick = async () => {
    try { const r = await call("/api/admin/item/new", { ...formVals(), price: $("fPrice").value.trim() }); menu = r.menu; renderMenu(); liveNums(r); dlg.close(); toast(t("savedV", { v: r.version, n: r.phones })); } catch (e) { formErr(e); }
  };
};
$("resetMenu").onclick = async () => {
  if (!confirm(t("resetAsk"))) return;
  try { const r = await call("/api/admin/reset", {}); menu = r.menu; renderMenu(); liveNums(r); toast(t("savedV", { v: r.version, n: r.phones })); } catch (e) { toast(e.message); }
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.sold) { const it = menu.items.find((i) => i.id === b.dataset.sold); patch(it.id, { soldOut: !it.soldOut }); }
  if (b.dataset.edit) editDish(b.dataset.edit);
  if (b.dataset.rec) toggleRec(b.dataset.rec);
  if (b.dataset.recmove) { const [id, step] = b.dataset.recmove.split("|"); moveRec(id, Number(step)); }
  if (b.dataset.tab) setTab(b.dataset.tab);
});

let rows = [];
const qs = () => { const p = new URLSearchParams({ lang: I18N.lang }); if ($("fFrom").value) p.set("from", $("fFrom").value); if ($("fTo").value) p.set("to", $("fTo").value); if ($("fMode").value) p.set("mode", $("fMode").value); if ($("fStatus").value) p.set("status", $("fStatus").value); if ($("fTest").checked) p.set("test", "1"); return p.toString(); };
const srcName = (s) => t({ tap: "srcTap", chat: "srcChat", voice: "srcVoice", mixed: "srcMixed" }[s] || "srcTap");
const stName = (s) => t({ new: "stNew", cooking: "stCooking", ready: "stReady", cancelled: "stCancelled" }[s]);
let statsSeq = 0;
async function loadStats() {
  const seq = ++statsSeq;
  let d;
  try { d = await api(`/api/admin/stats?${qs()}`, undefined, { headers: { "x-staff-key": K } }); } catch (e) { if (e.status === 401) relogin(); return; }
  if (seq !== statsSeq) return;
  menu = menu || d.menu;
  guardStat = d.ai;
  rows = d.rows;
  $("ordersTable").innerHTML = `<tr><th>${t("colNo")}</th><th>${t("colTime")}</th><th>${t("colMode")}</th><th>${t("colTable")}</th><th>${t("colItems")}</th><th class="num">${t("colTotal")}</th><th class="num">${t("colS2k")}</th><th>${t("colStatus")}</th></tr>` +
    (rows.length ? rows.slice(0, 100).map((o) => `<tr class="click" data-row="${o.id}"><td><b>${escHtml(o.no)}</b>${o.test ? ' <span class="pill">T</span>' : ""}${o.demo ? ' <span class="pill warn">D</span>' : ""}</td><td>${o.day.slice(5)} ${hhmmss(o.placedAt)}</td><td>${o.mode === "dine" ? t("dine") : t("take")}</td><td>${o.table ?? "—"}</td><td>${o.lines.map((l) => `${escHtml(I18N.pick(l.name))}×${l.qty}`).join("、")}</td><td class="num">${money(o.total)}</td><td class="num">${o.scanToKitchenMs != null ? `${secs(o.scanToKitchenMs)} ${t("sec")}` : "—"}</td><td>${stName(o.status)}</td></tr>`).join("") : `<tr><td colspan="8" class="muted">${t("noOrders")}</td></tr>`);
  renderFacts();
}
let guardStat = null, analytics = null, analyticsSeq = 0;
const pctChange = (now, before) => (before ? Math.round(((now - before) / before) * 100) : null);
const cmpLine = (label, now, before, fmt) => {
  const p = pctChange(now, before);
  const [open, close] = I18N.lang === "zh" ? ["（", "）"] : [" (", ")"];
  return `<span>${label} ${p == null ? "—" : `<span class="${p >= 0 ? "up" : "down"}">${p >= 0 ? "+" : ""}${p}%</span>`}${open}${fmt(before)}${close}</span>`;
};
async function loadAnalytics() {
  const seq = ++analyticsSeq;
  let a;
  try { a = await api(`/api/admin/analytics?sample=${$("withSample").checked ? 1 : 0}`, undefined, { headers: { "x-staff-key": K } }); } catch (e) { if (e.status === 401) relogin(); return; }
  if (seq !== analyticsSeq) return;
  analytics = a;
  renderAnalytics();
}
function renderAnalytics() {
  const a = analytics; if (!a) return;
  $("sampleTxt").textContent = a.withSample ? t("sampleOn", { s: a.counts.sample, r: a.counts.real }) : t("sampleOff", { r: a.counts.real });
  const td = a.todaySoFar, y = a.yesterdaySameTime, w = a.lastWeekSameTime, tm = a.timing;
  const tile = (k, v, tip, sub = "") => `<div class="card tile"><b ${tipAttr(t(tip))}>${v}</b><span class="k">${t(k)}</span>${sub ? `<div class="cmp">${sub}</div>` : ""}</div>`;
  const cmp = (key) => cmpLine(t("vsYday"), td[key], y[key], key === "orders" ? String : money) + cmpLine(t("vsWeek"), td[key], w[key], key === "orders" ? String : money);
  $("tiles").innerHTML = [
    tile("aRevenue", money(td.revenue), "tipARevenue", cmp("revenue")),
    tile("aOrders", String(td.orders), "tipAOrders", cmp("orders")),
    tile("aAvg", money(td.avg), "tipAAvg", cmp("avg")),
    tile("aS2k", tm.median != null ? `${secs(tm.median)} ${t("sec")}` : t("none"), "tipAS2k", tm.n ? `<span>${t("s2kSub", { w: tm.within60, n: tm.n, m: secs(tm.max) })}</span>` : ""),
  ].join("");
  const maxDay = Math.max(1, ...a.daily.map((d) => d.revenue));
  $("dayBars").innerHTML = a.daily.map((d, i) => `<div class="b ${i === a.daily.length - 1 ? "today" : ""}" style="height:${(d.revenue / maxDay) * 100}%" ${tipAttr(t("dayTip", { d: d.day.slice(5), r: money(d.revenue), n: d.orders }))}></div>`).join("");
  $("dayX").innerHTML = a.daily.map((d, i) => `<span>${i % 2 === a.daily.length % 2 ? "" : d.day.slice(8)}</span>`).join("");
  const maxH = Math.max(1, ...a.hoursWeekAvg, ...a.hoursToday);
  $("bars").innerHTML = a.hoursWeekAvg.map((n, h) => `<div class="b ${h === a.peakHour ? "peak" : ""}" style="height:${(n / maxH) * 100}%" ${tipAttr(t("hourTip", { h, h2: h + 1, a: n, t: a.hoursToday[h] }))}></div>`).join("");
  $("hoursX").innerHTML = a.hoursWeekAvg.map((_, h) => `<span>${h % 3 === 0 ? h : ""}</span>`).join("");
  $("hoursSub").textContent = t("hoursSubT", { h: a.peakHour, h2: a.peakHour + 1, n: a.hoursWeekAvg[a.peakHour] });
  const itemRows = (xs) => xs.map((i) => `<tr><td>${escHtml(I18N.pick(i.name))}</td><td class="num">${i.qty}</td><td class="num">${money(i.revenue)}</td></tr>`).join("");
  const head = `<tr><th>${t("colDish")}</th><th class="num">${t("colQty")}</th><th class="num">${t("colRev")}</th></tr>`;
  $("itemsTable").innerHTML = head + (a.best.length ? itemRows(a.best) : `<tr><td colspan="3" class="muted">${t("noOrders")}</td></tr>`);
  $("worstTable").innerHTML = head + itemRows(a.worst);
  renderFacts();
}
function renderFacts() {
  const a = analytics; if (!a) return;
  const fact = (k, tip, v, sub = "") => `<dt>${t(k)}</dt><dd ${tipAttr(t(tip))}>${v}${sub ? `<span class="tiny">${sub}</span>` : ""}</dd>`;
  const soldList = a.soldOut.byItem.map((x) => `${escHtml(I18N.pick(x.name))} ${x.n}`).join("、") || t("none");
  $("facts").innerHTML = [
    fact("fMix", "fMixTip", `${a.mixWeek.dine} / ${a.mixWeek.take}`, `${t("vsToday")} ${a.mixToday.dine} / ${a.mixToday.take}`),
    fact("fSrc", "fSrcTip", `${a.sourcesWeek.tap} / ${a.sourcesWeek.helper} / ${a.sourcesWeek.voice}`),
    fact("fSold", "fSoldTip", String(a.soldOut.week), t("fSoldSub", { t: a.soldOut.today, l: soldList })),
    fact("fRepeat", "fRepeatTip", `${a.repeat.orders} / ${a.repeat.dineOrders}`),
    guardStat ? fact("fGuard", "tipGuard", `${guardStat.blocked} / ${guardStat.chats}`) : "",
  ].join("");
}
document.addEventListener("click", (e) => {
  const tr = e.target.closest("[data-row]"); if (!tr) return;
  const o = rows.find((x) => x.id === tr.dataset.row); if (!o) return;
  const kv = (k, v) => `<span>${t(k)}</span><span>${v}</span>`;
  openDlg(t("dOrder", { no: o.no }), `<div class="scroll-x"><table>${o.lines.map((l) => `<tr><td>${escHtml(I18N.pick(l.name))}（${escHtml(I18N.pick(l.spec))}）</td><td class="num">${t("lineCalc", { u: money(l.unitPrice), q: l.qty, l: money(l.lineTotal) })}</td></tr>`).join("")}<tr><td><b>${t("colTotal")}</b></td><td class="num"><b>${money(o.total)}</b></td></tr></table></div>
    <div class="kv">${kv("colMode", `${o.mode === "dine" ? t("dine") : t("take")}${o.table ? " · " + t("tableN", { n: o.table }) : ""}`)}${kv("dMenuV", `v${o.menuVersion}`)}${kv("dScan", o.scanSource !== "link" ? hhmmss(o.scannedAt) : "—")}${kv("dPlaced", hhmmss(o.placedAt))}${kv("dPushed", hhmmss(o.pushedAt))}${kv("dKitchen", hhmmss(o.kitchenAt))}${kv("colS2k", o.scanToKitchenMs != null ? `${secs(o.scanToKitchenMs)} ${t("sec")}` : "—")}${kv("dCooking", hhmmss(o.cookingAt))}${kv("dReady", hhmmss(o.readyAt))}${kv("dSource", srcName(o.source))}${kv("dTaps", o.taps ?? "—")}${kv("dBig", o.bigMode ? t("yes") : t("no"))}${kv("colStatus", stName(o.status))}</div>
    ${o.status !== "cancelled" ? `<button class="danger" id="cancelOrder">${t("cancelOrder")}</button>` : ""}`);
  $("cancelOrder")?.addEventListener("click", async () => { try { await call("/api/kitchen/status", { id: o.id, status: "cancelled" }); dlg.close(); loadStats(); } catch (err) { toast(err.message); } });
});
["fFrom", "fTo", "fMode", "fStatus", "fTest"].forEach((id) => $(id).addEventListener("change", loadStats));
$("withSample").addEventListener("change", loadAnalytics);
$("fToday").onclick = () => { const d = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10); $("fFrom").value = d; $("fTo").value = d; loadStats(); };
$("export").onclick = async () => {
  try {
    const r = await fetch(`/api/admin/export.xlsx?${qs()}`, { headers: { "x-staff-key": K } });
    if (r.status === 401) return relogin();
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await r.blob());
    a.download = (r.headers.get("content-disposition") || "").match(/filename="([^"]+)"/)?.[1] || "orders.xlsx";
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } catch (e) { toast(e.message || t("netErr")); }
};

function renderQr() {
  const n = D.tables || 12;
  const card = (key, title) => `<div class="card qrc"><h3>${title}</h3><img src="/qr/${key}.svg" alt="QR ${escHtml(title)}" data-zoom="/qr/${key}.png"><div class="small">${t("scanToOrder")}</div><div class="u">${escHtml(D.base)}/m?t=${key === "take" ? 0 : key.slice(1)}&amp;s=qr</div><a class="btn ghost noprint" href="/m?t=${key === "take" ? 0 : key.slice(1)}&s=qr" target="_blank" rel="noopener">${t("open")}</a></div>`;
  $("qrgrid").innerHTML = Array.from({ length: n }, (_, i) => card(`t${i + 1}`, t("tableN", { n: i + 1 }))).join("") + card("take", t("takeQr"));
}
$("printQr").onclick = () => window.print();

function setTab(name) {
  tab = name;
  document.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
  for (const s of ["menu", "orders", "qr"]) $(`tab-${s}`).hidden = s !== name;
  history.replaceState(null, "", `#${name}${location.search ? "" : ""}`);
  clearInterval(statsTimer);
  if (name === "orders") { loadAnalytics(); loadStats(); statsTimer = setInterval(() => { loadAnalytics(); loadStats(); }, 15000); }
  if (name === "qr") renderQr();
}
async function start(k) {
  K = k; $("app").hidden = false;
  menu = await api("/api/menu").catch(() => menu);
  popular = menu?.popular || [];
  try { const d = await api("/api/admin/stats", undefined, { headers: { "x-staff-key": K } }); menu = d.menu; liveNums({ version: d.menu.version, phones: d.phones, savedMs: null }); } catch (e) { if (e.status === 401) return relogin(); }
  renderMenu(); liveNums();
  setTab(["orders", "qr"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "menu");
  TOUR.firstRun();
}
I18N.init();
document.addEventListener("langchange", () => { renderMenu(); liveNums(); if (tab === "orders") { renderAnalytics(); loadStats(); } if (tab === "qr") renderQr(); });
STAFF.gate($("gate"), start);
TOUR.init();
