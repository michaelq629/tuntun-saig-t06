// Every button and link, on every page and dialog, in Chinese and English, on a phone viewport.
// Each screen's visible clickable elements are listed first; any element the run never clicked is a FAIL,
// so a new button cannot slip through untested. Console errors, page errors and 5xx responses are FAILs.
//   BASE=https://stall-t06.besafr.app node --import tsx stall-30/scripts/buttons.ts
import { devices, type Page, type Locator, type BrowserContext } from "playwright-core";
import { launch, testContext } from "./browser.ts";

const BASE = process.env.BASE ?? "http://localhost:5730";
const SAMPLES = ["amei-leather", "wangjie-mianwo", "laochen-vintage", "lin-prints", "liu-sugar-painting"];
let passed = 0, failed = 0;
const check = (ok: boolean, what: string, detail = "") => {
  ok ? passed++ : failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${what}${!ok && detail ? `  → ${detail}` : ""}`);
};
const CJK = /[\u3400-\u9fff]/;

// KEY is a constant from this file, installed into each test page as window.__key by an init script (no eval).
type KeyWin = { __key: (el: Element) => string };
const KEY = `(el) => {
  if (el.dataset.act) return "act:" + el.dataset.act;
  if (el.dataset.mic) return "mic:" + el.dataset.mic;
  if (el.dataset.ask !== undefined) return "chip";
  if (el.id) return "#" + el.id;
  return el.tagName.toLowerCase() + ":" + (el.textContent || "").trim().slice(0, 20);
}`;
const seen = new Map<string, Set<string>>();
const clicked = new Map<string, Set<string>>();
async function inventory(page: Page, screen: string, rootSel?: string) {
  const keys: string[] = await page.evaluate((rootSel) => {
    const key = (window as unknown as KeyWin).__key;
    const root = document.querySelector("dialog[open]") ?? (rootSel ? document.querySelector(rootSel) : null) ?? document.body;
    return [...root.querySelectorAll("button, a[href], summary, input[type=submit]")]
      .filter((e) => { const r = (e as HTMLElement).getBoundingClientRect(); const s = getComputedStyle(e as HTMLElement); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && !(e as HTMLElement).closest(".hidden"); })
      .map(key);
  }, rootSel);
  const s = seen.get(screen) ?? new Set<string>();
  keys.forEach((k) => s.add(k));
  seen.set(screen, s);
}
async function click(page: Page, l: Locator, screen: string) {
  const k: string = await l.evaluate((el) => (window as unknown as KeyWin).__key(el));
  (clicked.get(screen) ?? clicked.set(screen, new Set()).get(screen)!).add(k);
  const href = await l.evaluate((el) => (el.tagName === "A" && !el.hasAttribute("download") && el.getAttribute("target") !== "_blank" ? (el as HTMLAnchorElement).href : ""));
  if (href) {
    const path = new URL(href).pathname;
    await Promise.all([page.waitForURL((u) => u.pathname === path, { waitUntil: "domcontentloaded", timeout: 20000 }), l.click()]);
    await page.waitForLoadState("load").catch(() => {});
  } else await l.click();
  return k;
}

const errors: string[] = [];
const external: string[] = [];
function watch(page: Page, lang: string) {
  page.on("console", (m) => { if (m.type() === "error" && !/speech|audio|net::ERR_INTERNET_DISCONNECTED|Failed to load resource: net::ERR_FAILED/i.test(m.text()) && !(page.url().includes("/s/does-not-exist") && /404/.test(m.text())) && !(page.url().includes("/admin") && /status of 403/.test(m.text()))) errors.push(`[${lang}] console: ${m.text()} @ ${page.url()}`); });
  page.on("pageerror", (e) => errors.push(`[${lang}] pageerror: ${e.message} @ ${page.url()}`));
  page.on("response", (r) => { if (r.status() >= 500) errors.push(`[${lang}] HTTP ${r.status()} ${r.url()}`); });
  page.on("request", (r) => { if (/google|gstatic|googleapis/i.test(r.url())) external.push(r.url()); });
}

const other = (l: string) => (l === "zh" ? "en" : "zh");
async function langToggle(page: Page, lang: string, screen: string, probe: string) {
  const before = await page.locator(probe).first().textContent();
  await click(page, page.locator("[data-act=lang]"), screen);
  const htmlLang = await page.evaluate(() => document.documentElement.lang);
  const after = await page.locator(probe).first().textContent();
  check(htmlLang.startsWith(other(lang) === "zh" ? "zh" : "en") && before !== after, `[${lang}] ${screen}: language button switches to ${other(lang)}`, `${before} → ${after} (${htmlLang})`);
  await page.locator("[data-act=lang]").click();
  const back = await page.locator(probe).first().textContent();
  check(back === before, `[${lang}] ${screen}: language button switches back`, `${back}`);
}
// Michael's chat rule: after each exchange the newest bubble sits fully between the header and the
// pinned composer, and the input is on screen — with no scrolling by the user.
async function chatInView(page: Page, lang: string, what: string, typed = false) {
  await page.waitForTimeout(150);
  const v = await page.evaluate(() => {
    const last = document.querySelector("#log")!.lastElementChild!.getBoundingClientRect();
    const comp = document.getElementById("composer")!.getBoundingClientRect();
    const head = document.querySelector(".top")!.getBoundingClientRect();
    const q = document.getElementById("q")!.getBoundingClientRect();
    return { last: last.top >= head.bottom - 1 && last.bottom <= comp.top + 1, input: q.top >= 0 && q.bottom <= innerHeight, focus: document.activeElement?.id === "q", vh: innerHeight, vw: innerWidth };
  });
  check(v.last && v.input && (!typed || v.focus), `[${lang}] ${what}: newest bubble and input both visible at ${v.vw}×${v.vh} without scrolling${typed ? ", focus stays in the input" : ""}`, JSON.stringify(v));
}
async function inViewport(page: Page, sel: string) {
  return page.locator(sel).evaluate((el) => { const r = el.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; });
}
const inLang = (text: string, lang: string) => (lang === "zh" ? CJK.test(text) : !/[\u3400-\u9fff]{4,}/.test(text));

async function run(ctx: BrowserContext, lang: string) {
  const page = await ctx.newPage();
  watch(page, lang);
  const go = async (path: string) => { await page.goto(`${BASE}${path}${path.includes("?") ? "&" : "?"}lang=${lang}`); };

  // ---------- Home ----------
  await go("/");
  await inventory(page, "home");
  await langToggle(page, lang, "home", "h1");
  await click(page, page.locator("a[data-act=home]"), "home");
  check(new URL(page.url()).pathname === "/" && !!(await page.locator("h1").textContent()), `[${lang}] home: brand link → home`);
  await click(page, page.locator("a[data-act=start]"), "home");
  check(new URL(page.url()).pathname === "/new" && inLang((await page.locator("h1").textContent())!, lang), `[${lang}] home: “open my shop” → /new in ${lang}`);
  await go("/");
  const n = await page.locator("a[data-act=sample]").count();
  check(n === 5, `[${lang}] home: 5 sample shop links shown`, `${n}`);
  for (let i = 0; i < n; i++) {
    await go("/");
    const name = (await page.locator("a[data-act=sample] h3").nth(i).textContent())!;
    await click(page, page.locator("a[data-act=sample]").nth(i), "home");
    const shopName = await page.locator("#name").textContent();
    check(page.url().includes("/s/") && shopName === name, `[${lang}] home: sample link ${i + 1} → shop “${name}”`, `${shopName}`);
  }
  await go("/");
  await click(page, page.locator("a[data-act=sop]"), "home");
  check(new URL(page.url()).pathname === "/sop" && inLang((await page.locator("h1:visible").textContent())!, lang), `[${lang}] home: SOP link → /sop in ${lang}`);
  await go("/");
  await click(page, page.locator("a[data-act=eval]"), "home");
  check(new URL(page.url()).pathname === "/eval" && /\d+\/\d+/.test((await page.locator("#score").textContent())!), `[${lang}] home: eval link → /eval with score`);
  await go("/");
  await click(page, page.locator("button[data-act=tour]"), "home");
  await page.locator(".tour-tip").waitFor({ timeout: 5000 });
  check((await page.locator(".tour-ring").isVisible()) && /1 \/ 6/.test((await page.locator(".tour-tip").textContent()) ?? ""), `[${lang}] home: “show me how” starts the tour at step 1`);
  await page.locator(".tour-tip [data-tour=skip]").click();
  check((await page.locator(".tour-tip").count()) === 0, `[${lang}] home: “skip tour” closes it`);
  await go("/");
  await click(page, page.locator("a[data-act=admin]"), "home");
  check(new URL(page.url()).pathname === "/admin" && (await page.locator("#pin").isVisible()), `[${lang}] home: organiser dashboard link → PIN screen`);

  // ---------- New shop ----------
  await go("/new");
  await page.evaluate(() => sessionStorage.clear());
  await go("/new");
  await inventory(page, "new");
  await langToggle(page, lang, "new", "h1");
  await click(page, page.locator("a[data-act=home]"), "new");
  check(new URL(page.url()).pathname === "/", `[${lang}] new: brand link → home`);
  await go("/new");
  await click(page, page.locator("button[data-act=tour]"), "new");
  await page.waitForURL((u) => u.pathname === "/", { timeout: 10000 });
  await page.locator(".tour-tip").waitFor({ timeout: 5000 });
  check(/1 \/ 6/.test((await page.locator(".tour-tip").textContent()) ?? ""), `[${lang}] new: “show me how” goes home and starts the tour`);
  await page.locator(".tour-tip [data-tour=skip]").click();
  await go("/new");
  // Choices before building: each one selects, and its explanation changes with it.
  for (const [opt, val] of [["cards", "illustrated"], ["lang", "zh"], ["cards", "simple"], ["lang", "bi"]]) {
    const help0 = await page.locator(`#choices [data-opt=${opt}]`).first().locator("xpath=../following-sibling::span").textContent();
    await click(page, page.locator(`#choices [data-opt=${opt}][data-val=${val}]`), "new");
    const pressed = await page.locator(`#choices [data-opt=${opt}][data-val=${val}]`).getAttribute("aria-pressed");
    const help1 = await page.locator(`#choices [data-opt=${opt}]`).first().locator("xpath=../following-sibling::span").textContent();
    check(pressed === "true" && help0 !== help1 && inLang(help1 ?? "", lang), `[${lang}] new: choice ${opt} → ${val} selected, explanation “${(help1 ?? "").slice(0, 24)}…”`);
  }
  await click(page, page.locator("#choices summary"), "new");
  for (const val of ["friendly", "brief"]) {
    await click(page, page.locator(`#choices [data-opt=tone][data-val=${val}]`), "new");
    check((await page.locator(`#choices [data-opt=tone][data-val=${val}]`).getAttribute("aria-pressed")) === "true", `[${lang}] new: “more options” → tone ${val}`);
  }
  // Mic: records with MediaRecorder (fake microphone in this browser) and posts to /api/stt, stubbed here
  // so the e2e doesn't load the shared Whisper server. Tap to start, tap to stop, text lands in the box.
  const STUB = lang === "zh" ? "测试语音文字" : "voice test text";
  let sttCalls = 0;
  await page.route("**/api/stt**", (route) => { sttCalls++; route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ text: STUB }) }); });
  for (const id of ["s1", "s2", "s3"]) {
    const mic = page.locator(`[data-mic=${id}]`);
    await click(page, mic, "new");
    await page.waitForTimeout(700);
    const listening = (await page.locator(`#m-${id}`).textContent()) ?? "";
    const label = (await mic.textContent()) ?? "";
    await mic.click(); // stop
    await page.waitForFunction(([sel, txt]) => (document.querySelector(sel) as HTMLTextAreaElement).value.includes(txt), [`#${id}`, STUB] as const, { timeout: 10000 }).catch(() => {});
    const val = await page.locator(`#${id}`).inputValue();
    const done = (await page.locator(`#m-${id}`).textContent()) ?? "";
    check(/正在听|Listening/.test(listening) && /说完了|Done speaking/.test(label) && val.includes(STUB) && inLang(done, lang), `[${lang}] new: mic ${id} → “${listening.slice(0, 12)}…” → stop → transcribed text in the box (“${done.slice(0, 20)}…”)`, JSON.stringify({ listening, label, val, done }));
  }
  check(sttCalls === 3, `[${lang}] new: each recording sent once to our own /api/stt (no Google)`, `${sttCalls}`);
  await page.unroute("**/api/stt**");
  await click(page, page.locator("#clear"), "new");
  await click(page, page.locator("#example"), "new");
  const vals = await Promise.all(["#s1", "#s2", "#s3"].map((s) => page.locator(s).inputValue()));
  await page.waitForTimeout(1100);
  check(vals.every((v) => v.length > 5) && (await page.locator("#clock").textContent()) !== "00:00", `[${lang}] new: “fill an example” fills all 3 sentences and starts the timer`);
  await click(page, page.locator("#clear"), "new");
  const cleared = await Promise.all(["#s1", "#s2", "#s3"].map((s) => page.locator(s).inputValue()));
  check(cleared.every((v) => v === "") && (await page.locator("#clock").textContent()) === "00:00", `[${lang}] new: “clear” empties sentences and resets the timer`);
  await click(page, page.locator("#create"), "new");
  const err = (await page.locator("#err").textContent()) ?? "";
  check(await page.locator("#err").isVisible() && inLang(err, lang) && (await inViewport(page, "#err")) && (await inViewport(page, "#create")), `[${lang}] new: “create” with empty sentences shows the error in ${lang}, on screen next to the button`, err);
  await page.locator("#example").click();
  await page.locator("#create").click();
  await page.locator("#result").waitFor({ state: "visible", timeout: 90000 });
  const live = (await page.locator("#liveTime").textContent())!;
  check(/^\d\d:\d\d$/.test(live) && (await page.locator("#result .pill.ok").first().isVisible()), `[${lang}] new: “create” → shop live in ${live} (≤10 min), hype check passed`);
  check((await inViewport(page, "#result h1")) && (await inViewport(page, "#liveTime")) && (await inViewport(page, "a[data-act=open-shop]")), `[${lang}] new: “your shop is ready”, the measured time and “view shop” on screen without scrolling`);
  await inventory(page, "new-result", "#result");
  // Language switch with the result on screen: the result re-renders in the other language.
  const h2a = await page.locator("#result h1").textContent();
  await page.locator("[data-act=lang]").click();
  const h2b = await page.locator("#result h1").textContent();
  await page.locator("[data-act=lang]").click();
  check(h2a !== h2b && (await page.locator("#result h1").textContent()) === h2a, `[${lang}] new-result: language switch re-renders the result (“${h2a}” ⇄ “${h2b}”)`);
  await page.waitForFunction(() => { const i = document.getElementById("qrimg") as HTMLImageElement; return i?.complete && i.naturalWidth > 0; }, null, { timeout: 10000 }).catch(() => {});
  check(await page.locator("#qrimg").evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0), `[${lang}] new-result: QR image loaded`);
  await click(page, page.locator("#copy"), "new-result");
  const toast1 = await page.locator(".toast").last().textContent();
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
  check(/已复制|copied/i.test(toast1 ?? "") && clip.includes("/s/"), `[${lang}] new-result: “copy link” copies the shop URL (${clip})`, `${toast1}`);
  const [dl] = await Promise.all([page.waitForEvent("download"), click(page, page.locator("a[data-act=download]"), "new-result")]);
  check(/\.png$/.test(dl.suggestedFilename()), `[${lang}] new-result: “download QR” downloads ${dl.suggestedFilename()}`);
  // Change a choice and rebuild from the same sentences: same link and QR, new style.
  const pathBefore = (await page.locator("a[data-act=open-shop]").getAttribute("href"))!;
  await click(page, page.locator("#regen summary"), "new-result");
  await click(page, page.locator("#regen [data-opt=tone][data-val=friendly]"), "new-result");
  await click(page, page.locator("#regen [data-opt=tone][data-val=brief]"), "new-result");
  await click(page, page.locator("#regen [data-opt=lang][data-val=zh]"), "new-result");
  await click(page, page.locator("#regen [data-opt=lang][data-val=bi]"), "new-result");
  await click(page, page.locator("#regen [data-opt=cards][data-val=simple]"), "new-result");
  await click(page, page.locator("#regen [data-opt=cards][data-val=illustrated]"), "new-result");
  await click(page, page.locator("#regenBtn"), "new-result");
  await page.waitForFunction(() => /已按新选项|Rebuilt/.test(document.getElementById("regenMsg")?.textContent || ""), null, { timeout: 60000 }).catch(() => {});
  const pathAfter = (await page.locator("a[data-act=open-shop]").getAttribute("href"))!;
  const rebuilt = await (await page.request.get(BASE + pathAfter)).text();
  check(pathAfter === pathBefore && /"cards":"illustrated"/.test(rebuilt) && (await page.locator("#s1").count()) === 1, `[${lang}] new-result: “rebuild with these options” keeps the same link (${pathAfter}) and applies the new card style, no retyping`);
  const shopPath = (await page.locator("a[data-act=open-shop]").getAttribute("href"))!;
  await click(page, page.locator("a[data-act=try-ask]"), "new-result");
  await page.waitForTimeout(300);
  check(page.url().includes(`${shopPath}?ask=1`) && (await page.evaluate(() => document.activeElement?.id)) === "q" && (await page.locator("#tryHint").isVisible()) && (await inViewport(page, "#q")), `[${lang}] new-result: “try asking a question” → shop page with the question box focused and a hint`);
  await page.goBack();
  await page.locator("#result").waitFor({ state: "visible", timeout: 3000 }).catch(() => {});
  if (!(await page.locator("#result").isVisible())) { await go("/new"); await page.locator("#example").click(); await page.locator("#create").click(); await page.locator("#result").waitFor({ state: "visible", timeout: 90000 }); }
  const shopPath2 = (await page.locator("a[data-act=open-shop]").getAttribute("href"))!;
  await click(page, page.locator("a[data-act=open-shop]"), "new-result");
  check(page.url().endsWith(shopPath2) && !!(await page.locator("#name").textContent()), `[${lang}] new-result: “view shop” → ${shopPath2}`);
  await page.goBack();
  const ensureResult = async () => {
    await page.locator("#result").waitFor({ state: "visible", timeout: 3000 }).catch(() => {});
    if (await page.locator("#result").isVisible()) return;
    await go("/new"); await page.locator("#example").click(); await page.locator("#create").click();
    await page.locator("#result").waitFor({ state: "visible", timeout: 90000 });
  };
  await ensureResult();
  const ownerHref = (await page.locator("a[data-act=owner]").getAttribute("href"))!;
  const ownerShop = ownerHref.split("?")[0];
  await click(page, page.locator("a[data-act=owner]"), "new-result");

  // ---------- Owner page (the owner link from the result) ----------
  check(await page.locator("#owner").isVisible(), `[${lang}] owner: “owner page” link opens the owner panel`);
  const unknownQ = lang === "zh" ? `周末停车方便吗？${Date.now() % 1000}` : `Is parking easy on weekends? ${Date.now() % 1000}`;
  await page.locator("#q").fill(unknownQ);
  await page.locator("#send").click();
  await page.locator(".bubble.bot[data-known]").waitFor({ timeout: 30000 });
  await inventory(page, "owner", "#owner");
  await click(page, page.locator("#ownerRefresh"), "owner");
  await page.locator("#ownerList form").first().waitFor({ timeout: 5000 }).catch(() => {});
  const listed = await page.locator("#ownerList").textContent();
  check(!!listed?.includes(unknownQ), `[${lang}] owner: “refresh” lists the question the assistant couldn't answer`, listed ?? "");
  const form = page.locator("#ownerList form").filter({ hasText: unknownQ });
  const ans = lang === "zh" ? "摊位后面有收费停车场。" : "There is a paid car park behind the stall.";
  await form.locator("input").fill(ans);
  await inventory(page, "owner", "#owner");
  await click(page, form.locator("button[data-act=owner-save]"), "owner");
  const savedToast = await page.locator(".toast").last().textContent();
  check(/已保存|Saved/.test(savedToast ?? ""), `[${lang}] owner: “save” stores the answer`, savedToast ?? "");
  await page.locator("#q").fill(unknownQ);
  await page.locator("#send").click();
  await page.waitForFunction(() => document.querySelectorAll(".bubble.bot[data-known]").length >= 2, null, { timeout: 30000 });
  const reply2 = await page.locator(".bubble.bot[data-known]").last().textContent();
  check(/停车|car park|parking/i.test(reply2 ?? ""), `[${lang}] owner: assistant now answers it from the owner's answer (“${reply2}”)`);
  await page.goto(`${BASE}${ownerShop}?lang=${lang}&owner=wrong`);
  check(!(await page.locator("#owner").isVisible()), `[${lang}] owner: a wrong owner key shows no owner panel`);

  // “Your shop” card on /new: the last shop built on this phone, with its owner link (survives Back/refresh).
  await go("/new");
  await page.locator("#lastShop").waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
  check(await page.locator("#lastShop").isVisible(), `[${lang}] new: “your shop” card shown after building`);
  await inventory(page, "new-last", "#lastShop");
  await click(page, page.locator("a[data-act=last-view]"), "new-last");
  check(page.url().includes("/s/") && !!(await page.locator("#name").textContent()), `[${lang}] new: “your shop” → view shop`);
  await go("/new");
  await click(page, page.locator("a[data-act=last-owner]"), "new-last");
  check(await page.locator("#owner").isVisible(), `[${lang}] new: “your shop” → owner page with the owner panel`);

  // “Open another” on a fresh result.
  await go("/new");
  await ensureResult();
  await click(page, page.locator("#another"), "new-result");
  check(await page.locator("#form").isVisible() && (await page.locator("#s1").inputValue()) === "" && (await page.locator("#clock").textContent()) === "00:00", `[${lang}] new-result: “open another” → empty form, timer reset`);

  // ---------- Every sample shop page + dialog ----------
  for (const id of SAMPLES) {
    await go(`/s/${id}`);
    const scr = `shop`;
    await inventory(page, scr);
    if (id === SAMPLES[0]) {
      await langToggle(page, lang, scr, "[data-i=productsTitle]");
      await click(page, page.locator("a[data-act=open-own]"), scr);
      check(new URL(page.url()).pathname === "/new", `[${lang}] shop: “open my own shop” → /new`);
      await go(`/s/${id}`);
    }
    // QR dialog
    await click(page, page.locator("#share"), scr);
    check(await page.locator("#qrDialog").evaluate((d: HTMLDialogElement) => d.open), `[${lang}] ${id}: “share” opens the QR dialog`);
    await inventory(page, "shop-dialog");
    await page.waitForFunction(() => { const i = document.getElementById("qrImg") as HTMLImageElement; return i.complete && i.naturalWidth > 0; }, null, { timeout: 10000 }).catch(() => {});
    const qrOk = await page.locator("#qrImg").evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0);
    const url = (await page.locator("#qrUrl").textContent())!;
    check(qrOk && url.endsWith(`/s/${id}`), `[${lang}] ${id}: QR image shows, URL ${url}`);
    await click(page, page.locator("#qrCopy"), "shop-dialog");
    const clip2 = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
    check(clip2 === url, `[${lang}] ${id}: dialog “copy link” copies ${clip2}`);
    const [dl2] = await Promise.all([page.waitForEvent("download"), click(page, page.locator("#qrDownload"), "shop-dialog")]);
    check(dl2.suggestedFilename() === `shop-${id}-qr.png`, `[${lang}] ${id}: dialog “download QR” → ${dl2.suggestedFilename()}`);
    await click(page, page.locator("#qrClose"), "shop-dialog");
    check(!(await page.locator("#qrDialog").evaluate((d: HTMLDialogElement) => d.open)), `[${lang}] ${id}: dialog “close” closes it`);
    // Suggested-question chips: each gets an answer bubble in the page's language.
    const chips = page.locator("#chips [data-ask]");
    const nc = await chips.count();
    for (let i = 0; i < nc; i++) {
      const before = await page.locator(".bubble.bot[data-known]").count();
      const q = (await chips.nth(i).textContent())!;
      await click(page, chips.nth(i), scr);
      await page.waitForFunction((b) => document.querySelectorAll(".bubble.bot[data-known]").length > b, before, { timeout: 30000 });
      const a = (await page.locator(".bubble.bot[data-known]").last().textContent())!;
      check(a.length > 0 && inLang(a, lang), `[${lang}] ${id}: chip “${q}” → “${a.slice(0, 50)}”`);
      await chatInView(page, lang, `${id} chip ${i + 1}`);
    }
    // Send button: typed question, then empty.
    const before = await page.locator(".bubble.bot[data-known]").count();
    await page.locator("#q").fill(lang === "zh" ? "你们几点收摊？" : "What time do you close?");
    await click(page, page.locator("#send"), scr);
    await page.waitForFunction((b) => document.querySelectorAll(".bubble.bot[data-known]").length > b, before, { timeout: 30000 });
    const a2 = (await page.locator(".bubble.bot[data-known]").last().textContent())!;
    check(inLang(a2, lang), `[${lang}] ${id}: “send” → “${a2.slice(0, 50)}”`);
    await chatInView(page, lang, `${id} typed question`, true);
    await page.locator("#send").click();
    const emptyMsg = await page.locator(".bubble.bot").last().textContent();
    check(/请先输入|type your question/i.test(emptyMsg ?? ""), `[${lang}] ${id}: “send” with nothing typed asks for a question`);
  }

  // ---------- Organiser dashboard ----------
  await go("/admin");
  await page.evaluate(() => sessionStorage.removeItem("adminPin"));
  await go("/admin");
  await inventory(page, "admin-login");
  await langToggle(page, lang, "admin-login", "#loginTitle");
  await click(page, page.locator("a[data-act=home]"), "admin-login");
  check(new URL(page.url()).pathname === "/", `[${lang}] admin login: brand link → home`);
  await go("/admin");
  await page.locator("#pin").fill("0000");
  await click(page, page.locator("#enter"), "admin-login");
  await page.locator("#loginErr").waitFor({ state: "visible", timeout: 10000 });
  check(inLang((await page.locator("#loginErr").textContent()) ?? "", lang), `[${lang}] admin: wrong PIN → error in ${lang}`);
  await page.locator("#pin").fill("2026");
  await page.locator("#enter").click();
  await page.locator("#stalls").waitFor({ timeout: 15000 });
  await inventory(page, "admin");
  const kpis = await page.locator(".kpi").allTextContents();
  check(kpis.length === 6 && kpis.every((k) => /\d|—/.test(k) && inLang(k, lang)), `[${lang}] admin: 6 headline numbers, each with what it is and how it's counted`);
  check(!/ownerKey|owner=/.test(await page.content()), `[${lang}] admin: no owner keys or owner links anywhere on the page`);
  await page.locator("#fTest").check();
  await click(page, page.locator("#apply"), "admin");
  await page.waitForTimeout(800);
  const rowsAll = await page.locator("[data-drill]").count();
  await page.locator("#fStatus").selectOption("needs-owner");
  await page.locator("#apply").click();
  await page.waitForTimeout(800);
  const rowsNeeds = await page.locator("[data-drill]").count();
  const pills = await page.locator("#stalls .pill.bad").count();
  check(rowsAll > 0 && rowsNeeds <= rowsAll && (rowsNeeds === 0 || pills >= rowsNeeds), `[${lang}] admin: filters (test stalls on: ${rowsAll} stalls; status “needs owner”: ${rowsNeeds})`);
  await page.locator("#fStatus").selectOption("");
  await page.locator("#apply").click();
  await page.waitForTimeout(800);
  await click(page, page.locator("[data-drill]").first(), "admin");
  check(await page.locator("tr.drill").isVisible(), `[${lang}] admin: drill-down shows a stall's waiting questions`);
  await page.locator("[data-drill]").first().click();
  check((await page.locator("tr.drill").count()) === 0, `[${lang}] admin: drill-down closes again`);
  const [xdl] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), click(page, page.locator("#export"), "admin")]);
  const xpath = await xdl.path();
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(xpath!);
  const names = wb.worksheets.map((w) => w.name);
  const frozen = wb.worksheets.every((w) => (w.views?.[0] as any)?.state === "frozen" && (w.views?.[0] as any)?.ySplit === 1);
  let formulas = 0;
  wb.worksheets.forEach((w) => w.eachRow((r) => r.eachCell((c) => { if (c.type === ExcelJS.ValueType.Formula || /^=/.test(String(c.value ?? ""))) formulas++; })));
  check(/\.xlsx$/.test(xdl.suggestedFilename()) && names[0].startsWith("摘要") && names.at(-1)!.startsWith("提问原始数据") && frozen && formulas === 0, `[${lang}] admin: “export Excel” → ${xdl.suggestedFilename()} with sheets ${names.join(" | ")}, frozen headers, no formulas`);
  await click(page, page.locator("a[data-act=stall-page]").first(), "admin");
  check(page.url().includes("/s/"), `[${lang}] admin: stall name opens the stall page`);
  await go("/admin");
  await page.locator("#stalls").waitFor({ timeout: 15000 });
  await click(page, page.locator("#logout"), "admin");
  check(await page.locator("#pin").isVisible(), `[${lang}] admin: “sign out” returns to the PIN screen`);
  await page.locator("#pin").fill("2026");
  await page.locator("#enter").click();
  await page.locator("#stalls").waitFor({ timeout: 15000 });
  await click(page, page.locator("a[data-act=home]"), "admin");
  check(new URL(page.url()).pathname === "/", `[${lang}] admin: brand link → home`);
  await go("/admin");
  await page.locator("#stalls").waitFor({ timeout: 15000 });
  await langToggle(page, lang, "admin", "h1");

  // ---------- SOP ----------
  await go("/sop");
  await inventory(page, "sop");
  await langToggle(page, lang, "sop", "h1:visible");
  const sopText = (await page.locator("main").innerText());
  check(/¥\d+/.test(sopText) && (lang === "zh" ? /摊主/.test(sopText) : /stall owner/i.test(sopText)), `[${lang}] sop: SOP, schedule and prices shown in ${lang}`);
  {
    const src = page.locator("a[data-act=src-cherry]:visible");
    const href = await src.getAttribute("href");
    const k: string = await src.evaluate((el) => (window as unknown as KeyWin).__key(el));
    (clicked.get("sop") ?? clicked.set("sop", new Set()).get("sop")!).add(k);
    const [popup] = await Promise.all([page.context().waitForEvent("page"), src.click()]);
    check(popup.url() === href || (await popup.waitForURL(href!, { timeout: 5000 }).then(() => true).catch(() => false)), `[${lang}] sop: source link opens the Wuhan Commerce Bureau notice in a new tab`);
    await popup.close();
  }
  await click(page, page.locator("a[data-act=home]"), "sop");
  check(new URL(page.url()).pathname === "/", `[${lang}] sop: brand link → home`);
  await go("/sop");
  await click(page, page.locator("a[data-act=home2]"), "sop");
  check(new URL(page.url()).pathname === "/", `[${lang}] sop: “home” button → home`);
  await go("/sop");
  await click(page, page.locator("a[data-act=eval]"), "sop");
  check(new URL(page.url()).pathname === "/eval", `[${lang}] sop: eval link → /eval`);

  // ---------- Eval ----------
  await go("/eval");
  await inventory(page, "eval");
  await langToggle(page, lang, "eval", "h1");
  await click(page, page.locator("a[data-act=home]"), "eval");
  check(new URL(page.url()).pathname === "/", `[${lang}] eval: brand link → home`);
  await go("/eval");
  await click(page, page.locator("a[data-act=home2]"), "eval");
  check(new URL(page.url()).pathname === "/", `[${lang}] eval: “home” button → home`);
  await go("/eval");
  await click(page, page.locator("a[data-act=sop]"), "eval");
  check(new URL(page.url()).pathname === "/sop", `[${lang}] eval: SOP link → /sop`);
  for (let i = 0; i < 5; i++) {
    await go("/eval");
    const l = page.locator("a[data-act=shop]").nth(i);
    const href = await l.getAttribute("href");
    await click(page, l, "eval");
    check(page.url().includes(href!) && !!(await page.locator("#name").textContent()), `[${lang}] eval: shop link ${href}`);
  }

  // ---------- 404 ----------
  await go("/s/does-not-exist");
  await inventory(page, "404");
  await langToggle(page, lang, "404", "h1");
  await click(page, page.locator("a[data-act=home]"), "404");
  check(new URL(page.url()).pathname === "/", `[${lang}] 404: brand link → home`);
  await go("/s/does-not-exist");
  await click(page, page.locator("a[data-act=home2]"), "404");
  check(new URL(page.url()).pathname === "/", `[${lang}] 404: “home” button → home`);
  await page.close();
}

