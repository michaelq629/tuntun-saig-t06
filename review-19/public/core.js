(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const readPref = (key, fallback) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
  const writePref = (key, value) => { try { localStorage.setItem(key, value); } catch { return false; } return true; };

  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  addEventListener("pageshow", () => scrollTo(0, 0));

  const S = { data: null, lang: readPref("r19-lang", "zh"), view: "home", judge: {}, renderers: {} };
  const isEn = () => S.lang === "en";
  const t = (key, vars = {}) => {
    const raw = String(I18N[S.lang]?.[key] ?? I18N.zh[key] ?? key).replace(/\{(\w+)\}/g, (_, x) => vars[x] ?? "");
    return isEn() ? raw.replace(/[“”]/g, '"').replace(/[‘’]/g, "'") : raw;
  };
  const labelName = (label) => (isEn() ? LABEL_EN[label] ?? label : label);
  const platformName = (p) => (isEn() ? PLATFORM_EN[p] ?? p : p);
  const dishName = (d) => (isEn() ? String(d ?? "").split(" + ").map((x) => x.replace(/^(.+?)( ×\d+)?$/, (m, name, n) => (DISH_EN[name] ?? name) + (n ?? ""))).join(" + ") : d);
  const pct = (x, digits = 1) => (x == null ? "—" : (x * 100).toFixed(digits) + "%");
  const starsHtml = (n) => (n ? `<span class="stars" data-tip="${esc(isEn() ? `${n} of 5 stars` : `顾客给了 ${n} 星（满分 5 星）`)}" aria-label="${n}/5">${"★".repeat(n)}<i>${"★".repeat(5 - n)}</i></span>` : "");

  const MINUTE = 60000;
  function duration(ms) {
    const min = Math.max(0, Math.round(ms / MINUTE));
    if (min < 60) return t("durMin", { n: Math.max(1, min) });
    if (min < 1440) return t("durHourMin", { h: Math.floor(min / 60), m: min % 60 });
    return t("durDay", { n: Math.floor(min / 1440) });
  }
  function ago(iso) {
    const min = Math.round((Date.now() - new Date(iso).getTime()) / MINUTE);
    if (min < 1) return t("agoNow");
    if (min < 60) return t("agoMin", { n: min });
    if (min < 180) return t("agoHourMin", { h: Math.floor(min / 60), m: min % 60 });
    if (min < 1440) return t("agoHour", { h: Math.floor(min / 60) });
    return t("agoDay", { n: Math.floor(min / 1440) });
  }
  const isTodayCst = (iso) => {
    const day = (ms) => new Date(ms + 8 * 3600e3).toISOString().slice(0, 10);
    return day(new Date(iso).getTime()) === day(Date.now());
  };

  async function api(path, body, method) {
    try {
      const r = await fetch(path, { method: method ?? (body ? "POST" : "GET"), headers: { ...(body ? { "content-type": "application/json" } : {}), ...(sessionStorage.getItem("r19-pin") ? { "x-admin-pin": sessionStorage.getItem("r19-pin") } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const j = await r.json().catch(() => null);
      return { ok: r.ok, status: r.status, j };
    } catch {
      return { ok: false, status: 0, j: null };
    }
  }
  const errText = (j) => (j ? (isEn() ? j.en : j.zh) ?? j.error : t("errNet"));

  function toast(msg, ms = 2600) {
    const el = $("#toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => (el.hidden = true), ms);
  }

  const tip = $("#tip");
  function showTip(el) {
    const text = el.dataset.tip;
    if (!text) return;
    tip.textContent = text;
    tip.hidden = false;
    tip.style.maxWidth = Math.min(300, innerWidth - 24) + "px";
    const r = el.getBoundingClientRect();
    const x = Math.min(Math.max(12, r.left + r.width / 2 - tip.offsetWidth / 2), innerWidth - tip.offsetWidth - 12);
    let y = r.top - tip.offsetHeight - 8;
    if (y < 8) y = r.bottom + 8;
    tip.style.left = x + "px";
    tip.style.top = y + "px";
  }
  const canHover = matchMedia("(hover: hover)").matches;
  if (canHover) document.addEventListener("mouseover", (e) => { const el = e.target.closest("[data-tip]"); if (el) showTip(el); else tip.hidden = true; });
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-tip]");
    if (!el || e.target.closest("button:not([data-tip]),a,input,textarea")) return;
    showTip(el);
    clearTimeout(showTip.timer);
    showTip.timer = setTimeout(() => (tip.hidden = true), 4000);
  }, true);
  document.addEventListener("scroll", () => (tip.hidden = true), true);

  function applyLang() {
    document.documentElement.lang = isEn() ? "en" : "zh-CN";
    $$("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
    $$("[data-i18n-ph]").forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
    $("#langBtn").textContent = isEn() ? "中文" : "EN";
    document.title = t("brand");
  }

  const VIEWS = ["home", "queue", "week", "settings", "admin", "sent", "judge", "guide"];
  const TAB_OF = { queue: "queue", sent: "queue", week: "week", settings: "settings", guide: "settings", judge: "queue", home: "", admin: "" };
  const normalize = (view) => (!view ? "home" : VIEWS.includes(view) ? view : "queue");
  function go(view, { keepScroll = false, replace = false } = {}) {
    S.view = normalize(view);
    if (S.view !== "queue" && S.queue?.open) window.R19Queue.closeCard();
    $$(".view").forEach((v) => (v.hidden = v.id !== "view-" + S.view));
    $$("[data-nav]").forEach((a) => a.classList.toggle("on", a.closest(".tabbar,.toptabs") ? a.dataset.nav === TAB_OF[S.view] && TAB_OF[S.view] !== "" : false));
    const hash = "#" + S.view;
    if (location.hash !== hash) {
      if (replace) history.replaceState({ view: S.view }, "", hash);
      else history.pushState({ view: S.view }, "", hash);
    }
    document.body.classList.toggle("at-home", S.view === "home");
    document.body.classList.toggle("at-admin", S.view === "admin");
    const tourBtn = $("#tourBtn");
    if (tourBtn) tourBtn.hidden = !["queue", "week", "settings", "sent", "guide"].includes(S.view);
    renderAll();
    if (!keepScroll) scrollTo(0, 0);
  }
  function renderAll() {
    if (S.view === "admin") S.renderers.admin?.();
    if (!S.data) return;
    S.renderers.chrome?.();
    if (S.view !== "admin") S.renderers[S.view]?.();
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-nav]");
    if (!a) return;
    e.preventDefault();
    go(a.dataset.nav);
  });
  addEventListener("hashchange", () => { const v = location.hash.slice(1); if (v !== S.view) go(v, { replace: true }); });

  $("#langBtn").onclick = () => {
    S.lang = isEn() ? "zh" : "en";
    writePref("r19-lang", S.lang);
    applyLang();
    renderAll();
  };

  document.addEventListener("click", (e) => { const b = e.target.closest("[data-close]"); if (b) b.closest("dialog")?.close(); });

  async function load() {
    const { ok, j } = await api("/api/state");
    if (!ok) { toast(t("errNet")); return; }
    S.data = j;
    renderAll();
  }
  let refreshTimer = null;
  const refresh = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(load, 150); };

  window.R19 = { S, $, $$, esc, t, isEn, labelName, platformName, dishName, pct, starsHtml, ago, duration, isTodayCst, api, errText, toast, applyLang, go, renderAll, load, refresh, writePref, readPref };
})();
