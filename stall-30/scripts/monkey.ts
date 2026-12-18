// Monkey test: 300 random taps per language on a phone (390×844), starting at the home page, with random
// typing into any visible text box now and then. FAIL on a page error, console error, any 5xx, a page
// with nothing left to tap (dead end), or leaving the site.
//   BASE=https://stall-t06.besafr.app CLICKS=300 SEED=7 node --import tsx stall-30/scripts/monkey.ts
import { devices, type Page } from "playwright-core";
import { launch, testContext } from "./browser.ts";

const BASE = process.env.BASE ?? "http://localhost:5730";
const CLICKS = Number(process.env.CLICKS ?? 300);
let seed = Number(process.env.SEED ?? 7);
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
const TEXTS = ["", "   ", "卡包多少钱？", "Do you ship?", "<b>x</b><img src=x onerror=alert(1)>", "😀🎉".repeat(20), "最好的第一名 best No.1", "a".repeat(600), "周一开吗", "How much is it?"];

let failed = 0;
const fails: string[] = [];
const fail = (s: string) => { failed++; fails.push(s); };
const browser = await launch();
const summary: string[] = [];
for (const lang of ["zh", "en"]) {
  const ctx = await testContext(browser, { ...devices["iPhone 13"], viewport: { width: 390, height: 844 }, locale: lang === "zh" ? "zh-CN" : "en-US", acceptDownloads: true });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  const page: Page = await ctx.newPage();
  // Stub speech-to-text so random mic taps don't queue work on the shared Whisper server.
  await page.route("**/api/stt**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ text: "monkey" }) }));
  ctx.on("page", (p) => { if (p !== page) p.close().catch(() => {}); }); // source links open in a new tab; close it
  page.on("pageerror", (e) => fail(`[${lang}] pageerror ${e.message} @ ${page.url()}`));
  page.on("console", (m) => { if (m.type() === "error" && !/speech|audio|status of 404|ERR_ABORTED|net::ERR_FAILED/i.test(m.text()) && !(page.url().includes("/admin") && /status of 403/.test(m.text()))) fail(`[${lang}] console ${m.text()} @ ${page.url()}`); });
  page.on("response", (r) => { if (r.status() >= 500) fail(`[${lang}] HTTP ${r.status()} ${r.url()}`); });
  page.on("dialog", (d) => { fail(`[${lang}] unexpected JS dialog: ${d.message()}`); d.dismiss(); });
  await page.goto(`${BASE}/?lang=${lang}`);
  const visits = new Map<string, number>();
  let taps = 0, typed = 0;
  for (let i = 0; i < CLICKS; i++) {
   try {
    const url = new URL(page.url());
    if (url.origin !== new URL(BASE).origin) { fail(`[${lang}] left the site: ${page.url()}`); await page.goto(`${BASE}/?lang=${lang}`); continue; }
    const path = url.pathname.replace(/\/s\/[0-9a-f]{8}$/, "/s/<new>");
    visits.set(path, (visits.get(path) ?? 0) + 1);
    // Candidates: visible tappables in the open dialog, else on the page.
    const handles = await page.$$eval("dialog[open] button, dialog[open] a[href]", (els) => els.length).then(async (n) =>
      n ? page.locator("dialog[open] button:visible, dialog[open] a[href]:visible") : page.locator("button:visible, a[href]:visible"));
    const count = await handles.count();
    if (!count) { fail(`[${lang}] dead end (nothing to tap) at ${page.url()}`); await page.goto(`${BASE}/?lang=${lang}`); continue; }
    if (rnd() < 0.2) {
      const boxes = page.locator("textarea:visible, input[type=text]:visible");
      const nb = await boxes.count();
      if (nb) { await boxes.nth(Math.floor(rnd() * nb)).fill(pick(TEXTS)).catch(() => {}); typed++; }
    }
    const target = handles.nth(Math.floor(rnd() * count));
    const dl = page.waitForEvent("download", { timeout: 1500 }).catch(() => null);
    await target.click({ timeout: 3000 }).catch(() => {});
    taps++;
    await Promise.race([dl, page.waitForTimeout(250)]);
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    // Occasionally use the browser's Back button like a real tourist.
    if (rnd() < 0.05) await page.goBack().catch(() => {});
   } catch (e) {
    // The page navigated under us (a link, or the guided tour moving on): not a failure, carry on.
    if (!/context was destroyed|navigat|Target closed/i.test((e as Error).message)) throw e;
    await page.waitForLoadState("domcontentloaded").catch(() => {});
   }
  }
  // Let in-flight requests (a shop being created, an answer) finish so their errors are caught too.
  await page.waitForTimeout(8000);
  summary.push(`[${lang}] ${taps} taps, ${typed} typings, pages: ${[...visits.entries()].map(([p, n]) => `${p}×${n}`).join(" ")}`);
  await ctx.close();
}
await browser.close();
summary.forEach((s) => console.log(s));
fails.forEach((f) => console.log("FAIL", f));
console.log(`\n${failed ? "FAILED" : "ALL PASSED"}: monkey ${CLICKS} taps × 2 languages, ${failed} failures (base ${BASE})`);
process.exit(failed ? 1 : 0);
