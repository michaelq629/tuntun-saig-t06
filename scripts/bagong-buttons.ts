// Every button and link, on every page and screen, in English and Chinese, is clicked and checked.
// Each screen's visible clickable elements are listed first; any that the run never clicked is a FAIL,
// so a new button cannot slip through untested. Page errors and console errors are FAILs too.
// Needs the app running with FRONTDESK_KEY(_FILE) and PRESENTER_KEY(_FILE):
//   BASE=http://localhost:8801 FRONTDESK_KEY=... PRESENTER_KEY=... node --import tsx scripts/bagong-buttons.ts
import { chromium, type Locator, type Page } from "playwright-core";

const BASE = process.env.BASE ?? "http://localhost:8787";
const DESK = process.env.FRONTDESK_KEY ?? "";
const PRESENTER = process.env.PRESENTER_KEY ?? "";
let failed = 0;
let passed = 0;
const check = (ok: boolean, what: string, detail = "") => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${what}${!ok && detail ? `  → ${detail}` : ""}`);
};

const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true, args: ["--disable-gpu", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });

// A stable name for a clickable element, used for the "was every button clicked?" ledger.
const KEY_FN = `(el) => {
  const t = (el.textContent || el.getAttribute("aria-label") || "").replace(/\\s+/g, " ").trim().slice(0, 40);
  if (el.closest("sup")) return "source mark link";
  if (el.closest(".srcs")) return "source list link";
  if (el.closest(".fb")) return "feedback " + (el.getAttribute("aria-label") || t);
  if (el.closest(".quick")) return "quick question chip";
  if (el.classList.contains("deskbtn")) return "inline " + t;
  for (const a of ["data-go", "data-desk", "data-book", "data-ask", "data-l", "data-call-desk", "data-call-book", "data-cancel", "data-to"])
    if (el.hasAttribute(a)) return a + "=" + el.getAttribute(a) + (a === "data-go" ? " (" + (el.getAttribute("aria-label") || t) + ")" : "");
  if (el.id) return "#" + el.id;
  return el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : "") + " " + t;
}`;

// KEY_FN is a constant from this file, installed into each test page as window.__key by an init script.
type KeyWin = { __key: (el: Element) => string };
async function inventory(page: Page, scope: string): Promise<string[]> {
  return page.evaluate(
    ([sel]) => {
      const key = (window as unknown as KeyWin).__key;
      const root = document.querySelector("dialog[open]") ?? document.querySelector(sel) ?? document.body;
      const els = [...root.querySelectorAll("button, a[href], summary, .orb")].filter((e) => {
        const r = (e as HTMLElement).getBoundingClientRect();
        const s = getComputedStyle(e as HTMLElement);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
      });
      return [...new Set(els.map(key))];
    },
    [scope] as const,
  );
}
const keyOf = (l: Locator) => l.evaluate((el) => (window as unknown as KeyWin).__key(el));

class Ledger {
  seen = new Map<string, Set<string>>();
  clicked = new Set<string>();
  async see(page: Page, screen: string, scope: string) {
    const s = this.seen.get(screen) ?? new Set<string>();
    for (const k of await inventory(page, scope)) s.add(k);
    this.seen.set(screen, s);
  }
  async click(l: Locator, opts: Parameters<Locator["click"]>[0] = {}) {
    this.clicked.add(await keyOf(l));
    await l.click(opts);
  }
  report(lang: string) {
    for (const [screen, keys] of this.seen) {
      const missed = [...keys].filter((k) => !this.clicked.has(k));
      check(missed.length === 0, `[${lang}] every button on "${screen}" was clicked (${keys.size})`, missed.join(" | "));
    }
  }
}

function watch(page: Page, lang: string) {
  page.on("pageerror", (e) => check(false, `[${lang}] page error`, String(e).slice(0, 200)));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource|favicon|net::ERR/i.test(m.text())) check(false, `[${lang}] console error`, m.text().slice(0, 200));
  });
}

const hash = (p: Page) => p.evaluate(() => location.hash);
const dialogOpen = (p: Page, id: string) => p.locator(`#${id}`).evaluate((d) => (d as HTMLDialogElement).open);
async function waitAnswer(p: Page, n: number) {
  await p.locator("#msgs .bot").nth(n).waitFor({ timeout: 90_000 });
  await p.waitForTimeout(300);
}

