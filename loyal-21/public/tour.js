I18N.add({
  tour1: ["第 1 步：顾客扫桌上的码进来。点“打开顾客手机页”，当一回顾客。", "Step 1: customers scan the code on the table. Tap “Open the customer phone page” to be one."],
  tour2: ["第 2 步：点 + 加一碗面，再点“去结算”→“下单”。（点“下一步”会替你做）", "Step 2: tap + to add a bowl, then Checkout → Place order. (Next does it for you.)"],
  tour3: ["第 3 步：下单后，只要点这一下“一键加入会员”，这一单也积分。不填资料，不会默认发任何消息。", "Step 3: after ordering, this one tap joins — and the order still earns points. No forms, no messages by default."],
  tour4: ["第 4 步：提醒默认是关的。打开 = 同意，关上 = 退订，都只要一下；每条消息里也有“退订”按钮。", "Step 4: reminders start off. Switch on = agree, off = unsubscribe — one tap each. Every message has its own Unsubscribe button too."],
  tour5: ["第 5 步：店主后台。最上面是复购率，鼠标放上去就能看到定义和算法；下面有每月走势、留存表和导出。", "Step 5: the owner's dashboard. The repurchase rate is at the top — hover it for the exact definition; trends, cohorts and export are below."],
});
const TOUR = {
  total: 5,
  get() { return Number(SESSION.get("tourStep21")) || 0; },
  set(n) { if (n) SESSION.set("tourStep21", String(n)); else SESSION.remove("tourStep21"); },
  seen() { return LOCAL.get("tourDone21") === "1"; },
  finish() { LOCAL.set("tourDone21", "1"); this.set(0); this.hide(); },
  go(path, n) { this.set(n); location.href = `${path}${path.includes("?") ? "&" : "?"}lang=${I18N.lang}`; },
  start() { this.set(1); if (location.pathname !== "/") this.go("/", 1); else this.show(1); },
  vis(sel) { return [...document.querySelectorAll(sel)].find((el) => el.offsetParent !== null || getComputedStyle(el).position === "fixed"); },
  steps: {
    1: { path: /^\/$/, target: () => TOUR.vis("#openPhone"), text: "tour1", next: () => { SESSION.remove("lastOrder"); TOUR.go("/m?tour=1", 2); } },
    2: { path: /^\/m$/, target: () => (!document.getElementById("cartSheet").hidden ? TOUR.vis("#placeOrder") : TOUR.vis("#openCart") || TOUR.vis(".addbtn")), text: "tour2", done: () => !document.getElementById("doneView").hidden,
      next: async () => {
        const sheet = document.getElementById("cartSheet");
        if (!TOUR.vis("#openCart") && sheet.hidden) { TOUR.vis(".addbtn")?.click(); await new Promise((r) => setTimeout(r, 150)); }
        if (sheet.hidden) document.getElementById("openCart").click();
        const placeOrder = document.getElementById("placeOrder");
        for (let attempt = 0; attempt < 50 && !placeOrder.textContent.includes("¥"); attempt++) await new Promise((r) => setTimeout(r, 100));
        placeOrder.click();
      } },
    3: { path: /^\/m$/, target: () => TOUR.vis("#joinBtn") || TOUR.vis("#welcome") || TOUR.vis("#doneBill"), text: "tour3", done: () => !!TOUR.vis("#consentBox"), next: () => { const b = TOUR.vis("#joinBtn"); if (b) b.click(); else TOUR.go("/m?tab=member", 4); } },
    4: { path: /^\/m$/, target: () => TOUR.vis("#consentBox"), text: "tour4", next: () => TOUR.go("/admin", 5) },
    5: { path: /^\/admin$/, target: () => TOUR.vis("#tileRep") || TOUR.vis(".gate"), text: "tour5", last: true },
  },
  els: null, raf: 0, cur: 0,
  build() {
    if (this.els) return this.els;
    const ring = document.createElement("div"); ring.className = "tour-ring"; ring.setAttribute("aria-hidden", "true");
    const tip = document.createElement("div"); tip.className = "tour-tip"; tip.setAttribute("role", "dialog"); tip.setAttribute("aria-live", "polite");
    document.body.append(ring, tip);
    return (this.els = { ring, tip });
  },
  hide() { if (this.els) { this.els.ring.remove(); this.els.tip.remove(); this.els = null; } cancelAnimationFrame(this.raf); this.cur = 0; },
  show(n) {
    const st = this.steps[n];
    if (!st || !st.path.test(location.pathname)) return;
    this.set(n); this.cur = n;
    if (st.done?.()) { this.show(n + 1); return; }
    const target = st.target();
    if (!target) { this.hide(); this.cur = n; setTimeout(() => this.cur === n && this.show(n), 400); return; }
    target.scrollIntoView({ block: "center", behavior: "instant" });
    const { ring, tip } = this.build();
    const btns = st.last
      ? `<button type="button" class="primary" data-tour="finish">${t("tourDone")}</button><button type="button" data-tour="replay">${t("tourReplay")}</button>`
      : `<button type="button" class="primary" data-tour="next">${t("tourNext")}</button><button type="button" class="ghost" data-tour="skip">${t("tourSkip")}</button>`;
    tip.innerHTML = `<p class="tiny" style="margin:0">${t("tourStep")} ${n} / ${this.total}</p><p style="margin:4px 0 8px;font-weight:600">${t(st.text)}</p><div class="row">${btns}</div>`;
    tip.querySelector("[data-tour=next]")?.addEventListener("click", () => st.next());
    tip.querySelector("[data-tour=skip]")?.addEventListener("click", () => this.finish());
    tip.querySelector("[data-tour=finish]")?.addEventListener("click", () => this.finish());
    tip.querySelector("[data-tour=replay]")?.addEventListener("click", () => this.start());
    if (n === 1) target.addEventListener("click", () => { this.set(2); SESSION.remove("lastOrder"); }, { once: true, capture: true });
    const place = () => {
      if (this.cur !== n || !this.els) return;
      if (st.done?.()) { this.show(n + 1); return; }
      const el = st.target();
      if (!el) { this.show(n); return; }
      const r = el.getBoundingClientRect();
      Object.assign(ring.style, { left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` });
      const w = Math.min(380, innerWidth - 32), h = tip.offsetHeight;
      tip.style.width = `${w}px`;
      tip.style.left = `${Math.max(16, Math.min(r.left, innerWidth - w - 16))}px`;
      let top = r.bottom + 12 + h < innerHeight - 8 ? r.bottom + 12 : r.top - h - 12;
      if (top < 8) top = r.top > innerHeight / 2 ? 8 : innerHeight - h - 8;
      tip.style.top = `${top}px`;
      this.raf = requestAnimationFrame(place);
    };
    cancelAnimationFrame(this.raf);
    place();
  },
  init() {
    if (window.top !== window) return;
    if (this.inited) { const n = this.get(); if (n) this.show(n); return; }
    this.inited = true;
    document.querySelectorAll("[data-act=tour]").forEach((b) => b.addEventListener("click", () => this.start()));
    document.addEventListener("langchange", () => this.cur && this.show(this.cur));
    const n = this.get();
    if (n) { this.show(n); return; }
    if (location.pathname === "/" && !this.seen()) this.show(1);
  },
};
