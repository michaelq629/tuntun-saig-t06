import { chromium } from "playwright-core";
const base = process.argv[2] ?? "http://localhost:5775";
const out = new URL("../shots/", import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--disable-dev-shm-usage"] });
try {
  await fetch(base + "/api/reset", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => { localStorage.setItem("r19-lang", "zh"); localStorage.setItem("r19-tour-done", "1"); });
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  await page.goto(base + "/#inbox");
  await page.waitForSelector("#list .item");
  await page.locator("#list .item", { hasText: "五星是给骑手的" }).click();
  await page.waitForSelector("#draftText");
  await page.waitForTimeout(400);
  await page.screenshot({ path: out + "1-inbox.png" });
  await page.click("#moreBtn");
  await page.click("#simBadBtn");
  await page.waitForSelector("#alertBar:not([hidden])");
  await page.waitForFunction(() => /\d/.test(document.querySelector("#alertMs")?.textContent ?? ""));
  await page.waitForTimeout(600);
  await page.screenshot({ path: out + "2-alert.png" });
  await page.click("#alertX");
  await page.click('#tabs a[data-nav="judge"]');
  await page.click('[data-run="acc"]');
  await page.waitForSelector("#out-acc .verdict");
  await page.locator("#step-acc").scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.querySelector("#step-acc").offsetTop - 70));
  await page.waitForTimeout(300);
  await page.screenshot({ path: out + "3-accuracy.png" });
  await page.click('[data-run="appr"]');
  await page.waitForSelector("#out-appr .verdict");
  await page.evaluate(() => window.scrollTo(0, document.querySelector("#step-appr").offsetTop - 70));
  await page.waitForTimeout(300);
  await page.screenshot({ path: out + "4-approval.png" });
  await page.click('#tabs a[data-nav="inbox"]');
  for (const t of ["鱼籽给得超级足", "面条全坨成一坨了", "还行"]) {
    await page.locator("#list .item:not(.done)", { hasText: t }).first().click();
    await page.waitForSelector("#approveBtn");
    await page.click("#approveBtn");
    await page.waitForTimeout(900);
  }
  await page.click('#tabs a[data-nav="dash"]');
  await page.waitForTimeout(600);
  await page.screenshot({ path: out + "5-dashboard.png" });
  await ctx.close();
  await fetch(base + "/api/reset", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
} finally { await browser.close(); }
console.log("key shots ok");
