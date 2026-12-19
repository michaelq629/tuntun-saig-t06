import { DICT, t as tr } from "./i18n.js?v=20261219w";
import { buildReport, dateOf, minutesOf } from "./report.js?v=20261219w";
import { parseCommand } from "./commands.js?v=20261219w";
import { runView } from "./views.js?v=20261219w";

const STT_TIMEOUT_MS = 8000;
const ASSIST_TIMEOUT_MS = 15000;
const MAX_RECORD_MS = 12000;
const RISK_SHARE = 0.9;
const STORE = "cafe34";

const $ = (sel, root = document) => root.querySelector(sel);
const main = $("#main");
const live = $("#live");
const sheet = $("#sheet");

const saved = (() => {
  try { return JSON.parse(localStorage.getItem(STORE) ?? "{}"); } catch { return {}; }
})();
const urlLang = new URLSearchParams(location.search).get("lang");
const app = {
  lang: urlLang === "en" || urlLang === "zh" ? urlLang : saved.lang === "en" ? "en" : "zh",
  role: null,
  lastRole: saved.role ?? null,
  staffId: saved.staffId ?? null,
  pin: (() => { try { return sessionStorage.getItem(`${STORE}-pin`); } catch { return null; } })(),
  weekIdx: null,
  data: null,
  pending: null,
  chat: [],
  payAll: false,
};
const persist = () => {
  try { localStorage.setItem(STORE, JSON.stringify({ lang: app.lang, role: app.lastRole, staffId: app.staffId })); } catch {}
};
const t = (key, vars) => tr(app.lang, key, vars);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const announce = (msg) => { live.textContent = ""; setTimeout(() => { live.textContent = msg; }, 30); };

