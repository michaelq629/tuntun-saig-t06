// Messy-user tests on a phone (390×844), zh and en: double taps, refresh/Back mid-flow, language switch
// mid-flow, empty and very long input, offline mid-submit then retry, hostile input; plus API edge cases.
//   BASE=https://stall-t06.besafr.app node --import tsx stall-30/scripts/messy.ts
import { devices, type Page } from "playwright-core";
import { launch, testContext, TEST_KEY } from "./browser.ts";

const BASE = process.env.BASE ?? "http://localhost:5730";
let passed = 0, failed = 0;
const check = (ok: boolean, what: string, detail = "") => { ok ? passed++ : failed++; console.log(`${ok ? "PASS" : "FAIL"} ${what}${!ok && detail ? `  → ${detail}` : ""}`); };
const errors: string[] = [];
const CJK = /[㐀-鿿]/;
const vals = (p: Page) => Promise.all(["#s1", "#s2", "#s3"].map((s) => p.locator(s).inputValue()));

const browser = await launch();
for (const lang of ["zh", "en"]) {
  const ctx = await testContext(browser, { ...devices["iPhone 13"], viewport: { width: 390, height: 844 }, locale: lang === "zh" ? "zh-CN" : "en-US", acceptDownloads: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`[${lang}] pageerror ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/ERR_INTERNET_DISCONNECTED|net::ERR_FAILED|status of 4\d\d/.test(m.text())) errors.push(`[${lang}] console ${m.text()}`); });
  page.on("response", (r) => { if (r.status() >= 500) errors.push(`[${lang}] HTTP ${r.status()} ${r.url()}`); });
  let dialogs = 0;
  page.on("dialog", (d) => { dialogs++; d.dismiss(); });
  const go = (p: string) => page.goto(`${BASE}${p}${p.includes("?") ? "&" : "?"}lang=${lang}`);
  await go("/new");
  await page.evaluate(() => sessionStorage.clear());

  // 1. Double-tap "Create": exactly one shop is created.
  await go("/new");
  let posts = 0;
  const onReq = (r: any) => { if (r.method() === "POST" && r.url().endsWith("/api/shops")) posts++; };
  page.on("request", onReq);
  await page.locator("#example").click();
  await page.locator("#create").dblclick();
  await page.locator("#create").click().catch(() => {});
  await page.locator("#result").waitFor({ state: "visible", timeout: 90000 });
  page.off("request", onReq);
  check(posts === 1, `[${lang}] double/triple tap on “create” makes exactly one shop`, `POSTs=${posts}`);

  // Regression (QA): Back or refresh after building used to lose the only owner link.
  await page.reload();
  check(await page.locator("#lastShop a[data-act=last-owner]").isVisible(), `[${lang}] refresh after building → “your shop” card with the owner link`);

  // 2. Refresh mid-flow keeps the sentences and the running timer.
  await page.locator("#s1").fill(lang === "zh" ? "我叫小李，在黎黄陂路市集8号摊卖手绘明信片。" : "I'm Li, stall 8, I sell hand-drawn postcards.");
  await page.locator("#s2").fill(lang === "zh" ? "明信片每张12元。" : "Postcards are 12 yuan each.");
  await page.waitForTimeout(1200);
  await page.reload();
  const v2 = await vals(page);
  const clock2 = await page.locator("#clock").textContent();
  check(v2[0].length > 5 && v2[1].length > 5 && clock2 !== "00:00", `[${lang}] refresh mid-flow keeps sentences 1–2 and the timer (${clock2})`, JSON.stringify(v2));

  // 3. Back mid-flow: leave to home, press Back, the sentences are still there.
  await page.locator("a[data-act=home]").click();
  await page.waitForURL((u) => u.pathname === "/");
  await page.goBack();
  await page.waitForURL((u) => u.pathname === "/new");
  const v3 = await vals(page);
  check(v3[0] === v2[0] && v3[1] === v2[1], `[${lang}] Back to the form mid-flow keeps the sentences`);

  // 4. Language switch mid-flow keeps input; switching during generation renders the result in the new language.
  const labelBefore = await page.locator("label[for=s1]").textContent();
  await page.locator("[data-act=lang]").click();
  const labelAfter = await page.locator("label[for=s1]").textContent();
  const v4 = await vals(page);
  check(labelBefore !== labelAfter && v4[0] === v2[0], `[${lang}] language switch mid-flow changes labels and keeps the sentences`);
  await page.locator("[data-act=lang]").click();
  await page.locator("#s3").fill(lang === "zh" ? "周六周日下午两点到八点，微信支付。" : "Sat and Sun 2pm to 8pm, WeChat Pay.");
  await page.locator("#create").click();
  await page.locator("[data-act=lang]").click(); // switch while generating
  await page.locator("#result").waitFor({ state: "visible", timeout: 90000 });
  const h2 = (await page.locator("#result h1").textContent())!;
  check(lang === "zh" ? !CJK.test(h2) : CJK.test(h2), `[${lang}] switching language while the shop is generating → result shown in the new language (“${h2}”)`);
  await page.locator("[data-act=lang]").click();

  // 5. Empty, whitespace-only and very long input.
  await page.locator("#another").click();
  await page.locator("#s1").fill("   ");
  await page.locator("#s2").fill("\n\n");
  await page.locator("#create").click();
  check(await page.locator("#err").isVisible(), `[${lang}] whitespace-only sentences → clear error, nothing sent`);
  const long = (lang === "zh" ? "我卖手工编织的竹篮，小的二十块大的五十块。" : "I sell woven bamboo baskets, small 20 yuan, large 50 yuan. ").repeat(80);
  for (const s of ["#s1", "#s2", "#s3"]) await page.locator(s).fill(long);
  const lens = (await vals(page)).map((v) => v.length);
  check(lens.every((n) => n <= 400), `[${lang}] very long input is capped at 400 characters per sentence`, JSON.stringify(lens));
  await page.locator("#create").click();
  await Promise.race([page.locator("#result").waitFor({ state: "visible", timeout: 120000 }), page.locator("#err").waitFor({ state: "visible", timeout: 120000 })]);
  const longOk = (await page.locator("#result").isVisible()) || (await page.locator("#err").isVisible());
  check(longOk, `[${lang}] very long sentences → shop or a clear error, never a crash`);

  // 6. Offline mid-submit, then retry.
  if (await page.locator("#another").isVisible()) await page.locator("#another").click();
  await page.locator("#example").click();
  await ctx.setOffline(true);
  await page.locator("#create").click();
  await page.locator("#err").waitFor({ state: "visible", timeout: 15000 });
  const offErr = (await page.locator("#err").textContent())!;
  const v6 = await vals(page);
  check(/网络|connection/i.test(offErr) && v6.every((v) => v.length > 5) && !(await page.locator("#create").isDisabled()), `[${lang}] offline submit → “no connection” error, sentences kept, button usable`, offErr);
  await ctx.setOffline(false);
  await page.locator("#create").click();
  await page.locator("#result").waitFor({ state: "visible", timeout: 90000 });
  check(true, `[${lang}] back online, the same tap creates the shop`);
  const shopPath = (await page.locator("a[data-act=open-shop]").getAttribute("href"))!;

  // Regression (found on the public URL): a list refresh wiped an answer the owner was typing.
  const ownerHref = (await page.locator("a[data-act=owner]").getAttribute("href"))!;
  await page.goto(`${BASE}${ownerHref}&lang=${lang}`);
  const UNK = ["Is there a public toilet nearby?", "Do you sell umbrellas?", "Can I bring my dog?"];
  for (const [i, q] of UNK.slice(0, 2).entries()) { await page.locator("#q").fill(q); await page.locator("#send").click(); await page.waitForFunction((n) => document.querySelectorAll(".bubble.bot[data-known]").length >= n, i + 1, { timeout: 30000 }); }
  await page.locator("#ownerRefresh").click();
  await page.locator("#ownerList form").nth(1).waitFor({ timeout: 10000 });
  await page.locator("#ownerList form").first().locator("input").fill("typed answer");
  await page.locator("#q").fill(UNK[2]); await page.locator("#send").click(); // triggers another list load
  await page.waitForFunction(() => document.querySelectorAll(".bubble.bot[data-known]").length >= 3, null, { timeout: 30000 });
  await page.locator("#ownerRefresh").click();
  await page.waitForTimeout(1500);
  const kept = await page.locator("#ownerList form").first().locator("input").inputValue();
  const forms = await page.locator("#ownerList form").allTextContents();
  const replies = await page.locator(".bubble.bot[data-known]").evaluateAll((bs) => bs.map((b) => `${b.getAttribute("data-known")}:${b.textContent}`));
  check(kept === "typed answer" && forms.length === 3, `[${lang}] owner: an answer being typed survives list refreshes and new questions arriving`, JSON.stringify({ kept, forms, replies }));

  // 7. Shop chat: double send, offline, hostile and very long questions.
  await go(shopPath);
  await page.locator("#q").fill(lang === "zh" ? "多少钱？" : "How much?");
  await page.locator("#send").dblclick();
  await page.waitForFunction(() => document.querySelectorAll(".bubble.bot[data-known]").length >= 1, null, { timeout: 30000 });
  await page.waitForTimeout(500);
  check((await page.locator(".bubble.me").count()) === 1, `[${lang}] double tap on “send” sends the question once`, `${await page.locator(".bubble.me").count()}`);
  await ctx.setOffline(true);
  await page.locator("#q").fill("hello?");
  await page.locator("#send").click();
  await page.waitForFunction(() => document.querySelector(".bubble.bot:last-child")?.getAttribute("data-known") === "error", null, { timeout: 15000 });
  check(/网络|connection/i.test((await page.locator(".bubble.bot").last().textContent())!), `[${lang}] offline question → “check your connection” bubble`);
  await ctx.setOffline(false);
  const xss = `<img src=x onerror=alert(1)><script>alert(2)</script>`;
  await page.locator("#q").fill(xss);
  await page.locator("#send").click();
  await page.waitForFunction(() => document.querySelector(".bubble.bot:last-child")?.getAttribute("data-known") !== null && document.querySelector(".bubble.bot:last-child")?.getAttribute("data-known") !== "error", null, { timeout: 30000 });
  check(dialogs === 0 && (await page.locator(".bubble.me").last().textContent()) === xss, `[${lang}] HTML/script in a question is shown as text, never run`);
  await page.locator("#q").fill("x".repeat(900));
  check((await page.locator("#q").inputValue()).length === 500, `[${lang}] very long question capped at 500 characters`);
  await page.locator("#q").fill("");
  await ctx.close();
}

// 8. API edge cases (no browser).
const j = async (path: string, init?: RequestInit) => { const r = await fetch(BASE + path, init); return { status: r.status, body: await r.json().catch(() => null) }; };
const post = (path: string, body: string) => j(path, { method: "POST", headers: { "content-type": "application/json", "x-stall-test": TEST_KEY }, body });
let r = await post("/api/shops", JSON.stringify({ sentences: ["a".repeat(30000), "b", "c"] }));
check(r.status === 413 && !!r.body?.error?.zh && !!r.body?.error?.en, "API: oversized body → 413 with a zh+en message", JSON.stringify(r));
r = await post("/api/shops", "{not json");
check(r.status === 400 && !!r.body?.error?.en, "API: malformed JSON → 400 with a zh+en message", JSON.stringify(r));
r = await post("/api/shops", JSON.stringify({ sentences: ["只有一句"] }));
check(r.status === 400 && !!r.body?.error?.zh, "API: fewer than three sentences → 400 with a zh+en message");
r = await post("/api/shops/amei-leather/facts", JSON.stringify({ q: "x", a: "y" }));
check(r.status === 403, "API: adding an owner answer to a sample shop without a key → 403", `${r.status}`);
r = await post("/api/shops/amei-leather/facts", JSON.stringify({ k: null, q: "x", a: "y" }));
check(r.status === 403, "API: owner key null → 403 (fails closed)", `${r.status}`);
r = await j("/api/shops/amei-leather/unanswered");
check(r.status === 403, "API: owner question list without a key → 403", `${r.status}`);
r = await post("/api/shops/amei-leather/live", JSON.stringify({ liveMs: 1 }));
check(r.status === 403, "API: changing a sample shop's timer without a key → 403", `${r.status}`);
r = await post("/api/shops/nope/ask", JSON.stringify({ q: "hi" }));
check(r.status === 404 && !!r.body?.error?.en, "API: asking a shop that doesn't exist → 404");
r = await post("/api/shops/amei-leather/ask", JSON.stringify({ q: "   " }));
check(r.status === 400, "API: empty question → 400");
// Speech-to-text API (real Whisper on our own server).
const raw = (path: string, body: Buffer, type = "audio/webm") => fetch(BASE + path, { method: "POST", headers: { "content-type": type, "x-stall-test": TEST_KEY }, body }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
r = await raw("/api/stt?lang=zh", Buffer.alloc(3 * 1024 * 1024, 1));
check(r.status === 413 && !!r.body?.error?.zh && !!r.body?.error?.en, "STT: recording over 2 MB → 413 with a zh+en message", JSON.stringify(r).slice(0, 200));
r = await raw("/api/stt?lang=zh", Buffer.alloc(5000, 7));
check(r.status === 422 && !!r.body?.error?.en, "STT: unreadable audio → 422 with a zh+en message (never 5xx)", JSON.stringify(r).slice(0, 200));
const TTS = "/home/michael/tuntun-public/data/tts-cache/092b74abb5462bf5b81a0d44bb0b9c0b.mp3";
const { existsSync, readFileSync } = await import("node:fs");
if (existsSync(TTS)) {
  const t0 = Date.now();
  r = await raw("/api/stt?lang=en", readFileSync(TTS), "audio/mpeg");
  check(r.status === 200 && /welcome/i.test(r.body?.text ?? ""), `STT: a real English clip is transcribed on our own Whisper server in ${((Date.now() - t0) / 1000).toFixed(1)} s (“${String(r.body?.text).slice(0, 40)}…”)`, JSON.stringify(r).slice(0, 200));
}
// Organiser dashboard and rebuild: owner keys never leak, wrong keys and PINs are refused.
r = await post("/api/admin/stats", JSON.stringify({ pin: "2026", includeTest: true }));
check(r.status === 200 && !JSON.stringify(r.body).includes("ownerKey") && r.body.rows.length > 0, `admin API: correct PIN → ${r.body?.rows?.length} stalls, no owner keys in the data`);
r = await post("/api/shops/amei-leather/regenerate", JSON.stringify({ k: "nope", options: { cards: "simple" } }));
check(r.status === 403 && !!r.body?.error?.zh, "rebuild without the owner key → 403 (zh+en message)");
r = await post("/api/shops/nope/regenerate", JSON.stringify({}));
check(r.status === 403, "rebuild of a shop that doesn't exist → 403");
const qr = await fetch(BASE + "/qr/amei-leather.png");
check(qr.status === 200 && qr.headers.get("content-type") === "image/png", "API: QR PNG served");

// Last, because it locks this IP out of /admin for a minute: wrong PINs are refused, then rate-limited.
let codes: number[] = [];
for (let i = 0; i < 6; i++) codes.push((await post("/api/admin/stats", JSON.stringify({ pin: "0000" }))).status);
check(codes.slice(0, 5).every((c) => c === 403) && codes[5] === 429, `admin API: wrong PIN → 403 five times, then 429 (${codes.join(",")})`);
await browser.close();
for (const e of errors) check(false, "no page errors, console errors or 5xx", e);
console.log(`\n${failed ? "FAILED" : "ALL PASSED"}: ${passed} passed, ${failed} failed (base ${BASE})`);
process.exit(failed ? 1 : 0);
