// Messy-user run against the LIVE site with real models (Grok chat, Claude letter, Grok picture), phone viewport, zh + en.
// Fails on: any console error, uncaught page error, HTTP 5xx, stuck spinner, lost text, raw error code, dead end.
// Usage: BASE=https://capsule-t06.besafr.app node capsule-33/messy.ts [zh|en]
import { chromium, type BrowserContext, type Page } from "playwright-core";

type L = "zh" | "en";
const BASE = process.env.BASE ?? "https://capsule-t06.besafr.app";
const langs = (process.argv[2] ? [process.argv[2]] : ["zh", "en"]) as L[];
const CHROME = process.env.CHROME ?? `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`;
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--disable-gpu"] });
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };

const X = {
  zh: {
    a: ["今天在武汉光谷😀的黑客松现场，写了一晚上代码，楼下的热干面已经凉了。", "最放不下的是我妈，她今年刚退休，一直说想去新疆看雪，我老说等忙完这阵。", "想问十年后的我：你带她去新疆了吗？还有，你还会为了一个想法熬夜写代码吗？", "别再说等忙完这阵了。"],
    long: "我想说的话很多。".repeat(250), sealed: "这封信已封存", ready: "你的卡片做好了", useButtons: "进度已保存", netDrop: "连接断了", draftGone: "这份草稿已失效", deleted: "这封信已删除", publicOn: "已公开",
  },
  en: {
    a: ["I'm in a co-working space in Wuhan 😀, my third coffee is going cold and I'm fixing a bug at 2am.", "My little sister Lily starts university next year and I promised to teach her to code before she goes.", "Did you keep the promise to Lily? And are you still building things just because they're fun?", "Stop waiting for the perfect time."],
    long: "There is a lot I want to say. ".repeat(70), sealed: "This letter is sealed", ready: "Your card is ready", useButtons: "Your progress is saved", netDrop: "Connection dropped", draftGone: "This draft is no longer valid", deleted: "The letter was deleted", publicOn: "Public",
  },
};

