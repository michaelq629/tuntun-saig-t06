// One real run through the public page on a phone: type three sentences, tap "build", time it, open the shop,
// and check the published page for invented names and the model id.
//   BASE=https://stall-t06.besafr.app node --import tsx stall-30/scripts/try.ts "句1" "句2" "句3"
import { devices } from "playwright-core";
import { join } from "node:path";
import { launch, testContext } from "./browser.ts";
import { ROOT } from "../lib/store.ts";

const BASE = process.env.BASE ?? "http://localhost:5730";
const s = process.argv.slice(2, 5);
const lang = /[㐀-鿿]/.test(s.join("")) ? "zh" : "en";
const browser = await launch();
const ctx = await testContext(browser, { ...devices["iPhone 13"], viewport: { width: 390, height: 844 }, locale: lang === "zh" ? "zh-CN" : "en-US" });
const page = await ctx.newPage();
let apiBody = "";
page.on("response", async (r) => { if (r.url().endsWith("/api/shops") && r.request().method() === "POST") apiBody = await r.text(); });
await page.goto(`${BASE}/new?lang=${lang}`);
const t0 = Date.now();
for (let i = 0; i < 3; i++) await page.locator(`#s${i + 1}`).pressSequentially(s[i], { delay: 40 });
await page.locator("#create").click();
await page.locator("#result").waitFor({ state: "visible", timeout: 120000 });
const live = await page.locator("#liveTime").textContent();
const href = (await page.locator("a[data-act=open-shop]").getAttribute("href"))!;
await page.screenshot({ path: join(ROOT, "shots", "try-ready.png") });
await page.goto(BASE + href + `?lang=${lang}`);
const html = await page.content();
const data = JSON.parse((await page.locator("#data").textContent())!);
await page.screenshot({ path: join(ROOT, "shots", "try-shop.png") });
console.log(JSON.stringify({
  input: s, timeToLive: live, wallMs: Date.now() - t0, url: BASE + href,
  name: data.shop.name, owner: data.shop.owner, about: data.shop.about,
  products: data.shop.products.map((p: any) => `${p.name.zh}/${p.name.en} ¥${p.price ?? "?"} ${p.desc.zh}/${p.desc.en}`),
  firstDraftIssues: data.shop.check.firstDraft, modelInApi: /grok|claude|"model"/i.test(apiBody), modelInPage: /grok|claude-opus|"model"/i.test(html),
}, null, 1));
await browser.close();
