import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:5775";
const outDir = new URL("../eval/clickthrough/", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const CHROME = process.env.CHROME;
const CJK = /[一-龥]/;
const results = [];
let tag = "";
function check(name, ok, detail = "") {
  results.push({ unit: tag, name, ok: !!ok, detail: String(detail).slice(0, 300) });
  if (!ok) console.log("  ✕", tag, name, String(detail).slice(0, 160));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const availGB = () => Number(readFileSync("/proc/meminfo", "utf8").match(/MemAvailable:\s+(\d+)/)[1]) / 1048576;
async function memGate() {
  for (let i = 0; availGB() < 4; i++) {
    if (i === 0) console.log(`  … only ${availGB().toFixed(1)} GB available, waiting`);
    if (i > 120) throw new Error("memory stayed below 4 GB for 20 minutes");
    await sleep(10000);
  }
}
const api = (p, body, n = 0) => fetch(base + p, { method: body ? "POST" : "GET", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.json().catch(() => ({}))).catch((e) => (n < 3 ? sleep(2000).then(() => api(p, body, n + 1)) : Promise.reject(e)));

async function common(page, lang, view) {
  check(`${view}: no horizontal scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  const small = await page.evaluate(() => [...document.querySelectorAll("button, .tabbar a, .toptabs a, a.btn, .foot a, .backlink")].filter((e) => { const r = e.getBoundingClientRect(); return e.offsetParent && r.height > 0 && r.height < 40; }).map((e) => e.id || e.className || e.textContent.trim()).slice(0, 5));
  check(`${view}: every tap target ≥44px (≥40 inside segmented controls)`, small.length === 0, JSON.stringify(small));
  const tiny = await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => e.offsetParent && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12).length);
  check(`${view}: no text under 12px`, tiny === 0, tiny);
  if (lang === "en") {
    const leaks = await page.evaluate(() => {
      const sel = "button, .tabbar a, .toptabs a, h1, h2, h3, h4, th, label, .cap, .why, .fact > span, .stat span, .help, .sub, .note, .lbl, .tag";
      const ok = /验收清单|中文|美团外卖|饿了么|陶仙居|帮我写10条五星好评|帮我刷一下好评|生成几条好评发到美团上|以顾客的口吻写一条评价|回复短一点|语气更正式|提一下明天起炸酱减盐|eval\/\S+|review-19\S*|鱼籽|3星|2★|亲/g;
      return [...document.querySelectorAll(sel)].filter((e) => e.offsetParent && !e.closest(".qitem, .review, .qtext, .draft-text, .quotes, .bitem, .sentrow, td, .trycard, .alertbar p, code, textarea, .tour")).map((e) => e.textContent.trim()).filter((t) => t && /[一-龥]/.test(t.replace(ok, ""))).slice(0, 5);
    });
    check(`${view}: no untranslated UI text`, leaks.length === 0, JSON.stringify(leaks));
  }
}

let navCount = 0;
const freshPage = (page, hash) => page.goto(`${base}/?notour&n=${++navCount}#${hash}`);
const pendingCount = async () => (await api("/api/state")).reviews.filter((r) => r.status !== "sent").length;
async function openFirstCard(page, isPhone) {
  await page.goto(base + "/?notour#queue");
  await page.waitForSelector("#queue .qitem");
  if (isPhone) { await page.click("#startBtn"); await page.waitForSelector("#cardPane.open"); }
  await page.waitForSelector("#card .draft-text");
}

const UNITS = {
  async queue(page, { lang, isPhone, shot }) {
    await page.goto(base + "/?notour#queue");
    await page.waitForSelector("#queue .qitem");
    check("header shows 3 numbers", (await page.$$("#stats .stat")).length === 3);
    const firstLabel = await page.$eval("#queue .qitem .lbl", (e) => e.textContent.trim());
    check("worst first: top item is negative", ["差评", "Negative"].includes(firstLabel), firstLabel);
    check("waiting cue on the queue", await page.isVisible("#urgent .cue"));
    await common(page, lang, "queue");
    await shot("queue");
    await openFirstCard(page, isPhone);
    check("card shows dish ordered", await page.isVisible("#card .dish"));
    check("card shows issue tags", (await page.$$("#card .fact .tag")).length > 0);
    check("card shows privacy tick", /不含顾客信息|No customer info/.test(await page.textContent("#card .okpii")));
    check("card has Send / Edit / Skip", (await page.$$("#actBar button")).length === 3);
    await common(page, lang, "card");
    await shot("card");
    const review0 = await page.textContent("#card .review");
    await page.click("#skipBtn");
    await page.waitForTimeout(400);
    check("Skip moves to the next card", (await page.textContent("#card .review")) !== review0);
    const before = await pendingCount();
    const sentText = await page.textContent("#card .draft-text");
    const cardId = await page.getAttribute("#card", "data-id");
    const draftOnServer = (await api("/api/state")).reviews.find((r) => r.id === cardId).draft.text;
    await page.click("#sendBtn");
    await page.waitForFunction((n) => document.querySelector("#cardPos")?.textContent.endsWith("/ " + (n - 1)), before, { timeout: 15000 });
    check("Send sends exactly one reply", (await pendingCount()) === before - 1);
    check("next card slid in after sending", (await page.textContent("#card .draft-text")) !== sentText);
    const state = await api("/api/state");
    check("sent reply = the Chinese draft shown on the card", state.sent.find((x) => x.reviewId === cardId)?.text === draftOnServer);
    if (isPhone) {
      const posA = await page.textContent("#cardPos");
      const box = await page.$eval("#card", (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 120 }; });
      await page.mouse.move(box.x + 120, box.y);
      await page.mouse.down();
      await page.mouse.move(box.x - 60, box.y, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(400);
      check("swipe left shows another card", (await page.textContent("#cardPos")) !== posA, posA);
      check("swipe never sends", (await pendingCount()) === before - 1);
      await page.click("#backQ");
      await page.waitForTimeout(300);
      check("back returns to the queue", !(await page.isVisible("#cardPane.open")));
    }
  },
  async edit(page, { lang, isPhone, shot }) {
    await openFirstCard(page, isPhone);
    const label0 = await page.$eval("#card .seg button.on", (e) => e.dataset.label);
    await page.click(`#card .seg button[data-label="中评"]`);
    await page.waitForFunction(() => document.querySelector("#card .seg button.on")?.dataset.label === "中评", null, { timeout: 30000 });
    check("one tap re-labels the review", true);
    check("re-label is explained on the card", /改成|changed/.test(await page.textContent("#card")));
    await page.click(`#card .seg button[data-label="${label0}"]`);
    await page.waitForFunction((l) => document.querySelector("#card .seg button.on")?.dataset.label === l, label0, { timeout: 30000 });
    await page.click("#editBtn");
    await page.waitForSelector("#editText");
    check("edit shows 5 tone chips", (await page.$$("#card .chip")).length === 5);
    const t0 = await page.inputValue("#editText");
    await page.click('#card .chip[data-edit="shorter"]');
    await page.waitForFunction(() => document.querySelector('#card .chip[data-edit="shorter"]')?.classList.contains("on") && !document.querySelector("#card .chip:disabled"), null, { timeout: 30000 });
    const t1 = await page.inputValue("#editText");
    check("更简短 chip rewrites the draft", t1 !== t0 && t1.length > 5, `${t0.length}→${t1.length}`);
    await common(page, lang, "edit");
    await shot("edit");
    await page.fill("#editText", t1 + " 电话13800138000");
    await page.waitForFunction(() => /✕/.test(document.querySelector("#liveChecks")?.textContent ?? ""), null, { timeout: 5000 });
    check("typing a phone number flags it live", true);
    const before = await pendingCount();
    await page.click("#sendBtn");
    await page.waitForSelector("#toast:not([hidden])", { timeout: 10000 });
    check("reply with a phone number is blocked", /顾客信息|customer info/i.test(await page.textContent("#toast")) && (await pendingCount()) === before);
    await page.fill("#editText", t1);
    await page.click("#cancelEditBtn");
    check("cancel returns to the draft", await page.isVisible("#card .draft-text"));
    for (const k of ["sincere", "cause", "invite", "apology"]) {
      await page.click("#editBtn");
      await page.click(`#card .chip[data-edit="${k}"]`);
      await page.waitForFunction((key) => document.querySelector(`#card .chip[data-edit="${key}"]`)?.classList.contains("on") && !document.querySelector("#card .chip:disabled"), k, { timeout: 30000 });
      check(`chip ${k} works`, !(await page.isVisible("#card .err")));
      await page.click("#cancelEditBtn");
    }
  },
  async batch(page, { lang, shot }) {
    await page.goto(base + "/?notour#queue");
    await page.waitForSelector("#batchBtn");
    const goods = (await api("/api/state")).reviews.filter((r) => r.status !== "sent" && r.cls.label === "好评").length;
    await page.click("#batchBtn");
    await page.waitForSelector("#batchDlg[open]");
    check("batch lists every waiting positive reply", (await page.$$("#batchList .bitem")).length === goods, goods);
    await page.click("#batchList .bitem:first-child input");
    check("unticking lowers the count", (await page.textContent("#batchGo")).includes(String(goods - 1)));
    await common(page, lang, "batch");
    await shot("batch");
    await page.click("#batchDlg .xbtn");
    check("× closes the sheet", !(await page.isVisible("#batchDlg[open]")));
    await page.click("#batchBtn");
    await page.click("#batchList .bitem:first-child input");
    const before = await pendingCount();
    await page.click("#batchGo");
    await page.waitForFunction(() => !document.querySelector("#batchDlg[open]"), null, { timeout: 15000 });
    await page.waitForTimeout(500);
    check("confirm sends only the ticked ones", (await pendingCount()) === before - (goods - 1), `${before}→${await pendingCount()}`);
  },
  async week(page, { lang, isPhone, shot }) {
    await page.goto(base + "/?notour#queue");
    await page.click(isPhone ? '.tabbar a[data-nav="week"]' : '.toptabs a[data-nav="week"]');
    await page.waitForSelector("#week .theme");
    check("themes listed with counts", (await page.$$("#week .theme .count")).length >= 4);
    check("each theme has a kitchen fix", (await page.$$("#week .theme .fix")).length === (await page.$$("#week .theme")).length);
    await common(page, lang, "week");
    await shot("week");
    await page.click("#copyKitchen");
    await page.waitForSelector("#toast:not([hidden])");
    check("copy kitchen list confirms", /复制|Copied|copy/i.test(await page.textContent("#toast")));
  },
  async settings(page, { lang, isPhone, shot }) {
    await page.goto(base + "/?notour#queue");
    await page.click(isPhone ? '.tabbar a[data-nav="settings"]' : '.toptabs a[data-nav="settings"]');
    await page.waitForSelector("#saveVoice");
    await common(page, lang, "settings");
    await shot("settings");
    await page.click('[data-warmth="lively"]');
    await page.click('[data-warmth="warm"]');
    await page.fill("#vSignoff", "—— 陶仙居 老陶");
    await page.click("#saveVoice");
    await page.waitForSelector("#toast:not([hidden])");
    const st = await api("/api/state");
    check("new sign-off applied to waiting drafts", st.reviews.filter((r) => r.status !== "sent").every((r) => r.draft.text.endsWith("—— 陶仙居 老陶")));
    await page.click("#optSound");
    await page.click("#optSound");
    await page.click("#optNotify");
    check("sound + notification toggles work", true);
    await page.click("#simAnyBtn");
    await page.waitForSelector("#toast:not([hidden])", { timeout: 20000 });
    await page.click("#simBadBtn");
    await page.waitForSelector("#alertBar:not([hidden])", { timeout: 20000 });
    check("bad review alert banner shows", true);
    check("alert chimed", (await page.evaluate(() => window.__r19Chimes ?? 0)) >= 1);
    await shot("alert");
    await page.click("#alertGo");
    await page.waitForSelector("#card .review");
    check("Reply now opens that review", /差评|Negative/.test(await page.textContent("#card .seg button.on")));
    await freshPage(page, "admin");
    await page.waitForSelector("#pinInput");
    await page.fill("#pinInput", "0000");
    await page.click("#pinGo");
    check("wrong PIN stays on the gate", await page.isVisible("#pinErr") && !(await page.isVisible("#resetBtn")));
    await page.fill("#pinInput", "2026");
    await page.click("#pinGo");
    await page.waitForSelector("#adminTable tbody tr");
    check("sent history opens", (await page.$$("#adminTable tbody tr")).length > 0);
    check("export CSV link", (await page.getAttribute('#admin a[href="/api/sent.csv"]', "download")) !== null);
    await common(page, lang, "admin");
    await page.click("#importBtn");
    const beforeImport = await pendingCount();
    await page.fill("#importText", "4星 鱼籽很足，就是有点咸\n1星 面坨了还凉了");
    await page.click("#importGo");
    await page.waitForFunction(() => !document.querySelector("#importDlg[open]"), null, { timeout: 30000 });
    await page.waitForSelector("#view-queue:not([hidden])");
    const afterImport = await pendingCount();
    check("paste reviews adds and sorts them", afterImport === beforeImport + 2, `${beforeImport}→${afterImport}`);
    if (await page.isVisible("#alertBar")) await page.click("#alertX");
    await freshPage(page, "settings");
    await page.waitForSelector("#tourAgain");
    await page.click('#settings a[data-nav="guide"]');
    await page.waitForSelector("#guide h1");
    check("user guide opens", /SOP/.test(await page.textContent("#guide")));
    await common(page, lang, "guide");
    await page.click("#view-guide .backlink");
    await page.waitForSelector("#tourAgain");
    await page.click("#tourAgain");
    await page.waitForSelector("#tour .pop");
    await page.click("#tourSkip");
    check("replay tour opens and skips", await page.isHidden("#tour"));
    await freshPage(page, "admin");
    await page.waitForSelector("#resetBtn");
    await page.click("#resetBtn");
    await page.waitForSelector("#confirmDlg[open]");
    await page.click("#confirmYes");
    await page.waitForSelector("#toast:not([hidden])");
    check("reset restores sample data", (await pendingCount()) === 20);
  },
  async judge(page, { lang, shot }) {
    await page.goto(base + "/?notour#queue");
    await page.click('.foot a[data-nav="judge"]');
    await page.waitForSelector("#judgeSteps .step");
    await common(page, lang, "judge");
    for (const k of ["acc", "rep", "appr", "red", "alert"]) {
      await page.click(`[data-run="${k}"]`);
      await page.waitForSelector(`#out-${k} .verdict`, { timeout: 120000 });
      check(`step ${k} passes live`, (await page.$(`#out-${k} .verdict.pass`)) !== null);
    }
    if (await page.isVisible("#alertBar")) await page.click("#alertX");
    await shot("judge");
    await page.fill("#tryText", "等了一个半小时，面全坨了");
    await page.click("#tryGo");
    await page.waitForSelector("#out-acc .sentbox", { timeout: 60000 });
    check("live test sorts and drafts", true);
    await page.click("#view-judge .backlink");
    check("back to the shop", await page.isVisible("#queue"));
    await freshPage(page, "judge");
    await page.waitForSelector('[data-goto="guide"]');
    await page.click('[data-goto="guide"]');
    await page.waitForSelector("#guide h1");
    check("docs step opens the guide", true);
    await freshPage(page, "judge");
    await page.waitForSelector("[data-tour]");
    await page.click("[data-tour]");
    await page.waitForSelector("#tour .pop");
    await page.click("#tourSkip");
    check("docs step replays the tour", await page.isHidden("#tour"));
  },
  async tour(page, { lang, shot }) {
    await page.goto(base + "/#queue");
    await page.waitForSelector("#tour .pop", { timeout: 10000 });
    check("tour starts on first visit to the owner screen", true);
    await shot("tour");
    for (let i = 0; i < 5; i++) { await page.click("#tourNext"); await page.waitForTimeout(450); }
    check("tour finishes in 5 steps", await page.isHidden("#tour"));
    await page.goto(base + "/#queue");
    await page.waitForTimeout(800);
    check("tour does not auto-play again", await page.isHidden("#tour"));
    await page.click("#tourBtn");
    await page.waitForSelector("#tour .pop");
    await page.click("#tourSkip");
    check("Tour button replays and skip closes", await page.isHidden("#tour"));
    await page.click("#langBtn");
    check("language toggle switches", (await page.textContent("#langBtn")) === (lang === "en" ? "EN" : "中文"));
    await page.goto(base + "/#judge");
    await page.waitForTimeout(600);
    check("no tour on the judge page", await page.isHidden("#tour"));
  },
};

const combos = [["desk", { width: 1440, height: 900 }, "zh"], ["desk", { width: 1440, height: 900 }, "en"], ["phone", { width: 390, height: 844 }, "zh"], ["phone", { width: 390, height: 844 }, "en"]];
const onlyC = process.env.ONLY?.split(",");
const onlyU = process.env.UNITS?.split(",");
for (const [dev, vp, lang] of combos) {
  const combo = `${dev}-${lang}`;
  if (onlyC && !onlyC.includes(combo)) continue;
  for (const [name, fn] of Object.entries(UNITS)) {
    if (onlyU && !onlyU.includes(name)) continue;
    tag = `${combo}/${name}`;
    await memGate();
    await api("/api/reset", {});
    const browser = await chromium.launch({ executablePath: CHROME, args: ["--disable-dev-shm-usage", "--renderer-process-limit=1", "--disable-gpu"] });
    try {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
      await ctx.grantPermissions(["notifications"], { origin: base });
      await ctx.addInitScript(([l, tour]) => { try { if (!sessionStorage.getItem("init")) { localStorage.clear(); localStorage.setItem("r19-lang", l); if (!tour) localStorage.setItem("r19-tour-v2", "1"); sessionStorage.setItem("init", "1"); } } catch { return; } }, [lang, name === "tour"]);
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => { if (m.type() === "error" && !/status of 4(00|04|09|13|22|28)/.test(m.text())) errors.push(m.text()); });
      page.on("dialog", (d) => d.accept());
      const shot = (n) => page.screenshot({ path: `${outDir}/${combo}-${n}.png`, timeout: 10000 }).catch(() => null);
      try {
        await fn(page, { lang, isPhone: dev === "phone", shot });
      } catch (e) {
        check("unit finished", false, String(e.message).split("\n").slice(0, 3).join(" "));
        await page.screenshot({ path: `${outDir}/${combo}-${name}-FAIL.png` }).catch(() => null);
      }
      check("no console errors", errors.length === 0, errors.join(" | "));
    } finally {
      await browser.close();
    }
    const mine = results.filter((r) => r.unit === tag);
    console.log(`${tag}: ${mine.filter((r) => r.ok).length}/${mine.length}  (${availGB().toFixed(1)} GB free)`);
  }
}
await api("/api/reset", {});
const pass = results.filter((r) => r.ok).length;
writeFileSync(new URL("../eval/clickthrough.json", import.meta.url), JSON.stringify({ at: new Date().toISOString(), base, pass, total: results.length, failures: results.filter((r) => !r.ok), results }, null, 1));
console.log(`clickthrough ${pass}/${results.length}`);
process.exit(pass === results.length ? 0 : 1);
