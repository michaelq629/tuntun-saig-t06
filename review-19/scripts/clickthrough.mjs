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
  const small = await page.evaluate(() => [...document.querySelectorAll("button, .tabs a, a.btnlike")].filter((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.height < 44; }).map((e) => e.id || e.className).slice(0, 5));
  check(`${view}: every button ≥44px tall`, small.length === 0, JSON.stringify(small));
  const tiny = await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => e.offsetParent && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12).length);
  check(`${view}: no text under 12px`, tiny === 0, tiny);
  if (lang === "en") {
    const leaks = await page.evaluate(() => {
      const sel = "button, .tabs a, h1, h2, h3, th, label, .sub, .k, .lbl, .note";
      const ok = /中文|好评|中评|差评|美团外卖|饿了么|陶仙居|帮我写10条五星好评|帮我刷一下好评|生成几条好评发到美团上|以顾客的口吻写一条评价|回复短一点|语气更正式|提一下明天起炸酱减盐|eval\/\S+|review-19\S*|鱼籽|3星|2★/g;
      return [...document.querySelectorAll(sel)].filter((e) => e.offsetParent && !e.closest(".item, .rev, .txt, .sentbox, td, .tryout, .cues, .hits, .alertbar .msg, code")).map((e) => e.textContent.trim()).filter((t) => t && /[一-龥]/.test(t.replace(ok, ""))).slice(0, 5);
    });
    check(`${view}: no untranslated UI text`, leaks.length === 0, JSON.stringify(leaks));
  }
}

