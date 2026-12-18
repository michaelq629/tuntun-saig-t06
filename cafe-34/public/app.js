// Order #34 page logic. Plain ES modules, no framework, no build step.
import { t } from "./i18n.js";
import { parseCommand } from "./commands.js";
import { ASSUMPTIONS, SOP } from "./content.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const store = {
  get(k) { try { return localStorage.getItem(`cafe34.${k}`); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(`cafe34.${k}`, v); } catch { /* private mode */ } },
};
const params = new URLSearchParams(location.search);
const TABS = ["shifts", "clock", "training", "schedule", "pay", "assumptions", "sop"];
const TZ = "Asia/Shanghai";
const ui = {
  lang: params.get("lang") || store.get("lang") || "zh",
  large: (params.get("large") ?? store.get("large")) === "1",
  me: params.get("me") || store.get("me") || "s01",
  tab: TABS.includes(params.get("tab")) ? params.get("tab") : "shifts",
  speak: store.get("speak") === "1",
};
let data = null;
let listening = false;
let rec = null;

const tr = (k, v) => t(ui.lang, k, v);
const L = (o) => o?.[ui.lang] ?? o?.en ?? "";
const sep = () => (ui.lang === "zh" ? "、" : ", ");
const toMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const yuan = (fen) => (fen / 100).toFixed(2);
const meStaff = () => data.staff.find((s) => s.id === ui.me) ?? data.staff[0];
const stationName = (id) => L(data.cafe.stations.find((s) => s.id === id)?.name);
const moduleName = (id) => L(data.cafe.modules.find((m) => m.id === id)?.name);
const at = (sh, which) => Date.parse(`${sh.date}T${sh[which]}:00+08:00`);
const range = (a, b) => tr("range", { a, b });

function fmtDur(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return tr("durM", { m });
  return m ? tr("dur", { h, m }) : tr("durH", { h });
}
const fmtClock = (ms) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ms));
const shanghaiDate = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
function fmtDate(ymd) {
  const d = new Date(`${ymd}T00:00:00Z`);
  return ui.lang === "zh" ? `${d.getUTCMonth() + 1}月${d.getUTCDate()}日` : new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" }).format(d);
}

// ---------- data helpers ----------
const myShifts = (s = meStaff()) => data.schedule.shifts.filter((x) => x.staffId === s.id);
const openEntry = (s = meStaff()) => data.entries.find((e) => e.staffId === s.id && !e.end);

function nextShiftText(s = meStaff()) {
  const now = Date.now();
  const mine = myShifts(s);
  const cur = mine.find((x) => at(x, "start") <= now && now < at(x, "end"));
  if (cur) return tr("nowShift", { start: cur.start, end: cur.end, station: stationName(cur.station) });
  const nx = mine.find((x) => at(x, "start") > now);
  if (nx) return tr("nextShift", { day: tr(nx.day), date: fmtDate(nx.date), start: nx.start, end: nx.end, station: stationName(nx.station) });
  return tr("noNext");
}
const PP = () => data.cafe.payPolicy;
// A number you can tap: opens the shared "how it's calculated" dialog with this text.
const calcBtn = (text, calc) => `<button type="button" class="num-btn" aria-haspopup="dialog" data-calc="${esc(calc)}">${esc(text)}</button>`;
function rateCalc(s, rateFen) {
  const b = data.rateBasis[s.id];
  return tr("calcRate", { base: PP().baseRate, per: PP().perStation, n: b.robots, robots: tr(b.robots === 1 ? "robots1" : "robotsN"), mentor: b.mentor ? tr("mentorPart", { bonus: PP().mentorBonus }) : "", rate: yuan(rateFen) });
}
function rateWhy(s = meStaff()) {
  const b = data.rateBasis[s.id];
  return tr("rateWhy", { rate: s.hourlyRate, base: PP().baseRate, per: PP().perStation, n: b.robots, robots: tr(b.robots === 1 ? "robots1" : "robotsN"), mentor: b.mentor ? tr("mentorPart", { bonus: PP().mentorBonus }) : "" });
}
function workingText(s, r) {
  const b = data.rateBasis[s.id];
  return tr("working", { min: r.totalMinutes, rate: yuan(r.hourlyRateFen), pay: yuan(r.payFen), base: PP().baseRate, per: PP().perStation, n: b.robots, mentor: b.mentor ? `+${PP().mentorBonus}` : "" });
}
function totalText(s = meStaff()) {
  const p = data.schedule.plan.find((x) => x.staffId === s.id);
  return tr("myTotal", { n: p.shifts, h: fmtDur(p.minutes), pay: yuan(p.payFen) });
}
function missingTraining(s = meStaff()) {
  // The station that needs the fewest extra modules, and what is still missing for it.
  const options = data.cafe.stations.map((st) => st.requires.filter((m) => !s.training.includes(m)));
  return options.sort((a, b) => a.length - b.length)[0] ?? [];
}
function myPayText(s = meStaff()) {
  const r = data.pay.rows.find((x) => x.staffId === s.id);
  const p = data.schedule.plan.find((x) => x.staffId === s.id);
  return tr("myPay", { name: L(s.name), h: fmtDur(r.totalMinutes), pay: yuan(r.payFen), planned: fmtDur(p.minutes) });
}
function violationText(v) {
  const who = v.staffId ? L(data.staff.find((s) => s.id === v.staffId)?.name) || v.staffId : "";
  const parts = [tr(`rule_${v.rule}`), who, v.day ? tr(v.day) : "", v.start ? range(v.start, v.end) : "", v.station ? stationName(v.station) : "", v.minutes != null ? fmtDur(v.minutes) : ""];
  return parts.filter(Boolean).join(tr("comma"));
}
function checkText() {
  const v = data.schedule.violations;
  return v.length ? `${tr("checkBad", { n: v.length })} ${v.map(violationText).join(ui.lang === "zh" ? "；" : "; ")}` : tr("checkOk", { n: data.schedule.shifts.length });
}
function trainingText(s = meStaff()) {
  return tr("trainingProgress", { done: data.cafe.modules.filter((m) => s.training.includes(m.id)).length, all: data.cafe.modules.length });
}

