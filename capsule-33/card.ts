import { sealSvg } from "./art.ts";
import { sha256, type Card } from "./store.ts";

// Server-rendered card page: what opens when someone taps the NFC card. Works without JavaScript;
// JS is only used for the owner's controls (public toggle, write to NFC, copy, delete).

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const T = {
  zh: {
    kicker: "Time Capsule · 时光胶囊",
    sealed: "封存",
    opens: "开启",
    no: "No.",
    lockedTitle: "一封写给十年后的信",
    privateNote: "这封信已封存",
    pinLabel: "开启密码：4–8 位数字（连续输错 5 次会锁定 15 分钟）",
    open: "开启",
    wrongPin: "密码不对，再试一次。",
    lockedOut: (m: number) => `错误次数太多，请 ${m} 分钟后再试。`,
    notMine: "是你写的？输入开启密码打开",
    daysLeft: (d: number) => (d > 0 ? `距开启还有 ${d} 天` : "已到开启的日子"),
    ownWords: (p: number) => `${p}% 是当时的原话`,
    took: (s: number) => `用时 ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`,
    writtenAt: "写于 Mark印 时光胶囊",
    yourCard: "你的卡片",
    privateOn: "仅自己可见",
    publicOn: "已公开",
    makePublic: "公开这封信",
    makePublicHint: "打开后，任何拿到链接或碰到这张卡的人都能看到全文。随时可以关掉。",
    confirmPublic: "公开后，任何拿到链接或碰到卡片的人都能看到全文。随时可以改回仅自己可见。",
    pubT: "公开这封信？", pubOk: "公开", nowPublic: "已公开，拿到链接的人都能读全文", nowPrivate: "已改为仅自己可见",
    nfc: "写入 NFC 卡",
    nfcSimple: "复制这个链接，用任意 NFC App 写入卡片。",
    nfcHint: "把 NFC 卡贴近手机背面，再点「写入 NFC 卡」。",
    nfcReady: "请把 NFC 卡贴近手机背面…",
    nfcDone: "已写入 NFC 卡 ✓",
    nfcNo: "此浏览器不支持网页写入 NFC，请复制链接用 NFC App 写入。",
    copy: "复制链接",
    copied: "已复制",
    ready: "你的卡片做好了",
    p1: "这个链接就是你的卡片，碰一下 NFC 卡就会打开它。",
    p2: "只有你能读。别人打开只会看到封存的封面。",
    p3: "换了手机或 30 分钟后，打开链接，输入你的开启密码。",
    del: "删除这封信",
    confirmDel: "删除后无法恢复，卡片链接也会失效。",
    delT: "删除这封信？", delOk: "删除", gotIt: "好",
    aiArt: "AI 插画",
    art: "Mark印 插画",
    footer: "Mark印 与 数命SPU社区 · 吉尼斯时光胶囊挑战",
    gone: "这张卡片不存在，或已被主人删除。",
    noPage: "找不到这个页面。",
    home: "写一封自己的信",
    writeOwn: "写一封自己的信 →",
    switchTo: "EN",
    switchLabel: "切换到英文",
    failed: "连接断了，没有改动。请再点一次重试。",
    nfcFail: "写入失败：请把卡贴紧手机背面再试一次",
    copyManual: "长按复制这个链接",
  },
  en: {
    kicker: "Time Capsule · 时光胶囊",
    sealed: "Sealed",
    opens: "Opens",
    no: "No.",
    lockedTitle: "A letter to ten years from now",
    privateNote: "This letter is sealed",
    pinLabel: "PIN: 4–8 digits (5 wrong tries lock it for 15 minutes)",
    open: "Open",
    wrongPin: "Wrong PIN, try again.",
    lockedOut: (m: number) => `Too many tries. Try again in ${m} min.`,
    notMine: "Wrote this? Enter your PIN to open it",
    daysLeft: (d: number) => (d > 0 ? `${d} days until it opens` : "Today is the day"),
    ownWords: (p: number) => `${p}% my own words`,
    took: (s: number) => `written in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`,
    writtenAt: "Written at the Mark印 time capsule",
    yourCard: "Your card",
    privateOn: "Only me",
    publicOn: "Public",
    makePublic: "Make this letter public",
    makePublicHint: "Anyone with the link or the card can then read it. You can turn it off any time.",
    confirmPublic: "Anyone with the link or the card will be able to read the full letter. You can switch it back to private any time.",
    pubT: "Make this letter public?", pubOk: "Make public", nowPublic: "Public. Anyone with the link can read it", nowPrivate: "Now only you can see it",
    nfc: "Write to NFC card",
    nfcSimple: "Copy this link to write it to a card with any NFC app.",
    nfcHint: "Hold the NFC card to the back of the phone, then tap “Write to NFC card”.",
    nfcReady: "Hold the NFC card to the back of your phone…",
    nfcDone: "Written to the NFC card ✓",
    nfcNo: "This browser can't write NFC. Copy the link and use an NFC app.",
    copy: "Copy link",
    copied: "Copied",
    ready: "Your card is ready",
    p1: "This link is your card. Tapping the NFC card opens it.",
    p2: "Only you can read it. Others see a sealed cover.",
    p3: "On another phone, or after 30 minutes, open the link and enter your PIN.",
    del: "Delete this letter",
    confirmDel: "This can't be undone and the card link will stop working.",
    delT: "Delete this letter?", delOk: "Delete", gotIt: "OK",
    aiArt: "AI illustration",
    art: "Mark印 illustration",
    footer: "Mark印 with 数命SPU Community · Guinness time-capsule challenge",
    gone: "This card doesn't exist, or its owner deleted it.",
    noPage: "This page doesn't exist.",
    home: "Write your own letter",
    writeOwn: "Write your own letter →",
    switchTo: "中文",
    switchLabel: "Switch to Chinese",
    failed: "Connection dropped, nothing changed. Tap again to retry.",
    nfcFail: "Couldn't write. Hold the card flat against the back of the phone and try again.",
    copyManual: "Copy this link",
  },
};

