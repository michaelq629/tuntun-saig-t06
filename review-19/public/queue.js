(() => {
  const { S, $, $$, esc, t, isEn, labelName, platformName, dishName, starsHtml, ago, duration, isTodayCst, api, errText, toast, refresh, load } = window.R19;
  const LABELS = ["好评", "中评", "差评"];
  const RANK = { 差评: 0, 中评: 1, 好评: 2 };
  const SWIPE_PX = 70;
  const LATE_MIN = 60;
  const Q = { cur: null, open: false, mode: "view", busy: null, skipped: [], edits: {}, drafts: {}, anim: null, error: "" };
  S.queue = Q;
  const isDesktop = () => matchMedia("(min-width: 960px)").matches;

  const pending = () => (S.data?.reviews ?? []).filter((r) => r.status !== "sent");
  const shown = (zh, en) => (isEn() && en ? en : zh);
  const reviewText = (r) => shown(r.text, r.cls?.text_en);
  const draftText = (d) => d?.text ?? "";
  const isSafety = (r) => (r.tags ?? []).includes("safety");
  function ordered() {
    const skippedAt = (r) => Q.skipped.indexOf(r.id);
    return pending().sort((a, b) =>
      skippedAt(a) - skippedAt(b)
      || isSafety(b) - isSafety(a)
      || (RANK[a.cls?.label] ?? 1) - (RANK[b.cls?.label] ?? 1)
      || a.arrivedAt.localeCompare(b.arrivedAt));
  }
  const find = (id) => S.data?.reviews.find((r) => r.id === id);
  const waitedMin = (r) => (Date.now() - new Date(r.arrivedAt).getTime()) / 60000;
  const tagName = (key) => { const x = S.data.issueTags.find((g) => g.key === key); return x ? (isEn() ? x.en : x.zh) : key; };
  const tagsHtml = (r) => (r.cls?.label === "好评" ? "" : (r.tags ?? []).map((k) => `<span class="tag ${k === "safety" ? "safety" : ""}">${esc(tagName(k))}</span>`).join(""));

  function renderChrome() {
    const n = pending().length;
    $$("[data-badge]").forEach((b) => { b.hidden = !n; b.textContent = n > 99 ? "99+" : String(n); });
  }

  function renderStats() {
    const p = pending();
    const bad = p.filter((r) => r.cls?.label === "差评").length;
    const today = S.data.sent.filter((s) => isTodayCst(s.approvedAt)).length;
    $("#stats").innerHTML = `
      <div class="stat" data-tip="${esc(t("tipPending", { n: p.length }))}"><b>${p.length}</b><span>${t("statPending")}</span></div>
      <div class="stat bad" data-tip="${esc(t("tipBad", { n: bad }))}"><b>${bad}</b><span>${t("statBad")}</span></div>
      <button class="stat link-stat" data-nav="sent" data-tip="${esc(t("tipToday", { n: today }))}"><b>${today}</b><span>${t("statToday")}</span></button>`;
    const bads = p.filter((r) => r.cls?.label === "差评");
    const oldest = bads.reduce((m, r) => Math.max(m, waitedMin(r)), 0);
    $("#urgent").innerHTML = bads.length ? `<div class="urgent">
      <p>${esc(t("urgentLine", { n: bads.length, w: duration(oldest * 60000) }))}</p>
      <span class="cue" data-tip="${esc(t("fastTip"))}">${t("fastCue")} ⓘ</span>
      <button class="btn primary wide" id="startBtn">${t("startBtn")}</button></div>` : "";
    const goods = p.filter((r) => r.cls?.label === "好评" && r.draft);
    $("#batchCta").innerHTML = goods.length >= 2 ? `<button class="batch-cta" id="batchBtn">
      <span class="ic" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12l5 5L20 6"/></svg></span>
      <span><b>${t("batchCta", { n: goods.length })}</b><span>${t("batchCtaSub")}</span></span><span class="chev" aria-hidden="true">›</span></button>` : "";
  }

  function renderList(list) {
    $("#queue").innerHTML = list.length ? list.map((r) => {
      const late = r.cls?.label !== "好评" && waitedMin(r) >= LATE_MIN;
      return `<li><button class="qitem ${esc(r.cls?.label)} ${r.id === Q.cur && isDesktop() ? "sel" : ""}" data-open="${esc(r.id)}">
        <div class="qline"><span class="lbl ${esc(r.cls?.label)}">${esc(labelName(r.cls?.label))}</span>${starsHtml(r.stars)}<span>${esc(platformName(r.platform))}</span><span class="ago ${late ? "late" : ""}">${esc(ago(r.arrivedAt))}</span></div>
        <div class="qtext">${esc(reviewText(r))}</div>
        ${tagsHtml(r) ? `<div class="qtags">${tagsHtml(r)}</div>` : ""}
      </button></li>`;
    }).join("") : `<li class="empty">${t("queueEmpty")}</li>`;
  }

  function renderQueue() {
    const list = ordered();
    if (!find(Q.cur) || find(Q.cur).status === "sent") Q.cur = list[0]?.id ?? null;
    renderStats();
    renderList(list);
    renderCardPane();
  }

  function setOpen(open) {
    Q.open = open;
    document.body.classList.toggle("card-open", open && !isDesktop());
    $("#cardPane").classList.toggle("open", open);
  }

  function openCard(id, anim = null) {
    Q.cur = id;
    Q.mode = "view";
    Q.error = "";
    Q.anim = anim;
    if (!isDesktop() && !Q.open) { setOpen(true); history.pushState({ card: true }, "", location.hash); }
    renderQueue();
    $("#cardScroll").scrollTop = 0;
  }
  function closeCard() {
    setOpen(false);
    renderQueue();
  }
  addEventListener("popstate", () => { if (Q.open && !isDesktop()) closeCard(); });

  function ownerLabelNote(c) {
    return c.ownerLabel ? `<p class="why">${esc(t("ownerLabeled", { a: labelName(c.aiLabel), b: labelName(c.label) }))}</p>` : "";
  }

  function checksHtml(d) {
    const b = d?.checks?.blockers ?? [];
    const has = (code) => b.some((x) => x.code === code);
    const items = [
      [has("pii"), isEn() ? "Contains customer info" : "含顾客信息"],
      [has("promise"), isEn() ? "Promises compensation" : "有补偿/认责"],
      [has("induce"), isEn() ? "Asks for a good rating" : "有求好评"],
      [(d?.checks?.stock ?? []).length > 0, isEn() ? "Has stock phrases" : "有套话", true],
    ].filter(([bad]) => bad);
    if (!items.length) return "";
    return `<div class="checks">${items.map(([bad, text, soft]) => `<span class="${soft ? "warn" : "no"}">✕ ${esc(text)}</span>`).join("")}</div>`;
  }

  function draftView(r) {
    const d = r.draft;
    if (!d) return `<p class="draft-note"><span class="spinner"></span> ${t("drafting")}</p>`;
    const notes = [...(d.notes ?? []).map((n) => (isEn() ? n.en : n.zh)), ...(d.bannedHits?.length ? [(isEn() ? "Uses a word you banned: " : "用了你设的禁用词：") + d.bannedHits.join("、")] : [])];
    return `<p class="draft-text" id="draftText">${esc(draftText(d))}</p>
      ${notes.map((n) => `<p class="draft-note">ⓘ ${esc(n)}</p>`).join("")}`;
  }

  function editView(r) {
    const active = new Set(Q.edits[r.id] ?? []);
    const text = Q.drafts[r.id] ?? r.draft?.text ?? "";
    return `<p class="cap" style="margin-top:8px">${t("chipsH")}</p>
      <div class="chips">${Object.entries(S.data.quickEdits).map(([k, v]) => `<button class="chip ${active.has(k) ? "on" : ""}" data-edit="${k}" aria-pressed="${active.has(k)}" ${Q.busy ? "disabled" : ""}>${Q.busy === k ? `<span class="spinner"></span> ` : ""}${esc(isEn() ? v.en : v.zh)}</button>`).join("")}</div>
      <div id="liveChecks">${checksHtml(r.draft)}</div>
      <textarea id="editText" aria-label="${esc(t("draftH"))}" ${Q.busy ? "disabled" : ""}>${esc(text)}</textarea>
      <p class="cap" style="margin-top:4px">${t("editHint")}</p>`;
  }

  function cardHtml(r) {
    const c = r.cls ?? {};
    const d = r.draft;
    const pii = d && (d.hasCustomerInfo || (d.checks?.blockers ?? []).some((x) => x.code === "pii"));
    const tags = tagsHtml(r);
    return `
      <div class="cmeta">${starsHtml(r.stars)}<span>${esc(platformName(r.platform))}</span><span>· ${esc(ago(r.arrivedAt))}</span>${r.simulated ? `<span class="sample" data-tip="${esc(t("sampleTip"))}">${t("sample")}</span>` : ""}</div>
      ${r.dish ? `<p class="dish">${t("ordered")}${isEn() ? ": " : "："}<b>${esc(dishName(r.dish))}</b></p>` : ""}
      <p class="review">${esc(reviewText(r))}</p>
      ${c.label !== "好评" ? `<p class="wait" data-tip="${esc(t("fastTip"))}">${esc(t("waited", { w: duration(waitedMin(r) * 60000) }))}</p>` : ""}
      <div class="facts">
        ${tags ? `<div class="fact"><span>${t("issues")}</span><div class="tags">${tags}</div></div>` : ""}
        <div class="fact"><span>${t("labelRow")}</span><div>
          <div class="seg" role="radiogroup" aria-label="${esc(t("labelRow"))}">${LABELS.map((l) => `<button role="radio" aria-checked="${c.label === l}" class="${c.label === l ? "on " + l : ""}" data-label="${l}" ${Q.busy || r.status === "sent" ? "disabled" : ""}>${esc(labelName(l))}</button>`).join("")}</div>
          <p class="why">${Q.busy === "label" ? `<span class="spinner"></span> ${t("relabeling")}` : esc(isEn() ? c.reason_en : c.reason_zh)}</p>
          ${ownerLabelNote(c)}
          ${c.ownerLabel ? "" : `<p class="cap">${t("labelHint")}</p>`}
        </div></div>
      </div>
      <div class="draft">
        <div class="draft-h"><h3>${t("draftH")} · ${t("draftWho")}</h3>${d ? `<span class="okpii ${pii ? "no" : ""}" data-tip="${esc(t("noPiiTip"))}">${pii ? t("hasPii") : t("noPii")}</span>` : ""}</div>
        ${Q.mode === "edit" && d ? editView(r) : draftView(r)}
      </div>`;
  }

  function doneHtml() {
    return `<div class="empty"><div class="done-ic" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12l5 5L20 6"/></svg></div><h2>${t("allDone")}</h2><p>${t("allDoneSub")}</p></div>`;
  }

  function renderActions(r) {
    const bar = $("#actBar");
    if (!r) { bar.className = "actbar one"; bar.innerHTML = `<button class="btn" data-nav="week">${t("tabWeekLong")} ›</button>`; return; }
    const disabled = Q.busy || !r.draft ? "disabled" : "";
    if (Q.mode === "edit") {
      bar.className = "actbar two";
      bar.innerHTML = `<button class="btn" id="cancelEditBtn" ${Q.busy ? "disabled" : ""}>${t("cancelEdit")}</button><button class="btn primary" id="sendBtn" ${disabled}>${t("sendThis")}</button>`;
      return;
    }
    bar.className = "actbar";
    bar.innerHTML = `<button class="btn" id="skipBtn" ${Q.busy ? "disabled" : ""}>${t("skip")}</button><button class="btn" id="editBtn" ${disabled}>${t("edit")}</button><button class="btn primary" id="sendBtn" ${disabled}>${t("send")}</button>`;
  }

  function renderCardPane() {
    const list = ordered();
    const r = find(Q.cur);
    const card = $("#card");
    const idx = r ? list.findIndex((x) => x.id === r.id) : -1;
    $("#cardPos").textContent = r && idx >= 0 ? `${idx + 1} / ${list.length}` : "";
    card.innerHTML = r ? cardHtml(r) : doneHtml();
    card.dataset.id = r?.id ?? "";
    card.classList.remove("in-right", "in-left");
    if (Q.anim) { void card.offsetWidth; card.classList.add(Q.anim === "left" ? "in-left" : "in-right"); Q.anim = null; }
    renderActions(r);
    const ta = $("#editText");
    if (ta) ta.addEventListener("input", () => { Q.drafts[r.id] = ta.value; scheduleCheck(r.id, ta.value); });
  }

  let checkTimer = null;
  function scheduleCheck(id, text) {
    clearTimeout(checkTimer);
    checkTimer = setTimeout(async () => {
      const { ok, j } = await api("/api/check", { id, text });
      if (ok && Q.cur === id && $("#liveChecks")) {
        $("#liveChecks").innerHTML = checksHtml(j);
        const pii = (j?.checks?.blockers ?? []).some((x) => x.code === "pii");
        const badge = document.querySelector(".okpii");
        if (badge) { badge.classList.toggle("no", pii); badge.textContent = pii ? t("hasPii") : t("noPii"); }
      }
    }, 250);
  }

  function nextAfter(id) {
    const list = ordered().filter((x) => x.id !== id);
    return list[0]?.id ?? null;
  }

  async function send(ownerAck) {
    const r = find(Q.cur);
    if (!r?.draft) return;
    const text = Q.mode === "edit" ? ($("#editText")?.value ?? Q.drafts[r.id]) : r.draft.text;
    Q.busy = "send";
    renderActions(r);
    const { ok, status, j } = await api(`/api/reviews/${encodeURIComponent(r.id)}/approve`, { text, confirm: true, ownerAck });
    Q.busy = null;
    if (status === 428) {
      $("#ackText").textContent = errText(j);
      const dlg = $("#ackDlg");
      dlg.showModal();
      $("#ackYes").onclick = () => { dlg.close(); send(["promise"]); };
      renderActions(r);
      return;
    }
    if (!ok) { toast(errText(j)); renderActions(r); return; }
    toast(t("sentToast", { p: platformName(r.platform) }));
    const next = nextAfter(r.id);
    delete Q.drafts[r.id];
    delete Q.edits[r.id];
    await load();
    openCard(next, "right");
  }

  function skip() {
    const r = find(Q.cur);
    if (!r) return;
    Q.skipped = [...Q.skipped.filter((x) => x !== r.id), r.id];
    toast(t("skippedToast"), 1600);
    move(1);
  }

  function move(step) {
    const list = ordered();
    if (list.length < 2) return;
    const i = list.findIndex((x) => x.id === Q.cur);
    const target = step > 0 ? (Q.skipped.includes(Q.cur) ? list[0] : list[(i + 1) % list.length]) : list[(i - 1 + list.length) % list.length];
    if (target.id === Q.cur) return;
    openCard(target.id, step > 0 ? "right" : "left");
  }

  async function applyEdit(key) {
    const r = find(Q.cur);
    if (!r || Q.busy) return;
    const active = new Set(Q.edits[r.id] ?? []);
    if (active.has(key)) active.delete(key); else active.add(key);
    Q.edits[r.id] = [...active];
    Q.busy = key;
    Q.error = "";
    renderCardPane();
    const { ok, j } = await api(`/api/reviews/${encodeURIComponent(r.id)}/draft`, { edits: [...active] });
    Q.busy = null;
    if (!ok) {
      const revert = new Set(Q.edits[r.id] ?? []);
      if (revert.has(key)) revert.delete(key); else revert.add(key);
      Q.edits[r.id] = [...revert];
      toast(errText(j));
      renderCardPane();
      return;
    }
    replaceReview(j);
    Q.drafts[r.id] = j.draft.text;
    renderCardPane();
  }

  async function relabel(label) {
    const r = find(Q.cur);
    if (!r || Q.busy || r.cls?.label === label) return;
    Q.busy = "label";
    Q.error = "";
    renderCardPane();
    const { ok, j } = await api(`/api/reviews/${encodeURIComponent(r.id)}/label`, { label });
    Q.busy = null;
    if (!ok) { toast(errText(j)); renderCardPane(); return; }
    replaceReview(j);
    delete Q.drafts[r.id];
    Q.mode = "view";
    toast(t("relabelDone", { l: labelName(label) }));
    renderQueue();
  }

  function replaceReview(review) {
    const i = S.data.reviews.findIndex((x) => x.id === review.id);
    if (i >= 0) S.data.reviews[i] = review;
  }

  $("#card").addEventListener("click", (e) => {
    const l = e.target.closest("[data-label]");
    if (l) return relabel(l.dataset.label);
    const ed = e.target.closest("[data-edit]");
    if (ed) return applyEdit(ed.dataset.edit);
  });
  $("#actBar").addEventListener("click", (e) => {
    const id = e.target.closest("button")?.id;
    if (id === "sendBtn") send();
    if (id === "skipBtn") skip();
    if (id === "editBtn") { Q.mode = "edit"; Q.error = ""; const r = find(Q.cur); if (r && Q.drafts[r.id] == null) Q.drafts[r.id] = r.draft?.text ?? ""; renderCardPane(); $("#editText")?.focus(); }
    if (id === "cancelEditBtn") { Q.mode = "view"; Q.error = ""; delete Q.drafts[Q.cur]; renderCardPane(); }
  });
  $("#backQ").onclick = () => { if (history.state?.card) history.back(); else closeCard(); };
  $("#queuePane").addEventListener("click", (e) => {
    const item = e.target.closest("[data-open]");
    if (item) return openCard(item.dataset.open);
    if (e.target.closest("#startBtn")) return openCard(ordered()[0]?.id);
    if (e.target.closest("#batchBtn")) return openBatch();
  });

  let swipe = null;
  const card = $("#card");
  card.addEventListener("pointerdown", (e) => {
    if (isDesktop() || e.target.closest("textarea,button,input") || Q.mode === "edit") return;
    swipe = { x: e.clientX, y: e.clientY, dx: 0, locked: null };
  });
  card.addEventListener("pointermove", (e) => {
    if (!swipe) return;
    swipe.dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    if (swipe.locked == null && (Math.abs(swipe.dx) > 10 || Math.abs(dy) > 10)) swipe.locked = Math.abs(swipe.dx) > Math.abs(dy) ? "x" : "y";
    if (swipe.locked === "x") card.style.transform = `translateX(${swipe.dx}px)`;
  });
  const endSwipe = () => {
    if (!swipe) return;
    const { dx, locked } = swipe;
    swipe = null;
    card.style.transform = "";
    if (locked === "x" && Math.abs(dx) > SWIPE_PX) move(dx < 0 ? 1 : -1);
  };
  card.addEventListener("pointerup", endSwipe);
  card.addEventListener("pointercancel", endSwipe);

  function batchItems() {
    return pending().filter((r) => r.cls?.label === "好评" && r.draft).sort((a, b) => a.arrivedAt.localeCompare(b.arrivedAt));
  }
  function renderBatch() {
    const items = batchItems();
    const off = S.batchOff ?? new Set();
    $("#batchList").innerHTML = items.map((r) => `<label class="bitem ${off.has(r.id) ? "off" : ""}"><input type="checkbox" data-bid="${esc(r.id)}" ${off.has(r.id) ? "" : "checked"}>
      <div><p class="q">${starsHtml(r.stars)} ${esc(reviewText(r))}</p><p class="a">${esc(draftText(r.draft))}</p></div></label>`).join("");
    const n = items.filter((r) => !off.has(r.id)).length;
    const go = $("#batchGo");
    go.textContent = t("batchGo", { n });
    go.disabled = n === 0;
  }
  function openBatch() {
    S.batchOff = new Set();
    renderBatch();
    $("#batchDlg").showModal();
  }
  $("#batchList").addEventListener("change", (e) => {
    const box = e.target.closest("[data-bid]");
    if (!box) return;
    if (box.checked) S.batchOff.delete(box.dataset.bid); else S.batchOff.add(box.dataset.bid);
    renderBatch();
  });
  $("#batchGo").onclick = async () => {
    const items = batchItems().filter((r) => !S.batchOff.has(r.id)).map((r) => ({ id: r.id, text: r.draft.text }));
    if (!items.length) { toast(t("batchNone")); return; }
    const go = $("#batchGo");
    go.disabled = true;
    go.innerHTML = `<span class="spinner"></span> ${t("running")}`;
    const { ok, j } = await api("/api/batch-approve", { items, confirm: true });
    $("#batchDlg").close();
    if (!ok) { toast(errText(j)); return; }
    toast(t("batchDone", { n: j.sent }));
    await load();
  };

  S.renderers.chrome = renderChrome;
  S.renderers.queue = renderQueue;
  addEventListener("resize", () => { if (isDesktop() && Q.open) setOpen(false); if (S.view === "queue" && S.data) renderQueue(); });
  window.R19Queue = { openCard, closeCard, ordered, openBatch, find, state: Q, refresh };
})();
