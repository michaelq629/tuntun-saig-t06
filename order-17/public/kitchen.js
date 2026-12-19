I18N.add({
  kTitle: ["后厨屏 · 陶仙居", "Kitchen screen · Taoxianju"], kTitleShort: ["后厨屏", "Kitchen screen"],
  connOn: ["实时连接中", "Live"], connOff: ["断开，正在重连…", "Reconnecting…"],
  soundOn: ["🔔 提示音开着", "🔔 Chime on"], soundOff: ["🔕 开提示音", "🔕 Turn on chime"],
  printOn: ["🖨 自动打印：开", "🖨 Auto-print: on"], printOff: ["🖨 自动打印：关", "🖨 Auto-print: off"],
  more: ["更多", "More"],
  todo: ["待做 {n}", "To do {n}"], ready: ["已出餐 {n}", "Done {n}"], showTest: ["显示测试单", "Show test orders"],
  legOk: ["5 分钟内", "Under 5 min"], legWarn: ["5–10 分钟", "5–10 min"], legLate: ["超过 10 分钟", "Over 10 min"],
  dine: ["堂食", "Eat in"], take: ["打包", "Takeaway"], tableN: ["{n} 号桌", "Table {n}"], dineNoTable: ["堂食", "Eat in"],
  placed: ["{t} 下单", "Placed {t}"], timerTip: ["从顾客下单到现在过了多久。5 分钟内绿色，5–10 分钟黄色，超过 10 分钟红色。", "Time since the customer placed the order. Green under 5 min, yellow 5–10 min, red over 10 min."],
  done: ["做好了", "Done"], print: ["打印", "Print"], undo: ["撤回", "Undo"],
  doneToast: ["{no} 已出餐", "{no} is done"],
  empty: ["暂时没有新单。顾客一下单，这里马上弹出来。", "No orders yet. They pop up here the moment a customer orders."],
  emptyReady: ["还没有出餐的单。", "Nothing finished yet."],
  test: ["测试单", "Test"], demo: ["演示单", "Demo"], voice: ["说话点的", "By voice"], big: ["大字模式", "Large text"],
  soldNow: ["今日售罄：{l}", "Sold out today: {l}"],
  avg: ["今天扫码→收单中位数 {s} 秒（{n} 单）", "Today's scan→kitchen median {s} s ({n} orders)"],
  "note-no-spicy": ["不要辣", "No chili"], "note-less-spicy": ["少放辣", "Less chili"], "note-more-spicy": ["多放辣", "Extra chili"], "note-no-scallion": ["不要葱", "No scallion"], "note-no-cilantro": ["不要香菜", "No cilantro"], "note-soy-hot": ["豆浆要热的", "Hot soy milk"], "note-soy-cold": ["豆浆要冰的", "Iced soy milk"], "note-less-noodle": ["面少一点", "Fewer noodles"], "note-extra-bowl": ["多给一个空碗", "Extra bowl"],
  total: ["合计", "Total"],
});
const AGE_WARN_MS = 5 * 60_000;
const AGE_LATE_MS = 10 * 60_000;
const UNDO_SHOW_MS = 10_000;
let K = "", orders = new Map(), tab = "todo", sound = false, autoPrint = false, fresh = new Set(), menu = null, clockSkew = 0;
autoPrint = STORE.get("localStorage", "autoPrint") === "1";
const $ = (id) => document.getElementById(id);
const acking = new Set();
const serverNow = () => Date.now() + clockSkew;

async function ack(o) {
  if (o.kitchenAt || acking.has(o.id)) return;
  acking.add(o.id);
  try { const v = await api("/api/kitchen/ack", { k: K, id: o.id }); orders.set(v.id, v); render(); } catch (e) { if (e.status === 401) relogin(); } finally { acking.delete(o.id); }
}
function relogin() { STORE.remove("localStorage", "staffK"); location.reload(); }
function chime() {
  if (!sound) return;
  try {
    const ac = chime.ac || (chime.ac = new AudioContext());
    [880, 1320].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; o.connect(g); g.connect(ac.destination); const t0 = ac.currentTime + i * 0.18; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3); o.start(t0); o.stop(t0 + 0.32); });
    return true;
  } catch { return false; }
}
function onNew(o) {
  const isNew = !orders.has(o.id);
  orders.set(o.id, o); if (isNew) { fresh.add(o.id); setTimeout(() => fresh.delete(o.id), 3000); }
  render(); ack(o);
  if (isNew && (!o.test || $("showTest").checked)) { chime(); if (autoPrint) printTicket(o); }
}
const visible = (o) => $("showTest").checked || (!o.test);
const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const ageClass = (o) => { const age = serverNow() - o.placedAt; return age >= AGE_LATE_MS ? "age-late" : age >= AGE_WARN_MS ? "age-warn" : "age-ok"; };
const where = (o) => (o.mode === "take" ? t("take") : o.table ? t("tableN", { n: o.table }) : t("dineNoTable"));