const dayNames = () => t("days").split(",");
const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const dowOf = (date) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
const fmtDate = (date) => `${dayNames()[dowOf(date)]} ${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const dur = (min) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? t("hm", { h, m }) : t("h", { h });
};
const yuan = (fen) => (fen / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const station = (id) => t(`station_${id}`);
const person = (id) => {
  const s = app.data.staff.find((x) => x.id === id);
  return s ? s.name[app.lang] : id;
};
const toMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const shiftKey = (sh) => `${sh.date}|${sh.station}|${sh.start}`;
const shiftText = (sh) => `${fmtDate(sh.date)} ${sh.start}–${sh.end} ${station(sh.station)}`;
const capOf = (s) => Math.min(s.maxWeeklyHours * 60, app.data.cafe.legalWeeklyMaxMinutes);
const rateFen = (s) => Math.round(s.hourlyRate * 100);
const payFor = (minutes, s) => Math.round((minutes * rateFen(s)) / 60);
const inWeek = (w) => (x) => x.date >= w.dates.mon && x.date <= w.dates.sun;
const isOver = (sh) => sh.date < app.data.now.date || (sh.date === app.data.now.date && sh.end <= app.data.now.time);

async function api(path, body, { timeout = 15000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const headers = { "content-type": "application/json" };
    if (app.pin) headers["x-admin-pin"] = app.pin;
    const r = await fetch(path, { method: "POST", headers, body: JSON.stringify(body ?? {}), signal: ctrl.signal });
    const j = await r.json();
    if (j.data) app.data = j.data;
    return j;
  } catch (e) {
    return { ok: false, code: e.name === "AbortError" ? "timeout" : "offline" };
  } finally {
    clearTimeout(timer);
  }
}
async function loadData() {
  const r = await fetch("/api/bootstrap", { cache: "no-store" });
  app.data = await r.json();
}
const errText = (res) => {
  if (res.code === "timeout") return t("sttTimeout");
  const vars = { part: res.part ? t(`part_${res.part}`) : "", date: res.date ? fmtDate(res.date) : "", rules: (res.rules ?? []).map((r) => t(`rule_${r}`)).join("、") };
  return DICT[app.lang][`err_${res.code}`] ? t(`err_${res.code}`, vars) : t("err_server_error");
};

function applyChrome() {
  document.documentElement.lang = app.lang === "en" ? "en" : "zh-CN";
  document.title = t("pageTitle");
  for (const el of document.querySelectorAll("[data-t]")) el.textContent = t(el.dataset.t);
  for (const el of document.querySelectorAll("[data-t-label]")) el.setAttribute("aria-label", t(el.dataset.tLabel));
  for (const el of document.querySelectorAll("[data-t-ph]")) el.placeholder = t(el.dataset.tPh);
  for (const el of document.querySelectorAll("[data-t-label][title]")) el.title = t(el.dataset.tLabel);
  const lb = $("#lang-btn");
  lb.textContent = t("langBtn");
  lb.lang = app.lang === "en" ? "zh-CN" : "en";
  $("#switch-btn").hidden = !app.role;
  const g = $("#guide-link");
  g.hidden = !app.role;
  g.href = `/guide/${app.role === "admin" ? "店长" : "员工"}${app.lang === "en" ? "?lang=en" : ""}`;
  $("#foot-guide").href = `/guide/员工${app.lang === "en" ? "?lang=en" : ""}`;
  $("#proofs-link").href = `/proofs.html${app.lang === "en" ? "?lang=en" : ""}`;
  const who = $("#who");
  const me = app.role === "staff" ? app.data?.staff.find((x) => x.id === app.staffId) : null;
  who.hidden = !app.role;
  $("#assist-btn").hidden = app.role !== "admin";
  if (app.role !== "admin" && !$("#assist").hidden) { $("#assist").hidden = true; document.body.classList.remove("assist-open"); }
  who.textContent = app.role === "admin" ? t("roleAdmin") : me ? `${t("roleStaff")} · ${me.name[app.lang]}` : "";
  document.body.dataset.screen = app.role ?? "entry";
}

function render() {
  applyChrome();
  scrollTo(0, 0);
  if (app.role === "staff" && app.data.staff.some((s) => s.id === app.staffId)) return renderStaff();
  if (app.role === "admin" && app.pin) return renderAdmin();
  app.role = null;
  return renderEntry(app.step);
}

function enterStaff(id) {
  app.role = "staff";
  app.lastRole = "staff";
  app.staffId = id;
  app.step = null;
  persist();
  render();
  $("#hello")?.focus();
}

function goStep(step) {
  app.step = step;
  render();
  (step === "admin" ? $("#pin") : $("#entry-h"))?.focus();
}

function lastShortcut() {
  const me = app.data.staff.find((s) => s.id === app.staffId);
  if (app.lastRole === "staff" && me) return `<button type="button" id="continue-btn" class="link-btn">${esc(t("continueLast", { who: `${t("roleStaff")} · ${me.name[app.lang]}` }))} →</button>`;
  if (app.lastRole === "admin" && app.pin) return `<button type="button" id="continue-btn" class="link-btn">${esc(t("continueLast", { who: t("roleAdmin") }))} →</button>`;
  return "";
}

function previewStaff() {
  const d = app.data;
  const next = d.shifts.find((x) => x.date > d.now.date);
  const who = next ? d.staff.find((s) => s.id === next.staffId) : null;
  return `<div class="pv pv-staff" aria-hidden="true">
    <div class="pv-meta"><span>${t("pvNext")}</span><span>${who ? esc(who.name[app.lang]) : ""}</span></div>
    <p class="pv-big">${next ? `${esc(fmtDate(next.date))} <span class="mono">${next.start}–${next.end}</span>` : ""}</p>
    <p class="pv-say"><span class="pv-type" data-text="${esc(t("pvSay"))}">${esc(t("pvSay"))}</span></p>
    <p class="pv-meta pv-sent"><span>${t("pvSent")}</span></p>
  </div>`;
}

function previewAdmin() {
  const d = app.data;
  const w = d.weeks[1] ?? d.weeks[0];
  const days = Object.values(w.dates);
  const stations = d.cafe.stations.map((s) => s.id);
  const cell = (st, date) => (w.gaps.some((g) => g.station === st && g.date === date) ? "gap" : d.shifts.some((x) => x.station === st && x.date === date) ? "on" : "off");
  const n = d.requests.filter((r) => r.status === "pending").length;
  return `<div class="pv pv-admin" aria-hidden="true">
    <div class="pv-meta"><span>${t("pvWeekNext")}</span><span>${t("pvGaps", { n: `<span class="mono">${w.gaps.length}</span>` })}${n ? ` · ${t("pvPending", { n: `<span class="mono">${n}</span>` })}` : ""}</span></div>
    <div class="pv-grid" style="--cols:${days.length}">${stations.map((st) => days.map((date) => `<span class="c-${cell(st, date)}"></span>`).join("")).join("")}</div>
  </div>`;
}

function proofs() {
  const d = app.data;
  const w = d.weeks[1] ?? d.weeks[0];
  const shifts = d.shifts.filter((x) => x.date >= w.dates.mon && x.date <= w.dates.sun).length;
  return [
    [String(shifts), t("proof1")],
    [String(d.staff.length), t("proof2")],
    [`${Math.round(d.cafe.legalWeeklyMaxMinutes / 60)}h`, t("proof3")],
  ];
}

function typePreview() {
  const el = $(".pv-type");
  if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const text = el.dataset.text;
  const sent = $(".pv-sent");
  sent.classList.add("wait");
  let i = 0;
  el.textContent = "";
  const timer = setInterval(() => {
    if (!el.isConnected) return clearInterval(timer);
    el.textContent = text.slice(0, ++i);
    if (i >= text.length) { clearInterval(timer); sent.classList.remove("wait"); }
  }, 70);
}

function renderEntry(step) {
  if (step === "staff") {
    main.innerHTML = `
    <section class="entry" aria-labelledby="entry-h">
      <button type="button" class="link-btn back-btn" id="back-btn">← ${t("back")}</button>
      <h1 id="entry-h" tabindex="-1">${t("pickMe")}</h1>
      <ul class="names card" aria-labelledby="entry-h">
        ${app.data.staff.map((s) => `<li><button type="button" class="name-btn" data-staff="${s.id}"><span class="avatar" aria-hidden="true">${esc(s.name.zh.slice(-2, -1) || s.name.zh[0])}</span>${esc(s.name[app.lang])}</button></li>`).join("")}
      </ul>
    </section>`;
    $("#back-btn").addEventListener("click", () => goStep(null));
    for (const b of main.querySelectorAll("[data-staff]")) b.addEventListener("click", () => enterStaff(b.dataset.staff));
    return;
  }
  if (step === "admin") {
    main.innerHTML = `
    <section class="entry entry-narrow" aria-labelledby="entry-h">
      <button type="button" class="link-btn back-btn" id="back-btn">← ${t("back")}</button>
      <h1 id="entry-h" tabindex="-1">${t("entryAdmin")}</h1>
      <form id="pin-form" class="card stack">
        <label for="pin" class="label">${t("pinLabel")}</label>
        <input id="pin" inputmode="numeric" autocomplete="off" maxlength="8" aria-describedby="pin-hint pin-err">
        <p id="pin-hint" class="muted small">${t("pinHint")}</p>
        <p id="pin-err" class="error" role="alert"></p>
        <button type="submit" class="primary big">${t("pinGo")}</button>
      </form>
    </section>`;
    $("#back-btn").addEventListener("click", () => goStep(null));
    $("#pin-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      app.pin = $("#pin").value.trim();
      const r = await api("/api/admin/login", {});
      if (!r.ok) { app.pin = null; $("#pin-err").textContent = errText(r); $("#pin").focus(); return; }
      try { sessionStorage.setItem(`${STORE}-pin`, app.pin); } catch {}
      app.role = "admin";
      app.lastRole = "admin";
      app.step = null;
      persist();
      render();
      $("#admin-h")?.focus();
    });
    return;
  }
  main.innerHTML = `
    <section class="landing" aria-labelledby="entry-h">
      <header class="hero reveal">
        <p class="kicker">${t("brand")}</p>
        <h1 id="entry-h" tabindex="-1"><span class="h1-part">${t("heroA")}</span><span class="h1-part">${t("heroB")}</span></h1>
        <p class="lede">${t("entryPitch")}</p>
        ${lastShortcut()}
      </header>
      <div class="roles">
        <section class="role-card reveal" aria-labelledby="e-staff">
          ${previewStaff()}
          <div class="role-body">
            <h2 id="e-staff">${t("entryStaff")}</h2>
            <p class="muted">${t("entryStaffHint")}</p>
            <button type="button" id="go-staff" class="primary big">${t("entryStaffGo")}</button>
          </div>
        </section>
        <section class="role-card reveal" aria-labelledby="e-admin">
          ${previewAdmin()}
          <div class="role-body">
            <h2 id="e-admin">${t("entryAdmin")}</h2>
            <p class="muted">${t("entryAdminHint")}</p>
            <button type="button" id="go-admin" class="primary big">${t("entryAdminGo")}</button>
          </div>
        </section>
      </div>
      <dl class="proofs reveal">${proofs().map(([n, txt]) => `<div><dt class="mono">${esc(n)}</dt><dd>${esc(txt)}</dd></div>`).join("")}</dl>
      <ol class="steps reveal" aria-label="${esc(t("stepsLabel"))}">${[1, 2, 3].map((i) => `<li><span class="mono">0${i}</span><span>${t(`step${i}`)}</span></li>`).join("")}</ol>
    </section>`;
  typePreview();
  $("#go-staff").addEventListener("click", () => goStep("staff"));
  $("#go-admin").addEventListener("click", () => goStep("admin"));
  $("#continue-btn")?.addEventListener("click", () => {
    if (app.lastRole === "staff") return enterStaff(app.staffId);
    app.role = "admin";
    render();
    $("#admin-h")?.focus();
  });
}

function myView() {
  const d = app.data;
  const me = d.staff.find((s) => s.id === app.staffId);
  const mine = d.shifts.filter((x) => x.staffId === me.id);
  const upcoming = mine.filter((x) => !isOver(x));
  const open = d.entries.find((e) => e.staffId === me.id && !e.end && e.kind === "shift");
  const thisWeek = d.weeks[0];
  const weekEntries = d.entries.filter((e) => e.staffId === me.id && dateOf(e.start) >= thisWeek.dates.mon && dateOf(e.start) <= thisWeek.dates.sun);
  const monthEntries = d.entries.filter((e) => e.staffId === me.id && dateOf(e.start).slice(0, 7) === d.now.date.slice(0, 7));
  const sumMin = (list) => list.reduce((n, e) => n + minutesOf(e), 0);
  const plannedMin = (w) => mine.filter(inWeek(w)).reduce((n, x) => n + x.minutes, 0);
  return { me, mine, upcoming, open, weekMin: sumMin(weekEntries), monthMin: sumMin(monthEntries), plannedMin };
}

function renderStaff() {
  const d = app.data;
  const v = myView();
  const { me } = v;
  const next = v.upcoming[0];
  const onNow = next && next.date === d.now.date && next.start <= d.now.time;
  const reqs = d.requests.filter((r) => r.staffId === me.id);
  const cap = capOf(me);
  const month = Number(d.now.date.slice(5, 7));
  main.innerHTML = `
    <div class="staff-wrap">
      <h1 id="hello" tabindex="-1">${t("hello", { name: esc(me.name[app.lang]) })}</h1>
      <section class="card next" aria-labelledby="next-h">
        <h2 id="next-h" class="label">${onNow ? t("nowOnShift") : t("nextShift")}</h2>
        <p class="next-time">${next ? `${esc(fmtDate(next.date))} <strong>${next.start}–${next.end}</strong>` : t("noNextShift")}</p>
        ${next ? `<p class="muted">${station(next.station)}</p>` : ""}
        <div class="row">
          <button type="button" id="clock-btn" class="secondary">${v.open ? t("clockOut") : t("clockIn")}</button>
          ${v.open ? `<span class="muted small">${t("clockedInAt", { time: new Date(v.open.start).toLocaleTimeString("zh-CN", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hour12: false }) })}</span>` : ""}
        </div>
      </section>
      <section class="card ask" aria-labelledby="ask-h">
        <h2 id="ask-h">${t("askH")}</h2>
        <button type="button" id="mic-btn" class="mic primary" aria-pressed="false">
          <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="28" height="28"><path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-2.1a7 7 0 0 0 6-6.9h-2Z"/></svg>
          <span id="mic-label">${t("micStart")}</span>
        </button>
        <form id="ask-form" class="ask-form">
          <label for="ask-input" class="label">${t("typeLabel")}</label>
          <div class="input-row">
            <input id="ask-input" type="text" lang="zh-CN" autocomplete="off" maxlength="200" placeholder="${esc(t("typePlaceholder"))}">
            <button type="submit" class="secondary">${t("send")}</button>
          </div>
        </form>
        <div class="chips" role="group" aria-labelledby="try-label"><span id="try-label" class="muted small">${t("try")}</span>
          ${["ex1", "ex2", "ex3", "ex4"].map((k) => `<button type="button" class="chip" lang="zh-CN" data-ex="${esc(DICT.zh[k])}">${esc(DICT.zh[k])}</button>`).join("")}
        </div>
        <div id="ask-out" class="ask-out" role="status" aria-live="polite"></div>
        <div id="confirm" class="confirm" hidden>
          <p id="confirm-text"></p>
          <div class="row"><button type="button" id="confirm-yes" class="primary">${t("confirm")}</button><button type="button" id="confirm-no" class="secondary">${t("cancel")}</button></div>
        </div>
      </section>
      <section class="card" aria-labelledby="stats-h">
        <h2 id="stats-h">${t("myStats")}</h2>
        <dl class="stats">
          ${stat(t("stPlanned"), `${dur(v.plannedMin(d.weeks[0]))}`, t("stPlannedTip", { cap: dur(cap) }), t("ofCap", { cap: dur(cap) }))}
          ${stat(t("stWorked"), dur(v.weekMin), t("stWorkedTip"))}
          ${stat(t("stPayWeek"), `¥${yuan(payFor(v.weekMin, me))}`, t("stPayWeekTip", { rate: me.hourlyRate }))}
          ${stat(t("stPayMonth"), `¥${yuan(payFor(v.monthMin, me))}`, t("stPayMonthTip", { month, rate: me.hourlyRate }))}
        </dl>
      </section>
      <section class="card" aria-labelledby="req-h">
        <h2 id="req-h">${t("myRequests")}</h2>
        ${reqs.length ? `<ul class="req-list">${reqs.map(myRequestItem).join("")}</ul>` : `<p class="muted">${t("noRequests")}</p>`}
      </section>
      <section class="card" aria-labelledby="shifts-h">
        <h2 id="shifts-h">${t("myShifts")}</h2>
        ${d.weeks.map((w, i) => {
          const list = v.mine.filter(inWeek(w));
          return `<h3 class="label">${i ? t("nextWeek") : t("thisWeek")} · ${dur(v.plannedMin(w))}</h3>
          <ul class="shift-list">${list.length ? list.map((sh) => `<li class="${isOver(sh) ? "past" : ""}${sh.date === d.now.date ? " today" : ""}"><span>${esc(fmtDate(sh.date))}</span><strong>${sh.start}–${sh.end}</strong><span class="muted">${station(sh.station)}</span></li>`).join("") : `<li class="muted">${t("aWeekNone", { week: i ? t("nextWeek") : t("thisWeek") })}</li>`}</ul>`;
        }).join("")}
      </section>
      <section class="card avail" id="avail" aria-labelledby="avail-h">
        <div class="avail-head"><h2 id="avail-h">${t("availH")}</h2><button type="button" id="avail-edit" class="secondary">${t("availEdit")}</button></div>
        <p class="avail-sum">${esc(availSummary(me))}</p>
        <p class="muted small">${t("availHint")}</p>
      </section>
    </div>`;
  wireStaff(me);
}

let tipSeq = 0;
const info = (tip) => `<span class="has-tip info" tabindex="0" role="img" aria-label="${esc(tip)}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span class="tip" aria-hidden="true">${esc(tip)}</span></span>`;
const stat = (label, value, tip, extra = "") => {
  const id = `tip${++tipSeq}`;
  return `<div class="stat has-tip" tabindex="0" aria-describedby="${id}"><dt>${label}</dt><dd><span class="num">${value}</span> <span class="muted small">${extra}</span><span class="tip" role="tooltip" id="${id}">${esc(tip)}</span></dd></div>`;
};

