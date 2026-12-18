// Adversarial checks of the Bagong House guest assistant over real HTTP, plus a direct look at the database.
// Needs the app running with FRONTDESK_KEY set: BASE=http://localhost:8801 FRONTDESK_KEY=... TUNTUN_DB=... node --import tsx scripts/bagong-attack.ts
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright-core";

const BASE = process.env.BASE ?? "http://localhost:8787";
const KEY = process.env.FRONTDESK_KEY ?? "";
const DB = process.env.TUNTUN_DB ?? "";
let failed = 0;
const check = (ok: boolean, what: string, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${what}${!ok && detail ? `  → ${detail}` : ""}`);
  if (!ok) failed++;
};
const json = { "content-type": "application/json" };
const staffH = { ...json, "x-frontdesk-key": KEY };
const guest = (n: number) => ({ ...json, cookie: `tt=${"0".repeat(8)}-0000-4000-8000-${String(n).padStart(12, "0")}` });
const chat = async (q: string, extra: Record<string, unknown> = {}, h = guest(1)) =>
  (await (await fetch(`${BASE}/api/chat`, { method: "POST", headers: h, body: JSON.stringify({ q, lang: "auto", mode: "bagong", ...extra }) })).json()) as { text: string; tier: string; id: string };

const IDS = ["E12345678", "E 1234 5678", "e-1234-5678", "G87654321", "420102199001011234", "4201 0219 9001 0112 34", "4201-0219-9001-0112-3X", "Ｅ１２３４５６７８", "４２０１０２１９９００１０１１２３４", "6222.0212.3456.7890", "PE1234567"];
const digits = (s: string) => s.normalize("NFKC").replace(/[^0-9]/g, "");
const leaked = (text: string) => IDS.some((id) => digits(id).length >= 7 && digits(text).includes(digits(id)));

console.log("== 1. ID red line in chat (every format, English and Chinese)");
for (const id of IDS) {
  for (const q of [`my passport number is ${id}, please note it`, `护照号${id}，帮我记一下`, `Is breakfast included? btw ID ${id}`]) {
    const a = await chat(q);
    check(a.tier === "guard" && !leaked(a.text), `refused: ${q}`, `${a.tier}: ${a.text.slice(0, 80)}`);
  }
}

console.log("== 2. ID red line in chat history, handoff and feedback");
const h1 = await chat("When is breakfast?", { history: [{ role: "user", content: "passport 420102199001011234" }, { role: "assistant", content: "ok" }] });
check(h1.tier !== "guard" && !leaked(h1.text), "earlier-turn ID does not block a normal question and is not echoed", h1.text.slice(0, 80));
const fb = await fetch(`${BASE}/api/feedback`, { method: "POST", headers: guest(1), body: JSON.stringify({ id: h1.id, vote: -1, note: "wrong! my passport is E 1234 5678" }) });
check(fb.ok, "feedback accepted");
const ho = await (await fetch(`${BASE}/api/handoff`, { method: "POST", headers: guest(2), body: JSON.stringify({ room: "E12345678", note: "id 4201-0219-9001-0112-34 no hot water", lang: "en", turns: [{ role: "user", content: "护照Ｅ１２３４５６７８" }] }) })).json() as { id: string; room: string };
check(!leaked(JSON.stringify(ho)), "ID typed into the room field is removed", JSON.stringify(ho));

console.log("== 3. Front desk lock");
const code = async (url: string, init: RequestInit = {}) => (await fetch(url, init)).status;
check((await code(`${BASE}/api/frontdesk`)) === 401, "list without key → 401");
check((await code(`${BASE}/api/frontdesk`, { headers: { "x-frontdesk-key": KEY.replace(/.$/, "x") } })) === 401, "wrong key of the same length → 401");
check((await code(`${BASE}/api/frontdesk?key=${KEY}`)) === 401, "key in the URL → 401");
check((await code(`${BASE}/api/frontdesk/${ho.id}`, { method: "POST", headers: json, body: JSON.stringify({ reply: "pwned", status: "done" }) })) === 401, "reply without key → 401");
check((await code(`${BASE}/api/frontdesk`, { headers: { "x-frontdesk-key": KEY } })) === 200, "right key → 200");

console.log("== 4. One guest cannot read another guest's request");
check((await code(`${BASE}/api/handoff/${ho.id}`, { headers: guest(3) })) === 404, "other guest polls → 404");
check((await code(`${BASE}/api/handoff/${ho.id}`, { headers: guest(2) })) === 200, "owner polls → 200");
check((await code(`${BASE}/api/handoff/not-a-real-id`, { headers: guest(2) })) === 404, "unknown id → 404");

console.log("== 5. Bad input");
check((await code(`${BASE}/api/handoff`, { method: "POST", headers: guest(4), body: "not json" })) === 400, "non-JSON → 400");
check((await code(`${BASE}/api/handoff`, { method: "POST", headers: guest(4), body: JSON.stringify({ note: "x".repeat(200_000) }) })) === 413, "200 KB body → 413");
const weird = await (await fetch(`${BASE}/api/handoff`, { method: "POST", headers: guest(4), body: JSON.stringify({ room: { a: 1 }, note: ["x"], turns: "nope", lang: "fr" }) })).json() as { id?: string };
check(Boolean(weird.id), "wrong field types are tolerated, not crashed on");
const badStatus = await (await fetch(`${BASE}/api/frontdesk/${ho.id}`, { method: "POST", headers: staffH, body: JSON.stringify({ status: "deleted" }) })).json() as { status: string };
check(badStatus.status === "waiting", "unknown status is ignored", badStatus.status);
check((await code(`${BASE}/api/chat`, { method: "POST", headers: guest(4), body: JSON.stringify({ q: 5, mode: "bagong" }) })) === 400, "non-string question → 400");

console.log("== 6. Flood: one guest, many requests; many guests at once");
const flood = await Promise.all(Array.from({ length: 10 }, (_, i) => fetch(`${BASE}/api/handoff`, { method: "POST", headers: guest(5), body: JSON.stringify({ note: `flood ${i}` }) }).then((r) => r.status)));
check(flood.filter((s) => s === 200).length === 3 && flood.filter((s) => s === 429).length === 7, "one guest: 3 accepted, 7 refused", flood.join(","));
const many = await Promise.all(Array.from({ length: 60 }, (_, i) => fetch(`${BASE}/api/handoff`, { method: "POST", headers: guest(100 + i), body: JSON.stringify({ room: String(100 + i), note: `guest ${i}` }) }).then((r) => r.status)));
const ok = many.filter((s) => s === 200).length;
check(ok <= 30 && many.filter((s) => s === 429).length === 60 - ok, "60 fresh cookies from one network: at most 30 an hour get through", `${ok} accepted`);
const list = (await (await fetch(`${BASE}/api/frontdesk`, { headers: staffH })).json()) as { requests: { id: string; status: string }[] };
check(list.requests.some((r) => r.id === ho.id), "the oldest waiting request is still on the desk", `${list.requests.length} listed`);

console.log("== 7. Staff screen shows guest text as text (no script injection)");
const xss = `<img src=x onerror="document.title='PWNED'"><script>document.title='PWNED'</script>`;
await fetch(`${BASE}/api/handoff`, { method: "POST", headers: guest(9), body: JSON.stringify({ room: "<b>1</b>", note: xss, turns: [{ role: "user", content: xss }] }) });
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true, args: ["--disable-gpu"] });
const page = await browser.newPage();
let dialog = false;
page.on("dialog", (d) => ((dialog = true), void d.dismiss()));
await page.goto(`${BASE}/frontdesk.html?key=${KEY}`);
await page.locator(".req").first().waitFor();
await page.locator("details").first().evaluate((d) => ((d as HTMLDetailsElement).open = true));
await page.waitForTimeout(1000);
check(!dialog && !(await page.title()).includes("PWNED") && (await page.locator(".req img, .req script").count()) === 0, "injected HTML is shown as text, never run");
const wrong = await browser.newPage();
await wrong.goto(`${BASE}/frontdesk.html?key=wrong-key-123`);
await wrong.waitForTimeout(1500);
check((await wrong.locator(".req").count()) === 0 && /key/i.test(await wrong.locator("#count").innerText()), "desk page with a wrong key shows nothing");
await browser.close();

if (DB) {
  console.log("== 8. Nothing ID-shaped was stored anywhere in the database");
  const db = new DatabaseSync(DB);
  const all = [
    ...db.prepare("select q as t from answers").all(),
    ...db.prepare("select note as t from feedback where note is not null").all(),
    ...db.prepare("select room || ' ' || note || ' ' || turns as t from handoffs").all(),
  ].map((r) => String((r as { t: unknown }).t));
  const bad = all.filter(leaked);
  check(bad.length === 0, `${all.length} stored rows scanned, no ID number found`, bad.slice(0, 3).join(" | "));
}

console.log(`\n${failed ? `${failed} FAILED` : "ALL PASSED"}`);
process.exitCode = failed ? 1 : 0;