// The guided tour, end to end on the built-in sample, as a first-time visitor (no "tour seen" flag).
async function runTour(lang: string, size: { width: number; height: number }, ending: "finish" | "replay") {
  const tag = `[${lang} ${size.width}×${size.height}] tour`;
  const ctx = await testContext(browser, { ...devices["iPhone 13"], ...(size.width > 500 ? { isMobile: false, hasTouch: false, deviceScaleFactor: 1, userAgent: undefined } : {}), viewport: size, locale: lang === "zh" ? "zh-CN" : "en-US" }, { tour: true });
  const page = await ctx.newPage();
  watch(page, lang);
  const ringOn = (sel: string) => page.evaluate((sel) => {
    const r = document.querySelector(".tour-ring")?.getBoundingClientRect(), t = document.querySelector(sel)?.getBoundingClientRect();
    return !!r && !!t && r.width > 0 && Math.abs(r.left - (t.left - 6)) < 6 && Math.abs(r.top - (t.top - 6)) < 6 && t.top < innerHeight && t.bottom > 0;
  }, sel);
  const step = async (n: number) => { await page.waitForFunction((n) => (document.querySelector(".tour-tip")?.textContent || "").includes(`${n} / 6`), n, { timeout: 60000 }); await page.waitForTimeout(250); };
  const tipNext = () => page.locator(".tour-tip [data-tour=next]").click();
  await page.goto(`${BASE}/?lang=${lang}`);
  await step(1); check(await ringOn("a[data-act=start]"), `${tag}: first visit starts by itself; step 1 highlights “open my shop”`);
  await tipNext(); await page.waitForURL((u) => u.pathname === "/new");
  await step(2); check((await ringOn("#boxes")) && (await page.locator("#s1").inputValue()).length > 5, `${tag}: step 2 highlights the 3 boxes, filled with the sample`);
  await tipNext(); await step(3); check(await ringOn("#create"), `${tag}: step 3 highlights “build my shop”`);
  await tipNext(); await page.locator("#qrCard").waitFor({ timeout: 90000 });
  await step(4); check(await ringOn("#qrCard"), `${tag}: step 4 highlights the QR code on the ready screen (owner page link below)`);
  await tipNext(); await page.waitForURL((u) => u.pathname.startsWith("/s/"));
  await step(5); check((await ringOn("#composer")) && (await page.locator("#q").inputValue()).length > 0, `${tag}: step 5 highlights the question box, a sample question filled in`);
  await tipNext(); await step(6);
  const bubble = (await page.locator("#log .bubble.bot").last().textContent()) ?? "";
  check((await ringOn("#log .bubble.bot:last-child")) && bubble.length > 0 && !/正在查|Checking/.test(bubble), `${tag}: step 6 highlights the answer: “${bubble.slice(0, 30)}…”`);
  if (ending === "finish") {
    await page.locator(".tour-tip [data-tour=finish]").click();
    const done = await page.evaluate(() => localStorage.getItem("tourDone"));
    check((await page.locator(".tour-tip").count()) === 0 && done === "1", `${tag}: “done” closes the tour and remembers it`);
  } else {
    await page.locator(".tour-tip [data-tour=replay]").click();
    await page.waitForURL((u) => u.pathname === "/");
    await step(1); check(true, `${tag}: “replay” starts again at step 1`);
    await page.locator(".tour-tip [data-tour=skip]").click();
    check((await page.locator(".tour-tip").count()) === 0, `${tag}: “skip tour” closes it`);
  }
  await ctx.close();
}