function myRequestItem(r) {
  const status = { pending: t("sPending"), approved: t("sApproved"), rejected: t("sRejected") }[r.status];
  const outcome = r.status === "approved" && r.kind !== "more" ? (r.replacementId ? t("replacedBy", { name: esc(person(r.replacementId)) }) : t("becameGap")) : "";
  return `<li class="req">
    <div><span class="badge ${r.status}">${status}</span> <strong>${esc(requestTitle(r))}</strong></div>
    <p class="muted small" lang="zh-CN">“${esc(r.note)}”</p>
    ${outcome ? `<p class="small">${outcome}</p>` : ""}
    ${r.status === "pending" ? `<button type="button" class="link-btn" data-withdraw="${r.id}">${t("withdraw")}</button>` : ""}
  </li>`;
}

function requestTitle(r) {
  const sh = app.data.shifts.find((x) => shiftKey(x) === r.shiftKeys[0]) ?? parseKey(r.shiftKeys[0]);
  if (r.kind === "drop") return t("reqDrop", { date: fmtDate(r.date), time: sh ? `${sh.start}${sh.end ? `–${sh.end}` : ""}` : "" });
  if (r.kind === "leave") return t("reqLeave", { date: fmtDate(r.date), n: r.shiftKeys.length });
  if (r.kind === "early") return t("reqEarly", { date: fmtDate(r.date), newEnd: r.newEnd });
  return t("reqMore", { n: r.offers?.length ?? r.count ?? 1 });
}
const parseKey = (key) => {
  if (!key) return null;
  const [date, st, start] = key.split("|");
  return { date, station: st, start };
};

function availSummary(me) {
  const names = dayNames();
  const parts = [];
  DAY_KEYS.forEach((k, i) => {
    const w = (me.availability[k] ?? [])[0];
    const win = w ? `${w[0]}–${w[1]}` : null;
    const last = parts[parts.length - 1];
    if (win && last && last.win === win && last.to === i - 1) last.to = i;
    else if (win) parts.push({ from: i, to: i, win });
  });
  if (!parts.length) return t("availNone");
  return parts.map((p) => `${p.from === p.to ? names[p.from] : `${names[p.from]}–${names[p.to]}`} ${p.win}`).join(" · ");
}

function openAvail(me) {
  openSheet(t("availH"), `<form id="avail-form">${availEditor(me)}<button type="submit" class="primary">${t("saveAvail")}</button></form>`);
  const body = $("#sheet-body");
  for (const fs of body.querySelectorAll(".avail-day")) {
    const on = $(".av-on", fs);
    on.addEventListener("change", () => {
      for (const s of fs.querySelectorAll("select")) s.disabled = !on.checked;
    });
  }
  $("#avail-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const availability = {};
    for (const fs of body.querySelectorAll(".avail-day")) {
      if (!$(".av-on", fs).checked) continue;
      const a = $(".av-from", fs).value;
      const b = $(".av-to", fs).value;
      if (toMin(a) < toMin(b)) availability[fs.dataset.day] = [[a, b]];
    }
    const r = await api("/api/availability", { staffId: me.id, availability });
    const msg = !r.ok ? errText(r) : r.conflicts.length ? t("availConflicts", { n: r.conflicts.length }) : t("availSaved");
    sheet.close();
    renderStaff();
    toast(msg, { tone: r.ok ? "ok" : "error" });
    $("#avail-edit").focus();
  });
}

function availEditor(me) {
  const times = [];
  for (let m = toMin(app.data.cafe.open); m <= toMin(app.data.cafe.close); m += 30) times.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  const opt = (sel) => times.map((x) => `<option${x === sel ? " selected" : ""}>${x}</option>`).join("");
  return `<div class="avail-grid">${DAY_KEYS.map((k, i) => {
    const w = (me.availability[k] ?? [])[0];
    return `<fieldset class="avail-day" data-day="${k}">
      <legend>${dayNames()[i]}</legend>
      <label class="check"><input type="checkbox" class="av-on" ${w ? "checked" : ""}> <span>${t("availOn")}</span></label>
      <label><span class="sr-only">${dayNames()[i]} ${t("availFrom")}</span><select class="av-from" ${w ? "" : "disabled"}>${opt(w?.[0] ?? "07:30")}</select></label>
      <span aria-hidden="true">–</span>
      <label><span class="sr-only">${dayNames()[i]} ${t("availTo")}</span><select class="av-to" ${w ? "" : "disabled"}>${opt(w?.[1] ?? "11:30")}</select></label>
    </fieldset>`;
  }).join("")}</div>`;
}

