I18N.add({
  flowTitle: ["完整流程 · 陶仙居", "The whole flow · Taoxianju"], flowShort: ["完整流程", "The whole flow"],
  view2: ["顾客 + 后厨", "Customer + kitchen"], view3: ["三屏同看", "All three screens"],
  startH: ["三块屏，一起看", "All three screens, live"], startP: ["顾客手机下单，后厨屏马上弹出，店主后台同步更新。这里下的单都标成演示单，不算进生意数据，半小时后自动清掉。", "Order on the phone; it pops up on the kitchen screen and the owner's back office updates. Orders here are demo orders: kept out of the numbers and cleared after 30 minutes."],
  pinLabel: ["店员 PIN", "Staff PIN"], startBtn: ["开始演示", "Start the demo"],
  paneCust: ["顾客手机", "Customer's phone"], paneKitchen: ["后厨屏", "Kitchen screen"], paneOwner: ["店主后台", "Owner's back office"],
  clearDemo: ["清空演示单", "Clear demo orders"], clearedN: ["已清空 {n} 张演示单", "Cleared {n} demo orders"],
});
const D = pageData();
const $ = (id) => document.getElementById(id);
const MIN_SCALE = 0.5;
const PHONE_W = 390, PHONE_H = 844;
const NARROW = 1100;
let view = new URLSearchParams(location.search).get("view") === "3" ? "3" : "2";
let started = false;

function setView(v) {
  view = v;
  document.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.view === v)));
  $("panes").dataset.view = v;
  const u = new URL(location.href); u.searchParams.set("view", v); history.replaceState(null, "", u);
  requestAnimationFrame(fit);
}
function fit() {
  const narrow = innerWidth <= NARROW;
  const phoneBox = document.querySelector(".pane-phone .frame-box");
  if (!narrow && phoneBox) {
    const h = phoneBox.clientHeight || PHONE_H;
    $("panes").style.setProperty("--phone-w", `${Math.round(PHONE_W * Math.min(1, h / PHONE_H))}px`);
  }
  for (const box of document.querySelectorAll(".frame-box")) {
    const frame = box.querySelector("iframe");
    const bw = box.clientWidth, bh = box.clientHeight;
    if (!bw || !bh) continue;
    const want = Number(box.dataset.w);
    const scale = narrow ? 1 : box.dataset.h ? Math.min(1, bh / Number(box.dataset.h)) : Math.max(MIN_SCALE, Math.min(1, bw / want));
    Object.assign(frame.style, { width: `${bw / scale}px`, height: `${bh / scale}px`, transform: `scale(${scale})` });
  }
}
function loadFrames() {
  for (const frame of document.querySelectorAll("iframe[data-src]")) {
    const [path, hash] = frame.dataset.src.split("#");
    frame.title = t(frame.dataset.iTitleAttr);
    frame.src = `${path}${path.includes("?") ? "&" : "?"}lang=${I18N.lang}${hash ? `#${hash}` : ""}`;
  }
}
async function begin() {
  $("startErr").classList.add("hidden");
  try {
    if (!STAFF.get()) await STAFF.login($("pin").value.trim());
  } catch (e) { $("startErr").textContent = e.message; $("startErr").classList.remove("hidden"); return; }
  started = true;
  $("startView").hidden = true; $("panes").hidden = false; $("clearDemo").hidden = false;
  loadFrames();
  requestAnimationFrame(fit);
}
I18N.init();
$("pinRow").hidden = !!STAFF.get();
if (D.demoPin) $("pin").value = "2026";
setView(view);
document.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
$("startBtn").addEventListener("click", begin);
$("pin").addEventListener("keydown", (e) => { if (e.key === "Enter") begin(); });
$("clearDemo").addEventListener("click", async () => {
  try { const r = await api("/api/kitchen/clear-demo", { k: STAFF.get() }); toast(t("clearedN", { n: r.cleared })); } catch (e) { toast(e.message); }
});
addEventListener("resize", fit);
document.addEventListener("langchange", () => { if (started) loadFrames(); });