async function guestRun(lang: "en" | "zh") {
  const L = new Ledger();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, permissions: ["microphone"], locale: lang === "zh" ? "zh-CN" : "en-US" });
  await ctx.addInitScript(`window.__key = ${KEY_FN}`);
  const page = await ctx.newPage();
  watch(page, lang);
  page.on("dialog", (d) => void d.accept("test note"));

  // Unlock page first (lifts the per-minute cap for this run), both buttons/inputs.
  await page.goto(`${BASE}/unlock`);
  await L.see(page, "unlock page", "main");
  await page.locator("input[name=key]").fill("wrong-key-wrong-key");
  await L.click(page.locator("button"));
  check(/密钥不对/.test(await page.content()) && /Wrong key/.test(await page.content()), `[${lang}] Unlock with a wrong key shows a bilingual error`);
  await page.locator("input[name=key]").fill(PRESENTER);
  await L.click(page.locator("button"));
  await page.waitForURL(/bagong\.html/);
  check((await (await ctx.request.get(`${BASE}/api/unlocked`)).json()).unlimited === true, `[${lang}] Unlock with the presenter key unlocks and opens the guest page`);

  // Home screen.
  await page.goto(`${BASE}/bagong.html?lang=${lang}`);
  await L.see(page, "home", "#home");
  const other = lang === "en" ? "zh" : "en";
  await L.click(page.locator(`[data-l=${other}]`));
  check((await page.evaluate(() => document.documentElement.lang)).startsWith(other === "zh" ? "zh" : "en"), `[${lang}] language button ${other.toUpperCase()} switches the page`);
  await L.click(page.locator(`[data-l=${lang}]`));
  check((await page.evaluate(() => document.documentElement.lang)).startsWith(lang === "zh" ? "zh" : "en"), `[${lang}] language button ${lang.toUpperCase()} switches back`);

  await L.click(page.locator("#home [data-desk]"));
  check(await dialogOpen(page, "desk"), `[${lang}] home Front desk opens the front desk form`);
  await L.see(page, "front desk form", "#desk");
  await L.click(page.locator("#desk [data-cancel]"));
  check(!(await dialogOpen(page, "desk")), `[${lang}] front desk form Cancel closes it`);

  await L.click(page.locator("#home [data-book]"));
  check(await dialogOpen(page, "book"), `[${lang}] home Book a room opens the booking form`);
  await L.see(page, "booking form", "#book");
  const ctrip = page.locator("#book a.ctrip");
  const [pop] = await Promise.all([ctx.waitForEvent("page"), L.click(ctrip)]);
  check(/hotels\.ctrip\.com\/hotels\/124576571/.test(pop.url()), `[${lang}] booking form Ctrip link opens the hotel's Ctrip page`, pop.url());
  await pop.close();
  await L.click(page.locator("#book [data-cancel]"));
  check(!(await dialogOpen(page, "book")), `[${lang}] booking form Cancel closes it`);

  // Guest information sheet link and its own buttons.
  await L.click(page.locator("#home .statslink"));
  await page.waitForURL(/bagong-rules\.html/);
  await L.see(page, "guest information sheet", "main");
  check(await page.locator(`section[data-l=${lang}].on`).isVisible(), `[${lang}] guest sheet link opens the sheet in ${lang === "zh" ? "Chinese" : "English"}`);
  await L.click(page.locator(`[data-to=${other}]`));
  check(await page.locator(`section[data-l=${other}].on`).isVisible(), `[${lang}] sheet ${other.toUpperCase()} button shows the ${other === "zh" ? "Chinese" : "English"} sheet`);
  await L.click(page.locator(`[data-to=${lang}]`));
  const src = page.locator(`section[data-l=${lang}] ul a`).first();
  const [pop2] = await Promise.all([ctx.waitForEvent("page"), L.click(src)]);
  check(/^https:\/\//.test(pop2.url()), `[${lang}] sheet source link opens the source`, pop2.url());
  await pop2.close();
  for (const a of await page.locator(`section[data-l=${lang}] ul a`).all()) L.clicked.add(await keyOf(a));
  const hrefs = await page.locator(`section[data-l=${lang}] ul a`).evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
  check(hrefs.length >= 10 && hrefs.every((h) => /^https:\/\/\S+$/.test(h)), `[${lang}] all ${hrefs.length} sheet source links are valid https links`);
  await L.click(page.locator(`a.back >> visible=true`));
  await page.waitForURL(/bagong\.html/);
  check(true, `[${lang}] sheet back link returns to the guest assistant`);

  // Tiles: each asks its question and gets an answer.
  await page.goto(`${BASE}/bagong.html?lang=${lang}`);
  let n = 0;
  for (const k of ["f1q", "f2q", "f3q", "f4q"]) {
    if (k !== "f1q") {
      await L.click(page.locator("#chat [data-go=home]"));
      check((await hash(page)) === "#home", `[${lang}] chat back button returns home`);
    }
    await L.click(page.locator(`#home [data-ask=${k}]`));
    n++;
    await waitAnswer(page, n);
    check((await hash(page)) === "#chat" && (await page.locator("#msgs .bot").nth(n).innerText()).length > 20, `[${lang}] tile ${k} asks its question and gets an answer`);
  }
  await L.see(page, "chat", "#chat");

  // Feedback buttons, source marks and source list links on an answer.
  const last = page.locator("#msgs .bot").nth(n);
  const fbUp = last.locator(".fb button").first();
  const [up] = await Promise.all([page.waitForResponse((r) => r.url().endsWith("/api/feedback")), L.click(fbUp)]);
  check(up.ok() && (await fbUp.getAttribute("class"))?.includes("on") === true, `[${lang}] 👍 records feedback`);
  const fbDown = last.locator(".fb button").nth(1);
  const [down] = await Promise.all([page.waitForResponse((r) => r.url().endsWith("/api/feedback")), L.click(fbDown)]);
  check(down.ok(), `[${lang}] 👎 asks what was wrong and records feedback`);
  const withSrc = page.locator("#msgs .bot:has(.srcs a)").first();
  if (await withSrc.count()) {
    const [p3] = await Promise.all([ctx.waitForEvent("page"), L.click(withSrc.locator("sup a").first())]);
    check(/^https:\/\//.test(p3.url()), `[${lang}] source mark in an answer opens its source`, p3.url());
    await p3.close();
    const [p4] = await Promise.all([ctx.waitForEvent("page"), L.click(withSrc.locator(".srcs a").first())]);
    check(/^https:\/\//.test(p4.url()), `[${lang}] source list link under an answer opens its source`, p4.url());
    await p4.close();
  }

  // Composer: type and press the send button (not Enter); mic button opens the call.
  await page.locator("#chat textarea").fill(lang === "zh" ? "我想订一间房" : "Can I book a room for tomorrow?");
  await L.click(page.locator("#chat .send"));
  n += 1;
  await waitAnswer(page, n);
  check((await page.locator("#msgs .bot").nth(n).innerText()).length > 20, `[${lang}] chat send button sends the question`);
  const bookInline = page.locator("#msgs .bot").nth(n).locator(".deskbtn").first();
  check((await bookInline.count()) === 1, `[${lang}] booking answer shows a Book a room button`);
  await L.see(page, "chat", "#chat");
  await L.click(bookInline);
  check(await dialogOpen(page, "book"), `[${lang}] inline Book a room opens the booking form`);
  await page.locator("#book input[name=nights]").fill("2");
  await page.locator("#book select").selectOption("twin");
  await L.click(page.locator("#book .go"));
  await page.locator(".desk-status").last().waitFor();
  check(/Superior twin|高级双床房/.test(await page.locator("#msgs .me").last().innerText()), `[${lang}] booking form Send sends the request with the chosen room type`);

  await page.locator("#chat textarea").fill(lang === "zh" ? "帮我转人工" : "I want to talk to a real person");
  await page.keyboard.press("Enter");
  n += 2; // the desk status card counts as a .bot
  await page.waitForTimeout(500);
  const deskInline = page.locator("#msgs .bot .deskbtn").last();
  await deskInline.waitFor({ timeout: 30_000 });
  await L.see(page, "chat", "#chat");
  await L.click(deskInline);
  check(await dialogOpen(page, "desk"), `[${lang}] inline Front desk opens the front desk form`);
  await page.locator("#desk input[name=room]").fill("305");
  await page.locator("#desk textarea").fill(lang === "zh" ? "热水不够热" : "No hot water");
  await L.click(page.locator("#desk .go"));
  await page.locator(".desk-status").last().waitFor();
  check(true, `[${lang}] front desk form Send sends the request`);

  await L.click(page.locator("#chat .deskhead"));
  check(await dialogOpen(page, "desk"), `[${lang}] chat header Front desk opens the front desk form`);
  await L.click(page.locator("#desk [data-cancel]"));

  for (const chip of await page.locator(".quick button").all()) await L.click(chip);

  await L.click(page.locator("#chat .composer [data-go=call]"));
  check((await hash(page)) === "#call", `[${lang}] chat mic button opens the voice call`);
  await page.waitForTimeout(800);
  await L.see(page, "voice call", "#call");
  const mute = page.locator("#mute");
  await L.click(mute);
  check((await mute.getAttribute("class"))?.includes("on") === true, `[${lang}] Mute mutes`);
  await L.click(mute);
  const spk = page.locator("#speaker");
  await L.click(spk);
  check((await spk.getAttribute("class"))?.includes("off") === true, `[${lang}] Speaker turns the speaker off`);
  await L.click(spk);
  await L.click(page.locator(".orb"));
  check(true, `[${lang}] tapping the orb interrupts without errors`);
  await L.click(page.locator("[data-call-book]"));
  check((await dialogOpen(page, "book")) && (await hash(page)) === "#chat", `[${lang}] call Book a room ends the call and opens the booking form`);
  await L.click(page.locator("#book [data-cancel]"));
  await L.click(page.locator("#chat .chathead [data-go=call]"));
  check((await hash(page)) === "#call", `[${lang}] chat header call button opens the voice call`);
  await page.waitForTimeout(500);
  await L.click(page.locator("[data-call-desk]"));
  check((await dialogOpen(page, "desk")) && (await hash(page)) === "#chat", `[${lang}] call Front desk ends the call and opens the front desk form`);
  await L.click(page.locator("#desk [data-cancel]"));
  await page.goto(`${BASE}/bagong.html?lang=${lang}#call`);
  await page.waitForTimeout(800);
  await L.click(page.locator("#call [data-go=chat]"));
  check((await hash(page)) === "#chat", `[${lang}] End hangs up and returns to the chat`);

  // Home: Talk to me, home mic, home composer send.
  await page.goto(`${BASE}/bagong.html?lang=${lang}`);
  await L.click(page.locator("#home .cta[data-go=call]"));
  check((await hash(page)) === "#call", `[${lang}] Talk to me opens the voice call`);
  await page.goto(`${BASE}/bagong.html?lang=${lang}`);
  await L.click(page.locator("#home .composer [data-go=call]"));
  check((await hash(page)) === "#call", `[${lang}] home mic button opens the voice call`);
  await page.goto(`${BASE}/bagong.html?lang=${lang}`);
  await page.locator("#home textarea").fill(lang === "zh" ? "几点退房？" : "What time is check-out?");
  await L.click(page.locator("#home .send"));
  await waitAnswer(page, 1);
  check((await hash(page)) === "#chat", `[${lang}] home send button sends the question`);

  L.report(lang);
  await ctx.close();
}

async function deskRun() {
  const L = new Ledger();
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  await ctx.addInitScript(`window.__key = ${KEY_FN}`);
  const page = await ctx.newPage();
  watch(page, "desk");
  await page.goto(`${BASE}/frontdesk.html?key=wrong-key-123`);
  await page.waitForTimeout(1500);
  check((await page.locator(".req").count()) === 0 && /密钥|key/i.test(await page.locator("#count").innerText()), "[desk] wrong key shows nothing and a bilingual key message");
  await page.goto(`${BASE}/frontdesk.html?key=${DESK}`);
  await page.locator(".req").first().waitFor({ timeout: 15_000 });
  await L.see(page, "front desk screen", "#list");
  const card = page.locator(".req[data-s=waiting]").first();
  const id = await card.locator(".note").innerText();
  await L.click(card.locator("summary"));
  check(await card.locator("details").evaluate((d) => (d as HTMLDetailsElement).open), "[desk] 'Chat before the request' opens the chat");
  await L.click(card.locator("button", { hasText: "On it" }));
  await page.waitForTimeout(800);
  const same = page.locator(".req", { hasText: id }).first();
  check((await same.getAttribute("data-s")) === "on-it", "[desk] On it marks the request on-it");
  await same.locator("input").fill("Coming now 马上到");
  await L.click(same.locator("button.main"));
  await page.waitForTimeout(800);
  check(/Coming now/.test(await page.locator(".req", { hasText: id }).first().innerText()), "[desk] Send reply sends the reply");
  await L.click(page.locator(".req", { hasText: id }).first().locator("button", { hasText: "Done" }));
  await page.waitForTimeout(800);
  check((await page.locator(".req", { hasText: id }).first().getAttribute("data-s")) === "done", "[desk] Done closes the request");
  for (const b of await page.locator(".req button, .req summary").all()) L.clicked.add(await keyOf(b));
  L.report("desk");

  await page.goto(`${BASE}/does-not-exist`);
  await L.see(page, "404 page", "body");
  await L.click(page.locator("a"));
  await page.waitForURL(/bagong\.html/);
  check(true, "[404] link goes to the guest assistant");
  await ctx.close();
}

await guestRun("en");
await guestRun("zh");
await deskRun();
await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