function d(iso: string): string {
  const x = new Date(iso);
  return `${x.getFullYear()}.${String(x.getMonth() + 1).padStart(2, "0")}.${String(x.getDate()).padStart(2, "0")}`;
}

/** A short display number that reveals nothing about the URL token. */
export function cardNo(id: string): string {
  return String(parseInt(sha256(id).slice(0, 8), 16) % 100000).padStart(5, "0");
}

const NFC_ICON = `<svg class="nfc" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 8.5a5 5 0 0 1 0 7"/><path d="M9.5 6a9 9 0 0 1 0 12"/><path d="M13 3.5a13 13 0 0 1 0 17"/></svg>`;
const WAVE = `<svg class="wave" viewBox="0 0 200 200"><g fill="none" stroke="#f3ead9" stroke-width="2">${[30, 50, 70, 90, 110, 130].map((r) => `<circle cx="200" cy="200" r="${r}"/>`).join("")}</g></svg>`;

type L = "zh" | "en";

function face(card: Card, title: string, lang: L): string {
  const t = T[lang];
  return `<div class="face">${WAVE}
  <div class="top"><div><div class="kicker">${t.kicker}</div><div class="mk">Mark印</div></div>${sealSvg(44, "f")}</div>
  <div class="title">${esc(title)}</div>
  <div class="foot"><div>${t.sealed} <b>${d(card.createdAt)}</b><br>${t.opens} <b>${d(card.openAt)}</b></div><div style="text-align:right">${NFC_ICON}<br>${t.no} ${cardNo(card.id)}</div></div>
</div>`;
}

/** Language switch shown at the top of every server-rendered page. */
export function langBar(lang: L, here: string): string {
  const other = lang === "zh" ? "en" : "zh";
  return `<nav class="row" style="justify-content:flex-end"><a class="lang" id="langSwitch" href="${esc(here)}?lang=${other}" hreflang="${other}" aria-label="${T[lang].switchLabel}">${T[lang].switchTo}</a></nav>`;
}

export function footer(lang: L): string {
  return `<footer class="small"><a href="/?lang=${lang}" id="writeOwn">${T[lang].writeOwn}</a> · <a href="/sop?lang=${lang}" id="sopLink">${lang === "zh" ? "活动执行 SOP" : "Event SOP"}</a><br>${T[lang].footer}</footer>`;
}

export function page(lang: L, title: string, body: string): string {
  return `<!doctype html><html lang="${lang === "zh" ? "zh-CN" : "en"}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#f2eadc"><title>${esc(title)}</title>
<link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/mark.css?v=1219c"><script src="/ui.js?v=1219c"></script></head><body>${body}</body></html>`;
}