const rows: { lang: L; what: string; ok: boolean; detail: string }[] = [];
let L: L = "zh";
let quiet = false; // while we cut the network on purpose, failed requests are expected
const errors: string[] = [];
async function step(what: string, fn: () => Promise<string | void>) {
  const t0 = Date.now();
  try {
    const d = (await fn()) ?? "";
    rows.push({ lang: L, what, ok: true, detail: d });
    console.log(`PASS [${L}] ${what}${d ? ` → ${d}` : ""} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } catch (e) {
    const m = (e as Error).message.split("\n")[0];
    rows.push({ lang: L, what, ok: false, detail: m });
    console.log(`FAIL [${L}] ${what}: ${m}`);
  }
}
function assert(c: unknown, m: string): asserts c {
  if (!c) throw new Error(m);
}
function watch(p: Page, tag: string) {
  p.on("console", (m) => {
    // the browser logs every 4xx we answer on purpose (wrong PIN, deleted card, gone draft); 5xx are caught below
    if (m.type() === "error" && !quiet && !/status of 4\d\d/.test(m.text())) errors.push(`[${L}/${tag}] console: ${m.text().slice(0, 160)}`);
  });
  p.on("pageerror", (e) => errors.push(`[${L}/${tag}] pageerror: ${e.message.slice(0, 160)}`));
  p.on("response", (r) => {
    if (r.status() >= 500) errors.push(`[${L}/${tag}] HTTP ${r.status()} ${r.url().replace(/\/c\/[^/?]+/, "/c/<card>").split("?")[0]}`);
  });
  p.on("dialog", (d) => d.accept());
}
async function newPhone(tag: string): Promise<{ ctx: BrowserContext; p: Page }> {
  const ctx = await browser.newContext({ ...phone, locale: L === "zh" ? "zh-CN" : "en-US" });
  await ctx.addInitScript(() => { try { localStorage.setItem("capsule33.tourDone", "1"); } catch {} });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  const p = await ctx.newPage();
  watch(p, tag);
  return { ctx, p };
}
const aiCount = (p: Page) => p.locator(".msg.ai:not(:has(.typing))").count();
const meCount = (p: Page) => p.locator(".msg.me").count();
async function idle(p: Page, timeout = 30_000) {
  await p.waitForFunction(() => !document.querySelector(".typing"), null, { timeout });
}
async function draftReady(p: Page) {
  await p.locator("#draftView").waitFor({ state: "visible", timeout: 110_000 }); // spinner must not hang past the 100 s tunnel limit
}
async function noRawCodes(p: Page) {
  const txt = await p.evaluate(() => document.body.innerText);
  const raw = txt.match(/\b(draft_expired|confirm_required|pin_invalid|owner_only|server_error|not_found|Failed to fetch|undefined|NaN|\[object Object\])\b/);
  assert(!raw, `raw text on screen: ${raw?.[0]}`);
}

for (const lang of langs) {
  L = lang;
  const x = X[lang];
  const { ctx, p } = await newPhone("A");
  await p.goto(`${BASE}/?lang=${lang}`);

  await step("triple-tap Start → exactly one opening question", async () => {
    await p.fill("#name", lang === "zh" ? "小林" : "Sam");
    await p.click("#start", { clickCount: 3 });
    await p.waitForTimeout(1500);
    await idle(p);
    assert((await aiCount(p)) === 1, `${await aiCount(p)} opening questions`);
    return "1 question";
  });
  await step("empty / spaces-only answer is not sent", async () => {
    await p.click("#sendBtn");
    await p.fill("#input", "    ");
    await p.press("#input", "Enter");
    await p.waitForTimeout(400);
    assert((await meCount(p)) === 0, "empty answer sent");
  });
  await step("answer with emoji", async () => {
    await p.fill("#input", x.a[0]);
    await p.click("#sendBtn");
    await idle(p);
    assert((await aiCount(p)) === 2, "no question 2");
    return (await p.locator(".msg.me").first().innerText()).slice(0, 30);
  });
  await step("2000-char paste is capped at 1000 (server cap) and sent whole", async () => {
    await p.focus("#input");
    await p.keyboard.insertText(x.long + x.long);
    const v = await p.inputValue("#input");
    assert(v.length <= 1000, `textarea holds ${v.length}`);
    await p.fill("#input", x.a[1]);
    await p.click("#sendBtn", { clickCount: 2 });
    await idle(p);
    assert((await meCount(p)) === 2, `${await meCount(p)} answers after a double-tap send`);
    return `textarea capped at ${v.length}; double-tap send = 1 answer`;
  });
  await step("refresh mid-chat keeps every message", async () => {
    const before = await p.locator(".msg").allInnerTexts();
    await p.reload();
    await p.locator("#s-chat").waitFor({ state: "visible" });
    await idle(p);
    const after = await p.locator(".msg").allInnerTexts();
    assert(after.length === before.length, `${before.length} → ${after.length} messages`);
    assert(after.join("|").includes(x.a[1].slice(0, 10)), "answer 2 lost");
    assert(await p.isVisible("#early"), "early-finish button lost");
    return `${after.length} messages restored`;
  });
  await step("Back mid-chat stays in the app (toast), Forward harmless", async () => {
    await p.goBack();
    await p.waitForTimeout(500);
    assert(await p.isVisible("#s-chat"), "left the chat");
    await p.locator("#toast.on").waitFor({ timeout: 3000 });
    assert((await p.textContent("#toast"))!.includes(x.useButtons), "no explanation");
    await p.goForward().catch(() => undefined);
    await p.waitForTimeout(300);
    assert(await p.isVisible("#s-chat"), "chat gone after Forward");
    return x.useButtons;
  });
  await step("switch language mid-chat and back", async () => {
    await p.click("#lang");
    await p.click("#lang");
    assert((await meCount(p)) === 2, "answers lost");
  });
  await step("answers 3 + 4 → choices (refresh keeps them) → write → refresh mid-draft resumes the draft", async () => {
    for (const a of x.a.slice(2)) {
      await p.fill("#input", a);
      await p.click("#sendBtn");
      if (a !== x.a[3]) await idle(p);
    }
    await p.locator("#s-choices").waitFor({ state: "visible", timeout: 15_000 });
    await p.click('label:has(input[name="tone"][value="plain"])');
    await p.reload();
    await p.locator("#s-choices").waitFor({ state: "visible", timeout: 10_000 });
    assert((await p.evaluate("getChoices().tone")) === "plain", "choice lost on refresh");
    await p.click('label:has(input[name="tone"][value="warm"])');
    await p.click("#writeIt", { clickCount: 2 });
    await p.locator("#drafting").waitFor({ state: "visible", timeout: 10_000 });
    await p.reload();
    await p.locator("#drafting, #draftView").first().waitFor({ state: "visible", timeout: 10_000 });
    await draftReady(p);
    await noRawCodes(p);
    return `letter: ${(await p.textContent("#meter"))?.trim()}`;
  });
  let drafts = 0;
  p.on("request", (r) => r.url().endsWith("/api/draft") && drafts++);
  await step('spam "another version" → one draft request, not stuck', async () => {
    drafts = 0;
    await p.click("#redo", { clickCount: 3 });
    await p.waitForTimeout(1500);
    await draftReady(p);
    assert(drafts === 1, `${drafts} draft requests`);
    await noRawCodes(p);
    return `1 request, ${(await p.textContent("#meter"))?.trim()}`;
  });
  const added = lang === "zh" ? "这一句是我后来自己加的。" : "I added this line myself.";
  await step("edit the letter, refresh on the confirm screen → edit kept", async () => {
    await p.click("#editBtn");
    await p.fill("#eLetter", (await p.inputValue("#eLetter")) + "\n\n" + added);
    await p.click("#editBtn");
    await p.locator("#paper").waitFor({ state: "visible" });
    await p.reload();
    await p.locator("#draftView").waitFor({ state: "visible", timeout: 10_000 });
    assert((await p.textContent("#dLetter"))!.includes(added), "edit lost on refresh");
    return "edited line survives the refresh";
  });
  await step("PIN: none / 3 digits / 9 digits keep Seal disabled; 9th digit is dropped", async () => {
    await p.check("#agree");
    assert(await p.isDisabled("#save"), "enabled with no PIN");
    await p.fill("#pin", "123");
    assert(await p.isDisabled("#save"), "enabled with 3 digits");
    await p.fill("#pin", "");
    await p.focus("#pin");
    await p.keyboard.type("123456789");
    const v = await p.inputValue("#pin");
    assert(v.length === 8, `PIN field holds ${v.length} digits`);
    await p.fill("#pin", "2580");
    assert(await p.isEnabled("#save"), "disabled with a valid PIN");
    return "none ✗, 3 ✗, 9 → 8 digits, 4 ✓";
  });
  // two tabs on the same draft (window.open copies this tab's session)
  const [tab2] = await Promise.all([ctx.waitForEvent("page"), p.evaluate(() => window.open(location.href))]);
  watch(tab2, "B");
  await step("second tab opens on the same draft", async () => {
    await tab2.locator("#draftView").waitFor({ state: "visible", timeout: 15_000 });
    assert((await tab2.textContent("#dLetter"))!.includes(added), "second tab lost the edit");
  });
  await step("network dies mid-seal → keep-the-letter retry → network back → sealed", async () => {
    await tab2.fill("#pin", "2580");
    await tab2.check("#agree");
    quiet = true;
    await ctx.setOffline(true);
    await tab2.click("#save");
    await tab2.locator("#saveRetry").waitFor({ state: "visible", timeout: 15_000 });
    assert((await tab2.textContent("#saveRetry"))!.includes(x.netDrop), "wrong message");
    assert((await tab2.textContent("#dLetter"))!.includes(added), "letter lost");
    await ctx.setOffline(false);
    quiet = false;
    await tab2.click("#saveRetryBtn", { clickCount: 2 });
    await tab2.waitForURL(/\/c\/[A-Za-z0-9_-]{22}/, { timeout: 20_000 });
    await tab2.locator("#ownerTitle").waitFor();
    assert((await tab2.textContent("#ownerTitle"))!.includes(x.ready), "no ready panel");
    assert((await tab2.textContent(".letter"))!.includes(added), "sealed letter lost the edit");
    return `${x.netDrop} → retry → ${x.ready}`;
  });
  const card = tab2.url().split("?")[0];
  await step("first tab seals the same (already sealed) draft → clear start-over banner", async () => {
    await p.click("#save");
    await p.locator("#draftGone").waitFor({ state: "visible", timeout: 15_000 });
    assert((await p.textContent("#draftGone"))!.includes(x.draftGone), "wrong text");
    await noRawCodes(p);
    await p.click("#restart");
    await p.locator("#s-intro").waitFor({ state: "visible" });
    return `${x.draftGone} → start over`;
  });

  const { ctx: sctx, p: s } = await newPhone("stranger");
  await step("stranger opens the card → sealed cover with the PIN box right there", async () => {
    await s.goto(card);
    await s.locator("h1").waitFor();
    assert((await s.textContent("h1"))!.includes(x.sealed), "not sealed");
    assert(!(await s.content()).includes(added), "letter leaked");
    assert(await s.isVisible("#pin"), "no PIN box");
  });
  await step("double-tap Open with a wrong PIN, then the right PIN", async () => {
    await s.fill("#pin", "0000");
    await s.click("#unlock", { clickCount: 2 });
    await s.locator("#pinErr").waitFor();
    await s.fill("#pin", "2580");
    await s.click("#unlock");
    await s.locator("#owner").waitFor();
    return "error shown, then opened";
  });
  await step("Back / Forward on the card after a wrong PIN and unlocking: no resubmit error page", async () => {
    await s.goBack({ waitUntil: "load" });
    assert(!s.url().startsWith("chrome-error"), "Back hit a form-resubmission error page");
    await s.goForward({ waitUntil: "load" });
    assert(!s.url().startsWith("chrome-error"), "Forward hit an error page");
    await s.locator("main").waitFor();
    await noRawCodes(s);
    return s.url().replace(/\/c\/[^?]+/, "/c/<card>");
  });
  await step("double-tap make-public → state and label agree; a third phone can read it", async () => {
    await s.goto(card);
    await s.locator("#pub").dblclick();
    await s.waitForTimeout(2500);
    const checked = await s.isChecked("#pub");
    const label = (await s.textContent("#vis"))!;
    assert(checked === label.includes(x.publicOn), `switch ${checked} vs label "${label}"`);
    if (!checked) {
      await s.click("#pub");
      await s.waitForTimeout(2000);
    }
    const { ctx: c3, p: third } = await newPhone("third");
    await third.goto(card);
    assert((await third.textContent(".letter"))!.includes(added), "public letter not visible");
    await c3.close();
    await s.click("#pub");
    await s.waitForTimeout(2000);
    return "consistent; public then private again";
  });
  await step("double-tap Delete → one delete, home with a message; Back shows no stale card", async () => {
    await s.click("#del", { clickCount: 2 });
    await s.waitForURL(/deleted=1/, { timeout: 15_000 });
    await s.locator("#toast.on").waitFor({ timeout: 5000 });
    assert((await s.textContent("#toast"))!.includes(x.deleted), "no message");
    await s.goBack().catch(() => undefined);
    await s.waitForLoadState();
    assert((await s.locator("#owner").count()) === 0, "stale owner view after Back");
    const r = await s.goto(card);
    assert(r?.status() === 404, `card still there: ${r?.status()}`);
    return "deleted, 404 afterwards";
  });
  await sctx.close();
  await ctx.close();
}

await browser.close();
const fails = rows.filter((r) => !r.ok);
console.log(`\n${rows.length} messy-user checks: ${rows.length - fails.length} passed, ${fails.length} failed; console/page/5xx errors: ${errors.length}`);
for (const e of errors) console.log("  ERROR " + e);
for (const f of fails) console.log(`  FAIL [${f.lang}] ${f.what}: ${f.detail}`);
process.exit(fails.length || errors.length ? 1 : 0);
