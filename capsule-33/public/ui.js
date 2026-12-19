// Mark印 · the one toast + one dialog + busy-button helper for every page (landing, card).
// Standard patterns (Apple HIG / Shopify Polaris): toast = success or info, gone after ~3 s;
// dialog = confirm before anything that changes or deletes data; busy = spinner + disabled.
window.UI = (() => {
  const $ = (id) => document.getElementById(id);
  const zh = () => (document.documentElement.lang || "zh").startsWith("zh");
  // build the markup once if the page didn't ship it
  function mount() {
    if (!$("toast")) {
      const t = document.createElement("div");
      t.className = "toast"; t.id = "toast";
      document.body.appendChild(t);
    }
    $("toast").setAttribute("aria-live", "polite"); $("toast").setAttribute("aria-atomic", "true");
    if (!$("toast").getAttribute("role")) $("toast").setAttribute("role", "status");
    if (!$("dlgBack")) {
      const b = document.createElement("div");
      b.className = "dlg-back"; b.id = "dlgBack"; b.hidden = true;
      b.innerHTML = '<div class="dlg" id="dlg" role="dialog" aria-modal="true" aria-labelledby="dlgT" aria-describedby="dlgP"><h2 id="dlgT"></h2><p id="dlgP"></p><div class="acts" id="dlgActs"></div></div>';
      document.body.appendChild(b);
    }
  }
  let tt = 0, last = null, done = null, keyFn = null;
  function toast(msg, bad = false) {
    mount();
    const e = $("toast");
    e.textContent = msg; e.classList.toggle("bad", !!bad);
    e.setAttribute("role", bad ? "alert" : "status");
    e.classList.add("on"); clearTimeout(tt);
    tt = setTimeout(() => e.classList.remove("on"), bad ? 5000 : 3000);
  }
  function close(v) {
    $("dlgBack").hidden = true;
    document.removeEventListener("keydown", keyFn, true);
    if (last && last.focus && document.contains(last)) last.focus({ preventScroll: true });
    const d = done; done = null; if (d) d(v);
  }
  // dialog({ title, body, ok, cancel, danger, okId, cancelId }) → Promise<boolean>
  // cancel: omitted = "取消"/"Cancel"; null = no second button. Esc / backdrop always close with false
  function dialog({ title, body = "", ok, cancel, danger = false, okId = "dlgOk", cancelId = "dlgNo" }) {
    mount();
    if (done) close(false);
    if (cancel === undefined) cancel = zh() ? "取消" : "Cancel";
    last = document.activeElement;
    $("dlgT").textContent = title;
    $("dlgP").textContent = body; $("dlgP").hidden = !body;
    const acts = $("dlgActs"); acts.innerHTML = "";
    const mk = (id, text, cls, v) => { const b = document.createElement("button"); b.type = "button"; b.id = id; b.className = "btn " + cls; b.textContent = text; b.onclick = () => close(v); acts.appendChild(b); return b; };
    if (cancel) mk(cancelId, cancel, "ghost", false);
    const okBtn = mk(okId, ok, danger ? "red danger" : "red", true);
    $("dlgBack").hidden = false;
    keyFn = (e) => {
      if (e.key === "Escape") { e.preventDefault(); return close(false); }
      if (e.key !== "Tab") return;
      const f = [...acts.querySelectorAll("button")];
      const i = f.indexOf(document.activeElement);
      e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    };
    document.addEventListener("keydown", keyFn, true);
    $("dlgBack").onclick = (e) => { if (e.target === $("dlgBack")) close(false); };
    // destructive: focus Cancel first (HIG); otherwise the main action
    (danger && cancel ? $(cancelId) : okBtn).focus({ preventScroll: true });
    return new Promise((r) => (done = r));
  }
  // busy button: spinner + disabled; restores its label after
  function busy(btn, on) {
    if (on) {
      if (btn.getAttribute("aria-busy")) return;
      const label = btn.textContent.trim();
      btn.dataset.html = btn.innerHTML; btn.disabled = true; btn.setAttribute("aria-busy", "true");
      const s = document.createElement("span"); s.className = "spin"; s.setAttribute("aria-hidden", "true");
      btn.replaceChildren(s);
      if (label) { const l = document.createElement("span"); l.textContent = label; btn.appendChild(l); }
    }
    else if (btn.getAttribute("aria-busy")) { btn.removeAttribute("aria-busy"); btn.innerHTML = btn.dataset.html; btn.disabled = false; }
  }
  return { toast, dialog, busy };
})();