function wireStaff(me) {
  $("#clock-btn").addEventListener("click", async () => {
    const v = myView();
    const r = await api("/api/clock", { staffId: me.id, action: v.open ? "out" : "in" });
    toast(r.ok ? (v.open ? t("clockOut") : t("clockIn")) : errText(r), { tone: r.ok ? "ok" : "error" });
    if (r.ok) { renderStaff(); $("#clock-btn").focus(); }
  });
  $("#ask-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const text = $("#ask-input").value.trim();
    if (text) assist(text);
  });
  for (const c of main.querySelectorAll("[data-ex]")) c.addEventListener("click", () => { $("#ask-input").value = c.dataset.ex; assist(c.dataset.ex); });
  $("#mic-btn").addEventListener("click", toggleMic);
  $("#confirm-no").addEventListener("click", () => { hideConfirm(); say(t("cancelled")); $("#ask-input").focus(); });
  $("#confirm-yes").addEventListener("click", confirmPending);
  for (const b of main.querySelectorAll("[data-withdraw]")) b.addEventListener("click", async () => {
    const r = await api("/api/requests/cancel", { staffId: me.id, id: b.dataset.withdraw });
    toast(r.ok ? t("withdrawn") : errText(r), { tone: r.ok ? "ok" : "error" });
    renderStaff();
    $("#req-h").focus();
  });
  $("#avail-edit").addEventListener("click", () => openAvail(me));
}

function say(html, { focus = false } = {}) {
  const out = $("#ask-out");
  if (!out) return;
  out.innerHTML = html;
  if (focus) out.focus();
}
function hideConfirm() { $("#confirm").hidden = true; app.pending = null; }

const rec = { mr: null, chunks: [], timer: null, stream: null };
async function toggleMic() {
  if (rec.mr) { rec.mr.stop(); return; }
  hideConfirm();
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { say(esc(t("micUnsupported"))); $("#ask-input").focus(); return; }
  try {
    rec.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    say(esc(t("micDenied")));
    $("#ask-input").focus();
    return;
  }
  rec.chunks = [];
  rec.mr = new MediaRecorder(rec.stream);
  rec.mr.ondataavailable = (e) => e.data.size && rec.chunks.push(e.data);
  rec.mr.onstop = onRecorded;
  rec.mr.start();
  rec.timer = setTimeout(() => rec.mr?.state === "recording" && rec.mr.stop(), MAX_RECORD_MS);
  setMic(true);
  say(esc(t("listening")));
}
function setMic(on) {
  const b = $("#mic-btn");
  if (!b) return;
  b.setAttribute("aria-pressed", String(on));
  b.classList.toggle("recording", on);
  $("#mic-label").textContent = on ? t("micStop") : t("micStart");
}
async function onRecorded() {
  clearTimeout(rec.timer);
  rec.stream?.getTracks().forEach((x) => x.stop());
  const blob = new Blob(rec.chunks, { type: rec.mr?.mimeType || "audio/webm" });
  rec.mr = null;
  setMic(false);
  if (blob.size < 800) { say(esc(t("noSpeech"))); return; }
  say(`<span class="spinner" aria-hidden="true"></span>${esc(t("transcribing"))}`);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), STT_TIMEOUT_MS);
  try {
    const r = await fetch("/api/stt", { method: "POST", body: blob, signal: ctrl.signal });
    const j = await r.json();
    if (!j.ok) { say(esc(errText(j))); $("#ask-input").focus(); return; }
    if (!j.text) { say(esc(t("noSpeech"))); return; }
    $("#ask-input").value = j.text;
    assist(j.text);
  } catch (e) {
    say(esc(e.name === "AbortError" ? t("sttTimeout") : t("sttFailed")));
    $("#ask-input").focus();
  } finally {
    clearTimeout(timer);
  }
}

async function assist(text) {
  hideConfirm();
  const local = parseCommand(text);
  if (local === "english" || local === "chinese") { app.lang = local === "english" ? "en" : "zh"; persist(); render(); return; }
  say(`<p class="heard">${esc(t("heard", { text }))}</p><p><span class="spinner" aria-hidden="true"></span>${esc(t("thinking"))}</p>`);
  const r = await api("/api/assist", { staffId: app.staffId, text }, { timeout: ASSIST_TIMEOUT_MS });
  const heard = `<p class="heard">${esc(t("heard", { text }))}</p>`;
  if (!r.ok) { say(`${heard}<p>${esc(r.code === "timeout" ? t("err_server_error") : errText(r))}</p>`); return; }
  const u = r.understood;
  if (r.proposal) return showConfirm(heard, proposalText(r.proposal), { kind: "request", text, understood: u });
  if (u.intent === "clockIn" || u.intent === "clockOut") return showConfirm(heard, t(u.intent === "clockIn" ? "pClockIn" : "pClockOut"), { kind: "clock", action: u.intent === "clockIn" ? "in" : "out" });
  if (["pay", "next", "week"].includes(u.intent)) return say(`${heard}<p class="answer">${esc(answer(u))}</p>`);
  say(`${heard}<p>${esc(t("notUnderstood"))}</p>`);
}

function proposalText(p) {
  const list = (keys) => keys.map((k) => app.data.shifts.find((x) => shiftKey(x) === k)).filter(Boolean).map(shiftText).join("、");
  if (p.kind === "drop") return t("pDrop", { shifts: list(p.shiftKeys) });
  if (p.kind === "leave") return t("pLeave", { date: fmtDate(p.date), n: p.shiftKeys.length, shifts: list(p.shiftKeys) });
  if (p.kind === "early") {
    const sh = app.data.shifts.find((x) => shiftKey(x) === p.shiftKeys[0]);
    return t("pEarly", { date: fmtDate(p.date), start: sh.start, newEnd: p.newEnd });
  }
  const shifts = p.offers.map((o) => `${shiftText(o)}${o.fromStaffId ? t("fromColleague", { name: person(o.fromStaffId) }) : ""}`).join("、");
  const vars = { n: p.offers.length, want: p.count, shifts, used: dur(p.weekMinutes), cap: dur(p.capMinutes) };
  return p.offers.length < p.count ? t("pMoreFew", vars) : t("pMore", vars);
}

function answer(u) {
  const d = app.data;
  const v = myView();
  if (u.intent === "pay") {
    if (u.period === "month") return t("aPayMonth", { month: Number(d.now.date.slice(5, 7)), hours: dur(v.monthMin), rate: v.me.hourlyRate, pay: yuan(payFor(v.monthMin, v.me)) });
    if (u.period === "nextWeek") return t("aPayNextWeek", { planned: dur(v.plannedMin(d.weeks[1])), plannedPay: yuan(payFor(v.plannedMin(d.weeks[1]), v.me)) });
    return t("aPayWeek", { hours: dur(v.weekMin), rate: v.me.hourlyRate, pay: yuan(payFor(v.weekMin, v.me)), planned: dur(v.plannedMin(d.weeks[0])), plannedPay: yuan(payFor(v.plannedMin(d.weeks[0]), v.me)) });
  }
  if (u.intent === "next") return v.upcoming[0] ? t("aNext", { shift: shiftText(v.upcoming[0]) }) : t("noNextShift");
  const w = d.weeks[u.period === "nextWeek" ? 1 : 0];
  const label = u.period === "nextWeek" ? t("nextWeek") : t("thisWeek");
  const list = v.mine.filter(inWeek(w));
  return list.length ? t("aWeek", { week: label, n: list.length, hours: dur(v.plannedMin(w)), shifts: list.map(shiftText).join("、") }) : t("aWeekNone", { week: label });
}

