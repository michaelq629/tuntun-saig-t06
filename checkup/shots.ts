// End-to-end browser test and screenshots: does the interview in a real browser, waits for the report, downloads the PDF.
// Usage: node --import tsx checkup/shots.ts [sample-slug] [base-url]   (server must be running)
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { QUESTIONS } from "./questions.ts";
import { SAMPLES } from "./samples/companies.ts";

const slug = process.argv[2] ?? "qinghe-crossborder";
const base = process.argv[3] ?? "http://localhost:8731";
const sample = SAMPLES.find((s) => s.slug === slug)!;
const out = resolve(dirname(fileURLToPath(import.meta.url)), "shots");
mkdirSync(out, { recursive: true });
const tag = sample.lang;

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, locale: sample.lang === "zh" ? "zh-CN" : "en-US", acceptDownloads: true });
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.goto(base);
await page.click(`#lang button[data-l="${sample.lang}"]`);
await page.screenshot({ path: resolve(out, `1-start-${tag}.png`) });
const t0 = Date.now();
await page.click("#start");

for (const [k, q] of QUESTIONS.entries()) {
  await page.waitForSelector(`.msg.bot:has-text("${sample.lang === "zh" ? `问题 ${k + 1}/` : `Question ${k + 1} of`}")`);
  const v = sample.answers[q.id] ?? "";
  if (v) {
    await page.fill("#input", v);
    await page.keyboard.press("Enter");
  } else await page.click("#skip");
  if (k === 3) await page.screenshot({ path: resolve(out, `2-interview-${tag}.png`) });
}
const interviewMs = Date.now() - t0;
await page.waitForSelector("#writing h2");
await page.waitForTimeout(16_000);
await page.screenshot({ path: resolve(out, `3-writing-${tag}.png`) });
await page.waitForSelector("#result iframe", { timeout: 300_000 });
const reportMs = Date.now() - t0 - interviewMs;
await page.waitForTimeout(1500);
await page.screenshot({ path: resolve(out, `4-ready-${tag}.png`) });

const href = await page.getAttribute("#result a.ghost", "href");
const report = await browser.newPage({ viewport: { width: 1000, height: 1400 } });
await report.goto(base + href);
await report.screenshot({ path: resolve(out, `5-report-${tag}.png`), fullPage: true });

const [download] = await Promise.all([page.waitForEvent("download"), page.click("#result a.primary")]);
const pdfPath = resolve(out, `download-${tag}.pdf`);
await download.saveAs(pdfPath);
console.log(
  `interview typed in ${(interviewMs / 1000).toFixed(0)}s, report ${(reportMs / 1000).toFixed(0)}s, ` +
    `pdf "${download.suggestedFilename()}" ${statSync(pdfPath).size} bytes, report page ${href}`,
);
await browser.close();