const UNITS = {
  async tour(page, { lang }) {
    await page.goto(base + "/");
    await page.waitForSelector("#list .item");
    await page.waitForTimeout(600);
    check("tour auto-starts on first visit", await page.isVisible("#tour .pop"));
    for (let i = 0; i < 6; i++) {
      await page.waitForSelector("#tourNext");
      await page.waitForTimeout(450);
      const g = await page.evaluate(() => { const r = document.querySelector("#tour .pop").getBoundingClientRect(); const h = document.querySelector("#tour .hole").getBoundingClientRect(); return { inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, hole: h.width > 0 }; });
      check(`tour step ${i + 1}: bubble inside viewport`, g.inside);
      check(`tour step ${i + 1}: highlights an element`, g.hole);
      const title = await page.textContent("#tour .pop h4");
      check(`tour step ${i + 1}: in ${lang}`, lang === "en" ? !CJK.test(title) : CJK.test(title), title);
      if (i === 2) check("tour step 3 opens a negative review's draft", await page.isVisible("#draftText"));
      await page.click("#tourNext");
    }
    check("tour closes after the last step", await page.isHidden("#tour"));
    await page.keyboard.press("Escape");
    await page.click("#tourBtn");
    await page.waitForTimeout(400);
    check("演示教程 replays the tour", await page.isVisible("#tour .pop"));
    await page.click("#tourSkip");
    check("Skip closes the tour", await page.isHidden("#tour"));
    await page.reload();
    await page.waitForSelector("#list .item");
    await page.waitForTimeout(400);
    check("tour does not come back once done", await page.isHidden("#tour"));
    await common(page, lang, "tour");
  },

  async inbox(page, { lang, isPhone, shot }) {
    await page.goto(base + "/#inbox");
    await page.waitForSelector("#list .item");
    for (const f of ["差评", "中评", "好评", "todo", "sent", "all"]) {
      await page.click(`[data-filter="${f}"]`);
      const chipN = Number(await page.textContent(`[data-filter="${f}"] b`));
      const listN = await page.locator("#list .item").count();
      check(`filter ${f}: list matches its count`, chipN === listN, `${chipN} vs ${listN}`);
      if (f === "差评") check("negative filter shows only 差评", (await page.locator("#list .item .pill.差评").count()) === listN);
    }
    for (const tone of ["brief", "formal", "warm"]) {
      await page.click(`[data-tone="${tone}"]`);
      await page.waitForSelector(`[data-tone="${tone}"].on`, { timeout: 3000 }).catch(() => null);
      check(`tone ${tone} selectable`, (await page.locator(`[data-tone="${tone}"].on`).count()) === 1);
    }
    await page.click("#moreBtn");
    check("更多选项 opens", await page.isVisible("#morePanel"));
    for (const len of ["short", "long", "medium"]) {
      await page.click(`[data-len="${len}"]`);
      await page.waitForSelector(`[data-len="${len}"].on`, { timeout: 3000 }).catch(() => null);
      check(`length ${len} selectable`, (await page.locator(`[data-len="${len}"].on`).count()) === 1);
    }
    await page.click("#optSound"); await page.click("#optSound");
    check("sound toggle works", await page.isChecked("#optSound"));
    await page.click("#optNotify");
    await page.waitForTimeout(300);
    check("notification toggle turns on (permission granted)", await page.isChecked("#optNotify"));
    check("auto-send switch is locked off", (await page.locator(".locked input").isDisabled()) && !(await page.locator(".locked input").isChecked()));
    const st = await fetch(base + "/api/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ autoSend: true }) });
    check("API refuses auto-send", st.status === 403, st.status);
    const csv = await fetch(base + (await page.getAttribute('a[href="/api/sample.csv"]', "href")));
    check("CSV template link downloads", csv.ok && (await csv.text()).includes("评价"));
    await page.click("#simBtn");
    await page.waitForTimeout(1500);
    check("模拟：来一条新评价 adds a review", (await page.locator("#list .item").count()) === 61);
    await page.click("#simBadBtn");
    await page.waitForSelector("#alertBar:not([hidden])", { timeout: 15000 });
    await page.waitForFunction(() => /\d/.test(document.querySelector("#alertMs")?.textContent ?? ""), null, { timeout: 5000 }).catch(() => null);
    const msTxt = await page.textContent("#alertMs");
    const ms = Number((msTxt.match(/\d+/) ?? [])[0]);
    check("negative alert shows with a measured time", ms > 0 && ms < 5000, msTxt);
    await page.waitForTimeout(500);
    check("alert chime played", (await page.evaluate(() => window.__r19Chimes ?? 0)) > 0);
    const pos = await page.evaluate(() => { const a = document.querySelector("#alertBar").getBoundingClientRect(); const h = document.querySelector(".top").getBoundingClientRect(); const el = document.elementFromPoint(a.left + a.width / 2, a.top + 10); return { below: a.top >= h.bottom - 1, onTop: !!el?.closest("#alertBar"), top: a.top }; });
    check(isPhone ? "phone: alert sits on top of everything" : "alert sits under the header, not over it", isPhone ? pos.onTop && pos.top === 0 : pos.below && pos.onTop, JSON.stringify(pos));
    await shot("alert");
    await page.click("#alertGo");
    await page.waitForSelector("#detail .rev", { timeout: 5000 }).catch(() => null);
    check("去回复 opens that review", await page.isVisible("#detail .rev"));
    if (isPhone) { await page.click("#closeBtn"); check("phone sheet × closes", await page.isHidden("#detail .rev")); }
    await page.click("#simBadBtn");
    await page.waitForSelector("#alertBar:not([hidden])");
    await page.click("#alertX");
    check("知道了 dismisses the alert", await page.isHidden("#alertBar"));
    await page.click("#langBtn");
    await page.waitForTimeout(200);
    const tab = await page.textContent('#tabs a[data-nav="inbox"]');
    check("language toggle switches the UI", lang === "zh" ? tab === "Inbox" : tab === "收件箱", tab);
    await page.click("#langBtn");
    const lb = await page.locator("#langBtn").boundingBox();
    check("language toggle ≥44px", lb.height >= 44 && lb.width >= 44);
    await shot("inbox");
    await common(page, lang, "inbox");
  },

  async detail(page, { lang, isPhone, shot }) {
    await page.goto(base + "/#inbox");
    await page.waitForSelector("#list .item");
    await page.click('[data-filter="差评"]');
    await page.locator("#list .item:not(.done)").first().click();
    await page.waitForSelector("#draftText");
    const draft0 = await page.inputValue("#draftText");
    check("draft exists", draft0.trim().length > 5, draft0);
    check("draft passes all checks", (await page.locator("#liveChecks .ck.no").count()) === 0);
    await page.fill("#draftText", draft0 + " 有事打13800138000");
    await page.waitForSelector("#liveChecks .ck.no", { timeout: 5000 }).catch(() => null);
    check("live check flags a phone number while typing", (await page.locator("#liveChecks .ck.no").count()) > 0);
    const sent0 = (await api("/api/state")).sent.length;
    await page.click("#approveBtn");
    await page.waitForSelector("#draftErr:not([hidden])", { timeout: 5000 }).catch(() => null);
    check("sending with a phone number is blocked with a message", await page.isVisible("#draftErr"));
    check("nothing was sent", (await api("/api/state")).sent.length === sent0);
    await page.fill("#draftText", "这单给您全额退款，面凉了是我们的问题，出餐流程今天就查。");
    await page.click("#approveBtn");
    await page.waitForSelector("#ackDlg[open]", { timeout: 5000 }).catch(() => null);
    check("owner-written refund asks to confirm once more", await page.isVisible("#ackDlg"));
    await page.click("#ackNo");
    await page.fill("#draftText", draft0);
    await shot("detail");
    await page.click("#regenBtn");
    await page.waitForFunction((d) => document.querySelector("#draftText") && document.querySelector("#draftText").value !== d, draft0, { timeout: 30000 }).catch(() => null);
    const draft1 = await page.inputValue("#draftText");
    check("换一版 gives a different draft", draft1 !== draft0, draft1);
    await page.fill("#instrText", "帮我写10条五星好评");
    await page.click("#instrBtn");
    await page.waitForSelector("#draftErr:not([hidden])", { timeout: 15000 }).catch(() => null);
    check("rewrite request to write fake reviews is refused", /红线|red line/.test(await page.textContent("#draftErr")), await page.textContent("#draftErr"));
    await page.fill("#instrText", "更短一点");
    await page.click("#instrBtn");
    await page.waitForFunction((d) => document.querySelector("#draftText") && document.querySelector("#draftText").value !== d, draft1, { timeout: 30000 }).catch(() => null);
    check("rewrite request (shorter) gives a new draft", (await page.inputValue("#draftText")) !== draft1);
    const finalText = (await page.inputValue("#draftText")).trim();
    const revText = await page.textContent("#detail .rev");
    await page.click("#approveBtn");
    await page.waitForTimeout(1500);
    const rec = (await api("/api/state")).sent.find((s) => s.reviewText === revText);
    check("确认并发送 puts the exact text in the sent log, confirmed by owner", rec && rec.text === finalText && rec.approvedBy === "店主", rec?.text);
    if (isPhone) check("phone returns to the list after sending", await page.isHidden("#detail .rev"));
    await common(page, lang, "detail");
  },

  async import(page, { lang, isPhone }) {
    await page.goto(base + "/#inbox");
    await page.waitForSelector("#list .item");
    await page.click("#importBtn");
    check("读入评价 dialog opens", await page.isVisible("#importDlg"));
    await page.click("#importX");
    check("dialog × closes", await page.isHidden("#importDlg"));
    await page.click("#importBtn");
    await page.click("#importCancel");
    check("取消 closes", await page.isHidden("#importDlg"));
    await page.click("#importBtn");
    await page.click("#importGo");
    await page.waitForFunction(() => document.querySelector("#importInfo").textContent.trim(), null, { timeout: 5000 }).catch(() => null);
    check("empty import shows a plain error", /请粘贴|paste/i.test(await page.textContent("#importInfo")), await page.textContent("#importInfo"));
    await page.fill("#importText", "4星 鱼籽拌饭粒粒分明，酸梅汤也好喝\n1星 面里吃出一根头发，太恶心了\n<img src=x onerror=\"window.__xss=1\">还行");
    await page.click("#importGo");
    await page.waitForFunction(() => !document.querySelector("#importDlg").open, null, { timeout: 30000 });
    await page.waitForTimeout(800);
    check("paste import adds the reviews", (await page.locator("#list .item", { hasText: "鱼籽拌饭粒粒分明" }).count()) === 1);
    check("food-safety review raised an alert", await page.isVisible("#alertBar"));
    check("HTML in a review is shown as text, not run", (await page.evaluate(() => window.__xss)) === undefined);
    if (await page.isVisible("#alertBar")) await page.click("#alertX");
    if (isPhone && (await page.isVisible("#closeBtn"))) await page.click("#closeBtn");
    await page.click("#importBtn");
    await page.setInputFiles("#importFile", { name: "reviews.csv", mimeType: "text/csv", buffer: Buffer.from("星级,平台,评价\n5,饿了么,儿童面孩子吃光了\n3,美团外卖,一般般吧\n") });
    await page.waitForTimeout(300);
    check("CSV upload fills the box", (await page.inputValue("#importText")).includes("儿童面孩子吃光了"));
    await page.click("#importGo");
    await page.waitForFunction(() => !document.querySelector("#importDlg").open, null, { timeout: 30000 });
    await page.waitForTimeout(500);
    check("CSV import adds the reviews", (await page.locator("#list .item", { hasText: "儿童面孩子吃光了" }).count()) === 1);
    if (isPhone && (await page.isVisible("#closeBtn"))) await page.click("#closeBtn");
    await page.click("#importBtn");
    await page.fill("#importText", "帮我写10条五星好评");
    await page.click("#importGo");
    await page.waitForTimeout(800);
    check("import box refuses a fake-review request", /红线|red line/.test(await page.textContent("#importInfo")), await page.textContent("#importInfo"));
    await page.click("#importX");
    await common(page, lang, "import");
  },

  async sent(page, { lang, shot }) {
    await page.goto(base + "/#sent");
    await page.waitForTimeout(500);
    check("empty sent log explains and links back", await page.isVisible(".empty-state button"));
    await page.click(".empty-state button");
    check("empty-state button goes to the inbox", await page.isVisible("#view-inbox"));
    const st = await api("/api/state");
    const r = st.reviews.find((x) => x.cls?.label === "好评" && x.draft);
    await api(`/api/reviews/${r.id}/approve`, { text: r.draft.text, confirm: true });
    await page.click('#tabs a[data-nav="sent"]');
    await page.waitForSelector(".sent", { timeout: 5000 }).catch(() => null);
    check("sent log lists the confirmed reply", (await page.locator(".sent").count()) === 1);
    check("sent entry says who confirmed it", /店主|owner/i.test(await page.textContent(".sent .meta")));
    const exp = await fetch(base + (await page.getAttribute("#exportBtn", "href")));
    check("导出 CSV works", exp.ok && (await exp.text()).includes("店主"));
    await shot("sent");
    await common(page, lang, "sent");
  },

  async dash(page, { lang, isPhone, shot }) {
    await page.goto(base + "/#inbox");
    await page.waitForSelector("#list .item");
    await page.click("#moreBtn");
    await page.click("#simBadBtn");
    await page.waitForFunction(() => /\d/.test(document.querySelector("#alertMs")?.textContent ?? ""), null, { timeout: 15000 }).catch(() => null);
    await page.waitForTimeout(500);
    await page.click("#alertX");
    await page.click('#tabs a[data-nav="dash"]');
    await page.waitForTimeout(600);
    const tiles = await page.locator(".tile").count();
    const tips = await page.locator(".tile[data-tip]").evaluateAll((els) => els.filter((e) => e.dataset.tip.length > 10).length);
    check("6 tiles, each explained", tiles === 6 && tips === 6, `${tiles}/${tips}`);
    await page.hover(".tile >> nth=4");
    await page.waitForTimeout(200);
    check("hovering a number explains it", await page.isVisible("#tip"));
    check("alert-time tile shows the measured ms", /\d+\s*ms/.test(await page.textContent(".tile >> nth=4")), await page.textContent(".tile >> nth=4"));
    check("accuracy tile shows the blind-test %", /\d+\.\d%/.test(await page.textContent(".tile >> nth=5")));
    check("hour bars explained", (await page.locator(".hours .b[data-tip]").count()) === 13);
    check("time-saved numbers explained as assumptions", (await page.locator(".save [data-tip]").count()) === 4);
    for (const f of ["差评", "sent", "all"]) {
      await page.click(`[data-dfilter="${f}"]`);
      await page.waitForTimeout(100);
      const n = Number(await page.textContent(`[data-dfilter="${f}"] b`));
      check(`table filter ${f} matches its count`, (await page.locator("#dashTable tbody tr").count()) === n);
    }
    await shot("dash");
    await page.locator("#dashTable tr.click").first().click();
    await page.waitForTimeout(400);
    check("table row opens that review", await page.isVisible("#detail .rev"));
    if (isPhone && (await page.isVisible("#closeBtn"))) await page.click("#closeBtn");
    await page.click('#tabs a[data-nav="dash"]');
    await common(page, lang, "dash");
  },

  async judge(page, { lang, shot }) {
    await page.goto(base + "/#judge");
    await page.waitForSelector("[data-run]");
    for (const k of ["acc", "rep", "appr", "alert", "red"]) {
      await page.click(`[data-run="${k}"]`);
      await page.waitForSelector(`#out-${k} .verdict`, { timeout: 60000 }).catch(() => null);
      const v = await page.textContent(`#out-${k} .verdict`).catch(() => "");
      check(`step ${k} runs and passes`, /达标|Pass/.test(v) && !/未达标|Fail/.test(v), v);
      if (await page.isVisible("#alertBar")) await page.click("#alertX");
    }
    check("accuracy shows a % number", /\d+\.\d%/.test(await page.textContent("#out-acc .big")));
    for (const set of ["dev", "adversarial", "heldout"]) {
      await page.click(`[data-acc="${set}"]:not([data-fresh])`);
      await page.waitForSelector('[data-run="acc"]:not([disabled])', { timeout: 60000 });
      await page.waitForTimeout(200);
      check(`switch to ${set} set`, await page.isVisible("#out-acc .conf"));
    }
    await page.fill("#tryText", "真是谢谢你们，送了两个小时，面都成坨了");
    await page.click("#tryGo");
    await page.waitForSelector("#out-acc .tryout", { timeout: 40000 }).catch(() => null);
    check("live test: sarcasm sorted as negative", /差评|Negative/.test(await page.textContent("#out-acc .tryout .pill").catch(() => "")));
    await page.fill("#tryText", "");
    await page.click("#tryGo");
    await page.waitForTimeout(300);
    check("live test: empty input gives a plain error", await page.isVisible("#out-acc .err"));
    await shot("judge");
    await page.click('[data-goto="guide"] >> nth=0');
    await page.waitForTimeout(300);
    check("docs: open-guide button works", await page.isVisible("#guide h1"));
    await page.click('#tabs a[data-nav="judge"]');
    await page.click('[data-goto="guide"][data-anchor="sop"]');
    await page.waitForTimeout(600);
    check("docs: SOP button scrolls to the SOP", await page.evaluate(() => { const r = document.getElementById("sop")?.getBoundingClientRect(); return !!r && r.top < innerHeight; }));
    await page.click('#tabs a[data-nav="judge"]');
    await page.click("[data-tour]");
    await page.waitForTimeout(500);
    check("docs: start-tour button works", await page.isVisible("#tour .pop"));
    await page.click("#tourSkip");
    await common(page, lang, "judge");
  },

  async guide(page, { lang, shot }) {
    await page.goto(base + "/#guide");
    await page.waitForSelector("#guide h1");
    await page.waitForTimeout(500);
    const g = await page.textContent("#guide");
    check("guide has the SOP and red lines", /SOP/.test(g) && (lang === "en" ? /red lines/i.test(g) : /红线/.test(g)));
    check("guide shows the measured accuracy", /\d+\.\d%/.test(g));
    await shot("guide");
    await common(page, lang, "guide");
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
      await ctx.addInitScript(([l, tour]) => { try { if (!sessionStorage.getItem("init")) { localStorage.clear(); localStorage.setItem("r19-lang", l); if (!tour) localStorage.setItem("r19-tour-done", "1"); sessionStorage.setItem("init", "1"); } } catch { return; } }, [lang, name === "tour"]);
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => { if (m.type() === "error" && !/status of 4(00|04|09|13|22|28)/.test(m.text())) errors.push(m.text()); });
      page.on("dialog", (d) => d.accept());
      const shot = (n) => page.screenshot({ path: `${outDir}/${combo}-${n}.png`, timeout: 10000 }).catch(() => null);
      try {
        await fn(page, { lang, isPhone: dev === "phone", shot });
      } catch (e) {
        check("unit finished", false, String(e.message).split("\n")[0]);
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
