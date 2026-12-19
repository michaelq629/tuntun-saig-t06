// Front desk admin for the Bagong House guest assistant: today's numbers on top, the guest
// hand-off queue below. Chinese first; EN is a view toggle. Opens with the admin PIN.
type Turn = { role: "user" | "assistant"; content: string };
type Req = { id: string; ts: number; room: string; note: string; lang: string; turns: Turn[]; status: "waiting" | "on-it" | "done"; reply: string; kind?: "desk" | "booking" };
type Today = { since: number; questions: number; directPct: number | null; handoffs: number; p50ms: number };
type Lang = "zh" | "en";

const zh = {
  title: "巴公房子前台后台",
  sub: "住客助手今日数据和转前台请求",
  pinTitle: "输入前台 PIN",
  pinLabel: "PIN",
  pinGo: "打开前台后台",
  pinWrong: "PIN 不对，请再试一次。",
  offline: "连不上服务器，请检查网络后刷新。",
  back: "← 回到住客助手",
  today: "今日",
  sQ: "住客提问",
  sD: "助手直接答复",
  sH: "转前台",
  sT: "回复用时（中位数）",
  tipQ: "今天 0 点（北京时间）起，住客在助手里提的问题条数，文字和语音都算。",
  tipD: "今天的提问中，助手自己答完、没有转人工也没有拒答的比例 = 直接答复条数 ÷ 提问条数。",
  tipH: "今天 0 点起住客点“转前台”或“订房”发来的请求数，含已处理的。",
  tipT: "今天每条答复从收到问题到答复生成的用时，从小到大排在正中间的那一条。",
  queue: "转前台请求",
  fOpen: "待处理",
  fAll: "全部",
  waiting: "待处理",
  "on-it": "处理中",
  done: "已完成",
  nWaiting: "{n} 条待处理",
  room: "{r} 房",
  noRoom: "未填房间号",
  booking: "订房",
  noNote: "（住客点了转前台，没有留言）",
  chat: "请求前的对话（{n} 条）",
  guest: "住客：",
  bot: "助手：",
  sent: "已回复住客：",
  replyPh: "回复住客，会显示在住客手机上",
  send: "发送回复",
  onIt: "处理中",
  finish: "完成",
  guestLang: { zh: "中文", en: "英文" } as Record<string, string>,
  emptyOpen: "现在没有待处理的请求，新请求会自动出现在这里。",
  emptyAll: "还没有请求，新请求会自动出现在这里。",
  noData: "–",
};
const en: typeof zh = {
  title: "Bagong House front desk",
  sub: "Today's guest assistant numbers and hand-off requests",
  pinTitle: "Enter the front desk PIN",
  pinLabel: "PIN",
  pinGo: "Open front desk admin",
  pinWrong: "Wrong PIN. Please try again.",
  offline: "Can't reach the server. Check the network and reload.",
  back: "← Back to the guest assistant",
  today: "Today",
  sQ: "Guest questions",
  sD: "Answered by the assistant",
  sH: "Sent to front desk",
  sT: "Reply time (median)",
  tipQ: "Questions guests asked the assistant since midnight Beijing time, typed or spoken.",
  tipD: "Share of today's questions the assistant answered itself, without a hand-off or refusal = direct answers ÷ questions.",
  tipH: "Requests guests sent with \"Front desk\" or \"Book a room\" since midnight, including handled ones.",
  tipT: "Time from receiving a question to the reply being ready, middle value of today's replies.",
  queue: "Front desk requests",
  fOpen: "Open",
  fAll: "All",
  waiting: "Waiting",
  "on-it": "On it",
  done: "Done",
  nWaiting: "{n} waiting",
  room: "Room {r}",
  noRoom: "No room number",
  booking: "Booking",
  noNote: "(Guest tapped Front desk without a note)",
  chat: "Chat before the request ({n})",
  guest: "Guest: ",
  bot: "Assistant: ",
  sent: "Sent to guest: ",
  replyPh: "Reply to the guest, shown on their phone",
  send: "Send reply",
  onIt: "On it",
  finish: "Done",
  guestLang: { zh: "Chinese", en: "English" },
  emptyOpen: "No open requests. New ones appear here automatically.",
  emptyAll: "No requests yet. New ones appear here automatically.",
  noData: "–",
};
const T = { zh, en };

