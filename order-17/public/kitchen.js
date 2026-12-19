I18N.add({
  kTitle: ["后厨屏 · 陶仙居", "Kitchen screen · Taoxianju"], kTitleShort: ["后厨屏", "Kitchen screen"],
  connOn: ["实时连接中", "Live"], connOff: ["断开，正在重连…", "Reconnecting…"],
  soundOn: ["提示音：开", "Chime: on"], soundOff: ["提示音：关", "Chime: off"],
  printOn: ["自动打印：开", "Auto-print: on"], printOff: ["自动打印：关", "Auto-print: off"],
  more: ["更多", "More"], demoMode: ["演示模式", "Demo mode"], clearDemo: ["清空演示单", "Clear demo orders"], clearedN: ["已清空 {n} 张演示单", "Cleared {n} demo orders"],
  todo: ["待做 {n}", "To do {n}"], doneTab: ["已出餐 {n}", "Served {n}"],
  legOk: ["5 分钟内", "Under 5 min"], legWarn: ["5–10 分钟", "5–10 min"], legLate: ["超过 10 分钟", "Over 10 min"],
  dine: ["堂食", "Eat in"], take: ["打包", "Takeaway"], tableN: ["{n} 号桌", "Table {n}"], counter: ["前台", "Counter"],
  placed: ["{t} 下单", "Placed {t}"], timerTip: ["从顾客下单到现在过了多久。5 分钟内绿色，5–10 分钟黄色，超过 10 分钟红色。", "Time since the customer ordered. Green under 5 min, yellow 5–10 min, red over 10 min."],
  stNew: ["新单", "New"], stCooking: ["制作中 {d}/{n}", "Cooking {d}/{n}"], stServed: ["已上桌 {t}", "Served {t}"], stCalled: ["已叫号 {t}", "Called {t}"], stCalledN: ["已叫号 {n} 次 · {t}", "Called {n}× · {t}"], stPicked: ["已取餐 {t}", "Picked up {t}"],
  start: ["开始做", "Start"], serveDine: ["出餐 · 上桌", "Serve"], serveTake: ["出餐 · 叫号", "Ready · call"], rush: ["加急", "Rush"], rushOn: ["加急中", "Rushed"],
  callAgain: ["再叫一次", "Call again"], pickedUp: ["已取走", "Picked up"], recall: ["撤回", "Undo"], print: ["打印", "Print"],
  servedToast: ["{no} 已出餐", "{no} served"], calledToast: ["已叫号 {no}，顾客手机已提醒", "Called {no}: the customer's phone is alerted"],
  empty: ["暂时没有新单。顾客一下单，这里马上弹出来。", "No orders yet. They pop up here the moment a customer orders."],
  emptyDone: ["还没有出餐的单。", "Nothing served yet."],
  voice: ["说话点的", "By voice"], demo: ["演示", "Demo"],
  allday: ["还要做", "To make"], alldayNone: ["都做完了", "All done"], soldBtn: ["估清", "Sold out"], soldChip: ["已估清 {n}", "Sold out: {n}"],
  soldTitle: ["估清 · 今天卖完的菜", "Sold out today"], soldMark: ["估清", "Mark sold out"], soldUndo: ["恢复在售", "Back on sale"], soldLeft: ["还要做 {n} 份", "{n} still to make"],
  soldBy: ["{who} {t} 估清", "Sold out by {who} at {t}"], whoKitchen: ["后厨", "kitchen"], whoOwner: ["店主", "owner"],
  soldDone: ["{n} 已估清，顾客菜单和店主后台已同步", "{n} is sold out: customer menu and back office updated"], backDone: ["{n} 恢复在售", "{n} is back on sale"],
  avg: ["今天扫码→收单中位数 {s} 秒（{n} 单）", "Today's scan→kitchen median {s} s ({n} orders)"],
  "note-no-spicy": ["不要辣", "No chili"], "note-less-spicy": ["少放辣", "Less chili"], "note-more-spicy": ["加辣", "Extra chili"], "note-no-scallion": ["不要葱", "No scallion"], "note-no-cilantro": ["不要香菜", "No cilantro"], "note-soy-hot": ["豆浆要热的", "Hot soy milk"], "note-soy-cold": ["豆浆要冰的", "Iced soy milk"], "note-less-noodle": ["面少一点", "Fewer noodles"], "note-extra-bowl": ["多给一个空碗", "Extra bowl"], "note-pack-separate": ["打包分装", "Pack separately"],
  total: ["合计", "Total"],
});
const AGE_WARN_MS = 5 * 60_000;
const AGE_LATE_MS = 10 * 60_000;
const ONE_PORTION = /^(一份|一个|一碗|一杯|两个)$/;
const params = new URLSearchParams(location.search);
const isDemoView = params.get("demo") === "1";
let K = "", orders = new Map(), tab = "todo", sound = false, menu = null, clockSkew = 0, focusDish = "";
let autoPrint = STORE.get("localStorage", "autoPrint") === "1";
const fresh = new Set(), acking = new Set();
const $ = (id) => document.getElementById(id);
const serverNow = () => Date.now() + clockSkew;
const tourOrderId = () => STORE.get("sessionStorage", "tourOrder");
const visible = (o) => !o.test && (!o.demo || isDemoView || o.id === tourOrderId());
const isOpen = (o) => o.status === "new" || o.status === "cooking";
const isServed = (o) => o.status === "ready" || o.status === "done";

