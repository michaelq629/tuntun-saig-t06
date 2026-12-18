// The 5 deliverable screenshots: each sample shop on a phone (iPhone 13 viewport), full page,
// in the owner's language, with one real question asked to the shop assistant.
//   BASE=https://stall-t06.besafr.app node --import tsx stall-30/scripts/shots.ts
import { devices } from "playwright-core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { launch, testContext } from "./browser.ts";
import { ROOT } from "../lib/store.ts";

const BASE = process.env.BASE ?? "http://localhost:5730";
const samples = JSON.parse(readFileSync(join(ROOT, "samples.json"), "utf8"));
const ASK: Record<string, string> = { "amei-leather": "卡包多少钱？", "wangjie-mianwo": "能寄快递吗？", "laochen-vintage": "相机能用吗？", "lin-prints": "Is there a deal on postcards?", "liu-sugar-painting": "Can my kid choose the design?" };
const browser = await launch();
let n = 0;
for (const s of samples) {
  n++;
  const ctx = await testContext(browser, { ...devices["iPhone 13"], viewport: { width: 390, height: 844 }, locale: s.lang === "zh" ? "zh-CN" : "en-US" });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/s/${s.slug}?lang=${s.lang}`);
  await page.locator("#q").fill(ASK[s.slug]);
  await page.locator("#send").click();
  await page.locator(".bubble.bot[data-known]").waitFor({ timeout: 30000 });
  const reply = await page.locator(".bubble.bot[data-known]").last().textContent();
  // Size the viewport to the whole page so the pinned composer sits at the bottom of the picture
  // (a fullPage capture paints fixed elements mid-page).
  await page.evaluate(() => window.scrollTo(0, 0));
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: 390, height: h });
  await page.waitForTimeout(300);
  const file = join(ROOT, "shots", `${n}-${s.slug}.jpg`);
  await page.screenshot({ path: file, type: "jpeg", quality: 75 });
  console.log(file, "|", ASK[s.slug], "→", reply);
  await ctx.close();
}
await browser.close();