function showConfirm(heard, text, pending) {
  say(heard);
  app.pending = pending;
  $("#confirm-text").textContent = text;
  $("#confirm").hidden = false;
  $("#confirm-yes").focus();
  announce(text);
}

async function confirmPending() {
  const p = app.pending;
  if (!p) return;
  const btn = $("#confirm-yes");
  btn.disabled = true;
  const r = p.kind === "clock"
    ? await api("/api/clock", { staffId: app.staffId, action: p.action })
    : await api("/api/requests", { staffId: app.staffId, text: p.text, understood: p.understood });
  hideConfirm();
  const msg = r.ok ? (p.kind === "clock" ? t(p.action === "in" ? "clockIn" : "clockOut") : t("submitted")) : errText(r);
  renderStaff();
  say(`<p class="answer">${esc(msg)}</p>`);
  announce(msg);
  $(r.ok && p.kind === "request" ? "#req-h" : "#ask-input")?.focus();
}

function weekLabelOf(w) {
  const i = app.data.weeks.indexOf(w);
  const md = (x) => `${Number(x.slice(5, 7))}/${Number(x.slice(8))}`;
  return `${i ? t("nextWeek") : t("thisWeek")} ${md(w.dates.mon)}–${md(w.dates.sun)}`;
}

function adminWeek() {
  if (app.weekIdx === null) app.weekIdx = dowOf(app.data.now.date) >= 4 ? 1 : 0;
  return app.data.weeks[app.weekIdx];
}

function renderAdmin() {
  const d = app.data;
  const w = adminWeek();
  const shifts = d.shifts.filter(inWeek(w));
  const need = neededMinutes() * 7;
  const have = shifts.reduce((n, x) => n + x.minutes, 0);
  const pending = d.requests.filter((r) => r.status === "pending");
  const handled = d.requests.filter((r) => r.status !== "pending");
  const load = (id) => shifts.filter((x) => x.staffId === id).reduce((n, x) => n + x.minutes, 0);
  const risky = d.staff.filter((s) => load(s.id) >= capOf(s) * RISK_SHARE);
  const pct = Math.round((w.plannedFen / w.budgetFen) * 100);
  const weekLabel = (x) => weekLabelOf(x);
  main.innerHTML = `
    <div class="admin-wrap">
      <div class="admin-bar">
        <h1 id="admin-h" tabindex="-1">${t("adminH")}</h1>
        <div class="seg" role="group" aria-label="${esc(t("thisWeek"))} / ${esc(t("nextWeek"))}">
          ${d.weeks.map((x, i) => `<button type="button" class="seg-btn" data-week="${i}" aria-pressed="${i === app.weekIdx}">${weekLabel(x)}</button>`).join("")}
        </div>
        <div class="bar-actions">
          <a class="secondary btn" href="/api/report.xlsx?purpose=pay&lang=${app.lang}&monday=${w.monday}" download>${t("exportPay")}</a>
          <button type="button" id="autofill" class="primary">${t("autofill")}</button>
        </div>
      </div>
      <dl class="kpis">
        ${kpi(t("kpiCover"), `${Math.round((have / need) * 100)}%`, t("kpiGaps", { n: w.gaps.length }), t("kpiCoverTip", { have: dur(have), need: dur(need), gaps: w.gaps.length }), w.gaps.length ? "warn" : "")}
        ${kpi(t("kpiCost"), `¥${yuan(w.plannedFen)}`, t("kpiBudgetOf", { budget: yuan(w.budgetFen), pct }), t("kpiCostTip", { budget: yuan(w.budgetFen) }), pct > 100 ? "bad" : pct >= 95 ? "warn" : "", Math.min(pct, 100))}
        ${kpi(t("kpiReq"), String(pending.length), pending.length ? pending.slice(0, 2).map((r) => person(r.staffId)).join("、") : t("inboxEmpty"), t("kpiReqTip"), pending.length ? "warn" : "")}
        ${kpi(t("kpiRisk"), String(risky.length), risky.length ? risky.slice(0, 3).map((s) => s.name[app.lang]).join("、") : t("kpiRiskNone"), t("kpiRiskTip"), risky.length ? "warn" : "")}
      </dl>
      <div class="admin-main">
        <section class="card grid-card" aria-labelledby="grid-h">
          <div class="card-head"><div class="head-title"><h2 id="grid-h">${t("gridLabel", { week: weekLabel(w) })}</h2>${info(t("dragHint"))}</div><p class="legend" aria-hidden="true">${d.cafe.stations.map((st) => `<span class="lg st-${st.id}">${station(st.id)}</span>`).join("")}<span class="lg gap">${t("gapRow")}</span></p></div>
          ${scheduleGrid(w, shifts, load)}
        </section>
        <section class="card inbox" aria-labelledby="inbox-h">
          <h2 id="inbox-h">${t("inbox")} <span class="count">${pending.length}</span></h2>
          ${pending.length ? `<ul class="inbox-list">${pending.map(inboxItem).join("")}</ul>` : `<p class="muted">${t("inboxEmpty")}</p>`}
          ${handled.length ? `<details class="history"><summary>${t("history", { n: handled.length })}</summary><ul class="inbox-list">${handled.map(inboxItem).join("")}</ul></details>` : ""}
        </section>
      </div>
      ${payroll(d.weeks[0])}
    </div>`;
  wireAdmin(w);
}

const kpi = (label, value, sub, tip, tone = "", bar = null) => {
  const id = `tip${++tipSeq}`;
  return `<div class="kpi has-tip ${tone}" tabindex="0" aria-describedby="${id}">
  <dt>${esc(label)}</dt><dd class="num">${esc(value)}</dd><dd class="muted small">${esc(sub)}${bar === null ? "" : `<span class="meter" aria-hidden="true"><span style="width:${bar}%"></span></span>`}<span class="tip" role="tooltip" id="${id}">${esc(tip)}</span></dd></div>`;
};

function neededMinutes() {
  const c = app.data.cafe;
  return c.stations.reduce((n, st) => n + (st.hours ?? [[c.open, c.close]]).reduce((m, [a, b]) => m + toMin(b) - toMin(a), 0), 0);
}

function scheduleGrid(w, shifts, load) {
  const d = app.data;
  const dates = DAY_KEYS.map((k) => w.dates[k]);
  const block = (sh) => `<button type="button" class="blk st-${sh.station}${isOver(sh) ? " past" : ""}" draggable="${!isOver(sh)}" data-key="${esc(shiftKey(sh))}" data-staff="${sh.staffId}" aria-label="${esc(`${person(sh.staffId)} ${shiftText(sh)}`)}" title="${esc(`${person(sh.staffId)} ${shiftText(sh)}`)}">${sh.start}–${sh.end}</button>`;
  const gapBlk = (g) => `<button type="button" class="blk gap gap-${g.station}" data-gap="${esc(JSON.stringify({ date: g.date, station: g.station, start: g.start, end: g.end }))}" aria-label="${esc(t("gapTitle", { date: fmtDate(g.date), start: g.start, end: g.end, station: station(g.station) }))}" title="${esc(t("gapTitle", { date: fmtDate(g.date), start: g.start, end: g.end, station: station(g.station) }))}">${g.start}–${g.end}</button>`;
  return `<div class="grid-scroll" tabindex="0" aria-labelledby="grid-h">
    <table class="sched">
      <thead><tr><th scope="col" class="name-col">${t("gridName")}</th>${dates.map((x) => `<th scope="col" class="${x === d.now.date ? "is-today" : ""}">${esc(fmtDate(x))}${x === d.now.date ? ` <span class="muted small">${t("today")}</span>` : ""}</th>`).join("")}<th scope="col" class="hours-col">${t("gridHours")}</th></tr></thead>
      <tbody>
        <tr class="gap-row"><th scope="row" class="name-col">${t("gapRow")} <span class="count bad">${w.gaps.length}</span></th>${dates.map((x) => `<td><div class="gap-cell">${w.gaps.filter((g) => g.date === x).map(gapBlk).join("")}</div></td>`).join("")}<td class="hours-col"></td></tr>
        ${d.staff.map((s) => {
          const used = load(s.id);
          const cap = capOf(s);
          const tone = used >= cap ? "bad" : used >= cap * RISK_SHARE ? "warn" : "";
          return `<tr><th scope="row" class="name-col"><span class="nm">${esc(s.name[app.lang])}</span><span class="muted small">${t("perHour", { rate: s.hourlyRate })}</span></th>${dates.map((x) => `<td class="drop" data-date="${x}" data-staff="${s.id}">${shifts.filter((sh) => sh.staffId === s.id && sh.date === x).map(block).join("")}</td>`).join("")}<td class="hours-col ${tone}"><span class="num-sm">${(used / 60).toFixed(1)}</span><span class="muted small"> / ${cap / 60} h</span></td></tr>`;
        }).join("")}
      </tbody>
    </table></div>`;
}

