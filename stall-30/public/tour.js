// Guided tour for first-time users (rule 12): six steps on the built-in sample, one highlighted spot at a time.
// Starts by itself on the first visit to the home page; "演示教程 / Show me how" replays it; "跳过" skips it.
// The step lives in sessionStorage so it follows the user from page to page.
const TOUR = {
  total: 6,
  get() { try { return Number(sessionStorage.getItem("tourStep")) || 0; } catch { return 0; } },
  set(n) { try { n ? sessionStorage.setItem("tourStep", String(n)) : sessionStorage.removeItem("tourStep"); } catch {} },
  seen() { try { return localStorage.getItem("tourDone") === "1"; } catch { return true; } },
  finish() { try { localStorage.setItem("tourDone", "1"); } catch {} this.set(0); this.hide(); },
  start() { this.set(1); if (location.pathname !== "/") location.href = `/?lang=${I18N.lang}`; else this.show(1); },
  // Each step: where it runs, what it highlights, and what happens on "next" or on tapping the highlighted spot.
  steps: {
    1: { path: /^\/$/, target: "a[data-act=start]", text: "tour1", next: () => { TOUR.set(2); location.href = `/new?lang=${I18N.lang}`; } },
    2: { path: /^\/new$/, target: "#boxes", text: "tour2", enter: () => window.tourHooks?.fillSample?.(), next: () => TOUR.show(3) },
    3: { path: /^\/new$/, target: "#create", text: "tour3", nextLabel: "create", next: () => document.getElementById("create").click() },
    4: { path: /^\/new$/, target: "#qrCard", text: "tour4", next: () => window.tourHooks?.toShop?.() },
    5: { path: /^\/s\//, target: "#composer", text: "tour5", enter: () => window.tourHooks?.prefill?.(), nextLabel: "send", next: () => document.getElementById("send").click() },
    6: { path: /^\/s\//, target: "#log .bubble.bot:last-child", text: "tour6", last: true },
  },
  els: null, raf: 0, cur: 0,
  build() {
    if (this.els) return this.els;
    const ring = document.createElement("div"); ring.className = "tour-ring"; ring.setAttribute("aria-hidden", "true");
    const tip = document.createElement("div"); tip.className = "tour-tip card"; tip.setAttribute("role", "dialog"); tip.setAttribute("aria-live", "polite");
    document.body.append(ring, tip);
    return (this.els = { ring, tip });
  },
  hide() { if (this.els) { this.els.ring.remove(); this.els.tip.remove(); this.els = null; } cancelAnimationFrame(this.raf); this.cur = 0; },
  waiting(textKey) { // between steps (e.g. while the shop is being built)
    const { ring, tip } = this.build();
    ring.style.display = "none";
    tip.innerHTML = `<p class="small" style="margin:0">${t(textKey)}</p>`;
    tip.style.left = "16px"; tip.style.right = "16px"; tip.style.top = "auto"; tip.style.bottom = "120px";
  },
  show(n) {
    const st = this.steps[n];
    if (!st || !st.path.test(location.pathname)) return;
    this.set(n); this.cur = n;
    st.enter?.();
    const target = document.querySelector(st.target);
    if (!target) { setTimeout(() => this.cur === n && this.show(n), 300); return; }
    target.scrollIntoView({ block: n === 5 ? "end" : "center", behavior: "instant" });
    const { ring, tip } = this.build();
    ring.style.display = "";
    const nextBtn = st.last
      ? `<button type="button" class="primary" data-tour="finish">${t("tourFinish")}</button><button type="button" data-tour="replay">${t("tourReplay")}</button>`
      : `<button type="button" class="primary" data-tour="next">${t(st.nextLabel === "create" ? "create" : st.nextLabel === "send" ? "send" : "tourNext")}</button><button type="button" class="ghost" data-tour="skip">${t("tourSkip")}</button>`;
    tip.innerHTML = `<p class="tiny" style="margin:0">${t("tourStep")} ${n} / ${this.total}</p><p style="margin:4px 0 10px">${t(st.text)}</p><div class="row">${nextBtn}</div>`;
    tip.querySelector("[data-tour=next]")?.addEventListener("click", () => st.next());
    tip.querySelector("[data-tour=skip]")?.addEventListener("click", () => this.finish());
    tip.querySelector("[data-tour=finish]")?.addEventListener("click", () => this.finish());
    tip.querySelector("[data-tour=replay]")?.addEventListener("click", () => this.start());
    // Tapping the highlighted spot itself also moves the tour on.
    if (n === 1) target.addEventListener("click", () => this.set(2), { once: true, capture: true });
    if (n === 3) target.addEventListener("click", () => { this.set(4); this.waiting("tourBuilding"); }, { once: true, capture: true });
    const place = () => {
      if (this.cur !== n || !this.els) return;
      const el = document.querySelector(st.target);
      if (el) {
        const r = el.getBoundingClientRect();
        Object.assign(ring.style, { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` });
        const tipH = tip.offsetHeight, below = r.bottom + 14, vh = window.innerHeight;
        const w = Math.min(380, window.innerWidth - 32);
        tip.style.width = `${w}px`; tip.style.right = "auto"; tip.style.bottom = "auto";
        tip.style.left = `${Math.max(16, Math.min(r.left, window.innerWidth - w - 16))}px`;
        tip.style.top = `${below + tipH < vh - 8 ? below : Math.max(8, r.top - tipH - 14)}px`;
      }
      this.raf = requestAnimationFrame(place);
    };
    cancelAnimationFrame(this.raf);
    place();
  },
  init() {
    document.querySelectorAll("[data-act=tour]").forEach((b) => b.addEventListener("click", () => this.start()));
    const n = this.get();
    if (n) { if (n === 4 && !document.querySelector("#qrCard")) this.waiting("tourBuilding"); else this.show(n); return; }
    if (location.pathname === "/" && !this.seen()) this.show(1); // first visit
    document.addEventListener("langchange", () => this.cur && this.show(this.cur));
  },
};
