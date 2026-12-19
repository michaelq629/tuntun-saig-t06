(() => {
  const { S, $, esc, t, isEn, labelName, platformName, starsHtml, ago, api, errText, toast, load, refresh } = window.R19;
  const P = { themes: null, alertT0: [], seenAlerts: new Set(), audio: null };
  S.pages = P;

  async function loadThemes() {
    const { ok, j } = await api("/api/themes");
    if (ok) { P.themes = j; if (S.view === "week") renderWeek(); }
  }

  function kitchenList(th) {
    const lines = th.complaints.map((c, i) => `${i + 1}. ${isEn() ? c.en : c.zh} ×${c.count} → ${isEn() ? c.action_en : c.action_zh}`);
    return `${t("kitchenListTitle")}\n${lines.join("\n")}`;
  }

  function renderWeek() {
    const th = P.themes;
    if (!th) { $("#week").innerHTML = `<p class="muted"><span class="spinner"></span> ${t("running")}</p>`; loadThemes(); return; }
    const quote = (ex) => `<li>${starsHtml(ex.stars)} 「${esc(isEn() && ex.quote_en ? ex.quote_en : ex.quote)}」</li>`;
    $("#week").innerHTML = `
      <div class="page-h"><h1>${t("tabWeekLong")}</h1><p>${esc(t("weekSub", { t: th.total, u: th.unhappy }))}</p></div>
      ${th.complaints.length ? th.complaints.map((c) => `
        <div class="theme ${c.key === "safety" ? "safety" : ""}">
          <div class="theme-h"><b>${esc(isEn() ? c.en : c.zh)}</b><span class="count" data-tip="${esc(t("weekCountTip", { n: c.count }))}">×${c.count}</span></div>
          <ul class="quotes">${c.examples.map(quote).join("")}</ul>
          <div class="fix"><b>${t("suggest")}</b><span>${esc(isEn() ? c.action_en : c.action_zh)}</span></div>
        </div>`).join("") + `<button class="btn wide" id="copyKitchen" style="margin-top:8px">${t("copyKitchen")}</button>` : `<div class="empty">${t("weekEmpty")}</div>`}
      ${th.praise.length ? `<h2 class="section-h">${t("praiseTitle")}</h2><ul class="praise" style="list-style:none;margin:0;padding:0">${th.praise.map((p) => `<li><span>${esc(isEn() ? p.en : p.zh)}</span><b data-tip="${esc(t("praiseTip", { n: p.count }))}">×${p.count}</b></li>`).join("")}</ul>` : ""}
      <div class="foot"><a href="#judge" data-nav="judge">${t("judgeLink")}</a></div>`;
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const copied = document.execCommand("copy");
      ta.remove();
      return copied;
    }
  }
  $("#week").addEventListener("click", async (e) => {
    if (!e.target.closest("#copyKitchen")) return;
    toast((await copyText(kitchenList(P.themes))) ? t("copied") : t("copyFail"));
  });

  const WARMTH = ["formal", "warm", "lively"];
  function renderSettings() {
    const s = S.data.settings;
    const v = s.voice;
    const notifyOn = !!s.notify && "Notification" in window && Notification.permission === "granted";
    $("#settings").innerHTML = `
      <div class="page-h"><h1>${t("tabSettings")}</h1></div>
      <section class="group" id="voiceGroup">
        <h2>${t("setVoice")}</h2><p class="sub">${t("setVoiceSub")}</p>
        <div class="field"><label for="vSignoff">${t("signoff")}</label><input id="vSignoff" maxlength="60" value="${esc(v.signoff)}"><p class="help">${t("signoffHelp")}</p></div>
        <div class="field"><span class="flabel" id="warmthLbl">${t("warmth")}</span><div class="seg" role="radiogroup" aria-labelledby="warmthLbl" id="vWarmth">${WARMTH.map((k) => `<button type="button" role="radio" aria-checked="${s.tone === k}" class="${s.tone === k ? "on" : ""}" data-warmth="${k}">${t("w_" + k)}</button>`).join("")}</div><p class="help">${t("warmthHelp")}</p></div>
        <div class="field"><label for="vMentions">${t("mentions")}</label><input id="vMentions" maxlength="120" value="${esc(v.mentions.join("、"))}" placeholder="${esc(t("mentionsPh"))}"><p class="help">${t("mentionsHelp")}</p></div>
        <div class="field"><label for="vBanned">${t("banned")}</label><input id="vBanned" maxlength="120" value="${esc(v.banned.join("、"))}" placeholder="${esc(t("bannedPh"))}"><p class="help">${t("bannedHelp")}</p></div>
        <div class="row" style="margin-top:16px"><button class="btn primary" id="saveVoice" type="button">${t("saveVoice")}</button></div>
      </section>
      <section class="group" id="alertGroup">
        <h2>${t("setAlert")}</h2>
        <label class="switch"><span>${t("optSound")}</span><input type="checkbox" id="optSound" ${s.sound ? "checked" : ""}></label>
        <label class="switch"><span>${t("optNotify")}</span><input type="checkbox" id="optNotify" ${notifyOn ? "checked" : ""}></label>
        <div class="stack"><button class="btn" id="simBadBtn" type="button">${t("simBad")}</button><button class="btn quiet" id="simAnyBtn" type="button">${t("simAny")}</button></div>
        <p class="locked">${t("noAuto")}</p>
      </section>
      <section class="group">
        <h2>${t("setHelp")}</h2>
        <div class="stack"><a class="btn" href="#guide" data-nav="guide">${t("guideLink")}</a><button class="btn" id="tourAgain" type="button">${t("tourLink")}</button><a class="btn" href="#admin" data-nav="admin">${t("adminLink")}</a></div>
      </section>
      <div class="foot"><a href="#judge" data-nav="judge">${t("judgeLink")}</a></div>`;
  }

  $("#settings").addEventListener("click", async (e) => {
    const w = e.target.closest("[data-warmth]");
    if (w) { S.data.settings.tone = w.dataset.warmth; $("#vWarmth").querySelectorAll("button").forEach((b) => { const on = b.dataset.warmth === w.dataset.warmth; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); }); return; }
    const id = e.target.closest("button")?.id;
    if (id === "saveVoice") return saveVoice();
    if (id === "simBadBtn") return simulate("bad");
    if (id === "simAnyBtn") return simulate("any");
    if (id === "tourAgain") return window.R19Tour.start();
  });
  $("#settings").addEventListener("change", async (e) => {
    if (e.target.id === "optSound") { unlockAudio(); S.data.settings.sound = e.target.checked; api("/api/settings", { sound: e.target.checked }); if (e.target.checked) chime(); }
    if (e.target.id === "optNotify") {
      let on = e.target.checked;
      if (on && !("Notification" in window)) on = false;
      if (on && Notification.permission !== "granted") { try { on = (await Notification.requestPermission()) === "granted"; } catch { on = false; } if (!on) toast(t("notifyDenied")); }
      e.target.checked = on;
      S.data.settings.notify = on;
      api("/api/settings", { notify: on });
    }
  });

  async function saveVoice() {
    const b = $("#saveVoice");
    b.disabled = true;
    const body = { signoff: $("#vSignoff").value, mentions: $("#vMentions").value, banned: $("#vBanned").value, tone: S.data.settings.tone };
    const { ok, j } = await api("/api/settings", body);
    b.disabled = false;
    if (!ok) { toast(errText(j)); return; }
    toast(j.redrafting ? t("voiceRedraft") : t("voiceSaved"), 3500);
    await load();
  }

  function askConfirm(title, text, yesLabel) {
    const dlg = $("#confirmDlg");
    $("#confirmH").textContent = title;
    $("#confirmText").textContent = text;
    const yes = $("#confirmYes");
    yes.textContent = yesLabel;
    return new Promise((resolve) => {
      let settled = false;
      const finish = (ok) => { if (settled) return; settled = true; resolve(ok); };
      yes.onclick = () => { finish(true); dlg.close(); };
      dlg.addEventListener("close", () => finish(false), { once: true });
      dlg.showModal();
    });
  }
  async function resetData() {
    if (!await askConfirm(t("resetBtn"), t("resetAsk"), t("resetYes"))) return;
    await api("/api/reset", {});
    S.queue.skipped = [];
    toast(t("resetOk"));
    P.themes = null;
    await load();
    loadThemes();
  }

  function sentTable(list, id) {
    if (!list.length) return `<div class="empty">${t("sentEmpty")}</div>`;
    const rows = list.map((s) => `<tr>
      <td>${esc(ago(s.approvedAt))}</td>
      <td><span class="lbl ${esc(s.label)}">${esc(labelName(s.label))}</span></td>
      <td><div class="clamp2">${esc(s.reviewText)}</div></td>
      <td><div class="clamp2">${esc(s.text)}</div></td>
    </tr>`).join("");
    return `<div class="tablewrap sticky"><table class="senttable" id="${id}"><colgroup><col class="c-time"><col class="c-lbl"><col><col></colgroup><thead><tr>
      <th>${t("sentColTime")}</th><th>${t("sentColWho")}</th><th>${t("sentColReview")}</th><th>${t("sentColReply")}</th>
    </tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  function renderSent() {
    const list = S.data.sent;
    $("#sent").innerHTML = `<a class="backlink" href="#queue" data-nav="queue">${t("backToQueue")}</a>
      <div class="page-h"><h1>${t("sentTitle")}</h1><p>${t("sentSub")}</p></div>
      ${sentTable(list, "sentTable")}`;
  }

  const ADMIN_KEY = "r19-admin";
  const adminOn = () => { try { return sessionStorage.getItem(ADMIN_KEY) === "1"; } catch { return false; } };
  function renderAdmin() {
    const back = `<a class="backlink" href="#home" data-nav="home">${t("backHome")}</a>`;
    if (!adminOn()) {
      const prev = $("#pinInput");
      if (prev && prev.dataset.lang === S.lang) return;
      const keep = prev?.value ?? "";
      const showErr = !!(prev && $("#pinErr") && !$("#pinErr").hidden);
      $("#admin").innerHTML = `${back}
        <div class="gate">
          <div class="page-h"><h1>${t("pinTitle")}</h1><p class="pin-hint">${t("pinDemo")}</p></div>
          <div class="field"><label for="pinInput">${t("pinLabel")}</label>
            <input id="pinInput" inputmode="numeric" autocomplete="off" maxlength="8">
            <p class="field-err" id="pinErr" hidden></p>
          </div>
          <div class="row" style="margin-top:16px"><button class="btn primary" id="pinGo" type="button">${t("pinGo")}</button></div>
        </div>`;
      const input = $("#pinInput");
      input.value = keep;
      input.dataset.lang = S.lang;
      if (showErr) { const err = $("#pinErr"); err.hidden = false; err.textContent = t("pinBad"); }
      return;
    }
    const list = S.data?.sent ?? [];
    $("#admin").innerHTML = `${back}
      <div class="admin-head">
        <div><h1>${t("roleAdmin")}</h1><p class="admin-sub">${t("adminSentN", { n: list.length })}</p></div>
        <div class="admin-tools">
          <button class="btn primary" id="importBtn" type="button">${t("importBtn")}</button>
          <a class="btn" href="/api/sent.csv?pin=${encodeURIComponent((() => { try { return sessionStorage.getItem("r19-pin") ?? ""; } catch { return ""; } })())}" download>${t("exportCsv")}</a>
        </div>
      </div>
      ${sentTable(list, "adminTable")}
      <div class="admin-foot">
        <button class="btn quiet danger" id="resetBtn" type="button">${t("resetBtn")}</button>
        <button class="btn quiet" id="pinOut" type="button">${t("pinOut")}</button>
      </div>`;
  }
  function submitPin() {
    const input = $("#pinInput");
    if (!input) return;
    if (input.value.trim() === "2026") {
      try { sessionStorage.setItem(ADMIN_KEY, "1"); sessionStorage.setItem("r19-pin", input.value.trim()); } catch { /* private mode */ }
      renderAdmin();
      return;
    }
    const err = $("#pinErr");
    err.hidden = false;
    err.textContent = t("pinBad");
  }
  $("#admin").addEventListener("click", (e) => {
    const id = e.target.closest("button")?.id;
    if (id === "pinGo") return submitPin();
    if (id === "importBtn") return openImport();
    if (id === "resetBtn") return resetData();
    if (id === "pinOut") {
      try { sessionStorage.removeItem(ADMIN_KEY); sessionStorage.removeItem("r19-pin"); } catch { /* private mode */ }
      renderAdmin();
    }
  });
  $("#admin").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.id === "pinInput") submitPin();
  });

  const importDlg = $("#importDlg");
  function openImport() { $("#importInfo").textContent = ""; importDlg.showModal(); setTimeout(() => $("#importText").focus(), 50); }
  $("#importFile").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    $("#importText").value = (await f.text()).slice(0, 400000);
    $("#importInfo").textContent = t("fileLoaded", { f: f.name });
  };
  $("#importGo").onclick = async () => {
    const b = $("#importGo");
    b.disabled = true;
    b.innerHTML = `<span class="spinner"></span> ${t("importing")}`;
    const t0 = performance.now();
    P.alertT0.push(t0);
    const { ok, j } = await api("/api/import", { text: $("#importText").value });
    b.disabled = false;
    b.textContent = t("importGo");
    if (!ok) { $("#importInfo").textContent = errText(j); P.alertT0 = P.alertT0.filter((x) => x !== t0); return; }
    importDlg.close();
    $("#importText").value = "";
    const count = (l) => j.labels.filter((x) => x === l).length;
    toast(t("imported", { n: j.added, g: count("好评"), m: count("中评"), b: count("差评") }), 4000);
    if (!j.alerts) P.alertT0 = P.alertT0.filter((x) => x !== t0);
    P.themes = null;
    await load();
    window.R19.go("queue");
  };

  async function simulate(kind) {
    unlockAudio();
    const t0 = performance.now();
    if (kind === "bad") P.alertT0.push(t0);
    const { ok, j } = await api("/api/incoming", { kind });
    if (!ok) { toast(t("errNet")); return null; }
    if (j.alert) showAlert(j.alert);
    else { P.alertT0 = P.alertT0.filter((x) => x !== t0); toast(t("simNew", { l: labelName(j.label) })); }
    P.themes = null;
    refresh();
    return j;
  }

  function unlockAudio() {
    try {
      P.audio ??= new (window.AudioContext || window.webkitAudioContext)();
      if (P.audio.state === "suspended") P.audio.resume();
    } catch { P.audio = null; }
  }
  document.addEventListener("pointerdown", unlockAudio, { once: true });
  function chime() {
    const ac = P.audio;
    if (!ac) return false;
    const now = ac.currentTime;
    [[880, 0], [660, 0.18], [880, 0.36]].forEach(([freq, dt]) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + dt);
      gain.gain.exponentialRampToValueAtTime(0.25, now + dt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dt + 0.32);
      osc.connect(gain).connect(ac.destination);
      osc.start(now + dt);
      osc.stop(now + dt + 0.34);
    });
    window.__r19Chimes = (window.__r19Chimes ?? 0) + 1;
    return true;
  }

  let titleTimer = null;
  function quietTitle() { clearInterval(titleTimer); document.title = t("brand"); }
  function showAlert(a) {
    if (P.seenAlerts.has(a.id)) return;
    P.seenAlerts.add(a.id);
    const bar = $("#alertBar");
    const t0 = P.alertT0.shift();
    bar.innerHTML = `<b>${t("newBad")} · ${esc(platformName(a.platform))}${a.stars ? " · " + "★".repeat(a.stars) : ""}</b>
      <p>「${esc(a.text)}」</p>
      <div class="row"><button class="btn go" id="alertGo" type="button">${t("toReply")}</button><button class="btn later" id="alertX" type="button">${t("later")}</button></div>`;
    bar.hidden = false;
    bar.dataset.reviewId = a.reviewId;
    quietTitle();
    $("#alertGo").onclick = async () => {
      bar.hidden = true;
      quietTitle();
      window.R19.go("queue");
      if (!S.data.reviews.some((r) => r.id === a.reviewId)) await load();
      window.R19Queue.openCard(a.reviewId);
    };
    $("#alertX").onclick = () => { bar.hidden = true; quietTitle(); };
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const ms = t0 != null ? Math.round(performance.now() - t0) : null;
      if (ms == null) return;
      api("/api/alert-ack", { id: a.id, ms });
      S.lastAlert = { ms, server: a.serverMs, id: a.id };
      document.dispatchEvent(new CustomEvent("r19-alert", { detail: S.lastAlert }));
    }));
    if (S.data?.settings?.sound !== false) chime();
    if (S.data?.settings?.notify && "Notification" in window && Notification.permission === "granted") {
      try { new Notification(t("newBad") + " · " + platformName(a.platform), { body: a.text, tag: a.id, icon: "/icon.svg" }); } catch { P.notifyFailed = true; }
    }
    let on = false;
    clearInterval(titleTimer);
    titleTimer = setInterval(() => { document.title = (on = !on) ? "【" + t("newBad") + "】" : t("brand"); }, 900);
    setTimeout(() => { clearInterval(titleTimer); document.title = t("brand"); }, 12000);
  }

  function connect() {
    const es = new EventSource("/api/events");
    es.onmessage = (m) => {
      let ev;
      try { ev = JSON.parse(m.data); } catch { return; }
      if (ev.type === "alert") { showAlert(ev.alert); P.themes = null; refresh(); }
      else if (["review", "draft", "sent", "reset", "redrafted"].includes(ev.type)) refresh();
    };
  }

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("#tour").hidden) window.R19Tour.end();
    else if (!$("#alertBar").hidden) { $("#alertBar").hidden = true; quietTitle(); }
    else if (S.queue.open) history.back();
  });

  S.renderers.week = renderWeek;
  S.renderers.settings = renderSettings;
  S.renderers.sent = renderSent;
  S.renderers.admin = renderAdmin;
  window.R19Pages = { simulate, showAlert, connect, loadThemes, chime };
})();