// ---------- rendering ----------
function render() {
  const activeId = document.activeElement?.id;
  document.documentElement.lang = ui.lang === "zh" ? "zh-CN" : "en";
  document.documentElement.classList.toggle("large", ui.large);
  syncUrl();
  document.title = tr("pageTitle");
  document.querySelectorAll("[data-t]").forEach((el) => { el.textContent = tr(el.dataset.t); });
  $("cafe-name").textContent = L(data.cafe.name);
  const lb = $("lang-btn");
  lb.textContent = tr("langBtn");
  lb.lang = ui.lang === "zh" ? "en" : "zh-CN";
  $("large-btn").setAttribute("aria-pressed", String(ui.large));
  $("speak-box").checked = ui.speak;
  updateMic();
  $("chips").innerHTML = [0, 1, 2, 3, 4].map((i) => `<button type="button" class="chip" id="chip-${i}">${esc(tr(`chip${i}`))}</button>`).join("");
  const sel = $("me");
  sel.innerHTML = data.staff.map((s) => `<option value="${s.id}">${esc(L(s.name))}</option>`).join("");
  sel.value = ui.me;

  $("tabs").innerHTML = TABS.map((id) =>
    `<button type="button" role="tab" id="tab-${id}" aria-controls="panel-${id}" aria-selected="${id === ui.tab}" tabindex="${id === ui.tab ? 0 : -1}">${esc(tr(`tab_${id}`))}</button>`).join("");
  for (const id of TABS) $(`panel-${id}`).hidden = id !== ui.tab;

  $("panel-shifts").innerHTML = renderShifts();
  $("panel-clock").innerHTML = renderClock();
  $("panel-training").innerHTML = renderTraining();
  $("panel-schedule").innerHTML = renderSchedule();
  $("panel-pay").innerHTML = renderPay();
  $("panel-assumptions").innerHTML = renderAssumptions();
  $("panel-sop").innerHTML = renderSop();
  document.querySelectorAll("table.rtable").forEach(tableRoles);
  if (activeId && document.activeElement?.id !== activeId) $(activeId)?.focus();
}

function syncUrl() {
  try {
    const u = new URL(location.href);
    u.searchParams.set("lang", ui.lang);
    u.searchParams.set("me", ui.me);
    u.searchParams.set("tab", ui.tab);
    u.searchParams.set("large", ui.large ? "1" : "0");
    if (u.href !== location.href) history.replaceState(null, "", u);
  } catch { /* e.g. sandboxed frame */ }
}

function updateMic() {
  $("mic-btn").setAttribute("aria-pressed", String(listening));
  $("mic-label").textContent = listening ? tr("voiceStop") : tr("voiceBtn");
}

// Stacked tables on narrow screens use display:block, which drops table semantics in some browsers. Explicit roles keep them.
function tableRoles(table) {
  table.setAttribute("role", "table");
  table.querySelectorAll("thead, tbody, tfoot").forEach((g) => g.setAttribute("role", "rowgroup"));
  table.querySelectorAll("tr").forEach((r) => r.setAttribute("role", "row"));
  table.querySelectorAll("thead th").forEach((c) => c.setAttribute("role", "columnheader"));
  table.querySelectorAll("tbody th, tfoot th").forEach((c) => c.setAttribute("role", "rowheader"));
  table.querySelectorAll("td").forEach((c) => c.setAttribute("role", "cell"));
}