function ticket(o) {
  const tags = [o.test && `<span class="pill">${t("test")}</span>`, o.demo && `<span class="pill warn">${t("demo")}</span>`, o.source === "voice" && `<span class="pill hot">${t("voice")}</span>`, o.bigMode && `<span class="pill">${t("big")}</span>`].filter(Boolean).join("");
  const isReady = o.status === "ready";
  return `<article class="ticket ${o.status} ${isReady ? "" : ageClass(o)} ${fresh.has(o.id) ? "fresh" : ""}" data-id="${o.id}">
    <div class="tk-top"><span class="tk-where">${where(o)}</span>${isReady ? "" : `<span class="tk-timer" data-timer="${o.placedAt}" ${tipAttr(t("timerTip"))}>${clock(serverNow() - o.placedAt)}</span>`}</div>
    <div class="tk-meta"><b>${escHtml(o.no)}</b><span>${t("placed", { t: hhmmss(o.placedAt) })}</span>${tags}</div>
    <ul class="tk-lines">${o.lines.map((l) => `<li><span class="q">${l.qty}</span><span class="nm">${escHtml(I18N.pick(l.name))}${l.spec && !/^(一份|一个|一碗|一杯|两个)$/.test(l.spec.zh) ? `<span class="sp">${escHtml(I18N.pick(l.spec))}</span>` : ""}</span></li>`).join("")}</ul>
    ${o.notes.length ? `<div class="tk-notes">${o.notes.map((n) => t(`note-${n}`)).join(" · ")}</div>` : ""}
    ${isReady ? `<div class="tk-row"><button data-st="new" data-id="${o.id}">${t("undo")}</button><button data-print="${o.id}" aria-label="${t("print")}">🖨 ${t("print")}</button></div>` : `<button class="tk-done" data-st="ready" data-id="${o.id}">${t("done")}</button>`}
  </article>`;
}
function render() {
  const all = [...orders.values()].filter(visible).sort((a, b) => a.placedAt - b.placedAt);
  const todo = all.filter((o) => o.status === "new" || o.status === "cooking"), ready = all.filter((o) => o.status === "ready").reverse();
  $("tabTodo").textContent = t("todo", { n: todo.length }); $("tabReady").textContent = t("ready", { n: ready.length });
  const list = tab === "todo" ? todo : ready;
  const html = list.length ? list.map(ticket).join("") : `<div class="empty">${t(tab === "todo" ? "empty" : "emptyReady")}</div>`;
  if (html !== render.last) { $("board").innerHTML = html; render.last = html; }
  const today = new Date(serverNow() + 8 * 3600e3).toISOString().slice(0, 10);
  const xs = [...orders.values()].filter((o) => !o.test && o.day === today && o.scanToKitchenMs != null).map((o) => o.scanToKitchenMs).sort((a, b) => a - b);
  $("avg").textContent = xs.length ? t("avg", { s: secs(xs[Math.ceil(xs.length / 2) - 1]), n: xs.length }) : "";
  const sold = (menu?.items || []).filter((i) => i.soldOut).map((i) => I18N.pick(i.name));
  $("soldbar").textContent = sold.length ? t("soldNow", { l: sold.join("、") }) : "";
  $("soundBtn").textContent = t(sound ? "soundOn" : "soundOff"); $("soundBtn").setAttribute("aria-pressed", String(sound));
  $("printBtn").textContent = t(autoPrint ? "printOn" : "printOff"); $("printBtn").setAttribute("aria-pressed", String(autoPrint));
}
function tickTimers() {
  document.querySelectorAll("[data-timer]").forEach((el) => {
    const placedAt = Number(el.dataset.timer);
    el.textContent = clock(serverNow() - placedAt);
    const card = el.closest(".ticket"), o = orders.get(card.dataset.id);
    if (o) for (const c of ["age-ok", "age-warn", "age-late"]) card.classList.toggle(c, c === ageClass(o));
  });
}
function printTicket(o) {
  $("print").innerHTML = `<h1>${escHtml(o.no)}</h1><div>${where(o)}</div><div>${new Date(o.placedAt).toLocaleString()}</div><hr>
    ${o.lines.map((l) => `<div>${escHtml(I18N.pick(l.name))}(${escHtml(I18N.pick(l.spec))}) x${l.qty}  ${money(l.lineTotal)}</div>`).join("")}<hr>
    ${o.notes.map((n) => `<div>** ${t(`note-${n}`)}</div>`).join("")}<div>${t("total")} ${money(o.total)}</div>`;
  window.print();
}
let undoTimer = 0, undoId = "";
function offerUndo(o) {
  undoId = o.id;
  $("undoTxt").textContent = t("doneToast", { no: o.no });
  $("undoBar").hidden = false;
  clearTimeout(undoTimer); undoTimer = setTimeout(() => { $("undoBar").hidden = true; }, UNDO_SHOW_MS);
}
async function setStatus(id, status) {
  try {
    const v = await api("/api/kitchen/status", { k: K, id, status });
    orders.set(v.id, v); render();
    if (status === "ready") offerUndo(v); else if (id === undoId) $("undoBar").hidden = true;
  } catch (err) { toast(err.message); if (err.status === 401) relogin(); }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.tab) { tab = b.dataset.tab; document.querySelectorAll("[data-tab]").forEach((x) => x.classList.toggle("on", x === b)); render(); }
  if (b.dataset.st) setStatus(b.dataset.id, b.dataset.st);
  if (b.dataset.print) printTicket(orders.get(b.dataset.print));
});
$("undoBtn").onclick = () => { if (undoId) setStatus(undoId, "new"); $("undoBar").hidden = true; };
$("soundBtn").onclick = () => { sound = !sound; if (sound) { chime.ac = chime.ac || new AudioContext(); chime(); } render(); };
$("printBtn").onclick = () => { autoPrint = !autoPrint; STORE.set("localStorage", "autoPrint", autoPrint ? "1" : "0"); render(); };
$("showTest").onchange = render;
document.addEventListener("click", (e) => { if (!e.target.closest("#more")) $("more").open = false; });
async function poll() {
  try { const r = await api("/api/kitchen/orders", undefined, { headers: { "x-staff-key": K } }); menu = r.menu; for (const o of r.orders) { const had = orders.has(o.id); orders.set(o.id, o); if (!o.kitchenAt) { if (!had) onNew(o); else ack(o); } } render(); }
  catch (e) { if (e.status === 401) relogin(); }
}
async function openStream() {
  let pass;
  try { pass = (await api("/api/kitchen/ticket", { k: K })).ticket; }
  catch (e) { if (e.status === 401) return relogin(); setConn(false); setTimeout(openStream, 3000); return; }
  const es = new EventSource(`/api/events/kitchen?t=${encodeURIComponent(pass)}`);
  es.onopen = () => { setConn(true); poll(); };
  es.onerror = () => { setConn(false); es.close(); setTimeout(openStream, 2000); };
  const on = (ev, fn) => es.addEventListener(ev, (e) => { try { fn(JSON.parse(e.data)); } catch (x) { console.error(x); } });
  on("hello", (h) => { if (h.at) clockSkew = h.at - Date.now(); });
  on("order", onNew); on("update", (o) => { orders.set(o.id, o); render(); }); on("menu", (m) => { menu = m; render(); });
}
function setConn(on) { $("conn").classList.toggle("on", on); $("connTxt").textContent = t(on ? "connOn" : "connOff"); }
function start(k) {
  K = k; $("app").hidden = false;
  poll();
  openStream();
  setInterval(poll, 4000);
  setInterval(tickTimers, 1000);
  TOUR.firstRun();
}
I18N.init();
setConn(false);
render();
document.addEventListener("langchange", () => { render.last = ""; render(); setConn($("conn").classList.contains("on")); });
STAFF.gate($("gate"), start);
TOUR.init();
