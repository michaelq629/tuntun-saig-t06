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
    privateNote: "这封信只有它的主人能看。",
    pinLabel: "主人请输入开启密码",
    open: "开启",
    wrongPin: "密码不对，再试一次。",
    lockedOut: (m: number) => `错误次数太多，请 ${m} 分钟后再试。`,
    notMine: "不是你的卡？请把它还给主人。",
    daysLeft: (d: number) => (d > 0 ? `距开启还有 ${d} 天` : "已到开启的日子"),
    ownWords: (p: number) => `${p}% 是当时的原话`,
    took: (s: number) => `用时 ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`,
    writtenAt: "写于 Mark印 时光胶囊",
    yourCard: "你的卡片",
    privateOn: "🔒 仅自己可见",
    publicOn: "🌐 已公开",
    makePublic: "公开这封信",
    makePublicHint: "打开后，任何拿到链接或碰到这张卡的人都能看到全文。随时可以关掉。",
    confirmPublic: "公开后，任何拿到链接或碰到卡片的人都能看到全文。确定公开吗？",
    nfc: "写入 NFC 卡",
    nfcHint: "安卓 Chrome 可直接写入；iPhone 请用「NFC Tools」等 App 写入下面的链接。",
    nfcReady: "请把 NFC 卡贴近手机背面…",
    nfcDone: "已写入 NFC 卡 ✓",
    nfcNo: "此浏览器不支持网页写入 NFC，请复制链接用 NFC App 写入。",
    copy: "复制卡片链接",
    copied: "已复制",
    lock: "在这台手机上锁上",
    del: "删除这封信",
    confirmDel: "删除后无法恢复，卡片链接也会失效。确定删除？",
    aiArt: "AI 插画",
    art: "Mark印 插画",
    footer: "Mark印 × 数命SPU社区 · 吉尼斯时光胶囊挑战",
    gone: "这张卡片不存在，或已被主人删除。",
    noPage: "找不到这个页面。",
    home: "写一封自己的信",
    writeOwn: "写一封自己的信 →",
    switchTo: "EN",
    switchLabel: "切换到英文",
    failed: "没成功，请检查网络后重试",
    nfcFail: "写入失败：请把卡贴紧手机背面再试一次",
    copyManual: "长按复制这个链接",
  },
  en: {
    kicker: "Time Capsule · 时光胶囊",
    sealed: "Sealed",
    opens: "Opens",
    no: "No.",
    lockedTitle: "A letter to ten years from now",
    privateNote: "Only the owner of this card can read it.",
    pinLabel: "Owner: enter your PIN",
    open: "Open",
    wrongPin: "Wrong PIN, try again.",
    lockedOut: (m: number) => `Too many tries. Try again in ${m} min.`,
    notMine: "Not your card? Please give it back to its owner.",
    daysLeft: (d: number) => (d > 0 ? `${d} days until it opens` : "Today is the day"),
    ownWords: (p: number) => `${p}% my own words`,
    took: (s: number) => `written in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`,
    writtenAt: "Written at the Mark印 time capsule",
    yourCard: "Your card",
    privateOn: "🔒 Only me",
    publicOn: "🌐 Public",
    makePublic: "Make this letter public",
    makePublicHint: "Anyone with the link or the card can then read it. You can turn it off any time.",
    confirmPublic: "Anyone with the link or the card will be able to read the full letter. Make it public?",
    nfc: "Write to NFC card",
    nfcHint: "Android Chrome can write directly; on iPhone use an app like “NFC Tools” with the link below.",
    nfcReady: "Hold the NFC card to the back of your phone…",
    nfcDone: "Written to the NFC card ✓",
    nfcNo: "This browser can't write NFC. Copy the link and use an NFC app.",
    copy: "Copy card link",
    copied: "Copied",
    lock: "Lock on this phone",
    del: "Delete this letter",
    confirmDel: "This can't be undone and the card link will stop working. Delete?",
    aiArt: "AI illustration",
    art: "Mark印 illustration",
    footer: "Mark印 × 数命SPU Community · Guinness time-capsule challenge",
    gone: "This card doesn't exist, or its owner deleted it.",
    noPage: "This page doesn't exist.",
    home: "Write your own letter",
    writeOwn: "Write your own letter →",
    switchTo: "中文",
    switchLabel: "Switch to Chinese",
    failed: "That didn't work. Check the network and try again.",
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
function langBar(lang: L, here: string): string {
  const other = lang === "zh" ? "en" : "zh";
  return `<nav class="row" style="justify-content:flex-end"><a class="lang" id="langSwitch" href="${esc(here)}?lang=${other}" hreflang="${other}" aria-label="${T[lang].switchLabel}">${T[lang].switchTo}</a></nav>`;
}

function footer(lang: L): string {
  return `<footer class="small"><a href="/?lang=${lang}" id="writeOwn">${T[lang].writeOwn}</a><br>${T[lang].footer}</footer>`;
}

function page(lang: L, title: string, body: string): string {
  return `<!doctype html><html lang="${lang === "zh" ? "zh-CN" : "en"}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#f2eadc"><title>${esc(title)}</title>
<link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/mark.css"></head><body>${body}</body></html>`;
}

export function renderCard(card: Card, o: { owner: boolean; url: string; lang: L }): string {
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
  <div class="row" style="justify-content:space-between"><b>${t.yourCard}</b><span class="pill ${card.public ? "pub" : ""}" id="vis">${card.public ? t.publicOn : t.privateOn}</span></div>
  <label class="row" style="justify-content:space-between;cursor:pointer;flex-wrap:nowrap"><span><b style="font-weight:600">${t.makePublic}</b><br><span class="hint">${t.makePublicHint}</span></span>
    <span class="switch"><input type="checkbox" id="pub" ${card.public ? "checked" : ""} aria-label="${t.makePublic}"><span></span></span></label>
  <div class="row"><button class="btn red small" id="nfc">${NFC_ICON.replace('class="nfc"', "")} ${t.nfc}</button><button class="btn ghost small" id="copy">${t.copy}</button></div>
  <div class="hint" id="nfcmsg">${t.nfcHint}</div>
  <div class="hint" style="word-break:break-all;font-family:ui-monospace,Menlo,monospace;font-size:12px">${esc(o.url)}</div>
  <div class="row" style="justify-content:space-between"><form method="post" action="/c/${card.id}/lock"><input type="hidden" name="lang" value="${lang}"><button class="btn ghost small" id="lock">${t.lock}</button></form><button class="btn ghost small" id="del" style="color:var(--cinnabar-dk)">${t.del}</button></div>
</section>
<div class="toast" id="toast"></div>
<script>
(() => {
  const T = ${JSON.stringify({ privateOn: t.privateOn, publicOn: t.publicOn, confirmPublic: t.confirmPublic, nfcReady: t.nfcReady, nfcDone: t.nfcDone, nfcNo: t.nfcNo, nfcFail: t.nfcFail, copied: t.copied, copyManual: t.copyManual, confirmDel: t.confirmDel, failed: t.failed })};
  const box = document.getElementById("owner"), id = box.dataset.id, url = box.dataset.url;
  const toast = (m) => { const e = document.getElementById("toast"); e.textContent = m; e.classList.add("on"); setTimeout(() => e.classList.remove("on"), 1800); };
  const pub = document.getElementById("pub"), vis = document.getElementById("vis");
  pub.addEventListener("change", async () => {
    if (pub.checked && !confirm(T.confirmPublic)) { pub.checked = false; return; }
    const r = await fetch("/c/" + id + "/visibility", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ public: pub.checked }) });
    if (!r.ok) { pub.checked = !pub.checked; toast(T.failed); return; }
    const j = await r.json(); vis.textContent = j.public ? T.publicOn : T.privateOn; vis.classList.toggle("pub", j.public);
  });
  document.getElementById("copy").addEventListener("click", async () => { try { await navigator.clipboard.writeText(url); toast(T.copied); } catch { prompt(T.copyManual, url); } });
  document.getElementById("nfc").addEventListener("click", async () => {
    const msg = document.getElementById("nfcmsg");
    if (!("NDEFReader" in window)) { msg.textContent = T.nfcNo; return; }
    try { msg.textContent = T.nfcReady; await new NDEFReader().write({ records: [{ recordType: "url", data: url }] }); msg.textContent = T.nfcDone; } catch (e) { msg.textContent = T.nfcFail; console.warn(e); }
  });
  document.getElementById("del").addEventListener("click", async () => {
    if (!confirm(T.confirmDel)) return;
    const r = await fetch("/c/" + id + "/delete", { method: "POST" });
    if (r.ok) location.href = "/?deleted=1&lang=${lang}"; else toast(T.failed);
  });
})();
</script>`
    : "";
  const body = `<main class="wrap stack">
${langBar(lang, `/c/${card.id}`)}
${face(card, card.title, lang)}
${art}
<article class="paper"><div class="letter" lang="${card.lang === "zh" ? "zh-CN" : "en"}">${paras}</div>
<div class="sign">${esc(card.name || "")}${card.name ? "<br>" : ""}<small>${d(card.createdAt)} · ${t.writtenAt}</small><small>${t.daysLeft(days)}</small><small>${[card.ownRatio ? t.ownWords(Math.round(card.ownRatio * 100)) : "", card.durationSec ? t.took(card.durationSec) : ""].filter(Boolean).join(" · ")}</small>${sealSvg(60, "g")}</div></article>
${owner}
${footer(lang)}
</main>`;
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
  <p style="font-family:var(--serif);font-size:19px;margin:0 0 4px">${t.privateNote}</p>
  <p class="hint" style="margin:0 0 18px">${t.notMine}</p>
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
