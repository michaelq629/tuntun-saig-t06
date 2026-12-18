// One phone-sized (390×844) screenshot of every screen, zh and en, for the visual self-check.
//   BASE=https://stall-t06.besafr.app node --import tsx stall-30/scripts/screens.ts
import { devices } from "playwright-core";
import { join } from "node:path";
import { launch } from "./browser.ts";
import { ROOT } from "../lib/store.ts";

const BASE = process.env.BASE ?? "http://localhost:5730";
const out = (l: string, n: string) => join(ROOT, "shots", "screens", `${l}-${n}.png`);
const b = await launch();
for (const lang of ["zh", "en"]) {
  const ctx = await b.newContext({ ...devices["iPhone 13"], viewport: { width: 390, height: 844 }, locale: lang === "zh" ? "zh-CN" : "en-US" });
  const p = await ctx.newPage();
  const go = (u: string) => p.goto(`${BASE}${u}${u.includes("?") ? "&" : "?"}lang=${lang}`);
  await go("/"); await p.screenshot({ path: out(lang, "1-home") });
  await go("/new"); await p.evaluate(() => sessionStorage.clear()); await go("/new"); await p.screenshot({ path: out(lang, "2-build") });
  await p.locator("#example").click();
  await p.locator("#create").click();
  await p.waitForTimeout(1400);
  await p.screenshot({ path: out(lang, "3-building") });
  await p.locator("#result").waitFor({ state: "visible", timeout: 90000 });
  await p.waitForTimeout(400);
  await p.screenshot({ path: out(lang, "4-ready") });
  await p.screenshot({ path: out(lang, "4-ready-full"), fullPage: true });
  const owner = (await p.locator("a[data-act=owner]").getAttribute("href"))!;
  await p.locator("a[data-act=try-ask]").click(); await p.waitForTimeout(500);
  await p.screenshot({ path: out(lang, "5-try-ask") });
  await go("/s/amei-leather"); await p.screenshot({ path: out(lang, "6-shop-visitor") });
  await p.locator("#chips [data-ask]").nth(1).click();
  await p.waitForFunction(() => document.querySelectorAll(".bubble.bot[data-known]").length >= 1, null, { timeout: 30000 });
  await p.waitForTimeout(300);
  await p.screenshot({ path: out(lang, "7-shop-answer") });
  await p.locator("#share").click(); await p.waitForTimeout(500);
  await p.screenshot({ path: out(lang, "8-share-dialog") });
  await p.goto(`${BASE}${owner}&lang=${lang}`);
  await p.locator("#q").fill(lang === "zh" ? "可以寄到上海吗？" : "Can you post it to Shanghai?"); await p.locator("#send").click();
  await p.waitForFunction(() => document.querySelectorAll(".bubble.bot[data-known]").length >= 1, null, { timeout: 30000 });
  await p.waitForTimeout(800);
  await p.locator("#owner").scrollIntoViewIfNeeded();
  await p.screenshot({ path: out(lang, "9-owner") });
  await go("/sop"); await p.screenshot({ path: out(lang, "10-sop") });
  await go("/eval"); await p.screenshot({ path: out(lang, "11-eval") });
  await go("/s/nope"); await p.screenshot({ path: out(lang, "12-404") });
  await ctx.close();
}
await b.close();
console.log("done");