const $ = <E extends HTMLElement>(s: string) => document.querySelector(s) as E;
const store = {
  get: (k: string) => {
    try {
      return sessionStorage.getItem(k) ?? localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string, session = false) => {
    try {
      (session ? sessionStorage : localStorage).setItem(k, v);
    } catch {
      /* private mode: keep in memory only */
    }
  },
};
let lang: Lang = new URLSearchParams(location.search).get("lang") === "en" || store.get("tt-admin-lang") === "en" ? "en" : "zh";
let pin = store.get("tt-admin-pin") ?? "";
let filter: "open" | "all" = "open";
let requests: Req[] = [];
let today: Today | null = null;
const drafts = new Map<string, string>();
const t = () => T[lang];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function applyLang() {
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  document.title = t().title;
  for (const e of document.querySelectorAll<HTMLElement>("[data-t]")) e.textContent = String(t()[e.dataset.t as keyof typeof zh] ?? "");
  for (const e of document.querySelectorAll<HTMLElement>("[data-tipkey]")) e.dataset.tip = String(t()[e.dataset.tipkey as keyof typeof zh] ?? "");
  for (const b of document.querySelectorAll<HTMLElement>("[data-l]")) b.classList.toggle("on", b.dataset.l === lang);
  drawToday();
  drawList();
}

const headers = () => ({ "content-type": "application/json", "x-admin-pin": pin });

async function api(path: string, init: RequestInit = {}): Promise<Response | null> {
  return fetch(path, { ...init, headers: headers() }).catch(() => null);
}

function drawToday() {
  if (!today) return;
  const d = new Date(today.since + 8 * 3600_000);
  $("#day").textContent = lang === "zh" ? `${d.getUTCMonth() + 1}月${d.getUTCDate()}日` : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  $("#sQ").textContent = String(today.questions);
  $("#sD").textContent = today.directPct === null ? t().noData : `${today.directPct}%`;
  $("#sH").textContent = String(today.handoffs);
  $("#sT").textContent = today.questions ? `${today.p50ms < 100 ? "<0.1" : (today.p50ms / 1000).toFixed(1)} ${lang === "zh" ? "秒" : "s"}` : t().noData;
}

async function act(id: string, body: Record<string, string>) {
  await api(`/api/frontdesk/${id}`, { method: "POST", body: JSON.stringify(body) });
  await load();
}

function card(r: Req): HTMLElement {
  const L = t();
  const c = el("article", "req");
  c.dataset.s = r.status;
  const hd = el("div", "hd");
  const where = r.room ? L.room.replace("{r}", r.room) : L.noRoom;
  const time = new Date(r.ts).toLocaleTimeString(lang === "zh" ? "zh-CN" : "en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Shanghai" });
  hd.append(el("span", "room", r.kind === "booking" ? `${L.booking} · ${where}` : where), el("span", "st", L[r.status]), el("span", "when", `${time} · ${L.guestLang[r.lang] ?? r.lang}`));
  c.append(hd, el("p", "note", r.note || L.noNote));
  if (r.turns.length) {
    const d = el("details");
    d.append(el("summary", undefined, L.chat.replace("{n}", String(r.turns.length))));
    for (const turn of r.turns) {
      const p = el("p");
      p.append(el("b", undefined, turn.role === "user" ? L.guest : L.bot), turn.content);
      d.append(p);
    }
    c.append(d);
  }
  if (r.reply) c.append(el("div", "sent", `${L.sent}${r.reply}`));
  const row = el("div", "act");
  const input = el("input");
  input.placeholder = L.replyPh;
  input.setAttribute("aria-label", L.replyPh);
  input.value = drafts.get(r.id) ?? "";
  input.oninput = () => drafts.set(r.id, input.value);
  const send = el("button", "primary", L.send);
  send.type = "button";
  send.onclick = () => {
    if (!input.value.trim()) return input.focus();
    drafts.delete(r.id);
    void act(r.id, { reply: input.value.trim(), status: r.status === "waiting" ? "on-it" : r.status });
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter") send.click();
  };
  row.append(input, send);
  if (r.status === "waiting") {
    const on = el("button", undefined, L.onIt);
    on.type = "button";
    on.onclick = () => void act(r.id, { status: "on-it" });
    row.append(on);
  }
  if (r.status !== "done") {
    const done = el("button", undefined, L.finish);
    done.type = "button";
    done.onclick = () => void act(r.id, { status: "done" });
    row.append(done);
  }
  c.append(row);
  return c;
}

function drawList() {
  const waiting = requests.filter((r) => r.status === "waiting").length;
  $("#count").textContent = waiting ? t().nWaiting.replace("{n}", String(waiting)) : "";
  const shown = filter === "open" ? requests.filter((r) => r.status !== "done") : requests;
  if (document.activeElement?.tagName === "INPUT" && document.activeElement.closest("#list")) return;
  $("#list").replaceChildren(...(shown.length ? shown.map(card) : [el("p", "empty", filter === "open" ? t().emptyOpen : t().emptyAll)]));
}

async function load(): Promise<number> {
  const [q, s] = await Promise.all([api("/api/frontdesk"), api("/api/admin/today")]);
  if (!q || !s) return 0;
  if (!q.ok || !s.ok) return q.status === 401 || s.status === 401 ? 401 : q.status;
  requests = ((await q.json()) as { requests: Req[] }).requests;
  today = (await s.json()) as Today;
  drawToday();
  drawList();
  return 200;
}

let timer = 0;
function showBoard() {
  $("#gate").hidden = true;
  $("#board").hidden = false;
  clearInterval(timer);
  timer = window.setInterval(() => void load(), 5000);
}

async function tryPin(candidate: string, quiet = false) {
  pin = candidate;
  const status = await load();
  const err = $("#pinErr");
  if (status === 200) {
    store.set("tt-admin-pin", pin, true);
    err.textContent = "";
    showBoard();
    return;
  }
  if (!quiet) err.textContent = status === 401 ? t().pinWrong : t().offline;
}

$("#pinForm").addEventListener("submit", (e) => {
  e.preventDefault();
  void tryPin(($("#pin") as HTMLInputElement).value.trim());
});
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-l]"))
  b.onclick = () => {
    lang = b.dataset.l === "en" ? "en" : "zh";
    store.set("tt-admin-lang", lang);
    applyLang();
  };
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-f]"))
  b.onclick = () => {
    filter = b.dataset.f === "all" ? "all" : "open";
    for (const x of document.querySelectorAll<HTMLElement>("[data-f]")) x.classList.toggle("on", x === b);
    drawList();
  };

applyLang();
if (pin) void tryPin(pin, true);
else ($("#pin") as HTMLInputElement).focus();
