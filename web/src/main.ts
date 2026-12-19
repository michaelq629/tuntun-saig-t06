import { AREA_ZH, BAGONG, T, type Lang } from "./i18n.ts";
import { Call, type CallState } from "./voice.ts";

type Citation = { n: number; label: string; url: string };
type Stop = { time: string; nameEn: string; nameZh: string; kind: string; note: string; noteZh?: string; travel: { mode: "walk" | "transit" | "taxi"; minutes: number; km: number } | null };
const dayName = (n: number) => (lang === "zh" ? `第${n}天` : `${t("day")} ${n}`);
type Trip = { days: { day: number; area: string; areas?: string[]; stops: Stop[] }[] };
type Answer = {
  id: string;
  text: string;
  lang: string;
  tier: string;
  model: string | null;
  citations: Citation[];
  usage: { in: number; out: number; cached: number };
  costUsd: number | null;
  ms: number;
  trip?: Trip;
  left?: number;
  speech?: string;
  audio?: string[];
  handoff?: boolean;
  booking?: boolean;
};
type Turn = { role: "user" | "assistant"; content: string };

const MODE = document.documentElement.dataset.mode === "bagong" ? "bagong" : null;
if (MODE) {
  Object.assign(T.en, BAGONG.en);
  Object.assign(T.zh, BAGONG.zh);
}
const params = new URLSearchParams(location.search);
const judge = params.has("judge") || localStorage.getItem("tt-judge") === "1";
if (params.has("judge")) localStorage.setItem("tt-judge", "1");
// Chinese unless the visitor picked English (?lang=en or the saved toggle); the browser language is not used.
let lang: Lang = (params.get("lang") ?? localStorage.getItem("tt-lang")) === "en" ? "en" : "zh";
const history: Turn[] = [];
const $ = <E extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as E;
const $$ = <E extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll(s)] as E[];
const msgs = $("#msgs");
const t = (k: keyof (typeof T)["en"]) => T[lang][k];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function paint() {
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  for (const e of $$("[data-t]")) e.textContent = T[lang][e.dataset.t as keyof (typeof T)["en"]] ?? "";
  for (const e of $$<HTMLInputElement>("[data-ph]")) e.placeholder = T[lang][e.dataset.ph as keyof (typeof T)["en"]] ?? "";
  for (const b of $$("[data-l]")) b.classList.toggle("on", b.dataset.l === lang);
  if (!msgs.children.length) welcome();
}

function welcome() {
  msgs.replaceChildren(el("div", "bot", t("welcome")));
  const quick = el("div", "quick");
  for (const k of ["f1q", "f2q", "f3q", "f4q"] as const) {
    const b = el("button", undefined, t(k));
    b.type = "button";
    b.onclick = () => send(t(k));
    quick.append(b);
  }
  msgs.append(quick);
}

function go(s: string) {
  if (location.hash.slice(1) !== s) location.hash = s;
}

function route() {
  const s = location.hash.slice(1) || "home";
  $(".phone").dataset.s = s;
  for (const e of $$(".screen")) e.classList.toggle("on", e.id === s);
  if (s === "call") startCall();
  else stopCall();
  if (s !== "chat") scrollTo(0, 0);
}

function withCitations(text: string, citations: Citation[]): DocumentFragment {
  const frag = document.createDocumentFragment();
  const parts = text.split(/(\[\d+\])/g);
  let touching = false; // the last thing added was a source mark, with no text since
  for (const p of parts) {
    const m = p.match(/^\[(\d+)\]$/);
    const c = m ? citations.find((x) => x.n === Number(m[1])) : undefined;
    if (c) {
      const sup = el("sup");
      if (touching) sup.append(",");
      touching = true;
      const a = el("a", undefined, String(c.n));
      a.href = c.url;
      a.target = "_blank";
      a.rel = "noopener";
      a.title = c.label;
      sup.append(a);
      frag.append(sup);
    } else if (!m && p) {
      frag.append(p);
      touching = false;
    }
  }
  return frag;
}

function money(usd: number | null): string {
  if (usd === null) return "";
  if (usd === 0) return "$0";
  return usd < 0.001 ? `$${usd.toFixed(5)}` : `$${usd.toFixed(4)}`;
}

