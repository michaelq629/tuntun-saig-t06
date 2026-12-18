// Bug hunt on the live site: real flows as staff and manager, messy-user paths and a 300-click monkey test,
// on a phone (390x844) and a desktop, in Chinese and English. Every bug fixed so far has a check here.
//   node --import tsx cafe-34/scripts/bughunt.ts          (BASE defaults to the public URL)
// Resets go to LOCAL (http://localhost:5734): reset is refused from the internet on purpose.
import { chromium, type Page, type BrowserContext } from "playwright-core";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import ExcelJS from "exceljs";
import { homedir } from "node:os";

const BASE = process.env.BASE ?? "https://cafe-t06.besafr.app";
const LOCAL = process.env.LOCAL ?? "http://localhost:5734";
const ONLY = process.env.ONLY ?? ""; // e.g. ONLY=monkey
let failed = 0;
const fails: string[] = [];
const check = (ok: boolean, what: string, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${what}${extra ? `  ${String(extra).slice(0, 220)}` : ""}`);
  if (!ok) { failed++; fails.push(what); }
};
const reset = () => fetch(`${LOCAL}/api/reset`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });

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

const VIEWPORTS = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1280, height: 900 } },
} as const;
const FAKE_VOICE = ""; // the microphone is Chromium's fake device; speech-to-text is stubbed where a test needs it
const RAW = /\b(err|rule|tab|col)_[a-z]|undefined|NaN|\{[a-zA-Z]+\}|\[object Object\]|Infinity/;

// One watched page: console errors, uncaught errors, 5xx responses.
async function open(lang: "zh" | "en", vp: keyof typeof VIEWPORTS, query = "", ctx?: BrowserContext) {
  const c = ctx ?? (await browser.newContext({ ...VIEWPORTS[vp], locale: lang === "zh" ? "zh-CN" : "en-US", timezoneId: "Asia/Shanghai", acceptDownloads: true }));
  if (!ctx) await c.addInitScript({ content: FAKE_VOICE });
  const p = await c.newPage();
  const problems: string[] = [];
  let offlineOk = false;
  p.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  p.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    if (t.includes("status of 409")) return; // a refused action answers 409 on purpose
    if (offlineOk && /ERR_INTERNET_DISCONNECTED|ERR_FAILED|Failed to fetch/.test(t)) return;
    problems.push(`console: ${t}`);
  });
  p.on("response", (r) => { if (r.status() >= 500) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  await p.goto(`${BASE}/?lang=${lang}${query}`);
  await p.locator("[role=tabpanel]:not([hidden]) h2").first().waitFor();
  return { p, c, problems, allowOffline: (v: boolean) => { offlineOk = v; } };
}
const clear = (p: Page) => p.evaluate(() => { document.getElementById("status")!.textContent = ""; document.getElementById("alert")!.textContent = ""; });
async function msg(p: Page, sel: "#status" | "#alert", re: RegExp, timeout = 6000) {
  await p.waitForFunction(([s, src]) => document.getElementById("status")!.getAttribute("aria-busy") !== "true" && new RegExp(src).test(document.querySelector(s)!.textContent ?? ""), [sel, re.source] as [string, string], { timeout: Math.max(timeout, 9000) });
  return p.locator(sel).innerText();
}
const settle = (p: Page, ms = 900) => p.waitForTimeout(ms);
const serverState = (p: Page) => p.evaluate(async () => (await (await fetch("/api/bootstrap", { cache: "no-store" })).json()));
const openEntries = async (p: Page, id: string) => (await serverState(p)).entries.filter((e: { staffId: string; end?: string }) => e.staffId === id && !e.end).length;
async function noRaw(p: Page, where: string, ok: (c: boolean, w: string, e?: string) => void) {
  const text = await p.evaluate(() => document.body.innerText);
  const m = text.match(RAW);
  ok(!m, `${where}: no raw codes or broken numbers on screen`, m ? `"${m[0]}" in ...${text.slice(Math.max(0, (m.index ?? 0) - 40), (m.index ?? 0) + 40)}...` : "");
}
// Pay sheet on screen: each row's pay is its total time at its rate (rounded to the fen); the total row is the sum.
async function payMathOk(p: Page) {
  return p.evaluate(() => {
    const rows = [...document.querySelectorAll("#panel-pay tbody tr")];
    const bad: string[] = [];
    let sum = 0;
    for (const r of rows) {
      const cells = [...r.querySelectorAll("td")].map((c) => (c as HTMLElement).innerText);
      const rateFen = Math.round(Number(cells[0].replace(/[^\d.]/g, "")) * 100);
      // (no named helper functions inside page.evaluate: tsx would wrap them in a __name() call the page doesn't have)
      const hm = cells[4].match(/(\d+)\s*(?:小时|h)/);
      const mm = cells[4].match(/(\d+)\s*(?:分|min)/);
      const total = (hm ? Number(hm[1]) * 60 : 0) + (mm ? Number(mm[1]) : 0);
      const pay = Math.round(Number(cells[5].replace(/[^\d.]/g, "")) * 100);
      if (Math.round((total * rateFen) / 60) !== pay) bad.push(`${(r.querySelector("th") as HTMLElement).innerText}: ${cells[4]} at ${cells[0]} vs ${cells[5]}`);
      sum += pay;
    }
    const totalCell = Number(((document.querySelector("#panel-pay tfoot td:nth-of-type(6)") as HTMLElement)?.innerText ?? "").replace(/[^\d.]/g, ""));
    if (Math.round(totalCell * 100) !== sum) bad.push(`total ${totalCell} != sum ${sum / 100}`);
    return { rows: rows.length, bad };
  });
}

// ===================== flows, per language and viewport =====================
async function flows(lang: "zh" | "en", vp: keyof typeof VIEWPORTS) {
  const Z = lang === "zh";
  const T = <A, B>(a: A, b: B) => (Z ? a : b);
  const tag = `[${lang} ${vp}]`;
  const ok = (c: boolean, w: string, e = "") => check(c, `${tag} ${w}`, e);
  await reset();
  const { p, c, problems, allowOffline } = await open(lang, vp, "&me=s01");

  // ---- staff: shifts, clock in/out, pay ----
  ok((await p.locator("#panel-shifts tbody tr").count()) > 0 && /26|28|30|32|35/.test(await p.locator("#why-shifts").innerText()), "staff: my shifts listed with the pay working shown");
  await p.locator("#tab-clock").click();
  await clear(p); await p.locator("#btn-clock-in").click();
  await msg(p, "#status", Z ? /已上班打卡/ : /Clocked in/);
  await clear(p); await p.locator("#btn-clock-out").click();
  await msg(p, "#status", Z ? /已下班打卡/ : /Clocked out/);
  ok((await p.locator("#clock-status").innerText()).includes(T("未上班", "not clocked in")) && (await openEntries(p, "s01")) === 0, "staff: clock in then out leaves no open record");
  await p.locator("#tab-pay").click();
  const pm = await payMathOk(p);
  ok(pm.rows === 20 && pm.bad.length === 0, "staff/manager: every pay row's working adds up and the total row is the sum", pm.bad.join(" | "));
  await noRaw(p, `${tag} pay tab`, check);

  // ---- staff: training as s20 ----
  await p.locator("#me").selectOption("s20");
  await p.locator("#tab-training").click();
  await clear(p); await p.locator("#train-safety").click();
  await msg(p, "#status", Z ? /已开始培训/ : /Started training/);
  await clear(p); await p.locator("#train-safety").click();
  await msg(p, "#status", Z ? /已完成培训并签到/ : /Finished and checked in/);
  ok((await p.locator("#card-safety .badge").innerText()) === T("已完成", "Done"), "staff: start then finish a module marks it done");

  // ---- manager: rebuild, gaps, CSV, assumptions, SOP ----
  await p.locator("#tab-schedule").click();
  await clear(p); await p.locator("#btn-rebuild").click();
  const rb = await msg(p, "#status", Z ? /排班已重新生成/ : /Schedule rebuilt/);
  const gapsListed = await p.locator("#panel-schedule ul.plain li").count();
  const gapsInTable = await p.locator("#panel-schedule td .gap").count();
  const gapsSaid = Number((await p.locator("#coverage").innerText()).match(T(/空缺 (\d+) 段/, /Gaps: (\d+)/))?.[1]);
  ok(gapsListed === gapsSaid && gapsInTable === gapsSaid && rb.includes(String(gapsSaid)), "manager: gap count agrees in the message, coverage line, table and list", `${rb} | list ${gapsListed} table ${gapsInTable} said ${gapsSaid}`);
  await p.locator("#tab-pay").click();
  const [dl] = await Promise.all([p.waitForEvent("download"), p.locator("#xlsx-pay-link").click()]);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile((await dl.path())!);
  const ws = wb.worksheets[1];
  const xbad: string[] = [];
  let xsum = 0;
  for (let i = 2; i < ws.rowCount; i++) {
    const rate = Math.round(Number(ws.getCell(`B${i}`).value) * 100);
    // exceljs reads a [h]:mm cell back as a Date counted from Excel's 1899-12-30 epoch; turn it back into minutes.
    const ev = ws.getCell(`E${i}`).value as unknown;
    const min = ev instanceof Date ? Math.round((ev.getTime() - Date.UTC(1899, 11, 30)) / 60000) : Math.round(Number(ev) * 1440);
    const pay = Math.round(Number(ws.getCell(`F${i}`).value) * 100);
    if (Math.round((min * rate) / 60) !== pay) xbad.push(`${ws.getCell(`A${i}`).value}: ${min} min at ${rate} -> ${pay}`);
    xsum += pay;
  }
  ok(ws.rowCount === 22 && xbad.length === 0 && xsum === Math.round(Number(ws.getCell(`F${ws.rowCount}`).value) * 100), "manager: Excel rows = time at the rate, total row = sum of rows", xbad.join(" | "));
  await p.locator("#tab-assumptions").click();
  ok((await p.locator("#panel-assumptions li").count()) >= 10, "manager: assumptions tab lists every assumption");
  await p.locator("#tab-sop").click();
  ok((await p.locator("#panel-sop .card").count()) === 5 && (await p.locator("#panel-sop dt").count()) === 35, "manager: SOP tab has 5 phases with 7 fields each");

  // ---- voice and typed commands for each flow ----
  const say = (t: string) => p.evaluate((x) => (window as unknown as { __cafe34: { simulateSpeech: (t: string) => Promise<void> } }).__cafe34.simulateSpeech(x), t);
  await p.locator("#me").selectOption("s01");
  const CMDS = [
    [T("查看我的排班", "show my shifts"), "#tab-shifts", /\S/],
    [T("上班打卡", "clock in"), null, Z ? /已上班打卡/ : /Clocked in/],
    [T("下班打卡", "clock out"), null, Z ? /已下班打卡/ : /Clocked out/],
    [T("培训", "training"), "#tab-training", /\S/],
    [T("工资", "pay"), "#tab-pay", /\S/],
    [T("全部排班", "full schedule"), "#tab-schedule", /\S/],
  ] as const;
  for (const how of ["voice", "typed"] as const) for (const [cmd, sel, re] of CMDS) {
    await clear(p);
    if (how === "voice") await say(cmd);
    else { await p.locator("#cmd").fill(cmd); await p.locator("#cmd").press("Enter"); }
    const out = await msg(p, "#status", re);
    ok(!sel || (await p.getAttribute(sel, "aria-selected")) === "true", `${how} "${cmd}"`, out);
  }

  // ===================== messy-user paths =====================
  // Double / triple clicks.
  await p.locator("#tab-clock").click();
  await clear(p); await p.locator("#btn-clock-in").click({ clickCount: 3 });
  await settle(p);
  ok((await openEntries(p, "s01")) === 1 && (await p.locator("#alert").innerText()) === "", "triple-click Clock in: one clock-in, no error shown", await p.locator("#alert").innerText());
  await clear(p); await p.locator("#btn-clock-out").dblclick();
  await settle(p);
  ok((await openEntries(p, "s01")) === 0 && (await p.locator("#alert").innerText()) === "", "double-click Clock out: clocked out once, no error shown", await p.locator("#alert").innerText());
  await p.locator("#me").selectOption("s20");
  await p.locator("#tab-training").click();
  await clear(p); await p.locator("#train-hygiene").dblclick();
  await settle(p);
  ok((await p.locator("#card-hygiene .badge").innerText()) === T("学习中", "In progress"), "double-click Start on a module: started, not instantly finished", await p.locator("#card-hygiene .badge").innerText());
  await clear(p); await p.locator("#train-hygiene").dblclick();
  await settle(p);
  ok((await p.locator("#card-hygiene .badge").innerText()) === T("已完成", "Done") && (await p.locator("#alert").innerText()) === "", "double-click Finish: done once, no error", await p.locator("#alert").innerText());
  await p.locator("#tab-schedule").click();
  await clear(p); await p.locator("#btn-rebuild").click({ clickCount: 3 });
  await settle(p);
  ok((await p.locator("#alert").innerText()) === "" && (await p.locator("#panel-schedule .ok").count()) === 1, "triple-click Rebuild: no error, check still 0 problems");
  await p.locator("#large-btn").click({ clickCount: 3 });
  await settle(p, 300);
  const px = await p.evaluate(() => getComputedStyle(document.documentElement).fontSize);
  ok((px === "22px") === ((await p.getAttribute("#large-btn", "aria-pressed")) === "true"), "triple-click Large text: button state matches the text size", px);
  if (px === "22px") await p.locator("#large-btn").click();
  await p.locator("#lang-btn").dblclick();
  await settle(p, 300);
  ok((await p.getAttribute("html", "lang")) === T("en", "zh-CN") && (await p.locator("#lang-btn").innerText()) === T("中文", "English"), "double-click language: switches exactly once, page and button agree");
  await p.locator("#lang-btn").click();
  await settle(p, 200);
  await p.locator("#me").selectOption("s01");
  await p.locator("#tab-clock").click();
  await clear(p); await p.locator("#cmd").fill(T("上班打卡", "clock in")); await p.locator("#cmd-go").dblclick();
  await settle(p);
  ok((await openEntries(p, "s01")) === 1 && (await p.locator("#alert").innerText()) === "", "double-click Go on a clock-in command: one clock-in, no error", await p.locator("#alert").innerText());
  await p.locator("#btn-clock-out").click(); await settle(p, 400);

  // Refresh keeps person, language and tab; Back and Forward land on a working page.
  await p.locator("#me").selectOption("s02");
  await p.locator("#tab-pay").click();
  await p.locator("#lang-btn").click();
  await p.reload();
  await p.locator("[role=tabpanel]:not([hidden]) h2").first().waitFor();
  ok((await p.locator("#me").inputValue()) === "s02" && (await p.getAttribute("html", "lang")) === T("en", "zh-CN") && (await p.getAttribute("#tab-pay", "aria-selected")) === "true",
    "refresh keeps the chosen person, language and tab", `${await p.locator("#me").inputValue()} ${await p.getAttribute("html", "lang")} pay=${await p.getAttribute("#tab-pay", "aria-selected")}`);
  await p.locator("#lang-btn").click(); // back to the run's language
  await p.goBack().catch(() => {});
  await p.goForward().catch(() => {});
  await p.locator("[role=tabpanel]:not([hidden]) h2").first().waitFor({ timeout: 8000 }).catch(() => {});
  ok((await p.locator("[role=tab]").count()) === 8, "Back then Forward: the page works", p.url());

  // Refresh mid clock-in: no stuck state.
  await p.locator("#me").selectOption("s03");
  await p.locator("#tab-clock").click();
  await p.locator("#btn-clock-in").click({ noWaitAfter: true });
  await p.reload();
  await p.locator("[role=tabpanel]:not([hidden]) h2").first().waitFor();
  await p.locator("#tab-clock").click();
  const open3 = await openEntries(p, "s03");
  const want3 = open3 ? T("已上班", "clocked in") : T("未上班", "not clocked in");
  const agreed = await p.waitForFunction((w) => document.getElementById("clock-status")?.textContent?.includes(w), want3, { timeout: 12_000 }).then(() => true, () => false);
  ok(agreed, "refresh during clock-in: within seconds the screen matches what the server recorded", `${open3} open; screen: ${await p.locator("#clock-status").innerText()}`);
  if (open3) { await clear(p); await p.locator("#btn-clock-out").click(); await msg(p, "#status", Z ? /已下班打卡/ : /Clocked out/); }

  // Language switch and large text mid-flow.
  await p.locator("#me").selectOption("s20");
  await p.locator("#tab-training").click();
  await clear(p); await p.locator("#train-barista").click(); await msg(p, "#status", Z ? /已开始培训/ : /Started training/);
  await p.locator("#lang-btn").click();
  ok((await p.locator("#card-barista .badge").innerText()) === T("In progress", "学习中") && (await p.locator("#train-barista").innerText()) === T("Finish and check in", "完成并签到"), "language switch mid-training: state kept, labels switch");
  await p.locator("#large-btn").click();
  await clear(p); await p.locator("#train-barista").click();
  await msg(p, "#status", Z ? /Finished and checked in/ : /已完成培训并签到/);
  ok(true, "large text on mid-flow: finishing still works");
  await p.locator("#large-btn").click();
  await p.locator("#lang-btn").click();

  // Switch person mid-shift.
  await p.locator("#me").selectOption("s01");
  await p.locator("#tab-clock").click();
  await clear(p); await p.locator("#btn-clock-in").click(); await msg(p, "#status", Z ? /已上班打卡/ : /Clocked in/);
  await p.locator("#me").selectOption("s02");
  ok((await p.locator("#clock-status").innerText()).includes(T("未上班", "not clocked in")), "switch person mid-shift: the other person's own status shows");
  await clear(p); await p.locator("#btn-clock-out").click();
  await msg(p, "#alert", Z ? /你还没有上班打卡/ : /haven't clocked in/);
  await p.locator("#me").selectOption("s01");
  ok((await p.locator("#clock-status").innerText()).includes(T("已上班", "clocked in")), "switch back: the first person is still clocked in");
  await clear(p); await p.locator("#btn-clock-in").click();
  ok(true, "clock in twice: refused politely", await msg(p, "#alert", Z ? /你已经上班打卡了/ : /already clocked in/));
  await clear(p); await p.locator("#btn-clock-out").click(); await msg(p, "#status", Z ? /已下班打卡/ : /Clocked out/);
  await clear(p); await p.locator("#btn-clock-out").click();
  ok(true, "clock out without clocking in: refused politely", await msg(p, "#alert", Z ? /你还没有上班打卡/ : /haven't clocked in/));

  // Commands: empty, spaces, garbage, 2000 characters, emoji, HTML.
  for (const [input, what] of [["", "empty"], ["   ", "spaces only"], ["asdf qwer zxcv", "garbage"], ["😀☕🤖", "emoji"]] as const) {
    await clear(p); await p.locator("#cmd").fill(input); await p.locator("#cmd-go").click();
    // Commands are read by the language model first (about 1 s), so wait for the answer rather than a fixed pause.
    await p.waitForFunction(() => document.getElementById("status")!.getAttribute("aria-busy") !== "true" && ((document.getElementById("alert")!.textContent ?? "") + (document.getElementById("status")!.textContent ?? "")).length > 0, null, { timeout: 8000 }).catch(() => {});
    const said = (await p.locator("#alert").innerText()) + (await p.locator("#status").innerText());
    ok(said.length > 0, `${what} command: the screen says what to do`, said);
  }
  await clear(p); await p.locator("#cmd").fill("x".repeat(2000)); await p.locator("#cmd-go").click(); await settle(p, 300);
  await p.waitForFunction(() => document.getElementById("status")!.getAttribute("aria-busy") !== "true" && ((document.getElementById("alert")!.textContent ?? "") + (document.getElementById("status")!.textContent ?? "")).length > 0, null, { timeout: 8000 });
  const long = (await p.locator("#alert").innerText()) + (await p.locator("#status").innerText());
  ok(long.length > 0 && long.length < 400, "2000-character command: short message, no wall of text", `${long.length} chars`);
  await clear(p); await p.locator("#cmd").fill('<img src=x onerror="window.__xss=1">'); await p.locator("#cmd-go").click(); await settle(p, 300);
  ok(!(await p.evaluate(() => (window as unknown as { __xss?: number }).__xss)), "HTML in a command is shown as text, never run");
  await clear(p); await p.locator("#cmd").fill(T("上班打卡👍", "clock in 👍")); await p.locator("#cmd-go").click();
  await msg(p, "#status", Z ? /已上班打卡/ : /Clocked in/);
  await clear(p); await p.locator("#btn-clock-out").click(); await msg(p, "#status", Z ? /已下班打卡/ : /Clocked out/);
  ok(true, "a command with emoji still works");
  await clear(p);
  await p.route("**/api/stt", (r) => r.fulfill({ json: { ok: true, text: "" } }));
  await p.locator("#mic-btn").click(); await settle(p, 400); await p.locator("#mic-btn").click(); await settle(p, 800);
  await p.unroute("**/api/stt");
  ok(((await p.locator("#alert").innerText()) + (await p.locator("#status").innerText())).length > 0, "voice heard nothing: the screen says so");

  // Offline mid clock-in, then restore and retry.
  allowOffline(true);
  await c.setOffline(true);
  await clear(p); await p.locator("#btn-clock-in").click();
  await msg(p, "#alert", Z ? /网络出错/ : /Network problem/);
  await c.setOffline(false);
  await clear(p); await p.locator("#btn-clock-in").click();
  await msg(p, "#status", Z ? /已上班打卡/ : /Clocked in/);
  ok((await openEntries(p, "s01")) === 1, "offline clock-in says so; after reconnecting, retry works once");
  // Response lost after the server recorded it: retry must not leave the screen wrong.
  await p.route("**/api/clock", async (r) => { await r.fetch(); await r.abort(); });
  await clear(p); await p.locator("#btn-clock-out").click();
  await msg(p, "#alert", Z ? /网络出错/ : /Network problem/);
  await p.unroute("**/api/clock");
  await clear(p); await p.locator("#btn-clock-out").click();
  await settle(p);
  ok((await p.locator("#clock-status").innerText()).includes(T("未上班", "not clocked in")) && (await openEntries(p, "s01")) === 0, "response lost after clock-out: retry leaves screen and server agreeing", (await p.locator("#alert").innerText()) + (await p.locator("#status").innerText()));
  allowOffline(false);

  // Two tabs clocking the same person.
  const second = await c.newPage();
  await second.goto(`${BASE}/?lang=${lang}&me=s01&tab=clock`);
  await second.locator("#h-clock").waitFor();
  await p.bringToFront();
  await clear(p); await p.locator("#btn-clock-in").click(); await msg(p, "#status", Z ? /已上班打卡/ : /Clocked in/);
  await second.bringToFront();
  await second.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await second.waitForTimeout(1200);
  ok((await second.locator("#clock-status").innerText()).includes(T("已上班", "clocked in")), "second tab: shows the clock-in made in the first tab when you come back to it", await second.locator("#clock-status").innerText());
  await second.locator("#btn-clock-out").click(); await second.waitForTimeout(800);
  ok((await openEntries(p, "s01")) === 0 && (await second.locator("#clock-status").innerText()).includes(T("未上班", "not clocked in")), "second tab clocks out: one record closed, no error");
  await second.close();

  // Clock in across midnight (page clock 00:20; open record started 23:40 the day before).
  const night = await c.newPage();
  await night.clock.setFixedTime(new Date("2026-12-19T00:20:00+08:00"));
  await night.route("**/api/bootstrap", async (route) => {
    const r = await route.fetch(); const j = await r.json();
    j.today = { date: "2026-12-19", day: "sat", monday: j.week.monday };
    j.entries.push({ id: "night", staffId: "s01", kind: "shift", start: "2026-12-18T23:40:00+08:00" });
    await route.fulfill({ response: r, json: j });
  });
  await night.goto(`${BASE}/?lang=${lang}&me=s01&tab=clock`);
  await night.locator("#h-clock").waitFor();
  const ns = await night.locator("#clock-status").innerText();
  const recs = await night.locator("#panel-clock li").allInnerTexts();
  ok(ns.includes("23:40") && ns.includes(T("40 分钟", "40 min")) && recs.some((x) => x.includes("23:40")), "clocked in at 23:40, now 00:20: status says 40 min and today's records show the open shift", `${ns} | ${recs.join(" / ")}`);
  await night.close();

  await noRaw(p, `${tag} end of flows`, check);
  ok(problems.length === 0, "no console errors, uncaught errors or 5xx during the flows", problems.join(" | "));
  await c.close();
}

// ===================== monkey test =====================
async function monkey(lang: "zh" | "en", vp: keyof typeof VIEWPORTS, clicks = 300) {
  const tag = `[${lang} ${vp} monkey]`;
  await reset();
  const { p, c, problems } = await open(lang, vp, "&me=s20");
  let seed = lang === "zh" ? 7 : 11;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const texts = ["上班打卡", "下班打卡", "clock in", "help", "", "😀", "x".repeat(300), "工资", "show my shifts", "全部排班", "放大字体", "normal text"];
  const stuck: string[] = [];
  const raw: string[] = [];
  for (let i = 0; i < clicks; i++) {
    if (await p.locator("dialog[open]").count()) { await p.keyboard.press(rnd() < 0.5 ? "Escape" : "Enter"); continue; }
    const handles = await p.locator("a[href]:visible, button:visible:not([disabled]), select:visible, input:visible").elementHandles();
    if (!handles.length) { stuck.push(`step ${i}: nothing to click`); break; }
    const el = handles[Math.floor(rnd() * handles.length)];
    const tagName = await el.evaluate((e) => e.tagName.toLowerCase() + ((e as HTMLInputElement).type ? `:${(e as HTMLInputElement).type}` : ""));
    try {
      if (tagName === "select") {
        const values = await el.evaluate((e) => [...(e as HTMLSelectElement).options].map((o) => o.value));
        await el.selectOption(values[Math.floor(rnd() * values.length)]);
      } else if (tagName === "input:text") {
        await el.fill(texts[Math.floor(rnd() * texts.length)]);
        await el.press("Enter");
      } else if (tagName === "a" && (await el.getAttribute("href"))?.includes("csv")) {
        await Promise.all([p.waitForEvent("download", { timeout: 5000 }), el.click({ timeout: 3000 })]);
      } else {
        await el.click({ timeout: 3000, clickCount: rnd() < 0.15 ? 2 : 1 });
      }
    } catch (e) {
      if (!/detached|not attached|intercepts pointer|outside of the viewport|Timeout/.test(String(e))) stuck.push(`step ${i} ${tagName}: ${String(e).split("\n")[0]}`);
    }
    await p.waitForTimeout(40);
    if (i % 10 === 9) {
      const state = await p.evaluate(() => ({
        tabs: document.querySelectorAll("[role=tab]").length,
        panel: (document.querySelector("[role=tabpanel]:not([hidden])") as HTMLElement | null)?.innerText.length ?? 0,
        text: document.body.innerText,
      }));
      if (state.tabs !== 8 || state.panel < 20) stuck.push(`step ${i}: no way forward (tabs ${state.tabs}, panel ${state.panel} chars)`);
      const m = state.text.match(RAW);
      if (m) raw.push(`step ${i}: "${m[0]}"`);
    }
  }
  check(stuck.length === 0, `${tag} ${clicks} random clicks: never stuck, always a way forward`, stuck.slice(0, 5).join(" | "));
  check(raw.length === 0, `${tag} no raw codes or broken numbers at any point`, raw.slice(0, 5).join(" | "));
  check(problems.length === 0, `${tag} no console errors, uncaught errors or 5xx`, problems.slice(0, 5).join(" | "));
  await c.close();
}

// ===================== server-side abuse =====================
async function api() {
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${BASE}${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const r1 = await post("/api/reset", {}, { "x-forwarded-for": "203.0.113.9" }); // as if from the internet
  check(r1.status === 403, "reset from the internet is refused", String(r1.status));
  const r2 = await post("/api/clock", { staffId: "s05", action: "sing" });
  check(r2.status === 400 && (await openEntries2("s05")) === 0, "clock with an unknown action is refused and records nothing", String(r2.status));
  const r3 = await post("/api/training", { staffId: "s05", moduleId: "safety", action: "dance" });
  check(r3.status === 400 && (await openEntries2("s05")) === 0, "training with an unknown action is refused and records nothing", String(r3.status));
  for (const body of ["null", "[]", "42", '"x"', "{bad json"]) {
    const r = await post("/api/clock", body);
    check(r.status === 400, `body ${body}: 400, not a server error`, String(r.status));
  }
  const r4 = await post("/api/clock", { staffId: { $ne: 1 }, action: "in" });
  check(r4.status === 400, "staffId that is not a string: refused", String(r4.status));
}
async function openEntries2(id: string) {
  const j = await (await fetch(`${BASE}/api/bootstrap`)).json();
  return j.entries.filter((e: { staffId: string; end?: string }) => e.staffId === id && !e.end).length;
}

// A step that throws (e.g. a message that never appears) is a failure; record it and go on to the next run.
const guard = async (what: string, fn: () => Promise<void>) => { try { await fn(); } catch (e) { check(false, `${what} stopped with an error`, String(e).split("\n").slice(0, 3).join(" ")); } };
if (!ONLY || ONLY === "api") await guard("api", async () => { await reset(); await api(); });
for (const lang of ["zh", "en"] as const) {
  for (const vp of ["phone", "desktop"] as const) if (!ONLY || ONLY === "flows") await guard(`[${lang} ${vp}] flows`, () => flows(lang, vp));
  if (!ONLY || ONLY === "monkey") await guard(`[${lang}] monkey`, () => monkey(lang, lang === "zh" ? "phone" : "desktop"));
}
await browser.close();
await reset();
console.log(failed ? `\n${failed} check(s) failed:\n- ${fails.join("\n- ")}` : "\nall bug-hunt checks passed");
process.exitCode = failed ? 1 : 0;
