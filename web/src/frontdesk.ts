// Front desk screen for the Bagong House guest assistant: lists "transfer to front desk" requests,
// lets staff mark them on-it / done and reply to the guest's screen. Polls every 3 s.
type Turn = { role: "user" | "assistant"; content: string };
type Req = { id: string; ts: number; room: string; note: string; lang: string; turns: Turn[]; status: "waiting" | "on-it" | "done"; reply: string; kind?: "desk" | "booking" };

const key = new URLSearchParams(location.search).get("key") ?? "";
const headers = { "content-type": "application/json", ...(key ? { "x-frontdesk-key": key } : {}) };
const list = document.querySelector("#list") as HTMLElement;
const count = document.querySelector("#count") as HTMLElement;
const drafts = new Map<string, string>();
let known = new Set<string>();
let first = true;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const STATUS = { waiting: "Waiting 待处理", "on-it": "On it 处理中", done: "Done 已完成" };

async function act(id: string, body: Record<string, string>) {
  await fetch(`/api/frontdesk/${id}`, { method: "POST", headers, body: JSON.stringify(body) });
  await load();
}

function card(r: Req): HTMLElement {
  const c = el("article", "req");
  c.dataset.s = r.status;
  const hd = el("div", "hd");
  if (r.kind === "booking") c.classList.add("booking");
  hd.append(el("span", "room", r.kind === "booking" ? `🛏️ Booking 订房${r.room ? ` · Room ${r.room} 房间` : ""}` : r.room ? `Room ${r.room} 房间` : "Room not given 未填房间号"), el("span", "st", STATUS[r.status]), el("span", "when", `${new Date(r.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · ${r.lang === "zh" ? "中文" : "English"}`));
  c.append(hd, el("p", "note", r.note || "(no note: guest tapped Front desk) （住客点了转前台，没有留言）"));
  if (r.turns.length) {
    const d = el("details");
    d.append(el("summary", undefined, `Chat before the request 请求前的对话 (${r.turns.length})`));
    for (const t of r.turns) {
      const p = el("p");
      p.append(el("b", undefined, t.role === "user" ? "Guest 住客: " : "Assistant 助手: "), t.content);
      d.append(p);
    }
    c.append(d);
  }
  if (r.reply) c.append(el("div", "sent", `Sent to guest 已回复住客: ${r.reply}`));
  const row = el("div", "act");
  const input = el("input");
  input.placeholder = r.lang === "zh" ? "回复住客（住客用中文）… Reply to the guest" : "Reply to the guest (guest wrote in English)… 回复住客";
  input.value = drafts.get(r.id) ?? "";
  input.oninput = () => drafts.set(r.id, input.value);
  const send = el("button", "main", "Send reply 发送");
  send.onclick = () => {
    if (!input.value.trim()) return;
    drafts.delete(r.id);
    void act(r.id, { reply: input.value.trim(), status: r.status === "waiting" ? "on-it" : r.status });
  };
  input.onkeydown = (e) => e.key === "Enter" && send.click();
  row.append(input, send);
  if (r.status === "waiting") {
    const on = el("button", undefined, "On it 处理中");
    on.onclick = () => void act(r.id, { status: "on-it" });
    row.append(on);
  }
  if (r.status !== "done") {
    const done = el("button", undefined, "Done 完成");
    done.onclick = () => void act(r.id, { status: "done" });
    row.append(done);
  }
  c.append(row);
  return c;
}

async function load() {
  const res = await fetch("/api/frontdesk", { headers }).catch(() => null);
  if (!res?.ok) {
    count.textContent = res?.status === 401 ? "Wrong or missing key 密钥错误" : "Offline 离线";
    return;
  }
  const { requests } = (await res.json()) as { requests: Req[] };
  const waiting = requests.filter((r) => r.status === "waiting").length;
  count.textContent = `${waiting} waiting 待处理`;
  document.title = waiting ? `(${waiting}) 前台请求 Front Desk Requests` : "前台请求 Front Desk Requests";
  const fresh = requests.some((r) => !known.has(r.id));
  if (fresh && !first) navigator.vibrate?.(200);
  known = new Set(requests.map((r) => r.id));
  first = false;
  if (document.activeElement?.tagName === "INPUT" && !fresh) return;
  list.replaceChildren(...(requests.length ? requests.map(card) : [el("p", "empty", "No requests yet. This screen checks for new ones every 3 seconds. 暂无请求，本页每 3 秒检查一次新请求。")]));
}

void load();
setInterval(load, 3000);
