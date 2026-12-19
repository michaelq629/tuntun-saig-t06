import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:5775";
const out = process.argv[3] ?? new URL("../shots/", import.meta.url).pathname;
const lang = process.env.SHOT_LANG ?? "zh";
const suffix = lang === "zh" ? "" : "-" + lang;
mkdirSync(out, { recursive: true });

const DEVICES = [["phone", { width: 390, height: 844 }], ["desk", { width: 1440, height: 900 }]];

async function capture(page, isPhone, name) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${isPhone ? "phone" : "desk"}-${name}${suffix}.png` });
}

await fetch(base + "/api/reset", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
for (const [device, viewport] of DEVICES) {
  const isPhone = device === "phone";
  const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--disable-dev-shm-usage", "--renderer-process-limit=1", "--disable-gpu"] });
  try {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
    await ctx.addInitScript((l) => { localStorage.setItem("r19-lang", l); localStorage.setItem("r19-tour-v2", "1"); }, lang);
    const page = await ctx.newPage();
    await page.goto(base + "/?notour#queue");
    await page.waitForSelector("#queue .qitem");
    await capture(page, isPhone, "1-queue");
    if (isPhone) { await page.click("#startBtn"); await page.waitForSelector("#cardPane.open"); }
    await page.waitForSelector("#card .draft-text");
    await capture(page, isPhone, "2-bad-card");
    await page.click("#editBtn");
    await page.click('#card .chip[data-edit="shorter"]');
    await page.waitForFunction(() => document.querySelector('#card .chip[data-edit="shorter"]')?.classList.contains("on") && !document.querySelector("#card .chip:disabled"), null, { timeout: 60000 });
    await page.evaluate(() => document.querySelector("#cardScroll").scrollTo(0, 9999));
    await capture(page, isPhone, "3-quick-edit");
    await page.click("#cancelEditBtn");
    if (isPhone) { await page.click("#backQ"); await page.waitForTimeout(300); }
    await page.click("#batchBtn");
    await page.waitForSelector("#batchDlg[open]");
    await page.click("#batchList .bitem:nth-child(2) input");
    await capture(page, isPhone, "4-batch");
    await page.click("#batchDlg .xbtn");
    await page.click(isPhone ? '.tabbar a[data-nav="week"]' : '.toptabs a[data-nav="week"]');
    await page.waitForSelector("#week .theme");
    await capture(page, isPhone, "5-week");
  } finally {
    await browser.close();
  }
}
await fetch(base + "/api/reset", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
console.log("shots saved to", out);