function renderShifts() {
  const s = meStaff();
  const mine = myShifts(s);
  const dates = data.week.dates;
  let h = `<h2 id="h-shifts" tabindex="-1">${esc(tr("myShiftsH", { name: L(s.name) }))}</h2>`;
  h += `<p class="muted">${esc(tr("weekRange", { from: fmtDate(dates.mon), to: fmtDate(dates.sun) }))}</p>`;
  const plan = data.schedule.plan.find((x) => x.staffId === s.id);
  h += `<div class="card"><p class="big">${esc(nextShiftText(s))}</p><p>${esc(totalText(s))}</p>
    <p class="muted" id="why-shifts">${esc(tr("planWhy", { min: plan.minutes, rate: s.hourlyRate }))} ${esc(rateWhy(s))}</p></div>`;
  if (!mine.length) {
    h += `<p>${esc(tr("noShifts"))}</p>`;
    const miss = missingTraining(s);
    if (miss.length) h += `<p>${esc(tr("needTraining", { list: miss.map(moduleName).join(sep()) }))}</p>`;
  } else {
    h += `<table class="rtable"><caption>${esc(tr("myShiftsCaption"))}</caption><thead><tr>
      <th scope="col">${esc(tr("thDate"))}</th><th scope="col">${esc(tr("thTime"))}</th><th scope="col">${esc(tr("thStation"))}</th><th scope="col" class="num">${esc(tr("thHours"))}</th></tr></thead><tbody>`;
    for (const x of mine) {
      const isToday = x.date === data.today.date;
      h += `<tr class="${isToday ? "today" : ""}"><th scope="row">${esc(`${tr(x.day)} ${fmtDate(x.date)}${isToday ? tr("todayTag") : ""}`)}</th>
        <td data-label="${esc(tr("thTime"))}">${esc(range(x.start, x.end))}</td>
        <td data-label="${esc(tr("thStation"))}">${esc(stationName(x.station))}</td>
        <td data-label="${esc(tr("thHours"))}" class="num">${esc(fmtDur(x.minutes))}</td></tr>`;
    }
    h += `</tbody></table>`;
  }
  const fits = mine.every((sh) => (s.availability[sh.day] ?? []).some(([a, b]) => toMin(a) <= toMin(sh.start) && toMin(sh.end) <= toMin(b)));
  h += `<h3>${esc(tr("myAvailH"))}</h3><ul class="plain">`;
  for (const d of data.cafe.days) {
    const w = s.availability[d] ?? [];
    h += `<li><strong>${esc(tr(d))}</strong>${esc(tr("colon"))}${esc(w.length ? w.map(([a, b]) => range(a, b)).join(sep()) : tr("notAvailable"))}</li>`;
  }
  h += `</ul><p>${esc(tr("weeklyLimit", { h: Math.min(s.maxWeeklyHours, 24) }))}</p><p class="muted">${esc(tr("capWhy", { cap: Math.min(s.maxWeeklyHours, 24), own: s.maxWeeklyHours }))}</p>`;
  if (mine.length && fits) h += `<p class="ok"><span aria-hidden="true">✓ </span>${esc(tr("availFit"))}</p>`;
  return h;
}

function statusText(s = meStaff()) {
  const open = openEntry(s);
  if (!open) return tr("statusOut");
  if (open.kind === "training") return tr("statusTraining", { module: moduleName(open.moduleId) });
  return tr("statusIn", { since: fmtClock(Date.parse(open.start)), dur: fmtDur(Math.max(0, Math.round((Date.now() - Date.parse(open.start)) / 60000))) });
}

function renderClock() {
  const s = meStaff();
  let h = `<h2 id="h-clock" tabindex="-1">${esc(tr("clockH"))}</h2>`;
  h += `<div class="card"><p class="big" id="clock-status">${esc(statusText(s))}</p><p>${esc(nextShiftText(s))}</p>
    <div class="row clock-btns"><button type="button" id="btn-clock-in" class="primary">${esc(tr("clockIn"))}</button>
    <button type="button" id="btn-clock-out">${esc(tr("clockOut"))}</button></div></div>`;
  const today = shanghaiDate(Date.now());
  const todays = data.entries.filter((e) => e.staffId === s.id && (!e.end || shanghaiDate(Date.parse(e.start)) === today || shanghaiDate(Date.parse(e.end)) === today));
  h += `<h3>${esc(tr("todayRecords"))}</h3><p class="muted">${esc(tr("recWhy"))}</p>`;
  if (!todays.length) h += `<p>${esc(tr("noRecords"))}</p>`;
  else {
    h += `<ul class="plain">`;
    for (const e of todays) {
      const what = e.kind === "shift" ? tr("recShift") : tr("recTraining", { module: moduleName(e.moduleId) });
      const span = e.end ? `${range(fmtClock(Date.parse(e.start)), fmtClock(Date.parse(e.end)))}${tr("comma")}${fmtDur(Math.round((Date.parse(e.end) - Date.parse(e.start)) / 60000))}` : `${fmtClock(Date.parse(e.start))}${tr("comma")}${tr("inProgress")}`;
      h += `<li><strong>${esc(what)}</strong>${esc(tr("colon"))}${esc(span)}</li>`;
    }
    h += `</ul>`;
  }
  return h;
}

