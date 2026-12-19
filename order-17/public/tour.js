I18N.add({
  otOrder: ["这是后厨屏。顾客一下单，单子就自己出现在这里，还会响一声。点“发一张试单”看看。", "This is the kitchen screen. When a customer orders, the ticket appears here by itself with a chime. Tap “Send a test order” to see one arrive."],
  otReady: ["单子到了：桌号、菜和口味要求都是大字。计时超过 5 分钟变黄、10 分钟变红。做好后点“做好了”，顾客手机上马上显示可以取餐。", "Here it is. The timer turns yellow after 5 minutes and red after 10. When it's cooked, tap “Done” and the customer's phone shows it at once."],
  otSold: ["卖完了？把这道菜右边的开关关掉，就标成售罄。关的时候看下面的顾客手机。", "Sold out? Switch this dish off and it's marked sold out. Watch the customer's phone below as you do it."],
  otPhone: ["顾客手机上马上显示“今日售罄”，不用刷新，也点不了了。卖的时候再把开关打开。", "The customer's phone shows “Sold out today” at once, no refresh, and it can't be ordered. Switch it back on when you have it again."],
  otRec: ["这里设“店长推荐”：点菜名旁边的 ☆ 加入，用 ↑ ↓ 排顺序。顾客菜单顶部按这个顺序显示，会说话的服务员也先推荐它们；“热卖”由程序按最近 7 天的订单自动算。今天的营业额、高峰时段、卖得好和卖得少的菜在上面的“生意数据”里看。", "Set your “Owner's picks” here: tap ☆ next to a dish to add it, and ↑ ↓ to reorder. They show at the top of the customer menu in this order, and the talking waiter suggests them first; “Popular” is worked out by code from the last 7 days of orders. Today's revenue, rush hours and what sells well or slowly are under “Business numbers” above."],
  otSend: ["发一张试单", "Send a test order"], otSending: ["正在发…", "Sending…"],
  otSwitch: ["帮我关掉", "Switch it off for me"],
  otRestoreNext: ["恢复在售，下一步", "Back on sale, next"], otRestoreDone: ["恢复在售，完成", "Back on sale, finish"],
  otPhoneLabel: ["顾客手机（实时）", "Customer's phone (live)"],
  otTestFail: ["试单没发出去：{e}", "Couldn't send the test order: {e}"],
});
const TOUR = {
  SEQUENCES: { kitchen: ["order", "ready", "sold", "phone", "rec"], admin: ["sold", "phone", "rec", "order", "ready"] },
  steps: {
    order: {
      path: "/kitchen", text: "otOrder",
      target: () => TOUR.vis("#board .ticket, #board .empty"),
      done: () => !!TOUR.testTicket(),
      primary: { label: "otSend", run: (btn) => TOUR.sendTestOrder(btn) },
    },
    ready: {
      path: "/kitchen", text: "otReady",
      target: () => TOUR.readyButton() || TOUR.vis("#board .ticket, #board .empty"),
      done: () => TOUR.targetSeen && !TOUR.readyButton(),
    },
    sold: {
      path: "/admin", text: "otSold", phone: true,
      prepare: () => document.querySelector("[data-tab=menu]:not(.on)")?.click(),
      target: () => TOUR.dishSwitch(),
      done: () => TOUR.dishSwitch()?.getAttribute("aria-checked") === "false",
      primary: { label: "otSwitch", run: () => TOUR.dishSwitch()?.click() },
    },
    phone: {
      path: "/admin", text: "otPhone", phone: true,
      target: () => TOUR.dishSwitch(),
      primary: { label: (isLast) => (isLast ? "otRestoreDone" : "otRestoreNext"), run: (btn, n) => TOUR.restoreDish(btn, n) },
    },
    rec: {
      path: "/admin", text: "otRec",
      prepare: () => document.querySelector("[data-tab=menu]:not(.on)")?.click(),
      target: () => TOUR.vis("#recCard"),
    },
  },
  els: null, phone: null, raf: 0, cur: 0, targetSeen: false, advancing: false,

  get() { return Number(STORE.get("sessionStorage", "tourStep")) || 0; },
  set(n) { if (n) STORE.set("sessionStorage", "tourStep", String(n)); else STORE.remove("sessionStorage", "tourStep"); },
  sequence() { return this.SEQUENCES[STORE.get("sessionStorage", "tourSeq")] || this.SEQUENCES.kitchen; },
  keyAt(n) { return this.sequence()[n - 1]; },
  seen() { return STORE.get("localStorage", "tourDone") === "1"; },
  vis(sel) { return [...document.querySelectorAll(sel)].find((el) => el.offsetParent !== null || getComputedStyle(el).position === "fixed"); },
  until(check, ms) { return new Promise((resolve) => { const end = Date.now() + ms; const tick = () => (check() || Date.now() > end ? resolve() : setTimeout(tick, 100)); tick(); }); },

  testTicket() { const id = STORE.get("sessionStorage", "tourOrder"); return id ? this.vis(`.ticket[data-id="${CSS.escape(id)}"]`) : null; },
  readyButton() { return this.testTicket()?.querySelector("[data-st=ready]") || null; },
  dishSwitch() {
    let id = STORE.get("sessionStorage", "tourDish");
    if (!id) {
      const first = this.vis(".switch[data-sold][aria-checked=true]");
      if (!first) return null;
      id = first.dataset.sold;
      STORE.set("sessionStorage", "tourDish", id);
    }
    return this.vis(`.switch[data-sold="${CSS.escape(id)}"]`);
  },
  async sendTestOrder(btn) {
    btn.disabled = true; btn.textContent = t("otSending");
    try {
      const menu = await api("/api/menu");
      const dish = menu.items.find((i) => !i.soldOut && i.specs?.length);
      const line = { itemId: dish.id, specId: dish.specs[0].id, qty: 1 };
      const quote = await api("/api/quote", { lines: [line] });
      const r = await api("/api/orders", { lines: [line], expectedTotal: quote.total, mode: "take", k: STAFF.get(), demo: true, lang: I18N.lang });
      STORE.set("sessionStorage", "tourOrder", r.order.id);
    } catch (e) {
      toast(t("otTestFail", { e: e.message }));
      btn.disabled = false; btn.textContent = t("otSend");
    }
  },
  async restoreDish(btn, n) {
    btn.disabled = true;
    const sw = this.dishSwitch();
    if (sw?.getAttribute("aria-checked") === "false") { sw.click(); await this.until(() => this.dishSwitch()?.getAttribute("aria-checked") === "true", 3000); }
    this.advance(n);
  },

  start() {
    STORE.remove("sessionStorage", "tourOrder", "tourDish");
    STORE.set("sessionStorage", "tourSeq", location.pathname === "/admin" ? "admin" : "kitchen");
    this.show(1);
  },
  finish() { STORE.set("localStorage", "tourDone", "1"); this.set(0); this.hide(); },
  go(path, n) { this.set(n); this.hide(); location.href = `${path}?lang=${I18N.lang}`; },
  advance(n) {
    const key = this.keyAt(n + 1);
    if (!key) { this.finish(); return; }
    const path = this.steps[key].path;
    if (path === location.pathname) this.show(n + 1); else this.go(path, n + 1);
  },
  hide() {
    this.els?.ring.remove(); this.els?.tip.remove();
    this.els = null; this.phone = null; this.cur = 0;
    cancelAnimationFrame(this.raf);
  },
  build() {
    if (this.els) return this.els;
    const ring = document.createElement("div"); ring.className = "tour-ring"; ring.setAttribute("aria-hidden", "true");
    const tip = document.createElement("div"); tip.className = "tour-tip"; tip.setAttribute("role", "dialog"); tip.setAttribute("aria-live", "polite");
    document.body.append(ring, tip);
    return (this.els = { ring, tip });
  },
  phoneFrame() {
    if (this.phone) return this.phone;
    const dish = encodeURIComponent(STORE.get("sessionStorage", "tourDish") || "");
    const box = document.createElement("div"); box.className = "tour-phone";
    box.innerHTML = `<p class="tiny">${t("otPhoneLabel")}</p><div class="tour-phone-frame"><iframe title="${escHtml(t("otPhoneLabel"))}" src="/m?t=1&lang=${I18N.lang}&focus=${dish}"></iframe></div>`;
    return (this.phone = box);
  },
  body(n, st) {
    const isLast = !this.keyAt(n + 1);
    const label = typeof st.primary?.label === "function" ? st.primary.label(isLast) : st.primary?.label || (isLast ? "tourDone" : "tourNext");
    const total = this.sequence().length;
    const box = document.createElement("div"); box.className = "tour-body";
    box.innerHTML = `<p class="tiny" style="margin:0">${t("tourStep")} ${n} / ${total}</p><p class="tour-text">${t(st.text)}</p>
      <div class="row"><button type="button" class="primary" data-tour="primary">${t(label)}</button>${isLast ? "" : `<button type="button" class="ghost" data-tour="skip">${t("tourSkip")}</button>`}</div>`;
    const primary = box.querySelector("[data-tour=primary]");
    primary.addEventListener("click", () => (st.primary ? st.primary.run(primary, n) : this.advance(n)));
    box.querySelector("[data-tour=skip]")?.addEventListener("click", () => this.finish());
    return box;
  },
  scrollTo(target, tip) {
    const r = target.getBoundingClientRect();
    if (r.height + tip.offsetHeight + 120 < innerHeight) scrollBy({ top: r.top - 88, behavior: "instant" });
    else target.scrollIntoView({ block: "center", behavior: "instant" });
  },
  show(n) {
    const st = this.steps[this.keyAt(n)];
    if (!st || st.path !== location.pathname) return;
    this.set(n); this.cur = n; this.targetSeen = false; this.advancing = false;
    st.prepare?.();
    if (st.done?.()) { this.advance(n); return; }
    const target = st.target();
    if (!target) { this.hide(); this.cur = n; setTimeout(() => this.cur === n && !this.els && this.show(n), 400); return; }
    const { ring, tip } = this.build();
    const body = this.body(n, st);
    const oldBody = tip.querySelector(".tour-body");
    if (oldBody) oldBody.replaceWith(body); else tip.prepend(body);
    if (st.phone && !this.phone?.isConnected) tip.append(this.phoneFrame());
    if (!st.phone && this.phone) { this.phone.remove(); this.phone = null; }
    this.scrollTo(target, tip);
    const place = () => {
      if (this.cur !== n || !this.els || this.advancing) return;
      if (st.done?.()) { this.advancing = true; setTimeout(() => this.advance(n), 600); return; }
      const el = st.target();
      if (!el) { this.show(n); return; }
      if (el === this.readyButton()) this.targetSeen = true;
      const r = el.getBoundingClientRect();
      Object.assign(ring.style, { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` });
      const w = Math.min(380, innerWidth - 32), h = tip.offsetHeight;
      tip.style.width = `${w}px`;
      tip.style.left = `${Math.max(16, Math.min(r.left, innerWidth - w - 16))}px`;
      tip.style.top = `${r.bottom + 14 + h < innerHeight - 8 ? r.bottom + 14 : Math.max(8, r.top - h - 14)}px`;
      this.raf = requestAnimationFrame(place);
    };
    cancelAnimationFrame(this.raf);
    place();
  },
  init() {
    if (this.inited) return;
    this.inited = true;
    const buttons = document.querySelectorAll("[data-act=tour]");
    if (window.top !== window) { buttons.forEach((b) => { b.hidden = true; }); return; }
    buttons.forEach((b) => b.addEventListener("click", () => this.start()));
    document.addEventListener("langchange", () => { if (this.cur) { this.phone?.remove(); this.phone = null; this.show(this.cur); } });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && this.els) this.finish(); });
    const n = this.get();
    if (n) this.show(n);
  },
  firstRun() {
    this.init();
    if (window.top === window && !this.get() && !this.seen()) this.start();
  },
};