function metaLine(a: Answer): HTMLElement {
  const meta = el("div", "meta");
  if (judge) {
    const free = a.usage.in + a.usage.out === 0;
    meta.append(el("span", `tier${free ? " free" : ""}`, a.tier));
    const tokens = free ? t("zeroTokens") : `${a.usage.in + a.usage.out} ${t("tokens")}${a.usage.cached ? ` (${a.usage.cached} ${t("cached")})` : ""}`;
    meta.append(el("span", undefined, [tokens, money(a.costUsd), `${a.ms} ms`].filter(Boolean).join(" · ")));
  }
  const fb = el("span", "fb");
  for (const [vote, icon] of [
    [1, "👍"],
    [-1, "👎"],
  ] as const) {
    const b = el("button", undefined, icon);
    b.type = "button";
    b.setAttribute("aria-label", vote > 0 ? "Helpful" : "Not helpful");
    b.onclick = async () => {
      for (const x of $$("button", fb)) x.classList.remove("on");
      b.classList.add("on");
      const note = vote < 0 ? prompt(t("whatWrong")) : null;
      await fetch("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: a.id, vote, note }) }).catch(() => {});
    };
    fb.append(b);
  }
  meta.append(fb);
  return meta;
}

function tripCard(trip: Trip): HTMLElement {
  const card = el("div", "trip");
  const stops = trip.days.reduce((n, d) => n + d.stops.length, 0);
  const hd = el("div", "trip-hd");
  const one = (n: number, word: string) => (lang === "zh" || n !== 1 ? word : word.replace(/S$/, "").replace(/s$/, ""));
  hd.append(el("small", "num", `${trip.days.length} ${one(trip.days.length, t("daysUnit"))} · ${stops} ${one(stops, t("stopsUnit"))}`), el("h2", undefined, trip.days.length === 1 && lang !== "zh" ? t("tripTitle1") : t("tripTitle").replace("{n}", String(trip.days.length))), el("span", "badge", t("ready")));
  const tabs = el("div", "tabs");
  const body = el("div");
  const show = (i: number) => {
    $$("button", tabs).forEach((b, j) => b.classList.toggle("on", i === j));
    const day = trip.days[i];
    body.replaceChildren();
    if (!day) return;
    day.stops.forEach((s, j) => {
      const row = el("div", "stop");
      const rail = el("div", "rail");
      rail.append(el("i"));
      if (j < day.stops.length - 1) rail.append(el("em"));
      const d = el("div", "d");
      d.append(el("b", undefined, lang === "zh" ? s.nameZh || s.nameEn : s.nameEn || s.nameZh));
      const note = lang === "zh" ? s.noteZh || s.note : s.note;
      if (note) d.append(el("p", undefined, note));
      if (s.travel) d.append(el("div", "tr", `${s.travel.mode === "walk" ? "🚶" : s.travel.mode === "taxi" ? "🚕" : "🚇"} ${s.travel.minutes} ${t("min")} · ${s.travel.km} km`));
      row.append(el("div", "t num", s.time), rail, d);
      body.append(row);
    });
  };
  trip.days.forEach((d, i) => {
    const area = (a: string) => (lang === "zh" ? (AREA_ZH[a] ?? a) : a);
    const b = el("button", undefined, `${dayName(d.day)}${d.areas?.length ? ` · ${d.areas.map(area).join(" → ")}` : d.area ? ` · ${area(d.area)}` : ""}`);
    b.type = "button";
    b.onclick = () => show(i);
    tabs.append(b);
  });
  const ft = el("div", "trip-ft");
  const later = el("button", undefined, t("relaxed"));
  later.type = "button";
  later.onclick = () => send(t("relaxedQ").replace("{n}", String(trip.days.length)));
  const share = el("button", undefined, t("share"));
  share.type = "button";
  share.onclick = async () => {
    const text = trip.days.map((d) => `${dayName(d.day)}: ${d.stops.map((s) => `${s.time} ${lang === "zh" ? s.nameZh : s.nameEn}`).join(" → ")}`).join("\n");
    if (navigator.share) await navigator.share({ title: "Tuntun · Wuhan", text }).catch(() => {});
    else await navigator.clipboard.writeText(text).catch(() => {});
  };
  ft.append(later, share);
  card.append(hd, tabs, body, ft);
  show(0);
  return card;
}

function scrollDown() {
  const box = getComputedStyle(msgs).overflowY === "auto" ? msgs : document.scrollingElement;
  box?.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
}

let busy = false;

async function fetchAnswer(q: string, extra: Record<string, unknown> = {}): Promise<Answer> {
  const res = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q, lang: "auto", history: history.slice(-6), ...(MODE ? { mode: MODE } : {}), ...extra }) });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as Answer;
}