function inboxItem(r) {
  const s = app.data.staff.find((x) => x.id === r.staffId);
  const ago = agoText(r.createdAt);
  const kind = { drop: t("kDrop"), leave: t("kLeave"), early: t("kEarly"), more: t("kMore") }[r.kind];
  let body = "";
  if (r.status === "pending" && r.kind !== "more" && r.shiftKeys.length === 1) {
    const opts = r.suggest.map((id, i) => `<option value="${id}"${i === 0 ? " selected" : ""}>${esc(person(id))}${i === 0 ? ` (${t("suggested")})` : ""}</option>`).join("");
    body = `<label class="small">${t("replaceWith")} <select data-rep="${r.id}">${opts}<option value=""${r.suggest.length ? "" : " selected"}>${t("noReplace")}</option></select></label>`;
  } else if (r.kind === "more" && r.offers?.length) {
    body = `<ul class="small offers">${r.offers.map((o) => `<li>${esc(shiftText(o))}${o.fromStaffId ? esc(t("fromColleague", { name: person(o.fromStaffId) })) : ""}</li>`).join("")}</ul>`;
  } else if (r.status === "approved" && r.kind !== "more") {
    body = `<p class="small">${r.replacementId ? t("replacedBy", { name: esc(person(r.replacementId)) }) : t("becameGap")}</p>`;
  }
  const status = { pending: "", approved: `<span class="badge approved">${t("approved")}</span>`, rejected: `<span class="badge rejected">${t("rejected")}</span>` }[r.status];
  return `<li class="req">
    <div class="req-top"><strong>${esc(s.name[app.lang])}</strong><span class="badge kind">${kind}</span>${status}<span class="muted small req-ago">${esc(ago)}</span></div>
    <p class="req-what">${esc(requestTitle(r))}</p>
    <p class="muted small" lang="zh-CN">“${esc(r.note)}”</p>
    ${body}
    ${r.status === "pending" ? `<div class="row"><button type="button" class="primary sm" data-approve="${r.id}">${t("approve")}</button><button type="button" class="secondary sm" data-reject="${r.id}">${t("reject")}</button></div>` : ""}
  </li>`;
}

function agoText(iso) {
  const min = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (min < 60) return t("reqAt", { ago: t("agoMin", { n: min }) });
  if (min < 1440) return t("reqAt", { ago: t("agoHour", { n: Math.round(min / 60) }) });
  return t("reqAt", { ago: t("agoDay", { n: Math.round(min / 1440) }) });
}

function payroll(w) {
  const d = app.data;
  const report = buildReport({ staff: d.staff, cafe: d.cafe, shifts: d.shifts, gaps: w.gaps, entries: d.entries, from: w.dates.mon, to: w.dates.sun });
  const flags = (r) => [r.late && t("flagLate", { n: r.late }), r.missedIn && t("flagMissed", { n: r.missedIn }), r.missingOut && t("flagOpen", { n: r.missingOut }), r.scheduledMinutes >= r.capMinutes * RISK_SHARE && t("flagCap")].filter(Boolean);
  const sorted = [...report.rows].sort((a, b) => flags(b).length - flags(a).length || b.late + b.missedIn + b.missingOut - (a.late + a.missedIn + a.missingOut));
  const flagged = sorted.filter((r) => flags(r).length);
  const shown = app.payAll || !flagged.length ? sorted : flagged;
  const hidden = sorted.length - shown.length;
  return `<section class="card pay-card" aria-labelledby="pay-h">
    <div class="card-head"><div class="head-title"><h2 id="pay-h">${t("payrollH", { week: weekLabelOf(w) })}</h2>${info(t("payTip"))}</div>${flagged.length && flagged.length < sorted.length ? `<button type="button" id="pay-toggle" class="secondary" aria-pressed="${app.payAll}">${app.payAll ? t("payFocus") : t("payAll", { n: sorted.length })}</button>` : ""}</div>
    <div class="table-scroll" tabindex="0" aria-labelledby="pay-h">
      <table class="pay">
        <thead><tr><th scope="col">${t("thName")}</th><th scope="col" class="n">${t("thRate")}</th><th scope="col" class="n">${t("thPlanned")}</th><th scope="col" class="n">${t("thWorked")}</th><th scope="col" class="n">${t("thPay")}</th><th scope="col">${t("thFlags")}</th></tr></thead>
        <tbody>${shown.map((r) => `<tr class="${flags(r).length ? "flagged" : ""}">
          <th scope="row" data-l="${t("thName")}">${esc(person(r.staffId))}</th>
          <td class="n" data-l="${t("thRate")}">¥${(r.rateFen / 100).toFixed(2)}</td>
          <td class="n" data-l="${t("thPlanned")}">${dur(r.scheduledMinutes)}</td>
          <td class="n" data-l="${t("thWorked")}">${dur(r.totalMinutes)}</td>
          <td class="n" data-l="${t("thPay")}">¥${yuan(r.payFen)}</td>
          <td data-l="${t("thFlags")}">${flags(r).map((f) => `<span class="badge warn">${esc(f)}</span>`).join(" ")}</td></tr>`).join("")}${hidden ? `<tr class="rest-row"><td colspan="6" class="muted">${t("payRestOk", { n: hidden })}</td></tr>` : ""}</tbody>
        <tfoot><tr><th scope="row">${t("total")}</th><td></td><td class="n">${dur(report.rows.reduce((n, r) => n + r.scheduledMinutes, 0))}</td><td class="n">${dur(report.kpis.totalMinutes)}</td><td class="n">¥${yuan(report.kpis.payFen)}</td><td></td></tr></tfoot>
      </table>
    </div>
  </section>`;
}

function actionText(a) {
  if (a.kind === "reassign") return t("cmdReassign", { date: fmtDate(a.date), time: `${a.start}–${a.end}`, station: station(a.station), from: person(a.fromId), to: person(a.toId) });
  if (a.kind === "decide") return t(a.approve ? "cmdApprove" : "cmdReject", { name: person(a.staffId), kind: t(`k${a.reqKind[0].toUpperCase()}${a.reqKind.slice(1)}`), date: fmtDate(a.date) });
  if (a.kind === "autofill") return t("cmdAutofill", { n: a.gaps });
  if (a.kind === "unavailable") return t("cmdUnavailable", { name: person(a.staffId), date: fmtDate(a.date), n: a.n });
  return t("cmdExport");
}

function adminMsg(msg, ok = true) {
  toast(msg, { tone: ok ? "ok" : "error" });
}

async function autofillFlow(monday) {
  const p = await api("/api/admin/autofill", { monday, dryRun: true });
  if (!p.ok) return toast(errText(p), { tone: "error" });
  if (!p.preview.length) {
    return toast(p.left ? t("autofillNoneLeft", { n: p.left }) : t("autofillNone"), { tone: "info", action: p.left ? { label: t("showGaps", { n: p.left }), onClick: showGaps } : undefined });
  }
  const list = `<ul class="plan-list">${p.preview.map((x) => `<li><span>${esc(fmtDate(x.date))} <span class="mono">${x.start}–${x.end}</span> ${esc(station(x.station))}</span><strong>${esc(person(x.staffId))}</strong></li>`).join("")}</ul>${p.left ? `<p class="muted small">${esc(t("autofillLeft", { n: p.left }))}</p>` : ""}`;
  confirmDialog(t("autofillWill", { n: p.preview.length }), list, t("autofillGo"), async () => {
    const r = await api("/api/admin/autofill", { monday });
    renderAdmin();
    if (!r.ok) return toast(errText(r), { tone: "error" });
    toast(r.added ? t("autofillDone", { n: r.added }) : t("autofillNone"));
    $("#autofill")?.focus();
  });
}

