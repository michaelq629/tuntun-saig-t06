// A screenshot of every screen at phone size (390×844) and Mac size (1440×900), zh and en, for the visual check
// (rule 16). JPEG, saved to shots/screens/<size>/<lang>-<n>-<screen>.jpg.
//   BASE=https://stall-t06.besafr.app node --import tsx stall-30/scripts/screens.ts
import { devices } from "playwright-core";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { launch, testContext } from "./browser.ts";
import { ROOT } from "../lib/store.ts";

const BASE = process.env.BASE ?? "http://localhost:5730";
const SIZES = [{ name: "phone-390x844", vp: { width: 390, height: 844 }, mobile: true }, { name: "mac-1440x900", vp: { width: 1440, height: 900 }, mobile: false }];
const b = await launch();
for (const size of SIZES) for (const lang of ["zh", "en"]) {
  const dir = join(ROOT, "shots", "screens", size.name);
  mkdirSync(dir, { recursive: true });
  const shot = (p: any, n: string) => p.screenshot({ path: join(dir, `${lang}-${n}.jpg`), type: "jpeg", quality: 72 });
  const base = size.mobile ? { ...devices["iPhone 13"], viewport: size.vp } : { viewport: size.vp, deviceScaleFactor: 1 };
  const ctx = await testContext(b, { ...base, locale: lang === "zh" ? "zh-CN" : "en-US" });
  const p = await ctx.newPage();
  const go = (u: string) => p.goto(`${BASE}${u}${u.includes("?") ? "&" : "?"}lang=${lang}`);
  await go("/"); await shot(p, "1-home");
  await go("/new"); await p.evaluate(() => sessionStorage.clear()); await go("/new");
  await p.locator("#example").click(); await p.locator("#choices summary").click(); await p.waitForTimeout(200);
  await p.locator("#choices").scrollIntoViewIfNeeded(); await shot(p, "2-build-choices");
  await p.locator("#create").click();
  await p.locator("#result").waitFor({ state: "visible", timeout: 90000 }); await p.waitForTimeout(500);
  await shot(p, "3-ready");
  await p.locator("#regen").scrollIntoViewIfNeeded(); await shot(p, "4-ready-rebuild");
  await go("/s/amei-leather"); await shot(p, "5-shop");
  await p.locator("#chips [data-ask]").nth(1).click();
  await p.waitForFunction(() => document.querySelectorAll(".bubble.bot[data-known]").length >= 1, null, { timeout: 30000 }); await p.waitForTimeout(300);
  await shot(p, "6-shop-answer");
  await go("/admin"); await p.locator("#pin").fill("2026"); await p.locator("#enter").click(); await p.locator("#stalls").waitFor({ timeout: 15000 });
  await p.locator("#fTest").check(); await p.locator("#apply").click(); await p.waitForTimeout(800);
  await shot(p, "7-admin");
  await go("/sop"); await shot(p, "8-sop");
  await go("/eval"); await shot(p, "9-eval");
  await ctx.close();
  // The tour, step 1, as a first-time visitor sees it.
  const tctx = await testContext(b, { ...base, locale: lang === "zh" ? "zh-CN" : "en-US" }, { tour: true });
  const tp = await tctx.newPage();
  await tp.goto(`${BASE}/?lang=${lang}`); await tp.locator(".tour-tip").waitFor({ timeout: 5000 }); await tp.waitForTimeout(300); await shot(tp, "0-tour-step1");
  await tctx.close();
}
await b.close();
console.log("done");
