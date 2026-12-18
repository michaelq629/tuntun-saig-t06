// Guided tour (rule 12): one step at a time, a spotlight on exactly where to tap, runs on built-in sample data.
// Tapping the spotlight or "Next" performs the step. Skippable; "Show me how / 演示教程" replays it.
(() => {
  const L = () => (document.documentElement.lang.startsWith("zh") ? "zh" : "en");
  const UI = {
    zh: { next: "下一步", skip: "跳过教程", done: "完成" },
    en: { next: "Next", skip: "Skip tour", done: "Done" },
  };
  let veil, hole, tip, steps = [], i = 0, base = 0, total = 0, intro = false, busy = false;
  // the welcome card (intro) is not a numbered step: steps are 1..total, the last one may live on the next page
  const numOf = (k) => (intro ? base + k : base + k + 1);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, ms = 90_000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      try { if (fn()) return true; } catch {}
      await wait(120);
    }
    return false;
  }
  const visible = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  function build() {
    veil = Object.assign(document.createElement("div"), { className: "tour-veil", id: "tourVeil" });
    hole = Object.assign(document.createElement("div"), { className: "tour-hole", id: "tourHole" });
    tip = Object.assign(document.createElement("div"), { className: "tour-tip", id: "tourTip" });
    tip.setAttribute("role", "dialog");
    hole.addEventListener("click", () => next());
    document.body.append(veil, hole, tip);
    addEventListener("resize", place);
    addEventListener("scroll", place, { passive: true });
  }
  function place() {
    const s = steps[i];
    if (!s || !tip) return;
    const el = s.target && document.querySelector(s.target);
    const vw = innerWidth, vh = innerHeight;
    if (el && visible(el)) {
      const r = el.getBoundingClientRect(), pad = 8;
      Object.assign(hole.style, { display: "block", left: r.left - pad + "px", top: r.top - pad + "px", width: r.width + pad * 2 + "px", height: r.height + pad * 2 + "px" });
      veil.classList.remove("dim");
      const tw = Math.min(340, vw - 32);
      tip.style.width = tw + "px";
      const below = r.bottom + pad + 12, th = tip.offsetHeight || 160;
      const top = below + th < vh - 8 ? below : Math.max(8, r.top - pad - 12 - th);
      tip.style.top = top + "px";
      tip.style.left = Math.min(Math.max(16, r.left + r.width / 2 - tw / 2), vw - tw - 16) + "px";
    } else {
      hole.style.display = "none";
      veil.classList.add("dim");
      const tw = Math.min(380, vw - 32);
      Object.assign(tip.style, { width: tw + "px", left: (vw - tw) / 2 + "px", top: Math.max(16, vh / 2 - 110) + "px" });
    }
  }
  async function show() {
    const s = steps[i];
    const u = UI[L()];
    tip.innerHTML = "";
    if (s.wait) await until(s.wait);
    const el = s.target && document.querySelector(s.target);
    if (el) {
      if (s.target) await until(() => visible(document.querySelector(s.target)), 90_000);
      document.querySelector(s.target).scrollIntoView({ block: "center" });
      await wait(250);
    }
    const n = document.createElement("div");
    n.className = "tour-n";
    n.textContent = numOf(i) > 0 ? `${numOf(i)} / ${total}` : "";
    const p = document.createElement("p");
    p.id = "tourText";
    p.textContent = s.text[L()];
    const row = document.createElement("div");
    row.className = "row";
    row.style.justifyContent = "space-between";
    const skip = Object.assign(document.createElement("button"), { className: "btn ghost small", id: "tourSkip", textContent: u.skip });
    skip.onclick = () => stop(true);
    const go = Object.assign(document.createElement("button"), { className: "btn red small", id: "tourNext", textContent: (s.nextLabel && s.nextLabel[L()]) || (numOf(i) === total ? u.done : u.next) });
    go.onclick = () => next();
    if (numOf(i) < total) row.append(skip, go);
    else row.append(document.createElement("span"), go);
    tip.append(n, p, row);
    place();
    requestAnimationFrame(place);
  }
  async function next() {
    if (busy) return;
    busy = true;
    try {
      const s = steps[i];
      tip.querySelectorAll("button").forEach((b) => (b.disabled = true));
      if (s.next) await s.next();
      const finished = numOf(i) >= total;
      i++;
      if (i >= steps.length) return stop(finished); // not finished: the page is moving on to the next part of the tour
      await show();
    } finally {
      busy = false;
    }
  }
  function stop(finished) {
    if (finished) {
      try { localStorage.setItem("capsule33.tourDone", "1"); } catch {}
      try { sessionStorage.removeItem("capsule33.tour"); } catch {}
    }
    [veil, hole, tip].forEach((e) => e && e.remove());
    veil = hole = tip = null;
    removeEventListener("resize", place);
    removeEventListener("scroll", place);
    if (finished && window.onTourEnd) window.onTourEnd();
  }
  window.Tour = {
    run(list, opts = {}) {
      if (veil) stop(false);
      steps = list; i = 0; base = opts.base || 0; total = opts.total || list.length; intro = !!opts.intro;
      build();
      show();
    },
    stop,
    active: () => !!veil,
  };
})();
