I18N.add({
  tour1: ["这排是店里的数：复购率、本周新会员、券、提醒后回来的人。每个数都能点开，看它怎么算。", "These are the shop's numbers: repeat rate, new members this week, coupons, and who came back after a reminder. Tap any number to see how it is worked out."],
  tour2: ["会员在这里。点一行，看积分、同意记录和到店订单。", "Members are here. Tap a row for points, consent and visits."],
  tour3: ["发提醒只发给顾客自己打开过的人。没同意的人，一条也发不出去。", "Reminders go only to people who switched them on. Anyone who has not agreed gets nothing."],
});
const TOUR = {
  total: 3,
  get() { return Number(SESSION.get("tourStep21")) || 0; },
  set(n) { if (n) SESSION.set("tourStep21", String(n)); else SESSION.remove("tourStep21"); },
  seen() { return LOCAL.get("tourDone21") === "1"; },
  finish() { LOCAL.set("tourDone21", "1"); this.set(0); this.hide(); },
  vis(sel) { return [...document.querySelectorAll(sel)].find((el) => el.offsetParent !== null || getComputedStyle(el).position === "fixed"); },
  steps: {
    1: { target: () => TOUR.vis("#tileRep"), text: "tour1", next: () => TOUR.show(2) },
    2: { target: () => TOUR.vis("[data-atab=mem]"), text: "tour2", next: () => TOUR.show(3) },
    3: { target: () => TOUR.vis("[data-atab=send]"), text: "tour3", last: true },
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
    if (location.pathname !== "/admin") return;
    const st = this.steps[n];
    if (!st) return;
    this.set(n); this.cur = n;
    const target = st.target();
    if (!target) { this.hide(); this.cur = n; setTimeout(() => this.cur === n && this.show(n), 400); return; }
    target.scrollIntoView({ block: "center", behavior: "instant" });
    const { ring, tip } = this.build();
    const btns = st.last
      ? `<button type="button" class="primary" data-tour="finish">${t("tourDone")}</button><button type="button" class="ghost" data-tour="skip">${t("tourSkip")}</button>`
      : `<button type="button" class="primary" data-tour="next">${t("tourNext")}</button><button type="button" class="ghost" data-tour="skip">${t("tourSkip")}</button>`;
    tip.innerHTML = `<p class="tiny" style="margin:0">${t("tourStep")} ${n} / ${this.total}</p><p style="margin:4px 0 8px;font-weight:600">${t(st.text)}</p><div class="row">${btns}</div>`;
    tip.querySelector("[data-tour=next]")?.addEventListener("click", () => st.next());
    tip.querySelector("[data-tour=skip]")?.addEventListener("click", () => this.finish());
    tip.querySelector("[data-tour=finish]")?.addEventListener("click", () => this.finish());
    const place = () => {
      if (this.cur !== n || !this.els) return;
      const el = st.target();
      if (!el) { this.show(n); return; }
      const r = el.getBoundingClientRect();
      Object.assign(ring.style, { left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` });
      const w = Math.min(380, innerWidth - 32), h = tip.offsetHeight;
      tip.style.width = `${w}px`;
      tip.style.left = `${Math.max(16, Math.min(r.left, innerWidth - w - 16))}px`;
      let top = r.bottom + 12 + h < innerHeight - 8 ? r.bottom + 12 : r.top - h - 12;
      if (top < 8) top = Math.max(8, innerHeight - h - 8);
      tip.style.top = `${top}px`;
      this.raf = requestAnimationFrame(place);
    };
    cancelAnimationFrame(this.raf);
    place();
  },
  start() { this.show(1); },
  afterPin() {
    if (window.top !== window || location.pathname !== "/admin" || document.getElementById("main")?.hidden) return;
    const n = this.get();
    if (n) { this.show(n); return; }
    if (!this.seen()) this.show(1);
  },
  init() {
    if (window.top !== window || this.inited) return;
    this.inited = true;
    document.querySelectorAll("[data-act=tour]").forEach((b) => b.addEventListener("click", () => this.start()));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && this.cur && !document.querySelector("dialog[open]")) this.finish(); });
    document.addEventListener("langchange", () => this.cur && this.show(this.cur));
  },
};
