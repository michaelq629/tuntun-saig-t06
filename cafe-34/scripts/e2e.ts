// End-to-end check in headless Chromium plus the 5 screenshots. Needs the server running on BASE.
//   node --import tsx cafe-34/scripts/e2e.ts
// Checks: keyboard-only clock in/out, voice commands (same code path as a real speech result), typed fallback,
// axe-core WCAG 2.2 AA scan of every tab in both languages, large text and reflow at 320 px, ARIA tree dump,
// and (section 5) every button, link, tab, toggle and field clicked in Chinese and in English, each with its visible result.
import { chromium, type Page } from "playwright-core";
import { writeFileSync, mkdirSync, readdirSync, existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";

const BASE = process.env.BASE ?? "http://localhost:5734";
const ROOT = new URL("../", import.meta.url).pathname;
const SHOTS = `${ROOT}screenshots/`;
mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const check = (ok: boolean, what: string, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${what}${extra ? `  ${extra}` : ""}`);
  if (!ok) failed++;
};

const reset = () => fetch(`${BASE}/api/reset`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
await reset(); // clean seeded state
// Browser: $CHROME, else any cached Playwright headless shell (system Chrome can't take full-page shots here), else Playwright's default.
function findBrowser() {
  if (process.env.CHROME) return process.env.CHROME;
  const cache = `${homedir()}/.cache/ms-playwright`;
  if (!existsSync(cache)) return undefined;
  for (const d of readdirSync(cache).filter((x) => x.startsWith("chromium_headless_shell-")).sort().reverse()) {
    const exe = `${cache}/${d}/chrome-headless-shell-linux64/chrome-headless-shell`;
    if (existsSync(exe)) return exe;
  }
  return undefined;
}
const exe = findBrowser();
const browser = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), headless: true, args: ["--disable-gpu", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });

async function axe(page: Page, label: string) {
  if (!(await page.evaluate(() => "axe" in window))) await page.addScriptTag({ path: `${ROOT}node_modules/axe-core/axe.min.js` });
  const res = await page.evaluate(async () => {
    // @ts-expect-error axe is injected
    const r = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] });
    return r.violations.map((v: { id: string; nodes: unknown[] }) => `${v.id} x${v.nodes.length}`);
  });
  check(res.length === 0, `axe WCAG 2.2 AA + best practice: ${label}`, res.join(", "));
}
const status = (page: Page) => page.locator("#status").innerText();
const waitStatus = (page: Page, re: RegExp) => page.waitForFunction((src) => { const st = document.getElementById("status")!; return st.getAttribute("aria-busy") !== "true" && new RegExp(src).test(st.textContent ?? ""); }, re.source, { timeout: 9000 });

// ---------- 1. Chinese, desktop, keyboard only ----------
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: "zh-CN", timezoneId: "Asia/Shanghai" });
const page = await ctx.newPage();
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(String(e)));
// A refused double clock-in answers HTTP 409 on purpose; the browser logs that as a failed resource, so it is not an error here.
page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("status of 409")) errors.push(m.text()); });
await page.goto(`${BASE}/?lang=zh&me=s01`);
await page.locator("#h-shifts").waitFor();
check((await page.locator("html").getAttribute("lang")) === "zh-CN", "page language is zh-CN");
check((await page.locator("#panel-shifts tbody tr").count()) > 0, "my shifts table lists Lin Xiaoyu's shifts");
check(await page.locator(".ok", { hasText: "所有班次都在你的可用时间之内" }).isVisible(), "my shifts says every shift is inside available hours");
await page.screenshot({ path: `${SHOTS}1-my-shifts-zh.png`, fullPage: true });
for (const tab of ["shifts", "clock", "training", "schedule", "pay", "assumptions", "sop"]) {
  await page.locator(`#tab-${tab}`).click();
  await axe(page, `zh ${tab} tab`);
}
await page.locator("#tab-shifts").click();

// Keyboard: from the top of the page, Tab until a tab button has focus, arrow to Time clock, Tab to Clock in, Enter.
await page.reload();
await page.locator("#h-shifts").waitFor();
let steps = 0;
const focusedSkip = await (async () => { await page.keyboard.press("Tab"); return page.evaluate(() => document.activeElement?.className); })();
check(focusedSkip === "skip", "first Tab lands on the skip link");
while (steps++ < 30 && (await page.evaluate(() => document.activeElement?.getAttribute("role"))) !== "tab") await page.keyboard.press("Tab");
check((await page.evaluate(() => document.activeElement?.id)) === "tab-shifts", `Tab reaches the tab list (${steps} presses)`);
await page.keyboard.press("ArrowRight");
check((await page.evaluate(() => document.activeElement?.id)) === "tab-clock" && (await page.locator("#panel-clock").isVisible()), "ArrowRight moves to the Time clock tab and shows its panel");
await page.keyboard.press("Tab");
check((await page.evaluate(() => document.activeElement?.id)) === "btn-clock-in", "Tab moves into the panel, onto Clock in");
await page.keyboard.press("Enter");
await waitStatus(page, /已上班打卡/);
check(true, "Enter on Clock in: live region says", await status(page));
check((await page.evaluate(() => document.activeElement?.id)) === "btn-clock-in", "focus stays on the button after the page updates");
await page.keyboard.press("Enter");
await page.waitForFunction(() => /已经上班打卡/.test(document.getElementById("alert")!.textContent ?? ""));
check(true, "pressing Clock in again is refused politely in the alert region:", await page.locator("#alert").innerText());
await page.keyboard.press("Tab");
await page.keyboard.press("Space");
await waitStatus(page, /已下班打卡/);
check(true, "Space on Clock out: live region says", await status(page));

// ---------- 2. Voice commands (simulated recognition results) and the typed fallback ----------
const say = (text: string) => page.evaluate((t) => (window as unknown as { __cafe34: { simulateSpeech: (t: string) => Promise<void> } }).__cafe34.simulateSpeech(t), text);
await say("查看我的排班");
await waitStatus(page, /听到：“查看我的排班”/);
check((await page.getAttribute("#tab-shifts", "aria-selected")) === "true" && (await page.evaluate(() => document.activeElement?.id)) === "h-shifts", "voice 查看我的排班 opens My shifts and moves focus to its heading", await status(page));
await page.locator("#tab-clock").click();
await say("上班打卡。");
await waitStatus(page, /已上班打卡/);
check(true, "voice 上班打卡 clocks in", await status(page));
await page.screenshot({ path: `${SHOTS}3-voice-clock-in-zh.png`, fullPage: false });
await say("下班打卡");
await waitStatus(page, /已下班打卡/);
check(true, "voice 下班打卡 clocks out", await status(page));
await say("明天几点上班");
await waitStatus(page, /听到：“明天几点上班”。\s*\S/);
check(!(await page.locator("#alert").innerText()).includes("已经上班"), "a question (明天几点上班) answers the next shift and does not clock in", await status(page));
await say("唱首歌");
await page.waitForFunction(() => /[\u4e00-\u9fff]/.test((document.getElementById("alert")!.textContent ?? "") + (document.getElementById("status")!.textContent ?? "")) && /唱首歌/.test((document.getElementById("alert")!.textContent ?? "") + (document.getElementById("status")!.textContent ?? "")));
check(true, "speech that is not a command gets a helpful answer in Chinese", (await page.locator("#status").innerText()) + (await page.locator("#alert").innerText()));
await page.locator("#cmd").fill("工资");
await page.locator("#cmd").press("Enter");
await page.waitForFunction(() => document.getElementById("tab-pay")?.getAttribute("aria-selected") === "true", null, { timeout: 9000 });
check((await page.getAttribute("#tab-pay", "aria-selected")) === "true", "typed fallback 工资 opens Hours and pay", await status(page));
await page.locator("#tab-schedule").click();
check(await page.locator("#panel-schedule .ok").isVisible(), "team schedule shows the automatic check", await page.locator("#panel-schedule .card .big").innerText());
await page.screenshot({ path: `${SHOTS}2-team-schedule-check-zh.png`, fullPage: true });
await page.locator("#tab-pay").click();
await page.screenshot({ path: `${SHOTS}4-pay-sheet-zh.png`, fullPage: true });

// The real mic button: headless Chromium has no speech service, so we only check it reacts and never throws.
await page.locator("#mic-btn").click();
await page.waitForTimeout(800);
check(true, "mic button reacts in headless Chromium", `aria-pressed=${await page.getAttribute("#mic-btn", "aria-pressed")} alert="${await page.locator("#alert").innerText()}"`);
if (await page.getAttribute("#mic-btn", "aria-pressed") === "true") await page.locator("#mic-btn").click();

// Screen reader view: the accessibility tree as a screen reader gets it.
await page.locator("#tab-clock").click();
const tree = await page.locator("body").ariaSnapshot();
mkdirSync(`${ROOT}docs`, { recursive: true });
writeFileSync(`${ROOT}docs/aria-tree-clock-zh.txt`, tree);
check(/tab "打卡" \[selected\]/.test(tree) && /button "上班打卡"/.test(tree) && /combobox "我是"/.test(tree) && /status/.test(tree), "accessibility tree has named tabs, buttons, the labelled staff picker and a status region");
const unnamed = await page.evaluate(() => [...document.querySelectorAll("button, select, input, a")].filter((el) => !(el as HTMLElement).innerText?.trim() && !el.getAttribute("aria-label") && !(el as HTMLInputElement).labels?.length).map((el) => el.outerHTML.slice(0, 80)));
check(unnamed.length === 0, "every control has a visible name or label", unnamed.join(" | "));

// ---------- 3. English, large text, phone width (about 400% zoom on a 1280 px screen) ----------
const phone = await browser.newContext({ viewport: { width: 320, height: 720 }, deviceScaleFactor: 2, locale: "en-US", timezoneId: "Asia/Shanghai" });
const p2 = await phone.newPage();
p2.on("pageerror", (e) => errors.push(String(e)));
await p2.goto(`${BASE}/?lang=en&me=s20&tab=training`);
await p2.locator("#h-training").waitFor();
await p2.locator("#large-btn").click();
check((await p2.evaluate(() => getComputedStyle(document.documentElement).fontSize)) === "22px" && (await p2.getAttribute("#large-btn", "aria-pressed")) === "true", "Large text toggle: root font 16px -> 22px, button reports pressed");
await p2.locator("#train-safety").click();
await p2.waitForFunction(() => /Started training/.test(document.getElementById("status")!.textContent ?? ""));
check((await p2.locator("#train-safety").innerText()) === "Finish and check in", "training check-in: Start turns into Finish and check in", await p2.locator("#status").innerText());
for (const tab of ["shifts", "clock", "training", "schedule", "pay", "assumptions", "sop"]) {
  await p2.locator(`#tab-${tab}`).click();
  const over = await p2.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(over <= 0, `no sideways scrolling at 320 px with large text: ${tab}`, `overflow ${over}px`);
  await axe(p2, `en large 320px ${tab} tab`);
}
await p2.locator("#tab-training").click();
await p2.setViewportSize({ width: 390, height: 1400 });
await p2.evaluate(() => document.getElementById("h-training")!.scrollIntoView({ block: "start" }));
await p2.screenshot({ path: `${SHOTS}5-training-large-text-en-phone.png`, fullPage: false });
await p2.setViewportSize({ width: 320, height: 720 });
await p2.locator("#train-safety").click();
await p2.waitForFunction(() => /Finished and checked in/.test(document.getElementById("status")!.textContent ?? ""));
check(await p2.locator("#panel-training .badge.done").first().isVisible(), "finishing the module marks it Done", await p2.locator("#status").innerText());
await p2.evaluate(() => (window as unknown as { __cafe34: { simulateSpeech: (t: string) => Promise<void> } }).__cafe34.simulateSpeech("show my shifts"));
await p2.waitForFunction(() => /Heard: “show my shifts”/.test(document.getElementById("status")!.textContent ?? ""));
check(true, "English voice command works", await p2.locator("#status").innerText());
writeFileSync(`${ROOT}docs/aria-tree-shifts-en.txt`, await p2.locator("body").ariaSnapshot());

// ---------- 4. 200% browser zoom on desktop (640 px CSS viewport) ----------
const zoom = await browser.newContext({ viewport: { width: 640, height: 800 }, locale: "zh-CN", timezoneId: "Asia/Shanghai" });
const p3 = await zoom.newPage();
await p3.goto(`${BASE}/?lang=zh&me=s08&tab=schedule&large=1`);
await p3.locator("#h-schedule").waitFor();
const over3 = await p3.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check(over3 <= 0, "200% zoom + large text, team schedule: no sideways scrolling", `overflow ${over3}px`);


// ---------- 5. Every control, in Chinese and in English (hackathon rules 7 and 8) ----------
const TABS = ["shifts", "clock", "training", "schedule", "pay", "assumptions", "sop"] as const;
const MODULES = ["safety", "hygiene", "barista", "delivery", "greeter"];
// Speech synthesis stand-in (so "read replies aloud" can be checked). The microphone is Chromium's fake device.
const FAKE_VOICE = `(() => {
  window.__spoken = [];
  try { speechSynthesis.speak = (u) => window.__spoken.push({ text: u.text, lang: u.lang }); speechSynthesis.cancel = () => {}; } catch {}
})();`;
const NO_VOICE = "window.MediaRecorder = undefined;"; // a browser that cannot record
type W = { __spoken: { text: string; lang: string }[] };

// Every interactive element on the page and on each tab, keyed by id (links by href).
async function inventory(p: Page) {
  const found = new Map<string, string>();
  for (const tab of TABS) {
    await p.locator(`#tab-${tab}`).click();
    const list = await p.evaluate(() => [...document.querySelectorAll("a[href], button, input, select, [role=tab]")]
      .filter((el) => !el.closest("[hidden]") && !el.matches(".num-btn") && !el.closest("dialog"))
      .map((el) => ({ key: el.id || el.getAttribute("href") || "?", label: (el.getAttribute("aria-label") || (el as HTMLInputElement).labels?.[0]?.innerText || (el as HTMLElement).innerText || "").trim() })));
    for (const c of list) found.set(c.key, c.label);
  }
  return found;
}

async function everyControl(lang: "zh" | "en") {
  await reset();
  const Z = lang === "zh";
  const T = <A, B>(zh: A, en: B) => (Z ? zh : en);
  const tag = Z ? "[zh]" : "[en]";
  const ok = (cond: boolean, what: string, extra = "") => check(cond, `${tag} ${what}`, extra);
  const c = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: T("zh-CN", "en-US"), timezoneId: "Asia/Shanghai", acceptDownloads: true });
  await c.addInitScript({ content: FAKE_VOICE });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`${tag} ${e}`));
  await p.goto(`${BASE}/?lang=${lang}&me=s20`);
  await p.locator("#h-shifts").waitFor();
  const clicked = new Set<string>();
  const hit = (key: string) => clicked.add(key);
  const clear = () => p.evaluate(() => { document.getElementById("status")!.textContent = ""; document.getElementById("alert")!.textContent = ""; });
  const msg = async (sel: "#status" | "#alert", re: RegExp) => {
    await p.waitForFunction(([s, src]) => document.getElementById("status")!.getAttribute("aria-busy") !== "true" && new RegExp(src).test(document.querySelector(s)!.textContent ?? ""), [sel, re.source] as [string, string], { timeout: 9000 });
    return p.locator(sel).innerText();
  };
  const W = () => p.evaluate(() => window as unknown as W).catch(() => null);
  void W;

  // Inventory first, then check every tab's words are all in this language (rule 8).
  const controls = await inventory(p);
  ok((await p.title()) === T("排班与打卡 · SPU 远程咖啡馆", "Shifts and time clock · SPU Remote Café"), "page title is in this language", await p.title());
  const foreignWords = async () => {
    const text = await p.evaluate(() => {
      const b = document.body.cloneNode(true) as HTMLElement;
      b.querySelectorAll("#lang-btn, [hidden], noscript, script, style").forEach((x) => x.remove());
      return [b.textContent, ...[...document.querySelectorAll("[aria-label]")].map((x) => x.getAttribute("aria-label"))].join(" ");
    });
    // zh: no Latin words except the names SPU and CSV. en: no CJK characters or full-width punctuation.
    return Z ? [...new Set(text.match(/[A-Za-z]{2,}/g) ?? [])].filter((w) => !["SPU", "CSV"].includes(w)) : [...new Set(text.match(/[　-〿㐀-鿿＀-￯]+/g) ?? [])];
  };
  for (const tab of TABS) {
    await p.locator(`#tab-${tab}`).click();
    const bad = await foreignWords();
    ok(bad.length === 0, `${tab} tab: every word on screen and in screen-reader labels is ${T("Chinese", "English")}`, bad.slice(0, 12).join(" "));
  }
  // Negative control: a planted word in the other language must be caught.
  await p.evaluate((w) => document.getElementById("title")!.insertAdjacentHTML("afterend", `<span id="plant">${w}</span>`), T("Planted", "测试"));
  ok((await foreignWords()).includes(T("Planted", "测试")), `the language check catches a planted ${T("English", "Chinese")} word`);
  await p.evaluate(() => document.getElementById("plant")!.remove());
  await p.locator("#tab-shifts").click();

  // Skip links (shown on focus, then Enter).
  for (const [href, target] of [["#main", "main"], ["#cmd", "cmd"]]) {
    const link = p.locator(`a.skip[href="${href}"]`);
    await link.focus();
    const box = await link.boundingBox();
    const label = await link.innerText();
    await p.keyboard.press("Enter");
    ok((await p.evaluate(() => document.activeElement?.id)) === target && !!box && box.y >= 0, `skip link "${label}": visible when focused, moves focus to #${target}`);
    hit(href);
  }

  // Language button, both ways.
  await clear();
  await p.locator("#lang-btn").click();
  await msg("#status", Z ? /Switched to English/ : /已切换到中文/);
  ok((await p.getAttribute("html", "lang")) === T("en", "zh-CN") && (await p.locator("#h-shifts").innerText()).includes(T("This week's shifts", "本周排班")), `language button "${T("English", "中文")}" switches the page to ${T("English", "Chinese")}`, await p.locator("#status").innerText());
  await clear();
  await p.locator("#lang-btn").click();
  await msg("#status", Z ? /已切换到中文/ : /Switched to English/);
  ok((await p.getAttribute("html", "lang")) === T("zh-CN", "en") && (await p.locator("#lang-btn").innerText()) === T("English", "中文"), "pressing it again switches back", await p.locator("#status").innerText());
  hit("lang-btn");

  // Large text, on and off.
  const rootPx = () => p.evaluate(() => getComputedStyle(document.documentElement).fontSize);
  await clear();
  await p.locator("#large-btn").click();
  await msg("#status", Z ? /已开启大字模式/ : /Large text on/);
  ok((await rootPx()) === "22px" && (await p.getAttribute("#large-btn", "aria-pressed")) === "true", `"${T("大字模式", "Large text")}" on: text 16px -> 22px, button shows pressed`, await p.locator("#status").innerText());
  await clear();
  await p.locator("#large-btn").click();
  await msg("#status", Z ? /已恢复正常字体/ : /Normal text size/);
  ok((await rootPx()) === "16px" && (await p.getAttribute("#large-btn", "aria-pressed")) === "false", "pressed again: back to 16px, not pressed", await p.locator("#status").innerText());
  hit("large-btn");

  // Read replies aloud + command box + Go button.
  await p.locator("#speak-box").click();
  ok(await p.locator("#speak-box").isChecked(), `"${T("朗读回复", "Read replies aloud")}" box ticks`);
  await clear();
  await p.locator("#cmd").fill(T("帮助", "help"));
  await p.locator("#cmd-go").click();
  const helpMsg = await msg("#status", /\S/);
  const spoken = await p.evaluate(() => (window as unknown as W).__spoken.slice(-1)[0]);
  ok(spoken?.text === helpMsg && spoken?.lang === T("zh-CN", "en-US"), `typed "${T("帮助", "help")}" + "${T("执行", "Go")}" answers, and the reply is read aloud in ${T("zh-CN", "en-US")}`, helpMsg);
  ok((await p.locator("#cmd").inputValue()) === "", "the command box clears after a command that worked");
  await p.locator("#speak-box").click();
  const before = await p.evaluate(() => (window as unknown as W).__spoken.length);
  await clear();
  await p.locator("#cmd").fill(T("下一班", "next shift"));
  await p.locator("#cmd-go").click();
  await msg("#status", /\S/);
  ok(!(await p.locator("#speak-box").isChecked()) && (await p.evaluate(() => (window as unknown as W).__spoken.length)) === before, "box unticked: replies are no longer read aloud");
  await clear();
  await p.locator("#cmd").fill(T("唱首歌", "sing a song"));
  await p.locator("#cmd-go").click();
  await p.waitForFunction(() => document.getElementById("status")!.getAttribute("aria-busy") !== "true" && ((document.getElementById("alert")!.textContent ?? "") + (document.getElementById("status")!.textContent ?? "")).length > 0, null, { timeout: 8000 });
  const unk = (await p.locator("#alert").innerText()) + (await p.locator("#status").innerText());
  ok(Z ? /[\u4e00-\u9fff]/.test(unk) : !/[\u4e00-\u9fff]/.test(unk.replace(/“[^”]*”/g, "")), "an unknown command gets an answer in this language", unk);
  // While the model reads a command: "working on it" in the busy result region and Go held; then one answer replaces it.
  await p.route("**/api/intent", async (r) => { await new Promise((x) => setTimeout(x, 800)); await r.fulfill({ json: { ok: true, action: "pay", reply: "" } }); });
  await clear();
  await p.locator("#cmd").fill(T("这周给我的钱让我瞧瞧", "let me see the money for this week"));
  await p.locator("#cmd-go").click();
  const during = await p.evaluate(() => [document.getElementById("status")!.getAttribute("aria-busy"), document.getElementById("status")!.textContent, document.getElementById("cmd-go")!.getAttribute("aria-disabled")]);
  ok(during[0] === "true" && during[1] === T("正在理解……", "Working on it…") && during[2] === "true", "while the command is being read: busy message shown, Go held", during.join(" | "));
  const answer = await msg("#status", /\S/);
  ok((await p.getAttribute("#cmd-go", "aria-disabled")) === "false" && answer !== T("正在理解……", "Working on it…") && (await p.getAttribute("#tab-pay", "aria-selected")) === "true", "then one answer replaces it and Go is free again", answer);
  await p.unroute("**/api/intent");
  // The model alone never clocks in or out: it asks first. Confirm clocks in; Cancel records nothing.
  await p.route("**/api/intent", (r) => r.fulfill({ json: { ok: true, action: "clockIn", reply: "" } }));
  await clear();
  await p.locator("#cmd").fill(T("我准备开工了", "ready to get going"));
  await p.locator("#cmd-go").click();
  await p.locator("#confirm:not([hidden])").waitFor();
  ok((await p.locator("#confirm-text").innerText()) === T("要上班打卡吗？", "Clock in now?") && (await p.evaluate(() => document.activeElement?.id)) === "confirm-yes", "a model-suggested clock-in asks first, focus on Confirm");
  await clear();
  await p.locator("#confirm-yes").click();
  ok(true, `"${T("确认", "Confirm")}" clocks in`, await msg("#status", Z ? /已上班打卡/ : /Clocked in/));
  await p.unroute("**/api/intent");
  await p.route("**/api/intent", (r) => r.fulfill({ json: { ok: true, action: "clockOut", reply: "" } }));
  await clear();
  await p.locator("#cmd").fill(T("我准备收工了", "ready to wrap up"));
  await p.locator("#cmd-go").click();
  await p.locator("#confirm:not([hidden])").waitFor();
  await clear();
  await p.locator("#confirm-no").click();
  const cancelled = await msg("#status", Z ? /已取消/ : /Cancelled/);
  const stillIn = await p.evaluate(async () => (await (await fetch("/api/bootstrap")).json()).entries.some((e: { staffId: string; end?: string }) => e.staffId === "s20" && !e.end));
  ok(stillIn && (await p.locator("#confirm").isHidden()), `"${T("取消", "Cancel")}" records nothing`, cancelled);
  await p.unroute("**/api/intent");
  await p.evaluate(() => fetch("/api/clock", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ staffId: "s20", action: "out" }) }));
  await p.reload();
  await p.locator("[role=tabpanel]:not([hidden]) h2").first().waitFor();
  await p.locator("#tab-shifts").click();
  hit("speak-box");
  hit("cmd");
  hit("cmd-go");

  // "I am" picker.
  await clear();
  await p.locator("#me").selectOption("s01");
  const shown = await msg("#status", Z ? /当前显示：林晓雨/ : /Now showing: Lin Xiaoyu/);
  ok((await p.locator("#h-shifts").innerText()).includes(T("林晓雨", "Lin Xiaoyu")), `"${T("我是", "I am")}" picker switches to another person`, shown);
  await p.locator("#me").selectOption("s20");
  await p.locator("#h-shifts", { hasText: T("韩一鸣", "Han Yiming") }).waitFor();
  hit("me");

  // Mic button: records with MediaRecorder (Chromium's fake microphone), the clip goes to /api/stt (stubbed here from a
  // queue; the real server path is checked at the end), and the text runs as a command. Then the failure paths.
  const sttQueue: object[] = [];
  await p.route("**/api/stt", async (r) => { const next = sttQueue.shift() ?? { ok: true, text: "" }; await new Promise((x) => setTimeout(x, 300)); await r.fulfill({ json: next }); });
  const speak = async (reply: object) => {
    sttQueue.push(reply);
    await clear();
    await p.locator("#mic-btn").click();
    await p.waitForFunction(() => document.getElementById("mic-btn")!.getAttribute("aria-pressed") === "true");
    await p.waitForTimeout(400);
    await p.locator("#mic-btn").click();
  };
  await p.locator("#tab-pay").click();
  sttQueue.push({ ok: true, text: T("查看我的排班", "show my shifts") });
  await clear();
  await p.locator("#mic-btn").click();
  await p.waitForFunction(() => document.getElementById("mic-btn")!.getAttribute("aria-pressed") === "true");
  const listeningText = await p.locator("#status").innerText();
  ok(listeningText === T("正在听……（再按一次结束，最长 15 秒）", "Listening… (press again to stop, 15 s at most)") && (await p.locator("#mic-label").innerText()) === T("停止听", "Stop listening"), "mic button: recording starts, shows listening and the stop label", listeningText);
  await p.waitForTimeout(400);
  await p.locator("#mic-btn").click();
  const sawTranscribing = await p.waitForFunction((t) => document.getElementById("status")!.textContent === t, T("正在识别……", "Transcribing…"), { timeout: 3000 }).then(() => true, () => false);
  const heard = await msg("#status", Z ? /听到：“查看我的排班”/ : /Heard: “show my shifts”/);
  ok(sawTranscribing && (await p.getAttribute("#tab-shifts", "aria-selected")) === "true" && (await p.getAttribute("#mic-btn", "aria-pressed")) === "false" && (await p.locator("#mic-label").innerText()) === T("语音指令", "Voice command"),
    `mic: stop -> "${T("正在识别……", "Transcribing…")}" -> "${T("查看我的排班", "show my shifts")}" opens My shifts, button back to rest`, heard);
  for (const [say, re] of [[T("上班打卡", "clock in"), Z ? /已上班打卡/ : /Clocked in/], [T("下班打卡", "clock out"), Z ? /已下班打卡/ : /Clocked out/]] as const) {
    await speak({ ok: true, text: say });
    ok(true, `mic: "${say}"`, await msg("#status", re));
  }
  for (const [reply, what, re] of [
    [{ ok: false, code: "stt_failed" }, "speech service down", Z ? /连不上语音识别服务/ : /Couldn't reach the speech service/],
    [{ ok: true, text: "" }, "nothing heard", Z ? /没有听到声音/ : /No speech heard/],
    [{ ok: false, code: "too_big" }, "clip too big", Z ? /录音太长/ : /too long/],
    [{ ok: false, code: "busy" }, "rate limit", Z ? /请求太频繁/ : /Too many requests/],
  ] as const) {
    await speak(reply);
    ok((await msg("#alert", re)).length > 0 && (await p.evaluate(() => document.activeElement?.id)) === "cmd", `mic, ${what}: explained in ${T("Chinese", "English")}, cursor in the command box`, await p.locator("#alert").innerText());
  }
  await p.unroute("**/api/stt");
  await p.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error("denied")); });
  await clear();
  await p.locator("#mic-btn").click();
  ok((await msg("#alert", Z ? /麦克风权限没有打开/ : /Microphone access is off/)).length > 0 && (await p.evaluate(() => document.activeElement?.id)) === "cmd", "mic, microphone permission refused: explained, cursor in the command box", await p.locator("#alert").innerText());
  hit("mic-btn");

  // Mic button in a browser that cannot record: explains, then the text fallback works.
  const c2 = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: T("zh-CN", "en-US"), timezoneId: "Asia/Shanghai" });
  await c2.addInitScript({ content: NO_VOICE });
  const q = await c2.newPage();
  await q.goto(`${BASE}/?lang=${lang}&me=s20`);
  await q.locator("#h-shifts").waitFor();
  await q.locator("#mic-btn").click();
  await q.waitForFunction((src) => new RegExp(src).test(document.getElementById("alert")!.textContent ?? ""), (Z ? /不支持录音/ : /can't record audio/).source);
  ok((await q.evaluate(() => document.activeElement?.id)) === "cmd", "browser cannot record: the mic button says so and puts the cursor in the command box", await q.locator("#alert").innerText());
  await q.keyboard.type(T("培训", "training"));
  await q.keyboard.press("Enter");
  await q.waitForFunction(() => document.getElementById("tab-training")?.getAttribute("aria-selected") === "true");
  ok(true, `text fallback: typed "${T("培训", "training")}" opens Training`, await q.locator("#status").innerText());
  await c2.close();

  // Tabs.
  const heads = { shifts: T("本周排班", "This week's shifts"), clock: T("上班打卡和下班打卡", "Clock in and clock out"), training: T("在线培训", "Online training"), schedule: T("全部排班", "Team schedule"), pay: T("工时与工资", "Hours and pay"), assumptions: T("假设与数字说明", "Assumptions and how the numbers work"), sop: T("实施流程", "Rollout SOP") };
  for (const tab of TABS) {
    await p.locator(`#tab-${tab}`).click();
    ok((await p.getAttribute(`#tab-${tab}`, "aria-selected")) === "true" && (await p.locator(`#h-${tab}`).innerText()).includes(heads[tab]) && (await p.locator("[role=tabpanel]:not([hidden])").count()) === 1,
      `tab "${await p.locator(`#tab-${tab}`).innerText()}" opens only its own panel`, await p.locator(`#h-${tab}`).innerText());
    hit(`tab-${tab}`);
  }

  // Clock in / out, the refusals, and a network failure.
  await p.locator("#tab-clock").click();
  await clear();
  await p.locator("#btn-clock-in").click();
  const inMsg = await msg("#status", Z ? /已上班打卡/ : /Clocked in/);
  ok((await p.locator("#clock-status").innerText()).includes(T("已上班", "clocked in since")) && (await p.locator("#panel-clock li").last().innerText()).includes(T("进行中", "in progress")) && inMsg.includes(T("排班外", "outside scheduled time")),
    `"${T("上班打卡", "Clock in")}": status and today's records update; time outside the schedule is marked`, inMsg);
  await clear();
  await p.locator("#btn-clock-in").click();
  ok(true, `"${T("上班打卡", "Clock in")}" again is refused`, await msg("#alert", Z ? /你已经上班打卡了/ : /already clocked in/));
  await clear();
  await p.locator("#btn-clock-out").click();
  const outMsg = await msg("#status", Z ? /已下班打卡/ : /Clocked out/);
  ok((await p.locator("#clock-status").innerText()).includes(T("未上班", "not clocked in")), `"${T("下班打卡", "Clock out")}": status shows not clocked in`, outMsg);
  await clear();
  await p.locator("#btn-clock-out").click();
  ok(true, `"${T("下班打卡", "Clock out")}" again is refused`, await msg("#alert", Z ? /你还没有上班打卡/ : /haven't clocked in/));
  await p.route("**/api/clock", (r) => r.abort());
  await clear();
  await p.locator("#btn-clock-in").click();
  ok(true, "with the network down, Clock in says so", await msg("#alert", Z ? /网络出错/ : /Network problem/));
  await p.unroute("**/api/clock");
  hit("btn-clock-in");
  hit("btn-clock-out");

  // Training: start and finish all five modules; clocking in mid-training is refused.
  await p.locator("#tab-training").click();
  ok((await p.locator("#training-intro").innerText()).includes(T("开始学习", "Start")) && (await p.locator("#train-safety").innerText()) === T("开始学习", "Start"), `the intro names "${T("开始学习", "Start")}" and that button is on screen`);
  for (const [i, m] of MODULES.entries()) {
    const name = await p.locator(`#mod-${m}`).innerText();
    await clear();
    await p.locator(`#train-${m}`).click();
    const st = await msg("#status", Z ? /已开始培训/ : /Started training/);
    ok((await p.locator(`#card-${m} .badge`).innerText()) === T("学习中", "In progress") && (await p.locator(`#train-${m}`).innerText()) === T("完成并签到", "Finish and check in"),
      `"${T("开始学习", "Start")}" on ${name}: in progress, button becomes "${T("完成并签到", "Finish and check in")}"`, st);
    if (i === 0) {
      await p.locator("#tab-clock").click();
      await clear();
      await p.locator("#btn-clock-in").click();
      ok(true, "Clock in during a training session is refused", await msg("#alert", Z ? /请先完成正在进行的培训/ : /finish the training session/));
      await p.locator("#tab-training").click();
    }
    await clear();
    await p.locator(`#train-${m}`).click();
    const fin = await msg("#status", Z ? /已完成培训并签到/ : /Finished and checked in/);
    ok((await p.locator(`#card-${m} .badge`).innerText()) === T("已完成", "Done") && (await p.locator(`#train-${m}`).count()) === 0, `"${T("完成并签到", "Finish and check in")}" on ${name}: done, button gone`, fin);
    hit(`train-${m}`);
  }
  const canRun = await p.locator("#can-run").innerText();
  ok((await p.locator("#training-progress").innerText()).includes(T("已完成 5 / 5", "5 of 5")) && (await p.locator("#training-intro").innerText()) === T("全部培训已完成。", "All training is done.") && [T("咖啡机器人", "Barista robot"), T("送餐机器人", "Delivery robot"), T("迎宾机器人", "Greeter robot")].every((r) => canRun.includes(r)),
    "all 5 modules done: progress 5/5, intro says so, all three robots unlocked", canRun);

  // Rebuild: the newly trained person now gets shifts.
  await p.locator("#tab-schedule").click();
  await clear();
  await p.locator("#btn-rebuild").click();
  const rb = await msg("#status", Z ? /排班已重新生成/ : /Schedule rebuilt/);
  ok((await p.locator("#panel-schedule .ok").count()) === 1, `"${T("重新生成排班", "Rebuild schedule")}": rebuilt, the check still finds 0 problems`, rb);
  await p.locator("#tab-shifts").click();
  const rows = await p.locator("#panel-shifts tbody tr").count();
  ok(rows > 0, `after training + rebuild, ${T("韩一鸣", "Han Yiming")} has shifts`, `${rows}: ${(await p.locator("#panel-shifts tbody").innerText()).replace(/\s+/g, " ")}`);
  hit("btn-rebuild");

  // Pay sheet CSV download.
  await p.locator("#tab-pay").click();
  const link = p.locator("#csv-link");
  ok((await link.innerText()) === T("下载工资表（CSV）", "Download pay sheet (CSV)"), "CSV link text is in this language");
  const [dl] = await Promise.all([p.waitForEvent("download"), link.click()]);
  const lines = readFileSync((await dl.path())!, "utf8").replace(/^﻿/, "").trim().split("\n");
  const pageTotal = (await p.locator("#panel-pay tfoot td").nth(5).innerText()).trim();
  ok(dl.suggestedFilename() === "paysheet.csv" && lines.length === 22 && lines[0].includes("姓名") && lines[0].includes("Name") && lines[21].startsWith("合计 Total") && pageTotal === `¥${lines[21].split(",")[8]}`,
    "CSV download: bilingual header, 20 staff rows, total row equal to the page total", `${lines[0]} | ${lines[21]} | page ${pageTotal}`);
  hit("csv-link");
  // The rate follows training: all 3 robots now, so ¥26 + ¥2 × 3 = ¥32, and the popover says so.
  const rateBtn = p.locator("#panel-pay tbody tr", { hasText: T("韩一鸣", "Han Yiming") }).locator(".num-btn").first();
  await rateBtn.click();
  const rc = await p.locator("#calc-text").innerText();
  await p.keyboard.press("Escape");
  ok(rc.includes("× 3") && rc.includes("32.00") && (Z || rc.includes("3 robots")), "after training the rate rises: popover shows × 3 robots and ¥32", rc);

  // A schedule problem, if one ever appeared, reads in words in this language (injected into the page data).
  const v = await c.newPage();
  await v.route("**/api/bootstrap", async (route) => {
    const r = await route.fetch();
    const j = await r.json();
    j.schedule.violations = [{ rule: "outside-availability", staffId: "s01", day: "sat", start: "09:00", end: "11:00", station: "greeter", detail: "" }];
    await route.fulfill({ response: r, json: j });
  });
  await v.goto(`${BASE}/?lang=${lang}&me=s20&tab=schedule`);
  const vt = await v.locator("#panel-schedule .card .big").innerText();
  ok([T("自动检查发现 1 个问题", "found 1 problem"), T("超出员工的可用时间", "Outside the person's available hours"), T("林晓雨", "Lin Xiaoyu"), T("周六", "Sat"), T("迎宾机器人", "Greeter robot")].every((x) => vt.includes(x)), "a schedule problem would be written out in this language", vt);
  await v.close();

  // Example chips under the mic: each one is sent as a command and gets an answer.
  for (const i of [0, 1, 2, 3, 4]) {
    await clear();
    const chip = p.locator(`#chip-${i}`);
    const label = await chip.innerText();
    await chip.click();
    await p.waitForFunction(() => document.getElementById("status")!.getAttribute("aria-busy") !== "true" && ((document.getElementById("alert")!.textContent ?? "") + (document.getElementById("status")!.textContent ?? "")).length > 0, null, { timeout: 8000 });
    ok(true, `example chip "${label}" gets an answer`, (await p.locator("#status").innerText()) + (await p.locator("#alert").innerText()));
    hit(`chip-${i}`);
  }

  // Tap a number, see how it was calculated, close with Esc (focus returns) and with the Close button.
  await p.locator("#tab-pay").click();
  const numBtn = p.locator("#panel-pay tbody .num-btn").nth(1);
  await numBtn.click();
  const calc = await p.locator("#calc-text").innerText();
  ok((await p.locator("#calc-dlg").evaluate((d) => (d as HTMLDialogElement).open)) && calc.includes("=") && (await numBtn.getAttribute("aria-haspopup")) === "dialog", "tap a pay amount: the dialog shows its formula", calc);
  await p.keyboard.press("Escape");
  ok(!(await p.locator("#calc-dlg").evaluate((d) => (d as HTMLDialogElement).open)) && (await numBtn.evaluate((b) => b === document.activeElement)), "Esc closes it and focus returns to the number");
  await p.locator("#tab-schedule").click();
  await p.locator("#calc-line .num-btn").first().click();
  const vcalc = await p.locator("#calc-text").innerText();
  await p.locator("#calc-close").click();
  ok(vcalc.includes("=") && !(await p.locator("#calc-dlg").evaluate((d) => (d as HTMLDialogElement).open)), `tap the problems count, then "${T("关闭", "Close")}"`, vcalc);

  // Every control found on every tab was clicked above.
  const missed = [...controls.keys()].filter((k) => !clicked.has(k));
  ok(missed.length === 0, `every control on every tab was clicked and checked: ${[...controls.keys()].filter((k) => clicked.has(k)).length} of ${controls.size}`, missed.length ? `missed: ${missed.join(", ")}` : "");
  console.log(`${tag} controls clicked: ${[...controls].map(([k, l]) => `${l.replace(/\s+/g, " ")} [${k}]`).join(" · ")}`);
  await c.close();
}
await everyControl("zh");
await everyControl("en");

// Real speech-to-text on our own server (ffmpeg + local Whisper): a 1.7 s Chinese clip, garbage audio, an oversized clip.
const wav = readFileSync(`${ROOT}test/fixtures/zh-shifts.wav`);
const stt = await (await fetch(`${BASE}/api/stt`, { method: "POST", headers: { "content-type": "audio/wav" }, body: wav })).json();
check(stt.ok === true && /查看我的排班/.test(stt.text), "real speech-to-text: the Chinese clip comes back as 查看我的排班 (simplified)", JSON.stringify(stt));
const junk = await (await fetch(`${BASE}/api/stt`, { method: "POST", headers: { "content-type": "audio/webm" }, body: Buffer.from("this is not audio at all") })).json();
check(junk.ok === false && junk.code === "stt_failed", "garbage audio: a clear failure code, not a crash", JSON.stringify(junk));
const huge = await (await fetch(`${BASE}/api/stt`, { method: "POST", headers: { "content-type": "audio/webm" }, body: Buffer.alloc(2 * 1024 * 1024 + 10) })).json();
check(huge.ok === false && huge.code === "too_big", "a clip over 2 MB is refused", JSON.stringify(huge));

// Server-side messages and guards.
const nf = await fetch(`${BASE}/nope`);
const nfText = await nf.text();
check(nf.status === 404 && nfText.includes("未找到") && nfText.includes("not found"), "unknown address: 404 page in Chinese and English", nfText);
const form = await fetch(`${BASE}/api/clock`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "staffId=s01&action=in" });
check(form.status === 415 && (await form.json()).code === "bad_request", "a plain form post (what a cross-site form sends) is refused", String(form.status));
const foreign = await fetch(`${BASE}/api/clock`, { method: "POST", headers: { "content-type": "application/json", origin: "https://other.example" }, body: JSON.stringify({ staffId: "s01", action: "in" }) });
check(foreign.status === 403, "a post from another site's page is refused", String(foreign.status));

check(errors.length === 0, "no page errors or console errors", errors.join(" | "));
await browser.close();
await reset(); // leave a clean demo state
console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exitCode = failed ? 1 : 0;