export function renderCard(card: Card, o: { owner: boolean; url: string; lang: L; fresh?: boolean }): string {
  const lang = o.lang;
  const t = T[lang];
  const days = Math.ceil((new Date(card.openAt).getTime() - Date.now()) / 86_400_000);
  const paras = card.letter
    .split(/\n{2,}/)
    .map((p) => `<p>${esc(p.trim())}</p>`)
    .join("");
  const art = card.image
    ? `<div class="art-frame"><img src="/c/${card.id}/img" alt="" loading="lazy"><span class="art-tag">${card.image.ai ? t.aiArt : t.art}</span></div>`
    : "";
  const owner = o.owner
    ? `<section class="panel stack" id="owner" data-id="${card.id}" data-url="${esc(o.url)}">
  <div class="row" style="justify-content:space-between"><b style="font-family:var(--serif);font-size:18px" id="ownerTitle">${o.fresh ? t.ready : t.yourCard}</b><span class="pill ${card.public ? "pub" : ""}" id="vis">${card.public ? t.publicOn : t.privateOn}</span></div>
  <ol class="steps" id="steps">
    <li>${t.p1}<div class="row" style="margin-top:8px"><button class="btn red small" id="nfc" hidden>${NFC_ICON.replace('class="nfc"', "")} ${t.nfc}</button><button class="btn ghost small" id="copy">${t.copy}</button></div>
      <div class="hint" id="nfcHow">${t.nfcSimple}</div><div class="hint" id="nfcmsg" hidden>${t.nfcHint}</div></li>
    <li>${t.p2}</li>
    <li>${t.p3}</li>
  </ol>
  <label class="row" style="justify-content:space-between;cursor:pointer;flex-wrap:nowrap"><span><b style="font-weight:600">${t.makePublic}</b><br><span class="hint">${t.makePublicHint}</span></span>
    <span class="switch"><input type="checkbox" id="pub" ${card.public ? "checked" : ""} aria-label="${t.makePublic}"><span></span></span></label>
  <div class="row" style="justify-content:flex-end"><button class="btn ghost small" id="del" style="color:var(--cinnabar-dk)">${t.del}</button></div>
</section>
<script>
(() => {
  const T = ${JSON.stringify({ privateOn: t.privateOn, publicOn: t.publicOn, confirmPublic: t.confirmPublic, nfcReady: t.nfcReady, nfcDone: t.nfcDone, nfcNo: t.nfcNo, nfcFail: t.nfcFail, copied: t.copied, copyManual: t.copyManual, confirmDel: t.confirmDel, failed: t.failed, pubT: t.pubT, pubOk: t.pubOk, nowPublic: t.nowPublic, nowPrivate: t.nowPrivate, delT: t.delT, delOk: t.delOk, gotIt: t.gotIt, nfcHint: t.nfcHint })};
  const box = document.getElementById("owner"), id = box.dataset.id, url = box.dataset.url;
  const toast = (m, bad) => UI.toast(m, bad); // shared toast/dialog: /ui.js
  const pub = document.getElementById("pub"), vis = document.getElementById("vis");
  pub.addEventListener("change", async () => {
    if (pub.checked && !(await UI.dialog({ title: T.pubT, body: T.confirmPublic, ok: T.pubOk, okId: "pubOk" }))) { pub.checked = false; return; }
    pub.disabled = true;
    const r = await fetch("/c/" + id + "/visibility", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ public: pub.checked }) }).catch(() => ({ ok: false }));
    pub.disabled = false;
    if (!r.ok) { pub.checked = !pub.checked; toast(T.failed, true); return; }
    const j = await r.json().catch(() => ({ public: pub.checked })); vis.textContent = j.public ? T.publicOn : T.privateOn; vis.classList.toggle("pub", j.public);
    toast(j.public ? T.nowPublic : T.nowPrivate);
  });
  document.getElementById("copy").addEventListener("click", async () => { try { await navigator.clipboard.writeText(url); toast(T.copied); } catch { UI.dialog({ title: T.copyManual, body: url, ok: T.gotIt, cancel: null, okId: "copyOk" }); } });
  // Web NFC exists only on Android Chrome over HTTPS: show the write button there, the copy-link line everywhere else
  if ("NDEFReader" in window) { document.getElementById("nfc").hidden = false; document.getElementById("nfcmsg").hidden = false; document.getElementById("nfcHow").hidden = true; }
  document.getElementById("nfc").addEventListener("click", async () => {
    const msg = document.getElementById("nfcmsg"), btn = document.getElementById("nfc");
    if (!("NDEFReader" in window)) { toast(T.nfcNo, true); return; }
    // while waiting for the card the hint under the button says what to do; the result is a toast
    UI.busy(btn, true); msg.textContent = T.nfcReady;
    try { await new NDEFReader().write({ records: [{ recordType: "url", data: url }] }); toast(T.nfcDone); fetch("/c/" + id + "/nfc", { method: "POST" }).catch(() => {}); } catch (e) { toast(T.nfcFail, true); console.warn(e); }
    UI.busy(btn, false); msg.textContent = T.nfcHint;
  });
  let deleting = false;
  document.getElementById("del").addEventListener("click", async () => {
    if (deleting || !(await UI.dialog({ title: T.delT, body: T.confirmDel, ok: T.delOk, danger: true, okId: "delOk" }))) return;
    deleting = true; const btn = document.getElementById("del"); UI.busy(btn, true);
    const r = await fetch("/c/" + id + "/delete", { method: "POST" }).catch(() => ({ ok: false }));
    if (r.ok) location.replace("/?deleted=1&lang=${lang}"); else { deleting = false; UI.busy(btn, false); toast(T.failed, true); }
  });
})();
</script>`
    : "";
  const tourEnd = { zh: "第 6 步：完成！这就是你的卡片。复制链接或写入 NFC 卡；别人只看到封面，你凭开启密码打开。", en: "Step 6: done! This is your card. Copy the link or write it to an NFC card; others only see the cover, you open it with your PIN." };
  const body = `<main class="wrap stack">
${langBar(lang, `/c/${card.id}`)}
<div class="cols">
<div class="col-a stack">
${face(card, card.title, lang)}
${art}
${owner}
</div>
<div class="col-b stack">
<article class="paper"><div class="letter" lang="${card.lang === "zh" ? "zh-CN" : "en"}">${paras}</div>
<div class="sign">${esc(card.name || "")}${card.name ? "<br>" : ""}<small>${d(card.createdAt)} · ${t.writtenAt}</small><small>${t.daysLeft(days)}</small><small>${[card.ownRatio ? t.ownWords(Math.round(card.ownRatio * 100)) : "", card.durationSec ? t.took(card.durationSec) : ""].filter(Boolean).join(" · ")}</small>${sealSvg(60, "g")}</div></article>
</div>
</div>
${footer(lang)}
</main>
<script src="/tour.js?v=1219c"></script>
<script>
(() => {
  let s = null;
  try { s = sessionStorage.getItem("capsule33.tour"); } catch {}
  if (s === "card" && document.getElementById("owner")) Tour.run([{ target: "#owner", text: ${JSON.stringify(tourEnd)} }], { base: 5, total: 6 });
})();
</script>`;
  return page(lang, `${card.title} · Mark印`, body);
}