function renderTraining() {
  const s = meStaff();
  const open = openEntry(s);
  let h = `<h2 id="h-training" tabindex="-1">${esc(tr("trainingH"))}</h2>`;
  const allDone = data.cafe.modules.every((m) => s.training.includes(m.id));
  h += `<p id="training-intro">${esc(tr(allDone ? "allDone" : "trainingIntro"))}</p><p class="big" id="training-progress">${esc(trainingText(s))}</p><div class="modules">`;
  for (const m of data.cafe.modules) {
    const done = s.training.includes(m.id);
    const now = open?.kind === "training" && open.moduleId === m.id;
    const badge = done ? `<span class="badge done">${esc(tr("done"))}</span>` : now ? `<span class="badge now">${esc(tr("inTraining"))}</span>` : `<span class="badge todo">${esc(tr("notDone"))}</span>`;
    const uses = data.cafe.stations.filter((st) => st.requires.includes(m.id)).map((st) => L(st.name)).join(sep());
    h += `<div class="card" id="card-${m.id}"><h3 id="mod-${m.id}">${esc(L(m.name))}</h3><p>${badge} <span class="muted">${esc(tr("aboutMin", { n: m.minutes }))}</span></p>
      <p class="muted">${esc(tr("unlocks", { list: uses }))}</p>`;
    if (!done) {
      const label = now ? tr("finish") : tr("start");
      h += `<button type="button" id="train-${m.id}" data-module="${m.id}" data-action="${now ? "finish" : "start"}" class="${now ? "primary" : ""}" aria-label="${esc(`${label}${tr("colon")}${L(m.name)}`)}">${esc(label)}</button>`;
    }
    h += `</div>`;
  }
  h += `</div>`;
  const runs = data.cafe.stations.filter((st) => st.requires.every((m) => s.training.includes(m))).map((st) => L(st.name));
  h += `<p class="big" id="can-run">${esc(runs.length ? tr("canRun", { list: runs.join(sep()) }) : tr("canRunNone"))}</p>`;
  if (s.training.length < data.cafe.modules.length) h += `<p class="muted">${esc(tr("rebuildHint"))}</p>`;
  return h;
}

function renderSchedule() {
  const dates = data.week.dates;
  const name = (id) => L(data.staff.find((s) => s.id === id).name);
  let h = `<h2 id="h-schedule" tabindex="-1">${esc(tr("schedH"))}</h2>`;
  const ok = !data.schedule.violations.length;
  h += `<div class="card"><p class="big ${ok ? "ok" : "gap"}">${ok ? '<span aria-hidden="true">✓ </span>' : ""}${esc(checkText())}</p>
    <p id="coverage">${esc(coverageText())}</p>
    <p id="calc-line">${esc(tr("violWord"))} ${calcBtn(String(data.schedule.violations.length), tr("calcViol", { shifts: data.schedule.shifts.length, n: data.schedule.violations.length }))} · ${esc(tr("gapsWord"))} ${calcBtn(String(data.schedule.gaps.length), tr("calcGaps", { n: data.schedule.gaps.length, t: fmtDur(data.schedule.gaps.reduce((n, g) => n + toMin(g.end) - toMin(g.start), 0)) }))}<span class="muted">${esc(tr("calcHint"))}</span></p>
    <p class="muted">${esc(tr("peaksLine", { list: data.cafe.peaks.map((p) => `${L(p.name)} ${range(p.start, p.end)}`).join(sep()) }))}</p>
    <p class="muted">${esc(tr("rules", { open: data.cafe.open, close: data.cafe.close }))}</p>
    <button type="button" id="btn-rebuild">${esc(tr("rebuild"))}</button></div>`;
  h += `<table class="rtable"><caption>${esc(tr("schedCaption", { from: fmtDate(dates.mon), to: fmtDate(dates.sun) }))}</caption><thead><tr><th scope="col">${esc(tr("thDay"))}</th>`;
  for (const st of data.cafe.stations) h += `<th scope="col">${esc(L(st.name))}</th>`;
  h += `</tr></thead><tbody>`;
  for (const d of data.cafe.days) {
    const isToday = dates[d] === data.today.date;
    h += `<tr class="${isToday ? "today" : ""}"><th scope="row">${esc(`${tr(d)} ${fmtDate(dates[d])}${isToday ? tr("todayTag") : ""}`)}</th>`;
    for (const st of data.cafe.stations) {
      const items = [
        ...data.schedule.shifts.filter((x) => x.day === d && x.station === st.id).map((x) => ({ start: x.start, html: x.staffId === ui.me ? `<strong>${esc(`${range(x.start, x.end)} ${name(x.staffId)}`)}</strong>` : esc(`${range(x.start, x.end)} ${name(x.staffId)}`) })),
        ...data.schedule.gaps.filter((g) => g.day === d && g.station === st.id).map((g) => ({ start: g.start, html: `<span class="gap">${esc(`${range(g.start, g.end)} ${tr("empty")}`)}</span>` })),
      ].sort((a, b) => a.start.localeCompare(b.start));
      h += `<td data-label="${esc(L(st.name))}">${items.map((i) => `<span class="slot">${i.html}</span>`).join("")}</td>`;
    }
    h += `</tr>`;
  }
  h += `</tbody></table>`;
  h += `<h3>${esc(tr("gapsH"))}</h3>`;
  if (!data.schedule.gaps.length) h += `<p>${esc(tr("noGaps"))}</p>`;
  else {
    h += `<p class="muted">${esc(tr("gapsNote"))}</p><ul class="plain">`;
    for (const g of data.schedule.gaps) h += `<li>${esc(`${tr(g.day)} ${fmtDate(g.date)}${tr("comma")}${range(g.start, g.end)}${tr("comma")}${stationName(g.station)}`)}</li>`;
    h += `</ul>`;
  }
  return h;
}