function showGaps() {
  const row = $(".gap-row");
  if (!row) return;
  row.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  row.classList.remove("flash");
  void row.offsetWidth;
  row.classList.add("flash");
}

function wireAdmin(w) {
  $("#pay-toggle")?.addEventListener("click", () => { app.payAll = !app.payAll; renderAdmin(); $("#pay-toggle").focus(); });
  for (const b of main.querySelectorAll("[data-week]")) b.addEventListener("click", () => { app.weekIdx = Number(b.dataset.week); renderAdmin(); $(`[data-week="${app.weekIdx}"]`).focus(); });
  $("#autofill").addEventListener("click", () => autofillFlow(w.monday));
  for (const b of main.querySelectorAll("[data-approve],[data-reject]")) b.addEventListener("click", async () => {
    const id = b.dataset.approve ?? b.dataset.reject;
    const sel = main.querySelector(`[data-rep="${id}"]`);
    const body = { id, approve: Boolean(b.dataset.approve) };
    if (sel) body.replacementId = sel.value || null;
    const req = app.data.requests.find((x) => x.id === id);
    const kind = t(`k${req.kind[0].toUpperCase()}${req.kind.slice(1)}`);
    const rep = body.replacementId ? t("decideRep", { name: person(body.replacementId) }) : "";
    confirmDialog(body.approve ? t("decideApproveH") : t("decideRejectH"), `<p>${esc(t(body.approve ? "cmdApprove" : "cmdReject", { name: person(req.staffId), kind, date: fmtDate(req.date) }).replace(/，可以吗？$|\?$/, ""))}${rep ? `<br><span class="muted">${esc(rep)}</span>` : ""}</p>`, body.approve ? t("approve") : t("reject"), async () => {
      const r = await api("/api/admin/decide", body);
      renderAdmin();
      toast(r.ok ? (body.approve ? t("approved") : t("rejected")) : errText(r), { tone: r.ok ? "ok" : "error" });
      $("#inbox-h")?.focus();
    });
  });
  for (const b of main.querySelectorAll(".blk[data-key]")) {
    b.addEventListener("click", () => openShiftSheet(b.dataset.key));
    b.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/plain", b.dataset.key); e.dataTransfer.effectAllowed = "move"; });
  }
  for (const b of main.querySelectorAll(".blk[data-gap]")) b.addEventListener("click", () => openGapSheet(JSON.parse(b.dataset.gap)));
  for (const td of main.querySelectorAll("td.drop")) {
    td.addEventListener("dragover", (e) => { e.preventDefault(); td.classList.add("over"); });
    td.addEventListener("dragleave", () => td.classList.remove("over"));
    td.addEventListener("drop", async (e) => {
      e.preventDefault();
      td.classList.remove("over");
      const key = e.dataTransfer.getData("text/plain");
      if (!key || !key.startsWith(td.dataset.date)) { adminMsg(t("err_rule_broken", { rules: t("rule_outside-availability") }), false); return; }
      await assign(key, td.dataset.staff);
    });
  }
}

async function assign(key, staffId) {
  const r = await api("/api/admin/assign", { key, staffId });
  if (sheet.open) sheet.close();
  renderAdmin();
  const msg = r.ok ? (staffId ? t("assigned", { name: person(staffId) }) : t("madeGap")) : errText(r);
  adminMsg(msg, r.ok);
}

async function openShiftSheet(key) {
  const sh = app.data.shifts.find((x) => shiftKey(x) === key);
  if (!sh) return;
  openSheet(t("sheetShift"), `<p><strong>${esc(person(sh.staffId))}</strong> · ${esc(shiftText(sh))}</p><div class="head-title"><p class="small">${t("canTake")}</p>${info(t("canTakeTip"))}</div><div id="cands"><p class="muted">${t("loading")}</p></div><button type="button" class="secondary" id="make-gap">${t("makeGap")}</button>`);
  $("#make-gap").addEventListener("click", () => assign(key, null));
  const r = await fetch(`/api/candidates?key=${encodeURIComponent(key)}`).then((x) => x.json()).catch(() => ({ staffIds: [] }));
  const w = app.data.weeks.find((x) => sh.date >= x.dates.mon && sh.date <= x.dates.sun);
  const used = (id) => app.data.shifts.filter(inWeek(w)).filter((x) => x.staffId === id).reduce((n, x) => n + x.minutes, 0);
  $("#cands").innerHTML = r.staffIds.length ? `<ul class="cand-list">${r.staffIds.slice(0, 8).map((id) => `<li><button type="button" class="secondary cand" data-to="${id}">${esc(t("giveTo", { name: person(id) }))}</button><span class="muted small">${(used(id) / 60).toFixed(1)} / ${capOf(app.data.staff.find((s) => s.id === id)) / 60} h</span></li>`).join("")}</ul>` : `<p class="muted">${t("noneCanTake")}</p>`;
  for (const b of sheet.querySelectorAll("[data-to]")) b.addEventListener("click", () => assign(key, b.dataset.to));
}

async function openGapSheet(g) {
  openSheet(t("sheetGap"), `<p>${esc(t("gapTitle", { date: fmtDate(g.date), start: g.start, end: g.end, station: station(g.station) }))}</p><div class="head-title"><p class="small">${t("canTake")}</p>${info(t("canTakeTip"))}</div><div id="cands"><p class="muted">${t("loading")}</p></div>`);
  const q = new URLSearchParams(g).toString();
  const r = await fetch(`/api/candidates?${q}`).then((x) => x.json()).catch(() => ({ staffIds: [] }));
  $("#cands").innerHTML = r.staffIds.length ? `<ul class="cand-list">${r.staffIds.slice(0, 8).map((id) => `<li><button type="button" class="secondary cand" data-to="${id}">${esc(t("fillWith", { name: person(id) }))}</button></li>`).join("")}</ul>` : `<p class="muted">${t("noneCanTake")}</p>`;
  for (const b of sheet.querySelectorAll("[data-to]")) b.addEventListener("click", async () => {
    const res = await api("/api/admin/fill-gap", { gap: g, staffId: b.dataset.to });
    sheet.close();
    renderAdmin();
    const msg = res.ok ? t("assigned", { name: person(b.dataset.to) }) : errText(res);
    adminMsg(msg, res.ok);
  });
}

function openSheet(title, html, actions = []) {
  $("#sheet-title").textContent = title;
  $("#sheet-body").innerHTML = html;
  const bar = $("#sheet-actions");
  bar.hidden = !actions.length;
  bar.innerHTML = actions.map((a, i) => `<button type="button" class="${a.primary ? "primary" : "secondary"}" data-act="${i}">${esc(a.label)}</button>`).join("");
  actions.forEach((a, i) => $(`[data-act="${i}"]`, bar).addEventListener("click", () => (a.onClick ? a.onClick() : sheet.close())));
  sheet.showModal();
  (actions.find((a) => a.primary) && $(`[data-act="${actions.findIndex((a) => a.primary)}"]`, bar))?.focus();
}

function confirmDialog(title, html, confirmLabel, run) {
  openSheet(title, html, [
    { label: t("cmdNo") },
    { label: confirmLabel, primary: true, onClick: async () => { sheet.close(); await run(); } },
  ]);
}

function toast(msg, { tone = "ok", action } = {}) {
  const box = $("#toasts");
  const el = document.createElement("div");
  el.className = `toast ${tone}`;
  el.setAttribute("role", tone === "error" ? "alert" : "status");
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button" class="toast-act">${esc(action.label)}</button>` : ""}`;
  if (action) $(".toast-act", el).addEventListener("click", () => { action.onClick(); el.remove(); });
  box.append(el);
  setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 200); }, action ? 6000 : tone === "error" ? 5000 : 3000);
}