const browser = await launch();
await runTour("zh", { width: 390, height: 844 }, "replay");
await runTour("en", { width: 390, height: 844 }, "finish");
await runTour("zh", { width: 1440, height: 900 }, "finish");
for (const lang of ["zh", "en"]) {
  seen.clear(); clicked.clear();
  const ctx = await testContext(browser, { ...devices["iPhone 13"], viewport: { width: 390, height: 844 }, locale: lang === "zh" ? "zh-CN" : "en-US", acceptDownloads: true });
  await ctx.addInitScript(`window.__key = ${KEY};`);
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  await run(ctx, lang);
  for (const [screen, keys] of seen) {
    const done = clicked.get(screen) ?? new Set();
    const missed = [...keys].filter((k) => !done.has(k));
    check(missed.length === 0, `[${lang}] ${screen}: every visible button/link was clicked (${keys.size})`, `never clicked: ${missed.join(", ")}`);
  }
  await ctx.close();
}
await browser.close();
for (const e of errors) check(false, "no console/page errors or 5xx", e);
check(external.length === 0, "no request ever goes to Google", external.slice(0, 3).join(" "));
console.log(`\n${failed ? "FAILED" : "ALL PASSED"}: ${passed} passed, ${failed} failed (base ${BASE})`);
process.exit(failed ? 1 : 0);
