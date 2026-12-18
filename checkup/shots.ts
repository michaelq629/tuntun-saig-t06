// End-to-end browser test and screenshots: does the interview in a real browser, waits for the report, downloads the PDF.
// Usage: node --import tsx checkup/shots.ts [sample-slug] [base-url]   (server must be running)
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { QUESTIONS } from "./questions.ts";
import { SAMPLES } from "./samples/companies.ts";

const slug = process.argv[2] ?? "chuguang-parts";
const base = process.argv[3] ?? "http://localhost:8733";
const sample = SAMPLES.find((s) => s.slug === slug)!;
const out = resolve(dirname(fileURLToPath(import.meta.url)), "shots");
mkdirSync(out, { recursive: true });
const tag = "zh";

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/home/michael/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell", args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, locale: "zh-CN", acceptDownloads: true });
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.goto(base);
await page.screenshot({ path: resolve(out, `1-start-${tag}.png`) });
const t0 = Date.now();
await page.click("#start");

for (const [k, q] of QUESTIONS.entries()) {
  await page.waitForSelector(`.msg.bot:has-text("第${k + 1}题，共10题")`);
  const v = sample.answers[q.id] ?? "";
  if (v) {
    await page.fill("#input", v);
    await page.keyboard.press("Enter");
  } else await page.click("#skip");
  if (k === 3) await page.screenshot({ path: resolve(out, `2-interview-${tag}.png`) });
}
const interviewMs = Date.now() - t0;
await page.waitForSelector("#writing h2");
await page.waitForTimeout(3_000);
await page.screenshot({ path: resolve(out, `3-writing-${tag}.png`) });
await page.waitForSelector("#result iframe", { timeout: 300_000 });
const reportMs = Date.now() - t0 - interviewMs;
await page.waitForTimeout(1500);
await page.screenshot({ path: resolve(out, `4-ready-${tag}.png`) });

const href = await page.getAttribute("#result a.ghost", "href");
const report = await browser.newPage({ viewport: { width: 1000, height: 1400 } });
await report.goto(base + href);
// 5：第1个智能体（开发明细“包括什么”和每月费用算式）；6：实施SOP
await report.locator(".agent").first().screenshot({ path: resolve(out, `5-agent-price-${tag}.png`) });
const box = await report.evaluate(() => {
  const hs = [...document.querySelectorAll("h2")];
  const a = hs.find((h) => h.textContent!.includes("实施SOP"))!.getBoundingClientRect();
  const b = hs.find((h) => h.textContent!.includes("价格是怎么算出来的"))!.getBoundingClientRect();
  return { y: a.top + window.scrollY - 8, h: b.top - a.top };
});
await report.screenshot({ path: resolve(out, `6-sop-${tag}.png`), fullPage: true, clip: { x: 0, y: box.y, width: 1000, height: Math.min(box.h, 3000) } });

const [download] = await Promise.all([page.waitForEvent("download"), page.click("#result a.primary")]);
const pdfPath = resolve(out, `download-${tag}.pdf`);
await download.saveAs(pdfPath);
console.log(
  `interview typed in ${(interviewMs / 1000).toFixed(0)}s, report ${(reportMs / 1000).toFixed(0)}s, ` +
    `pdf "${download.suggestedFilename()}" ${statSync(pdfPath).size} bytes, report page ${href}`,
);
await browser.close();
