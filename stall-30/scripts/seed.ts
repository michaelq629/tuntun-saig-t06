// Builds the 5 sample shops through the real /new page in a phone browser, timing each one,
// then files them as committed samples (fixed ids, no owner key). Writes eval/seed-run.json.
//   BASE=https://stall-t06.besafr.app node --import tsx stall-30/scripts/seed.ts
import { devices } from "playwright-core";
import { launch } from "./browser.ts";
import { readFileSync, writeFileSync, renameSync, existsSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../lib/store.ts";

const BASE = process.env.BASE ?? "http://localhost:5730";
const DELAY = Number(process.env.TYPE_DELAY ?? 40); // ms per character, roughly someone dictating
const only = process.env.ONLY;
const samples = JSON.parse(readFileSync(join(ROOT, "samples.json"), "utf8")).filter((s: any) => !only || s.slug === only);
const browser = await launch();
const runs: any[] = [];
for (const s of samples) {
  const ctx = await browser.newContext({ ...devices["iPhone 13"], locale: s.lang === "zh" ? "zh-CN" : "en-US" });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/new?lang=${s.lang}`);
  const t0 = Date.now();
  for (let i = 0; i < 3; i++) await page.locator(`#s${i + 1}`).pressSequentially(s.sentences[i], { delay: DELAY });
  await page.locator("#create").click();
  await page.locator("#result").waitFor({ state: "visible", timeout: 180000 });
  const live = await page.locator("#liveTime").textContent();
  const href = await page.locator("a[data-act=open-shop]").getAttribute("href");
  const id = href!.split("/").pop()!;
  const shopFile = join(ROOT, "data", "shops", `${id}.json`);
  // Give the page's /live call a moment to land, then re-read the shop.
  await page.waitForTimeout(800);
  const shop = JSON.parse(readFileSync(shopFile, "utf8"));
  const run = { slug: s.slug, lang: s.lang, sentences: s.sentences, wallMs: Date.now() - t0, liveClock: live, liveMs: shop.liveMs, genMs: shop.genMs, model: shop.model, removed: shop.check.removed, attempts: shop.check.attempts, typedAt: `${DELAY} ms/char`, base: BASE, at: new Date().toISOString() };
  runs.push(run);
  console.log(JSON.stringify(run));
  delete shop.ownerKey;
  shop.id = s.slug;
  shop.sample = true;
  writeFileSync(join(ROOT, "samples", `${s.slug}.json`), JSON.stringify(shop, null, 2));
  unlinkSync(shopFile);
  await ctx.close();
}
await browser.close();
const out = join(ROOT, "eval", "seed-run.json");
const prev = existsSync(out) && only ? JSON.parse(readFileSync(out, "utf8")) : [];
writeFileSync(out, JSON.stringify([...prev.filter((r: any) => !runs.some((x) => x.slug === r.slug)), ...runs], null, 2));