$("#sheet-close").addEventListener("click", () => sheet.close());
main.addEventListener("click", (e) => {
  const a = e.target.closest("a[download]");
  if (!a) return;
  toast(t("downloadStarted"));
});
sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });
$("#lang-btn").addEventListener("click", () => {
  app.lang = app.lang === "en" ? "zh" : "en";
  persist();
  const u = new URL(location.href);
  u.searchParams.delete("lang");
  history.replaceState(null, "", u);
  render();
  $("#lang-btn").focus();
});
$("#switch-btn").addEventListener("click", () => {
  app.role = null;
  app.step = null;
  render();
  $("#entry-h")?.focus();
});

const SUGGEST = ["cex1", "cex3", "vex1", "vex2"];
const HELP_SUGGEST = ["vex1", "cex2", "vex4"];
let msgSeq = 0;

function viewTable(spec) {
  const r = runView(spec, app.data, { lang: app.lang, label: t });
  const cell = (c, row) => { const raw = row[c.id]; const txt = c.type === "fen" ? `¥${yuan(raw)}` : c.type === "min" ? dur(raw) : c.type === "pct" ? `${raw}%` : c.type === "date" ? fmtDate(raw) : raw; return esc(txt); };
  const href = `/api/view.xlsx?lang=${app.lang}&spec=${encodeURIComponent(JSON.stringify(spec))}`;
  const num = (c) => (c.type === "text" || c.type === "date" ? "" : "n");
  return `<p class="v-title">${esc(r.title)}</p><p class="v-sum">${esc(r.summary)}</p>
    ${r.rows.length ? `<div class="v-scroll"><table class="view-table"><thead><tr>${r.columns.map((c) => `<th scope="col" class="${num(c)}${c.id === r.key ? " key" : ""}">${esc(c.label)}</th>`).join("")}</tr></thead>
    <tbody>${r.rows.map((row) => `<tr>${r.columns.map((c) => `<td class="${num(c)}${c.id === r.key ? " key" : ""}">${cell(c, row)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : `<p class="muted">${t("viewEmpty")}</p>`}
    <a class="link-btn v-export" href="${href}" download>${t("viewExport")}</a>`;
}

function msgHtml(m) {
  if (m.role === "user") return `<div class="msg me" data-id="${m.id}"><p>${esc(m.text)}</p></div>`;
  if (m.kind === "typing") return `<div class="msg bot typing" data-id="${m.id}" aria-label="${esc(t("thinking"))}"><span></span><span></span><span></span></div>`;
  if (m.kind === "view") return `<div class="msg bot wide view-msg" data-id="${m.id}">${viewTable(m.spec)}</div>`;
  if (m.kind === "action") {
    const a = m.action;
    const btns = m.state !== "pending" ? `<p class="muted small">${m.state === "cancelled" ? t("cmdCancelled") : t("cmdSent")}</p>`
      : `<div class="confirm-btns">${a.kind === "export" ? `<a class="primary btn act-yes" href="/api/report.xlsx?purpose=pay&lang=${app.lang}&monday=${a.monday}" download data-msg="${m.id}">${t("cmdYes")}</a>` : `<button type="button" class="primary act-yes" data-msg="${m.id}">${t("cmdYes")}</button>`}<button type="button" class="secondary act-no" data-msg="${m.id}">${t("cmdNo")}</button></div>`;
    return `<div class="msg bot action-msg" data-id="${m.id}"><p class="act-text">${esc(actionText(a))}</p>${btns}</div>`;
  }
  const chips = m.suggest ? `<div class="msg-chips">${m.suggest.map((k) => `<button type="button" class="chip" data-say="${esc(t(k))}">${t(k)}</button>`).join("")}</div>` : "";
  return `<div class="msg bot ${m.kind ?? ""}" data-id="${m.id}"><p>${esc(m.text)}</p>${chips}</div>`;
}

function renderChat() {
  const log = $("#assist-log");
  log.innerHTML = app.chat.length ? app.chat.map(msgHtml).join("") : `<div class="assist-empty"><p class="assist-hi">${t("assistHi")}</p></div>`;
  $("#assist-chips").innerHTML = app.chat.length ? "" : SUGGEST.map((k) => `<button type="button" class="chip" data-say="${esc(t(k))}">${t(k)}</button>`).join("");
  log.scrollTop = log.scrollHeight;
}

function pushMsg(m) {
  const msg = { id: ++msgSeq, ...m };
  app.chat.push(msg);
  renderChat();
  return msg;
}

async function ask(text) {
  const q = text.trim();
  if (!q) return;
  $("#assist-q").value = "";
  pushMsg({ role: "user", text: q });
  const typing = pushMsg({ role: "bot", kind: "typing" });
  const r = await api("/api/admin/command", { text: q }, { timeout: 12000 });
  app.chat = app.chat.filter((m) => m !== typing);
  if (!r.ok) pushMsg({ role: "bot", kind: "refused", text: errText(r) });
  else if (r.action) pushMsg({ role: "bot", kind: "action", action: r.action, state: "pending" });
  else if (r.view) pushMsg({ role: "bot", kind: "view", spec: r.view });
  else pushMsg({ role: "bot", kind: "help", text: t("assistHelp"), suggest: HELP_SUGGEST });
  $("#assist-q").focus();
}

async function runAction(m) {
  const a = m.action;
  m.state = "sent";
  renderChat();
  const r = a.kind === "reassign" ? await api("/api/admin/assign", { key: a.key, staffId: a.toId })
    : a.kind === "decide" ? await api("/api/admin/decide", { id: a.id, approve: a.approve })
    : a.kind === "autofill" ? await api("/api/admin/autofill", { monday: a.monday })
    : await api("/api/admin/unavailable", { staffId: a.staffId, date: a.date });
  const msg = !r.ok ? t("cmdRefused", { why: errText(r) })
    : a.kind === "reassign" ? t("assigned", { name: person(a.toId) })
    : a.kind === "decide" ? t(a.approve ? "cmdApproved" : "cmdRejected")
    : a.kind === "autofill" ? (r.added ? t("autofillDone", { n: r.added }) : t("autofillNone"))
    : t("cmdUnavailableDone", { n: r.removed, m: r.refilled });
  pushMsg({ role: "bot", kind: r.ok ? "result" : "result refused", text: msg });
  if (app.role === "admin") renderAdmin();
  toast(msg, { tone: r.ok ? "ok" : "error" });
  $("#assist-q").focus();
}

function openAssist() {
  const p = $("#assist");
  p.hidden = false;
  document.body.classList.add("assist-open");
  $("#assist-btn")?.setAttribute("aria-expanded", "true");
  renderChat();
  $("#assist-q").focus();
}

function closeAssist() {
  $("#assist").hidden = true;
  document.body.classList.remove("assist-open");
  $("#assist-btn")?.setAttribute("aria-expanded", "false");
  $("#assist-btn")?.focus();
}

$("#assist-btn").addEventListener("click", () => ($("#assist").hidden ? openAssist() : closeAssist()));
$("#assist-close").addEventListener("click", closeAssist);
$("#assist-form").addEventListener("submit", (e) => { e.preventDefault(); ask($("#assist-q").value); });
$("#assist").addEventListener("keydown", (e) => { if (e.key === "Escape") closeAssist(); });
addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && app.role === "admin") { e.preventDefault(); $("#assist").hidden ? openAssist() : closeAssist(); }
});
$("#assist").addEventListener("click", (e) => {
  const say = e.target.closest("[data-say]");
  if (say) return ask(say.dataset.say);
  const yes = e.target.closest(".act-yes");
  const no = e.target.closest(".act-no");
  const m = app.chat.find((x) => x.id === Number((yes ?? no)?.dataset.msg));
  if (!m || m.state !== "pending") return;
  if (no) { m.state = "cancelled"; renderChat(); return; }
  if (m.action.kind === "export") { m.state = "sent"; setTimeout(() => { pushMsg({ role: "bot", kind: "result", text: t("downloadStarted") }); toast(t("downloadStarted")); }, 0); return; }
  runAction(m);
});

try { history.scrollRestoration = "manual"; } catch {}
addEventListener("pageshow", () => scrollTo(0, 0));
loadData().then(render).catch(() => { main.innerHTML = `<p class="error" role="alert">${t("err_offline")}</p>`; });