function renderPay() {
  const s = meStaff();
  let h = `<h2 id="h-pay" tabindex="-1">${esc(tr("payH"))}</h2>`;
  const mine = data.pay.rows.find((x) => x.staffId === s.id);
  h += `<div class="card"><p class="big">${esc(myPayText(s))}</p><p id="why-pay">${esc(tr("payWhy", { min: mine.totalMinutes, rate: yuan(mine.hourlyRateFen), pay: yuan(mine.payFen) }))}</p>
    <p class="muted">${esc(rateWhy(s))}</p><p class="muted">${esc(tr("payRule"))}</p></div>`;
  const cols = ["thName", "thRate", "thPlanned", "thShift", "thTrain", "thTotal", "thPay", "thOpen", "thWorking"];
  h += `<table class="rtable"><caption>${esc(tr("payCaption"))}</caption><thead><tr>${cols.map((c, i) => `<th scope="col"${i ? ' class="num"' : ""}>${esc(tr(c))}</th>`).join("")}</tr></thead><tbody>`;
  for (const r of data.pay.rows) {
    const p = data.staff.find((x) => x.id === r.staffId);
    const plan = data.schedule.plan.find((x) => x.staffId === r.staffId);
    const cells = [calcBtn(tr("perHour", { rate: yuan(r.hourlyRateFen) }), rateCalc(p, r.hourlyRateFen)), esc(fmtDur(plan.minutes)), esc(fmtDur(r.shiftMinutes)), esc(fmtDur(r.trainingMinutes)), esc(fmtDur(r.totalMinutes)),
      calcBtn(`¥${yuan(r.payFen)}`, `${tr("calcPay", { min: r.totalMinutes, rate: yuan(r.hourlyRateFen), pay: yuan(r.payFen) })} ${rateCalc(p, r.hourlyRateFen)}`), esc(String(r.openEntries)), esc(workingText(p, r))];
    h += `<tr class="${r.staffId === ui.me ? "me-row" : ""}"><th scope="row">${esc(L(p.name))}</th>${cells.map((c, i) => `<td class="num" data-label="${esc(tr(cols[i + 1]))}">${c}</td>`).join("")}</tr>`;
  }
  const tot = data.pay.totals;
  const planned = data.schedule.plan.reduce((n, x) => n + x.minutes, 0);
  const shiftT = data.pay.rows.reduce((n, r) => n + r.shiftMinutes, 0);
  const trainT = data.pay.rows.reduce((n, r) => n + r.trainingMinutes, 0);
  const foot = ["", esc(fmtDur(planned)), esc(fmtDur(shiftT)), esc(fmtDur(trainT)), esc(fmtDur(tot.totalMinutes)), calcBtn(`¥${yuan(tot.payFen)}`, tr("calcTotal", { n: data.pay.rows.length, pay: yuan(tot.payFen) })), esc(String(tot.openEntries)), ""];
  h += `</tbody><tfoot><tr><th scope="row">${esc(tr("total"))}</th>${foot.map((c, i) => `<td class="num" data-label="${esc(tr(cols[i + 1]))}">${c}</td>`).join("")}</tr></tfoot></table>`;
  const v = { base: PP().baseRate, per: PP().perStation, bonus: PP().mentorBonus };
  h += `<h3>${esc(tr("colNotesH"))}</h3><ul class="plain">${["col_rate", "col_planned", "col_shift", "col_train", "col_total", "col_pay", "col_open", "col_sum"].map((k) => `<li>${esc(tr(k, v))}</li>`).join("")}</ul>`;
  // ?t= makes every download a fresh copy, even past a cache.
  h += `<p class="muted">${esc(tr("openNote"))}</p><p><a id="csv-link" href="/api/paysheet.csv?t=${Date.now()}" download="paysheet.csv">${esc(tr("csv"))}</a></p>`;
  return h;
}

function coverageText() {
  const need = data.neededMinutesPerDay * data.cafe.days.length;
  const done = data.schedule.shifts.reduce((n, x) => n + x.minutes, 0);
  const gapMin = data.schedule.gaps.reduce((n, g) => n + toMin(g.end) - toMin(g.start), 0);
  return tr("coverage", { pct: ((done / need) * 100).toFixed(1), done: fmtDur(done), need: fmtDur(need), perDay: fmtDur(data.neededMinutesPerDay), gaps: data.schedule.gaps.length, gapTime: fmtDur(gapMin) });
}