export function renderSealed(card: Card, o: { error?: "pin" | "locked"; minutes?: number; lang: L }): string {
  const lang = o.lang;
  const t = T[lang];
  const err = o.error === "pin" ? t.wrongPin : o.error === "locked" ? t.lockedOut(o.minutes ?? 15) : "";
  const body = `<main class="wrap stack">
${langBar(lang, `/c/${card.id}`)}
${face(card, t.lockedTitle, lang)}
<section class="paper" style="text-align:center">
  <div style="display:flex;justify-content:center;margin:4px 0 10px">${sealSvg(84, "p")}</div>
  <h1 style="font-family:var(--serif);font-size:22px;margin:0 0 4px">${t.privateNote}</h1>
  <p style="margin:0 0 14px;color:var(--ink-2)">${t.notMine}</p>
  <form method="post" action="/c/${card.id}/unlock" class="stack" style="text-align:left"><input type="hidden" name="lang" value="${lang}">
    <label class="hint" for="pin">${t.pinLabel}</label>
    <input class="field" id="pin" name="pin" type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="off" minlength="4" maxlength="8" required style="letter-spacing:.4em;text-align:center;font-size:20px">
    ${err ? `<div id="pinErr" role="alert" style="color:var(--cinnabar-dk);font-size:14px">${err}</div>` : ""}
    <button class="btn block" id="unlock">${t.open}</button>
  </form>
</section>
${footer(lang)}
</main>`;
  return page(lang, `Mark印 · ${t.lockedTitle}`, body);
}

export function renderGone(lang: L, here: string, kind: "card" | "page" = "card"): string {
  const t = T[lang];
  return page(
    lang,
    "Mark印",
    `<main class="wrap stack" style="text-align:center">${langBar(lang, here)}<div style="padding-top:48px">${sealSvg(84, "x")}</div><p style="font-family:var(--serif);font-size:19px">${kind === "card" ? t.gone : t.noPage}</p><a class="btn" id="home" href="/?lang=${lang}">${t.home}</a></main>`,
  );
}