function relogin() { STORE.remove("localStorage", "staffK"); location.reload(); }
async function ack(o) {
  if (o.kitchenAt || acking.has(o.id) || !visible(o)) return;
  acking.add(o.id);
  try { const v = await api("/api/kitchen/ack", { k: K, id: o.id }); orders.set(v.id, v); render(); } catch (e) { if (e.status === 401) relogin(); } finally { acking.delete(o.id); }
}
function chime() {
  if (!sound) return;
  try {
    const ac = chime.ac || (chime.ac = new AudioContext());
    [880, 1320].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; o.connect(g); g.connect(ac.destination); const t0 = ac.currentTime + i * 0.18; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3); o.start(t0); o.stop(t0 + 0.32); });
  } catch { sound = false; }
}
function onNew(o) {
  const isNew = !orders.has(o.id);
  orders.set(o.id, o);
  if (isNew && visible(o)) { fresh.add(o.id); setTimeout(() => { fresh.delete(o.id); render(); }, 3000); chime(); if (autoPrint) printTicket(o); }
  render(); ack(o);
}
const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const ageClass = (o) => { const age = serverNow() - o.placedAt; return age >= AGE_LATE_MS ? "age-late" : age >= AGE_WARN_MS ? "age-warn" : "age-ok"; };
const bigLabel = (o) => (o.mode === "take" ? escHtml(o.no) : o.table ? t("tableN", { n: o.table }) : t("counter"));
const doneCount = (o) => o.lines.filter((_, i) => o.doneLines?.[i]).length;
const hhmm = (ms) => hhmmss(ms).slice(0, 5);