function renderAnswer(q: string, a: Answer) {
  for (const quick of $$(".quick", msgs)) quick.remove();
  const bubble = el("div", "bot");
  bubble.append(withCitations(a.text, a.citations));
  if (a.citations.length) {
    const srcs = el("div", "srcs");
    for (const c of a.citations) {
      const link = el("a", undefined, `${c.n} · ${c.label}`);
      link.href = c.url;
      link.target = "_blank";
      link.rel = "noopener";
      srcs.append(link);
    }
    bubble.append(srcs);
  }
  bubble.append(metaLine(a));
  if (MODE) {
    const { desk, book } = wants(a);
    if (desk) bubble.append(actionButton("desk"));
    if (book) bubble.append(actionButton("book"));
  }
  msgs.append(bubble);
  if (a.trip?.days.length) msgs.append(tripCard(a.trip));
  history.push({ role: "user", content: q }, { role: "assistant", content: a.text.replace(/\[\d+\]/g, "") });
  const left = $("#left");
  left.textContent = typeof a.left === "number" && a.left <= 5 ? t("left").replace("{n}", String(a.left)) : "";
}

async function send(raw: string) {
  const q = raw.trim();
  if (!q || busy) return;
  busy = true;
  go("chat");
  for (const quick of $$(".quick", msgs)) quick.remove();
  msgs.append(el("div", "me", q));
  const typing = el("div", "typing");
  typing.append(el("i"), el("i"), el("i"));
  msgs.append(typing);
  scrollDown();
  try {
    const a = await fetchAnswer(q);
    typing.remove();
    renderAnswer(q, a);
  } catch {
    typing.remove();
    msgs.append(el("div", "bot", t("offline")));
  } finally {
    busy = false;
    scrollDown();
  }
}

let callTimer: number | null = null;
const captions = $("#captions");
const orb = $(".orb");
const STATE_KEY: Record<CallState, keyof (typeof T)["en"]> = { off: "connecting", starting: "connecting", listening: "listening", hearing: "hearing", thinking: "thinking", speaking: "speaking", blocked: "micBlocked" };
const LANG_LABEL: Record<string, string> = { en: "EN", zh: "中文", ja: "日本語", ko: "한국어", es: "ES", fr: "FR", de: "DE", ru: "RU", ar: "عربي", pt: "PT", it: "IT" };

function caption(who: "you" | "bot" | "note", text: string) {
  captions.append(el("p", `cap-${who}`, text));
  while (captions.children.length > 4) captions.firstElementChild?.remove();
}

const call: Call = new Call({
  state(s) {
    orb.dataset.s = s;
    $("#callStatus").textContent = call?.muted && s === "listening" ? t("muted") : t(STATE_KEY[s]);
  },
  level(v) {
    orb.style.setProperty("--lv", v.toFixed(3));
  },
  heard(text) {
    caption("you", text);
    msgs.append(el("div", "me", text));
  },
  async reply(q, spokenLang) {
    if (LANG_LABEL[spokenLang]) $("#callLang").textContent = LANG_LABEL[spokenLang] ?? "";
    const a = await fetchAnswer(q, { voice: true, speakLang: spokenLang });
    renderAnswer(q, a);
    if (MODE) {
      const { desk, book } = wants(a);
      for (const [sel, on] of [["[data-call-desk]", desk], ["[data-call-book]", book]] as const) {
        const b = $(sel);
        b.classList.remove("ping");
        if (on) requestAnimationFrame(() => b.classList.add("ping"));
      }
    }
    caption("bot", a.speech ?? a.text.replace(/\[\d+\]/g, ""));
    return { audio: a.audio, speech: a.speech };
  },
  problem(kind) {
    caption("note", t(kind === "mic" ? "micBlocked" : kind === "cap" ? "voiceCap" : kind === "stt" ? "voiceErr" : "netErr"));
  },
});

