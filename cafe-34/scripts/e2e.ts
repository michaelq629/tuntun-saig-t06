// End-to-end check in headless Chromium plus the 5 screenshots. Needs the server running on BASE.
//   node --import tsx cafe-34/scripts/e2e.ts
// Checks: keyboard-only clock in/out, voice commands (same code path as a real speech result), typed fallback,
// axe-core WCAG 2.2 AA scan of every tab in both languages, large text and reflow at 320 px, ARIA tree dump.
import { chromium, type Page } from "playwright-core";
import { writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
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

await fetch(`${BASE}/api/reset`, { method: "POST", body: "{}" }); // clean seeded state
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
const browser = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), headless: true, args: ["--disable-gpu"] });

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
const waitStatus = (page: Page, re: RegExp) => page.waitForFunction((src) => new RegExp(src).test(document.getElementById("status")!.textContent ?? ""), re.source, { timeout: 5000 });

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
for (const tab of ["shifts", "clock", "training", "schedule", "pay"]) {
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
await waitStatus(page, /下一个班|本周没有接下来的班次|你现在在班上/);
check(!(await page.locator("#alert").innerText()).includes("已经上班"), "a question (明天几点上班) answers the next shift and does not clock in", await status(page));
await say("唱首歌");
await page.waitForFunction(() => /没有找到指令/.test(document.getElementById("alert")!.textContent ?? ""));
check(true, "unknown speech gets a helpful message", await page.locator("#alert").innerText());
await page.locator("#cmd").fill("工资");
await page.locator("#cmd").press("Enter");
await waitStatus(page, /应发/);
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
for (const tab of ["shifts", "clock", "training", "schedule", "pay"]) {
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

// ---------- 4. 200% browser zoom on desktop (640 px CSS viewport) ----------
const zoom = await browser.newContext({ viewport: { width: 640, height: 800 }, locale: "zh-CN", timezoneId: "Asia/Shanghai" });
const p3 = await zoom.newPage();
await p3.goto(`${BASE}/?lang=zh&me=s08&tab=schedule&large=1`);
await p3.locator("#h-schedule").waitFor();
const over3 = await p3.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check(over3 <= 0, "200% zoom + large text, team schedule: no sideways scrolling", `overflow ${over3}px`);

check(errors.length === 0, "no page errors or console errors", errors.join(" | "));
await browser.close();
await fetch(`${BASE}/api/reset`, { method: "POST", body: "{}" }); // leave a clean demo state
console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exitCode = failed ? 1 : 0;
