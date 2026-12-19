const safeStorage = (getArea) => ({
  get(key) { try { return getArea().getItem(key); } catch { return null; } },
  set(key, value) { try { getArea().setItem(key, value); return true; } catch { return false; } },
  remove(key) { try { getArea().removeItem(key); return true; } catch { return false; } },
});
const LOCAL = safeStorage(() => localStorage);
const SESSION = safeStorage(() => sessionStorage);
try { history.scrollRestoration = "manual"; } catch {}
addEventListener("pageshow", () => scrollTo(0, 0));
const I18N = {
  lang: "zh",
  dict: {
    langBtn: ["EN", "中文"], langAria: ["Switch to English", "切换到中文"],
    shopName: ["陶仙居鱼籽炸酱面", "Taoxianju Fish-Roe Noodles"], shopShort: ["陶仙居鱼籽炸酱面", "Taoxianju"], appName: ["老顾客复购助手", "Regulars' Return Helper"],
    tourBtn: ["导览", "Tour"], tourStep: ["导览", "Tour"], tourNext: ["下一步", "Next"], tourSkip: ["跳过", "Skip"],
    tourDone: ["完成", "Done"],
    close: ["关闭", "Close"], cancel: ["取消", "Cancel"], undo: ["撤销", "Undo"],
    pinTitle: ["店员登录", "Staff sign-in"], pinNote: ["店主后台只给店里的人用，请输入店员 PIN。", "The owner's dashboard is for shop staff only — enter the staff PIN."],
    pinDemo: ["演示版 PIN：2026", "Demo PIN: 2026"], pinGo: ["进入后台", "Open dashboard"], pinLabel: ["店员 PIN", "Staff PIN"],
    netErr: ["网络不好，没连上。请再试一次。", "Network problem — please try again."],
    simTag: ["模拟数据", "Simulated data"],
    chwechat: ["微信服务通知", "WeChat notice"], chsms: ["短信", "SMS"], chnone: ["不提醒", "No reminders"],
  },
  add(d) { Object.assign(this.dict, d); },
  pick(v) { return v ? (v[this.lang] || v.zh || "") : ""; },
  init() {
    const q = new URLSearchParams(location.search).get("lang");
    const saved = LOCAL.get("lang");
    this.lang = q === "en" || q === "zh" ? q : saved === "en" ? "en" : "zh";
    this.apply();
    document.querySelectorAll("[data-act=lang]").forEach((b) => b.addEventListener("click", () => this.toggle()));
  },
  toggle() {
    this.lang = this.lang === "zh" ? "en" : "zh";
    LOCAL.set("lang", this.lang);
    const u = new URL(location.href); u.searchParams.set("lang", this.lang); history.replaceState(null, "", u);
    this.apply();
    document.dispatchEvent(new Event("langchange"));
  },
  apply(root = document) {
    document.documentElement.lang = this.lang === "zh" ? "zh-CN" : "en";
    root.querySelectorAll("[data-i]").forEach((el) => { el.textContent = t(el.dataset.i); });
    root.querySelectorAll("[data-i-html]").forEach((el) => { el.innerHTML = t(el.dataset.iHtml); });
    root.querySelectorAll("[data-i-ph]").forEach((el) => { el.placeholder = t(el.dataset.iPh); });
    root.querySelectorAll("[data-i-aria]").forEach((el) => { el.setAttribute("aria-label", t(el.dataset.iAria)); });
    root.querySelectorAll("[data-i-tip]").forEach((el) => { el.dataset.tip = t(el.dataset.iTip); });
    root.querySelectorAll("[data-lang]").forEach((el) => { el.hidden = el.dataset.lang !== this.lang; });
    const tt = document.querySelector("[data-i-title]");
    if (tt) document.title = t(tt.dataset.iTitle);
  },
};
function t(k, vars) {
  const v = I18N.dict[k];
  let s = v ? v[I18N.lang === "en" ? 1 : 0] : k;
  if (vars) for (const [a, b] of Object.entries(vars)) s = s.split(`{${a}}`).join(String(b));
  return s;
}
const escHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const parseJsonOr = (text, fallback) => { try { return text ? JSON.parse(text) : fallback; } catch { return fallback; } };
const pageData = () => parseJsonOr(document.getElementById("data")?.textContent, {});
const yuan = (fen) => (fen % 100 === 0 ? String(fen / 100) : (fen / 100).toFixed(fen % 10 === 0 ? 1 : 2));
const money = (fen) => `¥${yuan(fen)}`;
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const CST = 8 * 3600_000;
const dayStr = (ms) => new Date(ms + CST).toISOString().slice(0, 10);
const timeStr = (ms) => new Date(ms + CST).toISOString().slice(0, 16).replace("T", " ");
const tipAttr = (text) => `data-tip="${escHtml(text)}" tabindex="0"`;
const nickOf = (x) => (I18N.lang === "en" ? x.nickEn || x.nick : x.nick);

async function api(path, body, opts = {}) {
  let r;
  try {
    const h = { ...(opts.headers || {}) };
    r = await fetch(path, body === undefined ? { method: "GET", headers: h } : { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(body) });
  } catch { throw Object.assign(new Error(t("netErr")), { status: 0 }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error ? I18N.pick(j.error) : `HTTP ${r.status}`), { status: r.status, data: j });
  return j;
}