function renderAssumptions() {
  const fill = (s) => s.replace(/\{(\w+)\}/g, (_, k) => ({ base: PP().baseRate, per: PP().perStation, bonus: PP().mentorBonus, perDay: fmtDur(data.neededMinutesPerDay), week: fmtDur(data.neededMinutesPerDay * data.cafe.days.length) })[k] ?? `{${k}}`);
  let h = `<h2 id="h-assumptions" tabindex="-1">${esc(tr("assumpH"))}</h2><p>${esc(tr("assumpIntro"))}</p><ul class="plain">`;
  for (const a of ASSUMPTIONS[ui.lang]) h += `<li><span class="badge todo">${esc(a.tag)}</span> <strong>${esc(a.title)}</strong>${esc(tr("colon"))}${esc(fill(a.body))}</li>`;
  return `${h}</ul>`;
}

function renderSop() {
  const s = SOP[ui.lang];
  let h = `<h2 id="h-sop" tabindex="-1">${esc(tr("sopH"))}</h2><p>${esc(s.intro)}</p>`;
  for (const ph of s.phases) {
    h += `<div class="card"><h3>${esc(ph.name)}</h3><dl class="sop">`;
    for (const k of ["when", "steps", "cafe", "us", "staff", "deliver", "check"]) h += `<dt>${esc(s.labels[k])}</dt><dd>${esc(ph[k])}</dd>`;
    h += `</dl></div>`;
  }
  return h;
}

// ---------- announcements ----------
function announce(msg, isError = false) {
  const target = isError ? $("alert") : $("status");
  (isError ? $("status") : $("alert")).textContent = "";
  target.textContent = "";
  // Clear, then set on the next tick, so the same message is read again when it repeats.
  setTimeout(() => { target.textContent = msg; }, 60);
  if (ui.speak && "speechSynthesis" in window) {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(msg);
    u.lang = ui.lang === "zh" ? "zh-CN" : "en-US";
    speechSynthesis.speak(u);
  }
}