function stageText(o) {
  if (o.status === "new") return t("stNew");
  if (o.status === "cooking") return t("stCooking", { d: doneCount(o), n: o.lines.length });
  if (o.status === "done") return t("stPicked", { t: hhmm(o.doneAt) });
  if (o.mode === "dine") return t("stServed", { t: hhmm(o.readyAt) });
  return (o.calls || 1) > 1 ? t("stCalledN", { n: o.calls, t: hhmm(o.calledAt) }) : t("stCalled", { t: hhmm(o.calledAt) });
}
function lineHtml(o, l, i) {
  const done = !!o.doneLines?.[i] || isServed(o);
  const spec = l.spec && !ONE_PORTION.test(l.spec.zh) ? `<span class="sp">${escHtml(I18N.pick(l.spec))}</span>` : "";
  const body = `<span class="q">${l.qty}</span><span class="nm">${escHtml(I18N.pick(l.name))}${spec}</span><span class="tick" aria-hidden="true">✓</span>`;
  return isServed(o) ? `<li class="tk-line done">${body}</li>`
    : `<li><button class="tk-line ${done ? "done" : ""}" data-line="${i}" data-id="${o.id}" aria-pressed="${done}">${body}</button></li>`;
}
function actionsHtml(o) {
  const id = o.id;
  if (isOpen(o)) {
    const go = o.status === "new" ? ["start", t("start")] : ["serve", t(o.mode === "take" ? "serveTake" : "serveDine")];
    return `<div class="tk-acts"><button class="tk-go ${o.status === "new" ? "start" : "serve"}" data-op="${go[0]}" data-id="${id}">${go[1]}</button>
      <button class="tk-rush ${o.rush ? "on" : ""}" data-op="rush" data-id="${id}" aria-pressed="${!!o.rush}">${t(o.rush ? "rushOn" : "rush")}</button></div>`;
  }
  const waiting = o.mode === "take" && o.status === "ready";
  return `<div class="tk-acts ${waiting ? "" : "two"}">${waiting ? `<button class="tk-go pickup" data-op="pickup" data-id="${id}">${t("pickedUp")}</button><button data-op="call" data-id="${id}">${t("callAgain")}</button>` : ""}
    <button data-op="recall" data-id="${id}">${t("recall")}</button><button data-print="${id}">${t("print")}</button></div>`;
}
function ticket(o) {
  const tags = [o.demo && `<span class="pill warn">${t("demo")}</span>`, o.source === "voice" && `<span class="pill">${t("voice")}</span>`].filter(Boolean).join("");
  const ageCls = isServed(o) ? "" : ageClass(o);
  return `<article class="ticket st-${o.status} ${ageCls} ${o.rush && isOpen(o) ? "rushed" : ""} ${fresh.has(o.id) ? "fresh" : ""}" data-id="${o.id}" data-no="${escHtml(o.no)}">
    <div class="tk-top">
      <div class="tk-where"><span class="tk-mode">${t(o.mode === "take" ? "take" : "dine")}</span><b>${bigLabel(o)}</b></div>
      <div class="tk-right">${isServed(o) ? "" : `<span class="tk-timer" data-timer="${o.placedAt}" ${tipAttr(t("timerTip"))}>${clock(serverNow() - o.placedAt)}</span>`}<span class="tk-stage">${stageText(o)}</span></div>
    </div>
    ${o.rush && isOpen(o) ? `<div class="tk-rushbar">${t("rushOn")}</div>` : ""}
    ${o.notes.length ? `<div class="tk-notes">${o.notes.map((n) => escHtml(t(`note-${n}`))).join(" · ")}</div>` : ""}
    <ul class="tk-lines">${o.lines.map((l, i) => lineHtml(o, l, i)).join("")}</ul>
    <div class="tk-meta"><b>${escHtml(o.no)}</b><span>${t("placed", { t: hhmm(o.placedAt) })}</span>${tags}</div>
    ${actionsHtml(o)}
  </article>`;
}
function openOrders() { return [...orders.values()].filter((o) => visible(o) && isOpen(o)); }
function toMake() {
  const byDish = new Map();
  for (const o of openOrders()) o.lines.forEach((l, i) => {
    if (o.doneLines?.[i]) return;
    const r = byDish.get(l.itemId) || { itemId: l.itemId, name: l.name, qty: 0 };
    r.qty += l.qty; byDish.set(l.itemId, r);
  });
  return [...byDish.values()].sort((a, b) => b.qty - a.qty);
}
function renderAllDay() {
  const dishes = toMake();
  const sold = (menu?.items || []).filter((i) => i.soldOut);
  $("allday").innerHTML = `<span class="ad-h">${t("allday")}</span>
    <div class="ad-chips">${dishes.length ? dishes.map((d) => `<button class="ad-chip" data-dish="${d.itemId}">${escHtml(I18N.pick(d.name))}<b>×${d.qty}</b></button>`).join("") : `<span class="ad-none">${t("alldayNone")}</span>`}
    ${sold.map((i) => `<button class="ad-chip sold" data-dish="${i.id}">${t("soldChip", { n: escHtml(I18N.pick(i.name)) })}</button>`).join("")}</div>
    <button class="ad-sold" data-dish="">${t("soldBtn")}</button>`;
  $("allday").hidden = tab !== "todo";
}
function render() {
  const all = [...orders.values()].filter(visible);
  const todo = all.filter(isOpen).sort((a, b) => Number(!!b.rush) - Number(!!a.rush) || a.placedAt - b.placedAt);
  const done = all.filter(isServed).sort((a, b) => Number(b.status === "ready" && b.mode === "take") - Number(a.status === "ready" && a.mode === "take") || (b.readyAt || 0) - (a.readyAt || 0));
  $("tabTodo").textContent = t("todo", { n: todo.length }); $("tabDone").textContent = t("doneTab", { n: done.length });
  const list = tab === "todo" ? todo : done;
  const html = list.length ? list.map(ticket).join("") : `<div class="empty">${t(tab === "todo" ? "empty" : "emptyDone")}</div>`;
  if (html !== render.last) { $("board").innerHTML = html; render.last = html; }
  renderAllDay();
  if ($("soldDlg").open) renderSold();
  const today = new Date(serverNow() + 8 * 3600e3).toISOString().slice(0, 10);
  const xs = all.filter((o) => !o.demo && o.day === today && o.scanToKitchenMs != null).map((o) => o.scanToKitchenMs).sort((a, b) => a - b);
  $("avg").textContent = xs.length ? t("avg", { s: secs(xs[Math.ceil(xs.length / 2) - 1]), n: xs.length }) : "";
  $("soundBtn").textContent = t(sound ? "soundOn" : "soundOff"); $("soundBtn").setAttribute("aria-pressed", String(sound));
  $("printBtn").textContent = t(autoPrint ? "printOn" : "printOff"); $("printBtn").setAttribute("aria-pressed", String(autoPrint));
}
function renderSold() {
  const left = new Map(toMake().map((d) => [d.itemId, d.qty]));
  const cats = menu?.categories || [];
  $("soldList").innerHTML = cats.map((c) => {
    const items = (menu.items || []).filter((i) => i.cat === c.id && !i.hidden);
    if (!items.length) return "";
    return `<h3>${escHtml(I18N.pick(c.name))}</h3>` + items.map((i) => `<div class="sold-row ${i.soldOut ? "is-out" : ""} ${focusDish === i.id ? "focus" : ""}" data-row="${i.id}">
      <div class="grow"><b>${escHtml(I18N.pick(i.name))}</b><span class="small">${i.soldOut ? t("soldBy", { who: t(i.soldOutBy === "owner" ? "whoOwner" : "whoKitchen"), t: hhmm(i.soldOutAt) }) : left.get(i.id) ? t("soldLeft", { n: left.get(i.id) }) : ""}</span></div>
      <button class="${i.soldOut ? "" : "danger"}" data-sold="${i.id}" data-to="${i.soldOut ? "0" : "1"}">${t(i.soldOut ? "soldUndo" : "soldMark")}</button></div>`).join("");
  }).join("");
}
function openSold(itemId) {
  focusDish = itemId || "";
  renderSold();
  $("soldDlg").showModal();
  if (focusDish) $("soldList").querySelector(`[data-row="${CSS.escape(focusDish)}"]`)?.scrollIntoView({ block: "center" });
}
async function setSoldOut(id, soldOut) {
  try {
    const r = await api("/api/kitchen/soldout", { k: K, id, soldOut });
    menu = r.menu;
    const it = menu.items.find((i) => i.id === id);
    toast(t(soldOut ? "soldDone" : "backDone", { n: I18N.pick(it?.name) }));
    render();
  } catch (e) { toast(e.message); if (e.status === 401) relogin(); }
}
function tickTimers() {
  document.querySelectorAll("[data-timer]").forEach((el) => {
    el.textContent = clock(serverNow() - Number(el.dataset.timer));
    const card = el.closest(".ticket"), o = orders.get(card.dataset.id);
    if (o) for (const c of ["age-ok", "age-warn", "age-late"]) card.classList.toggle(c, c === ageClass(o));
  });
}
function printTicket(o) {
  $("print").innerHTML = `<h1>${escHtml(o.no)}</h1><div>${bigLabel(o)}</div><div>${new Date(o.placedAt).toLocaleString()}</div><hr>
    ${o.lines.map((l) => `<div>${escHtml(I18N.pick(l.name))}(${escHtml(I18N.pick(l.spec))}) x${l.qty}  ${money(l.lineTotal)}</div>`).join("")}<hr>
    ${o.notes.map((n) => `<div>** ${t(`note-${n}`)}</div>`).join("")}<div>${t("total")} ${money(o.total)}</div>`;
  window.print();
}
const inFlight = new Map(), queues = new Map();
function guess(o, body) {
  if (body.op === "rush") return { ...o, rush: body.rush };
  if (body.op === "line") return { ...o, status: o.status === "new" ? "cooking" : o.status, doneLines: o.lines.map((_, i) => (i === body.index ? body.done : !!o.doneLines?.[i])) };
  return o;
}
function settle(id, v) { inFlight.set(id, (inFlight.get(id) || 1) - 1); if (!inFlight.get(id)) { inFlight.delete(id); if (v) orders.set(v.id, v); render(); } }
function act(id, body) {
  const o = orders.get(id);
  if (o) { orders.set(id, guess(o, body)); render(); }
  inFlight.set(id, (inFlight.get(id) || 0) + 1);
  const run = async () => {
    try {
      const v = await api("/api/kitchen/act", { k: K, id, ...body });
      settle(id, v);
      if (body.op === "serve") toast(t(v.mode === "take" ? "calledToast" : "servedToast", { no: v.no }));
      if (body.op === "call") toast(t("calledToast", { no: v.no }));
    } catch (e) {
      settle(id, e.data?.order);
      toast(e.message); if (e.status === 401) relogin();
    }
  };
  const next = (queues.get(id) || Promise.resolve()).then(run);
  queues.set(id, next);
  next.then(() => { if (queues.get(id) === next) queues.delete(id); });
}
const takeServer = (o) => { if (!inFlight.has(o.id)) orders.set(o.id, o); };
document.addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const d = b.dataset;
  if (d.tab) { tab = d.tab; document.querySelectorAll("[data-tab]").forEach((x) => x.classList.toggle("on", x === b)); render(); return; }
  if (d.line !== undefined && d.id) { const o = orders.get(d.id); act(d.id, { op: "line", index: Number(d.line), done: !o?.doneLines?.[Number(d.line)] }); return; }
  if (d.op === "rush") { act(d.id, { op: "rush", rush: !orders.get(d.id)?.rush }); return; }
  if (d.op) { act(d.id, { op: d.op }); return; }
  if (d.print) { printTicket(orders.get(d.print)); return; }
  if (d.dish !== undefined) { openSold(d.dish); return; }
  if (d.sold) { setSoldOut(d.sold, d.to === "1"); return; }
  if (b.hasAttribute("data-close-sold")) $("soldDlg").close();
});
$("soldDlg").addEventListener("click", (e) => { if (e.target === $("soldDlg")) $("soldDlg").close(); });
$("soundBtn").onclick = () => { sound = !sound; if (sound) { chime.ac = chime.ac || new AudioContext(); chime(); } render(); };
$("printBtn").onclick = () => { autoPrint = !autoPrint; STORE.set("localStorage", "autoPrint", autoPrint ? "1" : "0"); render(); };
$("clearDemo").onclick = async () => {
  try { const r = await api("/api/kitchen/clear-demo", { k: K }); toast(t("clearedN", { n: r.cleared })); } catch (e) { toast(e.message); }
};
document.addEventListener("click", (e) => { if (!e.target.closest("#more")) $("more").open = false; });
function removeIds(ids) { for (const id of ids) orders.delete(id); render(); }
async function poll() {
  try {
    const r = await api("/api/kitchen/orders", undefined, { headers: { "x-staff-key": K } });
    menu = r.menu;
    const seen = new Set(r.orders.map((o) => o.id));
    for (const id of [...orders.keys()]) if (!seen.has(id)) orders.delete(id);
    for (const o of r.orders) { const had = orders.has(o.id); takeServer(o); if (!o.kitchenAt) { if (!had) onNew(o); else ack(o); } }
    render();
  } catch (e) { if (e.status === 401) relogin(); }
}
async function openStream() {
  let pass;
  try { pass = (await api("/api/kitchen/ticket", { k: K })).ticket; }
  catch (e) { if (e.status === 401) return relogin(); setConn(false); setTimeout(openStream, 3000); return; }
  const es = new EventSource(`/api/events/kitchen?t=${encodeURIComponent(pass)}`);
  es.onopen = () => { setConn(true); poll(); };
  es.onerror = () => { setConn(false); es.close(); setTimeout(openStream, 2000); };
  const on = (ev, fn) => es.addEventListener(ev, (e) => { try { fn(JSON.parse(e.data)); } catch (x) { setConn(false); } });
  on("hello", (h) => { if (h.at) clockSkew = h.at - Date.now(); });
  on("order", onNew);
  on("update", (o) => { takeServer(o); render(); });
  on("menu", (m) => { menu = m; render(); });
  on("cleared", (c) => removeIds(c.ids || []));
}
function setConn(on) { $("conn").classList.toggle("on", on); $("connTxt").textContent = t(on ? "connOn" : "connOff"); }
function start(k) {
  K = k; $("app").hidden = false;
  poll();
  openStream();
  setInterval(poll, 4000);
  setInterval(tickTimers, 1000);
  if (!isDemoView) TOUR.firstRun();
}
I18N.init();
$("demoPill").hidden = !isDemoView;
$("clearDemo").hidden = !isDemoView;
setConn(false);
render();
document.addEventListener("langchange", () => { render.last = ""; render(); setConn($("conn").classList.contains("on")); });
STAFF.gate($("gate"), start);
TOUR.init();
