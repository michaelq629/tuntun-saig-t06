const STORE = {
  get(area, key) { try { return window[area].getItem(key); } catch { return null; } },
  set(area, key, value) { try { window[area].setItem(key, value); return true; } catch { return false; } },
  remove(area, ...keys) { try { for (const key of keys) window[area].removeItem(key); return true; } catch { return false; } },
};
const I18N = {
  lang: "zh",
  dict: {
    langBtn: ["EN", "中文"], langAria: ["Switch to English", "切换到中文"],
    shopName: ["陶仙居鱼籽炸酱面", "Taoxianju Fish-Roe Noodles"], shopShort: ["陶仙居鱼籽炸酱面", "Taoxianju"],
    tourBtn: ["导览", "Tour"], tourStep: ["教程", "Step"], tourNext: ["下一步", "Next"], tourSkip: ["跳过", "Skip"],
    tourDone: ["完成", "Done"], tourReplay: ["再看一遍", "Replay"],
    close: ["关闭", "Close"], save: ["保存", "Save"], cancel: ["取消", "Cancel"], back: ["← 返回首页", "← Home"],
    pinTitle: ["店员登录", "Staff sign-in"], pinNote: ["后厨屏和店主后台只给店里的人用，请输入店员 PIN。", "The kitchen screen and back office are for shop staff only — enter the staff PIN."],
    pinDemo: ["演示版 PIN：2026", "Demo PIN: 2026"], pinGo: ["进入", "Enter"],
    netErr: ["网络不好，没连上。请再试一次。", "Network problem — please try again."],
    yuanUnit: ["元", "yuan"],
    exampleTag: ["示例价格", "Example prices"],
  },
  add(d) { Object.assign(this.dict, d); },
  pick(v) { return v ? (v[this.lang] || v.zh || "") : ""; },
  init() {
    const q = new URLSearchParams(location.search).get("lang");
    const saved = STORE.get("localStorage", "lang");
    this.lang = q === "en" || q === "zh" ? q : saved === "en" ? "en" : "zh";
    this.apply();
    document.querySelectorAll("[data-act=lang]").forEach((b) => b.addEventListener("click", () => this.toggle()));
  },
  toggle() {
    this.lang = this.lang === "zh" ? "en" : "zh";
    STORE.set("localStorage", "lang", this.lang);
    const u = new URL(location.href); u.searchParams.set("lang", this.lang); window.history.replaceState(null, "", u);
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
const pageData = () => { try { return JSON.parse(document.getElementById("data").textContent); } catch { return {}; } };
const yuan = (fen) => (fen % 100 === 0 ? String(fen / 100) : (fen / 100).toFixed(fen % 10 === 0 ? 1 : 2));
const money = (fen) => `¥${yuan(fen)}`;
const secs = (ms) => (ms < 10000 ? (ms / 1000).toFixed(1) : String(Math.round(ms / 1000)));
const hhmmss = (ms) => { if (!ms) return "—"; const d = new Date(ms); return [d.getHours(), d.getMinutes(), d.getSeconds()].map((x) => String(x).padStart(2, "0")).join(":"); };
const dishPic = (it, cls = "") => {
  const initial = escHtml([...(it.name?.zh || "")][0] || "");
  const img = it.photo ? `<img src="${escHtml(it.photo)}" alt="" loading="lazy" decoding="async">` : "";
  return `<span class="pic ${cls}" aria-hidden="true"><span class="ph">${initial}</span>${img}</span>`;
};
document.addEventListener("error", (e) => { if (e.target instanceof HTMLImageElement && e.target.parentElement?.classList.contains("pic")) e.target.remove(); }, true);
const tipAttr = (text) => `data-tip="${escHtml(text)}" tabindex="0"`;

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
function toast(msg, ms = 2600) {
  document.querySelectorAll(".toast").forEach((x) => x.remove());
  const el = document.createElement("div"); el.className = "toast"; el.setAttribute("role", "status"); el.textContent = msg;
  document.body.append(el);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.remove(), ms);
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
  document.addEventListener("click", (e) => { const el = e.target.closest?.("[data-tip]"); if (el && !el.closest("button")) { if (el === owner) hide(); else { show(el); clearTimeout(auto); auto = setTimeout(hide, 4000); } } else if (!el) hide(); }, true);
  addEventListener("scroll", hide, { passive: true });
})();

const IMG_RETRY_MS = 1500;
document.addEventListener("error", (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || img.dataset.retried || !img.src) return;
  img.dataset.retried = "1";
  setTimeout(() => { const u = new URL(img.src, location.href); u.searchParams.set("r", String(Date.now())); img.src = u.toString(); }, IMG_RETRY_MS);
}, true);

document.addEventListener("click", (e) => {
  const img = e.target.closest?.("img[data-zoom]");
  if (!img) return;
  const z = document.createElement("div"); z.className = "zoom"; z.setAttribute("role", "dialog");
  z.innerHTML = `<img alt="" src="${escHtml(img.dataset.zoom || img.src)}">`;
  z.addEventListener("click", () => z.remove());
  document.body.append(z);
});

const STAFF = {
  get() { try { const k = localStorage.getItem("staffK"); return k && Number(k.split(".")[0]) > Date.now() ? k : ""; } catch { return ""; } },
  set(k) { STORE.set("localStorage", "staffK", k); },
  headers() { return { "x-staff-key": this.get() }; },
  async login(pin) { const r = await api("/api/staff/login", { pin }); this.set(r.k); return r.k; },
  gate(el, onReady) {
    const k = this.get();
    if (k) return onReady(k);
    const D = pageData();
    el.innerHTML = `<div class="gate card"><h2 data-i="pinTitle"></h2><p class="small" data-i="pinNote"></p>
      <input id="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="12" aria-label="PIN" ${D.demoPin ? 'value="2026"' : ""}>
      ${D.demoPin ? '<p class="tiny" data-i="pinDemo"></p>' : ""}<p id="pinErr" class="err hidden"></p>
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

const LIVE_RETRY_MS = 1000, LIVE_RETRY_MAX_MS = 15000;
function live(url, handlers, onState) {
  let es = null, closed = false, timer = 0, wait = LIVE_RETRY_MS;
  const open = () => {
    if (closed) return;
    clearTimeout(timer);
    es?.close();
    es = new EventSource(url);
    es.onopen = () => { wait = LIVE_RETRY_MS; onState?.(true); };
    es.onerror = () => {
      onState?.(false);
      if (closed || es.readyState !== EventSource.CLOSED) return;
      clearTimeout(timer); timer = setTimeout(open, wait); wait = Math.min(wait * 2, LIVE_RETRY_MAX_MS);
    };
    for (const [ev, fn] of Object.entries(handlers)) es.addEventListener(ev, (e) => { try { fn(JSON.parse(e.data)); } catch (x) { console.error(x); } });
  };
  const wake = () => { if (!closed && document.visibilityState === "visible" && es?.readyState === EventSource.CLOSED) { wait = LIVE_RETRY_MS; open(); } };
  document.addEventListener("visibilitychange", wake);
  addEventListener("online", wake);
  open();
  return { close() { closed = true; clearTimeout(timer); es?.close(); document.removeEventListener("visibilitychange", wake); removeEventListener("online", wake); } };
}