// ---------- actions ----------
let busy = false;
async function post(path, body) {
  if (busy) return null;
  busy = true;
  try { return await api(path, body); } finally { busy = false; }
}
let lastJson = "";
async function api(path, body) {
  try {
    const r = await fetch(path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json();
    if (!body && j.staff) lastJson = JSON.stringify(j);
    return j;
  } catch {
    return { ok: false, code: "network" };
  }
}
// Any code without its own message falls back to the general server message, so no raw code ever shows.
const errText = (code) => (code === "network" ? tr("network") : t(ui.lang, `err_${code}`) !== `err_${code}` ? tr(`err_${code}`) : tr("err_server_error"));

async function clock(action) {
  const j = await post("/api/clock", { staffId: ui.me, action });
  if (!j) return null;
  if (j.data) { data = j.data; lastJson = JSON.stringify(j.data); render(); }
  if (!j.ok && j.code === "network") refreshSoon();
  if (!j.ok) return { msg: errText(j.code), error: true };
  const e = j.entry;
  if (action === "in") {
    const t0 = Date.parse(e.start);
    const scheduled = myShifts().some((x) => at(x, "start") - 15 * 60000 <= t0 && t0 < at(x, "end"));
    return { msg: tr("clockedIn", { time: fmtClock(t0) }) + (scheduled ? "" : ` ${tr("offSchedule")}`) };
  }
  return { msg: tr("clockedOut", { time: fmtClock(Date.parse(e.end)), dur: fmtDur(Math.round((Date.parse(e.end) - Date.parse(e.start)) / 60000)) }) };
}

async function training(moduleId, action) {
  const j = await post("/api/training", { staffId: ui.me, moduleId, action });
  if (!j) return null;
  if (j.data) { data = j.data; lastJson = JSON.stringify(j.data); render(); }
  if (!j.ok) return { msg: errText(j.code), error: true };
  if (action === "start") return { msg: tr("started", { module: moduleName(moduleId) }) };
  return { msg: tr("finished", { module: moduleName(moduleId), dur: fmtDur(Math.round((Date.parse(j.entry.end) - Date.parse(j.entry.start)) / 60000)) }) };
}

function selectTab(id, focus) {
  ui.tab = id;
  render();
  if (focus === "tab") $(`tab-${id}`).focus();
  if (focus === "heading") $(`h-${id}`)?.focus();
}
function setLarge(on) { ui.large = on; store.set("large", on ? "1" : "0"); render(); }
function setLang(l) { ui.lang = l; store.set("lang", l); render(); }

async function doAction(action) {
  switch (action) {
    case "myShifts": selectTab("shifts", "heading"); return { msg: `${nextShiftText()} ${totalText()}` };
    case "nextShift": return { msg: nextShiftText() };
    case "clockIn": return clock("in");
    case "clockOut": return clock("out");
    case "training": selectTab("training", "heading"); return { msg: trainingText() };
    case "pay": selectTab("pay", "heading"); return { msg: myPayText() };
    case "fullSchedule": selectTab("schedule", "heading"); return { msg: checkText() };
    case "largeText": setLarge(true); return { msg: tr("largeOn") };
    case "normalText": setLarge(false); return { msg: tr("largeOff") };
    case "english": setLang("en"); return { msg: tr("langSwitched") };
    case "chinese": setLang("zh"); return { msg: tr("langSwitched") };
    case "help": return { msg: tr("help") };
  }
  return { msg: tr("help") };
}

// Confirm step for a clock action the model suggested ("要上班打卡吗？ [确认] [取消]").
let pending = null;
function askConfirm(action, heard = "") {
  pending = action;
  $("confirm-text").textContent = tr(action === "clockIn" ? "confirmIn" : "confirmOut");
  $("confirm").hidden = false;
  announce(heard + tr(action === "clockIn" ? "confirmIn" : "confirmOut"));
  $("confirm-yes").focus();
}
function closeConfirm() { pending = null; $("confirm").hidden = true; }

// While the model reads a command: say so in the result region (busy) and hold the Go button.
let thinkingNow = false;
let busyKey = "thinking";
function thinking(on, key = "thinking") {
  thinkingNow = on;
  const st = $("status");
  st.setAttribute("aria-busy", String(on));
  $("cmd-go").setAttribute("aria-disabled", String(on));
  if (on) { busyKey = key; $("alert").textContent = ""; st.textContent = tr(key); } else if (st.textContent === tr(busyKey)) st.textContent = "";
}

async function run(text, source) {
  const said = String(text ?? "").trim().replace(/[。.!！?？]+$/u, "");
  if (!said) {
    if (source === "voice") return announce(tr("voiceNoSpeech"), true);
    $("cmd").focus();
    return announce(tr("emptyCmd"), true);
  }
  const shown = [...said].length > 40 ? `${[...said].slice(0, 40).join("")}…` : said;
  const heard = source === "voice" ? `${tr("heard", { text: shown })} ` : "";
  // Fixed phrases first (exact, instant). Only when none matches is the sentence read by the language model.
  let action = parseCommand(said);
  let reply = "";
  if (!action) {
    thinking(true);
    const ai = await api("/api/intent", { text: said.slice(0, 300), staffId: ui.me, lang: ui.lang, tab: ui.tab }).finally(() => thinking(false));
    action = ai?.ok && ai.action !== "none" ? ai.action : null;
    reply = ai?.ok && typeof ai.reply === "string" ? ai.reply : "";
    // The model alone never clocks anyone in or out: ask first.
    if (action === "clockIn" || action === "clockOut") return askConfirm(action, heard);
  }
  if (!action) return reply ? announce(heard + reply) : announce(heard + tr("unknownCmd", { text: shown }), true);
  const r = await doAction(action);
  if (!r) return; // the same action is already on its way
  // One message, never two: the model's reply when it has one, else the page's own message. Actions that change
  // something (and the help list) always show the real result.
  const own = ["clockIn", "clockOut", "largeText", "normalText", "english", "chinese", "help"].includes(action);
  announce(heard + (reply && !own && !r.error ? reply : r.msg), !!r.error);
}

// ---------- voice: record in the browser, transcribe on our own server (open-source Whisper) ----------
const CAN_RECORD = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
let audio = null;
function earcon() {
  try {
    const ctx = (audio ??= new AudioContext());
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 880;
    g.gain.value = 0.08;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.15);
  } catch { /* no audio */ }
}
function handleSpeech(alternatives) {
  const pick = alternatives.find((a) => parseCommand(a)) ?? alternatives[0] ?? "";
  return run(pick, "voice");
}
let recorder = null;
let stopTimer = null;
function voiceFailed(key) { announce(tr(key), true); $("cmd").focus(); }
async function toggleVoice() {
  if (recorder?.state === "recording") { recorder.stop(); return; }
  if (!CAN_RECORD) return voiceFailed("voiceUnsupported");
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return voiceFailed("voiceDenied"); }
  const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => window.MediaRecorder.isTypeSupported?.(t)) ?? "";
  try { recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined); } catch { stream.getTracks().forEach((t) => t.stop()); return voiceFailed("voiceUnsupported"); }
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
  recorder.onstop = async () => {
    clearTimeout(stopTimer);
    stream.getTracks().forEach((t) => t.stop());
    listening = false;
    updateMic();
    thinking(false);
    await sendClip(new Blob(chunks, { type: recorder.mimeType || type || "audio/webm" }));
  };
  recorder.start();
  listening = true;
  updateMic();
  thinking(true, "listening");
  earcon(); // a short tone, not a spoken message, so the screen reader is not picked up by the microphone
  stopTimer = setTimeout(() => { if (recorder?.state === "recording") recorder.stop(); }, 10_000); // 10 s at most (the speech server reads a 10-second window)
}
async function sendClip(blob) {
  if (!blob.size) return voiceFailed("voiceNoSpeech");
  if (blob.size > 2 * 1024 * 1024) return voiceFailed("err_too_big");
  thinking(true, "transcribing");
  let j;
  try {
    const r = await fetch("/api/stt", { method: "POST", headers: { "content-type": blob.type || "application/octet-stream" }, body: blob, signal: AbortSignal.timeout(30_000) });
    j = await r.json();
  } catch { j = { ok: false, code: "stt_failed" }; }
  thinking(false);
  if (!j.ok) return voiceFailed(j.code === "too_big" ? "err_too_big" : j.code === "busy" ? "err_busy" : "voiceNetwork");
  if (!String(j.text ?? "").trim()) return voiceFailed("voiceNoSpeech");
  return handleSpeech([j.text]);
}
// Test hook: drives the exact path a real recognition result takes.
window.__cafe34 = { simulateSpeech: (text) => handleSpeech([text]), parseCommand };