function startCall() {
  const started = Date.now();
  captions.replaceChildren();
  caption("bot", t("greet"));
  void call.start(`/api/tts/greet-${MODE ? `${MODE}-` : ""}${lang}`);
  if (callTimer) clearInterval(callTimer);
  callTimer = window.setInterval(() => {
    const s = Math.floor((Date.now() - started) / 1000);
    $("#clock").textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }, 1000);
}

function stopCall() {
  if (callTimer) clearInterval(callTimer);
  callTimer = null;
  if (call.state !== "off") call.stop();
}

orb.onclick = () => call.interrupt();
$("#mute").onclick = () => {
  call.muted = !call.muted;
  $("#mute").classList.toggle("on", call.muted);
  $("#callStatus").textContent = call.muted ? t("muted") : t(STATE_KEY[call.state]);
};
$("#speaker").onclick = () => {
  call.speakerOff = !call.speakerOff;
  $("#speaker").classList.toggle("off", call.speakerOff);
  if (call.speakerOff) call.interrupt();
};

for (const b of $$("[data-l]"))
  b.onclick = () => {
    lang = b.dataset.l === "zh" ? "zh" : "en";
    localStorage.setItem("tt-lang", lang);
    if (msgs.querySelector(".me") === null) msgs.replaceChildren();
    paint();
  };
for (const b of $$("[data-go]"))
  b.onclick = () => {
    if (b.dataset.go === "call") call.prime();
    go(b.dataset.go ?? "home");
  };