let toastTimer = 0;
function toast(msg, ms = 2800, action) {
  document.querySelectorAll(".toast").forEach((x) => x.remove());
  const el = document.createElement("div"); el.className = "toast"; el.setAttribute("role", "status");
  const sp = document.createElement("span"); sp.textContent = msg; el.append(sp);
  if (action) { const b = document.createElement("button"); b.type = "button"; b.textContent = action.label; b.addEventListener("click", () => { el.remove(); action.run(); }); el.append(b); }
  document.body.append(el);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.remove(), ms);
}
function confirmDialog({ title, body, ok, danger }) {
  return new Promise((resolve) => {
    const d = document.createElement("dialog");
    d.className = "confirm";
    d.innerHTML = `<div class="dh"><h2></h2></div><div class="db"><p class="small" style="color:var(--ink)"></p><div class="row" style="margin-top:16px;justify-content:flex-end"><button type="button" class="ghost" data-no></button><button type="button" data-yes></button></div></div>`;
    d.querySelector("h2").textContent = title;
    d.querySelector("p").textContent = body;
    const no = d.querySelector("[data-no]");
    no.textContent = t("cancel");
    const yes = d.querySelector("[data-yes]");
    yes.textContent = ok;
    if (danger) yes.className = "danger-fill";
    const done = (v) => { d.close(); d.remove(); resolve(v); };
    no.addEventListener("click", () => done(false));
    yes.addEventListener("click", () => done(true));
    d.addEventListener("cancel", (e) => { e.preventDefault(); done(false); });
    document.body.append(d);
    d.showModal();
  });
}

(function tips() {
  let box = null, owner = null;
  const hide = () => { box?.remove(); box = null; owner = null; };
  const show = (el) => {
    if (!el.dataset.tip) return;
    hide(); owner = el;
    box = document.createElement("div"); box.className = "tipbox"; box.setAttribute("role", "tooltip"); box.textContent = el.dataset.tip;
    document.body.append(box);
    const r = el.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
    box.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8))}px`;
    box.style.top = `${r.top - h - 8 > 8 ? r.top - h - 8 : r.bottom + 8}px`;
  };
  document.addEventListener("mouseover", (e) => { const el = e.target.closest?.("[data-tip]"); if (el && el !== owner) show(el); else if (!el && owner) hide(); });
  document.addEventListener("focusin", (e) => { const el = e.target.closest?.("[data-tip]"); if (el) show(el); });
  document.addEventListener("focusout", hide);
  let auto = 0;
  document.addEventListener("click", (e) => { const el = e.target.closest?.("[data-tip]"); if (el && !el.closest("button")) { if (el === owner) hide(); else { show(el); clearTimeout(auto); auto = setTimeout(hide, 5000); } } else if (!el) hide(); }, true);
  addEventListener("scroll", hide, { passive: true });
})();

document.addEventListener("click", (e) => {
  const img = e.target.closest?.("img[data-zoom]");
  if (!img) return;
  const z = document.createElement("div"); z.className = "zoom"; z.setAttribute("role", "dialog");
  z.innerHTML = `<img alt="" src="${escHtml(img.dataset.zoom || img.src)}">`;
  z.addEventListener("click", () => z.remove());
  document.body.append(z);
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") document.querySelectorAll(".zoom").forEach((z) => z.remove()); });

const MEMBER = {
  slot() { return pageData().demo ? "loyalKeyDemo" : "loyalKey"; },
  get() { return LOCAL.get(this.slot()) || ""; },
  set(k) { if (k) LOCAL.set(this.slot(), k); else LOCAL.remove(this.slot()); },
  headers() { const k = this.get(); return k ? { "x-member-key": k } : {}; },
};

const STAFF = {
  get() { const k = LOCAL.get("staffK21"); return k && Number(k.split(".")[0]) > Date.now() ? k : ""; },
  set(k) { LOCAL.set("staffK21", k); },
  headers() { return { "x-staff-key": this.get() }; },
  async login(pin) { const r = await api("/api/staff/login", { pin }); this.set(r.k); return r.k; },
  gate(el, onReady) {
    const k = this.get();
    if (k) return onReady(k);
    const D = pageData();
    el.innerHTML = `<div class="gate card"><h2 data-i="pinTitle"></h2><p class="small" data-i="pinNote"></p>
      <label class="f" for="pin" data-i="pinLabel"></label>
      <input id="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="12" ${D.demoPin ? 'value="2026"' : ""}>
      ${D.demoPin ? '<p class="small" data-i="pinDemo"></p>' : ""}<p id="pinErr" class="err hidden"></p>
      <button class="primary big block" id="pinGo" data-i="pinGo"></button></div>`;
    I18N.apply(el);
    const go = async () => {
      try { const k2 = await this.login(document.getElementById("pin").value.trim()); el.innerHTML = ""; onReady(k2); }
      catch (e) { const x = document.getElementById("pinErr"); x.textContent = e.message; x.classList.remove("hidden"); }
    };
    document.getElementById("pinGo").addEventListener("click", go);
    document.getElementById("pin").addEventListener("keydown", (e) => e.key === "Enter" && go());
  },
};