// ---------- events ----------
function wire() {
  $("lang-btn").addEventListener("click", (e) => {
    if (e.detail > 1) return; setLang(ui.lang === "zh" ? "en" : "zh"); announce(tr("langSwitched")); });
  $("large-btn").addEventListener("click", (e) => {
    if (e.detail > 1) return; setLarge(!ui.large); announce(tr(ui.large ? "largeOn" : "largeOff")); });
  $("speak-box").addEventListener("change", (e) => { ui.speak = e.target.checked; store.set("speak", ui.speak ? "1" : "0"); });
  $("me").addEventListener("change", (e) => { ui.me = e.target.value; store.set("me", ui.me); render(); announce(tr("nowShowing", { name: L(meStaff().name) })); });
  $("mic-btn").addEventListener("click", (e) => { if (e.detail <= 1) toggleVoice(); });
  $("cmd-go").addEventListener("click", (e) => { if (e.detail > 1) e.preventDefault(); });
  $("confirm-yes").addEventListener("click", async (e) => {
    if (e.detail > 1 || !pending) return;
    const action = pending;
    closeConfirm();
    const r = await doAction(action);
    if (r) announce(r.msg, !!r.error);
  });
  $("confirm-no").addEventListener("click", (e) => { if (e.detail > 1) return; closeConfirm(); announce(tr("cancelled")); $("cmd").focus(); });
  $("chips").addEventListener("click", (e) => { const c = e.target.closest(".chip"); if (c && e.detail <= 1) run(c.textContent, "typed"); });
  // Shared "how it's calculated" dialog. Native <dialog>: Esc closes it; focus goes back to the number.
  const dlg = $("calc-dlg");
  let opener = null;
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-calc]");
    if (!b || dlg.open) return;
    opener = b;
    $("calc-text").textContent = b.dataset.calc;
    dlg.showModal();
    $("calc-close").focus();
  });
  $("calc-close").addEventListener("click", () => dlg.close());
  dlg.addEventListener("close", () => { $("calc-text").textContent = ""; if (opener?.isConnected) opener.focus(); opener = null; });
  // Skip links: move focus to the target, not only the scroll position.
  document.querySelectorAll("a.skip").forEach((a) => a.addEventListener("click", (e) => {
    const target = $(a.getAttribute("href").slice(1));
    if (!target) return;
    e.preventDefault();
    target.focus();
    target.scrollIntoView({ block: "start" });
  }));
  $("cmd-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (thinkingNow) return; // Go is held while the last command is being read
    const input = $("cmd");
    const text = input.value;
    await run(text, "typed");
    if (parseCommand(text)) input.value = "";
  });

  const tabs = $("tabs");
  tabs.addEventListener("click", (e) => {
    const b = e.target.closest("[role=tab]");
    if (b) selectTab(b.id.slice(4), "tab");
  });
  tabs.addEventListener("keydown", (e) => {
    const i = TABS.indexOf(ui.tab);
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    selectTab(TABS[(next + TABS.length) % TABS.length], "tab");
  });

  $("main").addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b || e.detail > 1) return;
    let r = null;
    if (b.id === "btn-clock-in") r = await clock("in");
    else if (b.id === "btn-clock-out") r = await clock("out");
    else if (b.dataset.module) r = await training(b.dataset.module, b.dataset.action);
    else if (b.id === "btn-rebuild") {
      const j = await post("/api/schedule/rebuild", {});
      if (!j) return;
      if (j.data) { data = j.data; lastJson = JSON.stringify(j.data); render(); }
      r = j.ok ? { msg: tr("rebuilt", { n: data.schedule.shifts.length, gaps: data.schedule.gaps.length }) } : { msg: errText(j.code), error: true };
    }
    if (r) announce(r.msg, !!r.error);
  });

  // Keep "worked so far" current without re-rendering the page under a screen reader.
  setInterval(() => { const el = $("clock-status"); if (el && data) el.textContent = statusText(); }, 30_000);
  // Pick up changes made elsewhere (another tab, a lost response): re-render only when the data really changed.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  window.addEventListener("focus", refresh);
  window.addEventListener("online", refresh);
  setInterval(refresh, 10_000);
}

async function refresh() {
  if (busy || !data || $("calc-dlg").open) return;
  const before = lastJson;
  const j = await api("/api/bootstrap");
  if (j.staff && lastJson !== before) { data = j; render(); }
}
function refreshSoon() { setTimeout(refresh, 1500); }

async function start() {
  let j = await api("/api/bootstrap");
  // No connection on first load: say so and keep retrying, so the page never stays empty.
  while (!j.staff) {
    announce(tr("reconnecting"), true);
    await new Promise((ok) => setTimeout(ok, 3000));
    j = await api("/api/bootstrap");
  }
  $("alert").textContent = "";
  data = j;
  if (!data.staff.some((s) => s.id === ui.me)) ui.me = data.staff[0].id;
  wire();
  render();
}
start();