for (const b of $$("[data-ask]")) b.onclick = () => send(t(b.dataset.ask as keyof (typeof T)["en"]));
const fit = (box: HTMLTextAreaElement) => {
  box.style.height = "40px";
  box.style.height = `${Math.min(box.scrollHeight, 136)}px`;
};
for (const f of $$<HTMLFormElement>("[data-form]")) {
  const box = $<HTMLTextAreaElement>("textarea", f);
  box.oninput = () => fit(box);
  box.onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      f.requestSubmit();
    }
  };
  f.onsubmit = (e) => {
    e.preventDefault();
    const q = box.value;
    box.value = "";
    fit(box);
    void send(q);
  };
}
// Which buttons an answer points the guest to. Every button the assistant names must exist on screen.
const DESK_HINT = /front desk["”]? button|“?转前台”?按钮|点.{0,3}转前台/i;
const BOOK_HINT = /book a room["”]? button|"book a room"|“?订房”?按钮|点.{0,3}订房/i;
function wants(a: Answer): { desk: boolean; book: boolean } {
  return { desk: Boolean(a.handoff) || DESK_HINT.test(a.text), book: Boolean(a.booking) || BOOK_HINT.test(a.text) };
}

function actionButton(kind: "desk" | "book"): HTMLButtonElement {
  const b = el("button", "deskbtn", kind === "desk" ? `🛎️ ${t("desk")}` : `🛏️ ${t("book")}`);
  b.type = "button";
  b.onclick = () => (kind === "desk" ? openDesk() : openBook());
  return b;
}

const ROOM_KEYS: Record<string, keyof (typeof T)["en"]> = { any: "bookAny", double: "bookDouble", twin: "bookTwin", boutique: "bookBoutique", deluxe: "bookDeluxe", suite: "bookSuite" };
const roomLabel = (v: string | undefined) => t(ROOM_KEYS[v ?? "any"] ?? "bookAny");

function openBook() {
  const dlg = $<HTMLDialogElement>("#book");
  if (!dlg) return;
  const form = $<HTMLFormElement>("form", dlg);
  form.reset();
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const date = $<HTMLInputElement>("input[name=date]", form);
  date.min = today;
  date.value = today;
  dlg.showModal();
}

// Bagong House: "transfer to front desk". No name, ID or phone field, by design (red line).
function openDesk() {
  const dlg = $<HTMLDialogElement>("#desk");
  if (!dlg) return;
  const form = $<HTMLFormElement>("form", dlg);
  form.reset();
  const lastQ = [...history].reverse().find((h) => h.role === "user")?.content ?? "";
  $<HTMLTextAreaElement>("textarea", form).value = lastQ;
  dlg.showModal();
}

async function sendDesk(room: string, note: string, booking?: Record<string, string>) {
  go("chat");
  for (const quick of $$(".quick", msgs)) quick.remove();
  if (booking) {
    const summary =
      lang === "zh"
        ? `订房：${booking.date} 入住，${booking.nights} 晚，${booking.guests} 位，${roomLabel(booking.roomType)}${note ? `。${note}` : ""}`
        : `Book a room: ${booking.date}, ${booking.nights} night(s), ${booking.guests} guest(s), ${roomLabel(booking.roomType)}${note ? `. ${note}` : ""}`;
    msgs.append(el("div", "me", summary));
  } else if (note) msgs.append(el("div", "me", note));
  const card = el("div", "bot desk-status");
  const line = el("div", "desk-line", t("deskSent").replace("{room}", room ? (lang === "zh" ? `（${room} 房）` : ` (room ${room})`) : ""));
  card.append(line);
  msgs.append(card);
  scrollDown();
  try {
    const res = await fetch("/api/handoff", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ room, note, lang, turns: history.slice(-6), ...(booking ? { kind: "booking", booking } : {}) }) });
    if (res.status === 429) {
      line.textContent = t("deskBusy");
      return;
    }
    if (!res.ok) throw new Error(String(res.status));
    const { id } = (await res.json()) as { id: string };
    let seen = "";
    const started = Date.now();
    const poll = window.setInterval(async () => {
      if (Date.now() - started > 60 * 60_000) return clearInterval(poll);
      const r = await fetch(`/api/handoff/${id}`).catch(() => null);
      if (!r?.ok) return;
      const h = (await r.json()) as { status: string; reply: string };
      card.dataset.s = h.status;
      if (h.status === "on-it") line.textContent = t("deskOnIt");
      if (h.status === "done") line.textContent = t("deskDone");
      if (h.reply && h.reply !== seen) {
        seen = h.reply;
        const reply = el("div", "bot staff");
        reply.append(el("b", undefined, `🛎️ ${t("deskReply")}`), el("div", undefined, h.reply));
        msgs.append(reply);
        scrollDown();
      }
      if (h.status === "done") clearInterval(poll);
    }, 3000);
  } catch {
    line.textContent = t("deskErr");
  }
}

if (MODE) {
  for (const b of $$("[data-desk]")) b.onclick = () => openDesk();
  for (const b of $$("[data-book]")) b.onclick = () => openBook();
  // On the voice call: the same two buttons. Tapping one ends the call and opens the form.
  const fromCall = (open: () => void) => () => {
    go("chat");
    open();
  };
  $("[data-call-desk]").onclick = fromCall(openDesk);
  $("[data-call-book]").onclick = fromCall(openBook);
  const bookDlg = $<HTMLDialogElement>("#book");
  const bookForm = $<HTMLFormElement>("form", bookDlg);
  $("[data-cancel]", bookDlg).onclick = () => bookDlg.close();
  bookForm.onsubmit = (e) => {
    e.preventDefault();
    const d = new FormData(bookForm);
    bookDlg.close();
    const booking = { date: String(d.get("date") ?? ""), nights: String(d.get("nights") ?? "1"), guests: String(d.get("guests") ?? "1"), roomType: String(d.get("roomType") ?? "any") };
    void sendDesk(String(d.get("room") ?? "").trim(), String(d.get("note") ?? "").trim(), booking);
  };
  const dlg = $<HTMLDialogElement>("#desk");
  const form = $<HTMLFormElement>("form", dlg);
  $("[data-cancel]", dlg).onclick = () => dlg.close();
  form.onsubmit = (e) => {
    e.preventDefault();
    const data = new FormData(form);
    dlg.close();
    void sendDesk(String(data.get("room") ?? "").trim(), String(data.get("note") ?? "").trim());
  };
}
if (judge) document.body.append(el("div", "judge", "judge mode"));
addEventListener("hashchange", route);
paint();
route();
