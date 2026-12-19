(() => {
  const visible = (sel) => [...document.querySelectorAll(sel)].find((el) => el.offsetParent !== null || getComputedStyle(el).position === "fixed");
  const isDesktop = () => matchMedia("(min-width: 960px)").matches;
  const STEPS = [
    { sel: () => visible("#stats"), before: () => { window.R19.go("queue"); window.R19Queue.closeCard(); },
      zh: ["今天要回的", "三个数：还没回的、其中的差评、今天已经回了几条。差评已经排在最前面。"],
      en: ["What needs a reply", "Three numbers: reviews waiting, how many are negative, and how many you answered today. Negative ones are already at the top."] },
    { sel: () => visible("#startBtn") || visible("#queue .qitem"),
      zh: ["一次只看一条", "点这里开始。每张卡片写着顾客说了什么、点了什么、哪里出了问题，回复草稿已经用你的口吻写好。"],
      en: ["One card at a time", "Start here. Each card shows what the customer said, what they ordered and what went wrong, with a draft already written in your voice."] },
    { sel: () => visible("#actBar"), before: () => { const first = window.R19Queue.ordered()[0]; if (first && !isDesktop()) window.R19Queue.openCard(first.id); },
      zh: ["发送、改一改、跳过", "满意就点“发送回复”；想调整点“改一改”，一点就能更简短、加道歉。没有你点发送，什么都不会发出去。"],
      en: ["Send, edit or skip", "Happy with it? Tap Send reply. Tap Edit for one-tap tweaks like shorter or add an apology. Nothing goes out unless you tap Send."] },
    { sel: () => visible("#batchBtn"), before: () => { if (!isDesktop() && window.R19Queue.state.open) history.back(); },
      zh: ["好评一起确认", "好评的回复都写好了。点这里列出来看一眼，取消勾选不想发的，其余一起发。"],
      en: ["Confirm positive ones together", "Replies to positive reviews are ready. Open the list, untick any you don't want, and send the rest together."] },
    { sel: () => visible('.tabbar a[data-nav="week"]') || visible('.toptabs a[data-nav="week"]'),
      zh: ["这周顾客在说什么", "把一周的抱怨数清楚，比如“面坨了 ×5”，每条配一个后厨马上能做的改法。"],
      en: ["What customers said this week", "This week's complaints, counted (like \"soggy noodles ×5\"), each with a fix the kitchen can make right away."] },
  ];
  const box = document.getElementById("tour");
  let index = 0;
  const lang = () => (window.R19?.S?.lang === "en" ? "en" : "zh");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function place() {
    const step = STEPS[index];
    const el = step.sel();
    const [title, body] = step[lang()];
    const r = el ? el.getBoundingClientRect() : { left: innerWidth / 2 - 100, top: innerHeight / 2 - 40, width: 200, height: 80 };
    const pad = 6;
    const top = Math.max(4, r.top - pad), left = Math.max(4, r.left - pad);
    const h = Math.min(r.height + pad * 2, innerHeight - top - 4), w = Math.min(r.width + pad * 2, innerWidth - left - 4);
    const last = index === STEPS.length - 1;
    const en = lang() === "en";
    box.innerHTML = `<div class="hole" style="top:${top}px;left:${left}px;width:${w}px;height:${h}px"></div>
      <div class="pop" role="dialog" aria-label="tour"><h4>${esc(title)}</h4><p>${esc(body)}</p>
      <div class="row"><span class="dots">${index + 1} / ${STEPS.length}</span><span class="row">
      <button class="btn quiet" id="tourSkip">${en ? "Skip" : "跳过"}</button>
      <button class="btn primary" id="tourNext">${last ? (en ? "Done" : "完成") : en ? "Next" : "下一步"}</button></span></div></div>`;
    const pop = box.querySelector(".pop");
    const pw = pop.offsetWidth, ph = pop.offsetHeight;
    let py = top + h + 12;
    if (py + ph > innerHeight - 8) py = top - ph - 12;
    if (py < 8) py = Math.max(8, Math.min(innerHeight - ph - 8, top + 12));
    pop.style.top = py + "px";
    pop.style.left = Math.min(Math.max(12, left), innerWidth - pw - 12) + "px";
    document.getElementById("tourSkip").onclick = end;
    document.getElementById("tourNext").onclick = next;
  }
  function show() {
    STEPS[index].before?.();
    setTimeout(() => {
      const el = STEPS[index].sel();
      if (el) { const r = el.getBoundingClientRect(); if (r.top < 64 || r.bottom > innerHeight) el.scrollIntoView({ block: "center" }); }
      setTimeout(place, 150);
    }, 100);
  }
  function next() { if (index >= STEPS.length - 1) return end(); index++; show(); }
  let doneWithoutStorage = false;
  const markDone = () => { try { localStorage.setItem("r19-tour-v2", "1"); } catch { doneWithoutStorage = true; } };
  const isDone = () => { try { return doneWithoutStorage || localStorage.getItem("r19-tour-v2") === "1"; } catch { return doneWithoutStorage; } };
  function end() { box.hidden = true; box.innerHTML = ""; markDone(); }
  function start() { index = 0; box.hidden = false; show(); }
  addEventListener("resize", () => { if (!box.hidden) place(); });
  document.getElementById("tourBtn").onclick = start;
  window.R19Tour = {
    start,
    end,
    maybeAuto() {
      const ownerHome = ["", "#queue"].includes(location.hash);
      if (!isDone() && ownerHome && !/[?&]notour/.test(location.search)) start();
    },
  };
})();
