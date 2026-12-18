// Rule 7: click every button and link in both languages and prove each one does what it says.
// Usage: node --import tsx checkup/buttons-check.ts [base-url]   (server must be running; makes 2 real reports)
import { chromium, type Browser, type Page } from "playwright-core";
import { QUESTIONS } from "./questions.ts";
import { SAMPLES } from "./samples/companies.ts";

const base = process.argv[2] ?? "http://localhost:8731";
const results: { lang: string; check: string; ok: boolean; detail: string }[] = [];
const record = (lang: string, check: string, ok: boolean, detail = "") => {
  results.push({ lang, check, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} [${lang}] ${check}${detail ? ` — ${detail}` : ""}`);
};
async function step(lang: string, check: string, fn: () => Promise<string | void>) {
  try {
    record(lang, check, true, (await fn()) ?? "");
  } catch (err) {
    record(lang, check, false, (err as Error).message.split("\n")[0]!.slice(0, 160));
  }
}
const must = (cond: unknown, msg: string) => {
  if (!cond) throw new Error(msg);
};
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36";

const L = {
  zh: { start: "开始体检", send: "发送", skip: "跳过这题", skipped: "（跳过）", q: (n: number) => `问题 ${n}/10`, nudge: "具体", writing: "正在写你的体检报告", ready: "报告写好了", pdf: "下载 PDF", open: "在新页面打开", again: "重新体检", retry: "重试", title: "AI 快速体检报告", sample: "chuguang-parts" },
  en: { start: "Start the check-up", send: "Send", skip: "Skip this one", skipped: "(skipped)", q: (n: number) => `Question ${n} of 10`, nudge: "concrete", writing: "Writing your check-up report", ready: "Your report is ready", pdf: "Download PDF", open: "Open in a new tab", again: "New check-up", retry: "Try again", title: "AI Check-Up Report", sample: "qinghe-crossborder" },
} as const;

async function fullRun(browser: Browser, lang: "zh" | "en") {
  const t = L[lang];
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);

  await step(lang, "language button switches every label", async () => {
    await page.click(`#lang button[data-l="${lang}"]`);
    must((await page.textContent("#start"))?.trim() === t.start, `start button reads "${await page.textContent("#start")}"`);
    must((await page.textContent("#send"))?.trim() === t.send, "send label");
    must((await page.textContent("#skip"))?.trim() === t.skip, "skip label");
    return `start = "${t.start}"`;
  });

  await step(lang, "every sample report link opens a PDF", async () => {
    const hrefs = await page.$$eval(".samples a", (as) => as.map((a) => (a as HTMLAnchorElement).href));
    must(hrefs.length === SAMPLES.length, `${hrefs.length} links for ${SAMPLES.length} samples`);
    for (const h of hrefs) {
      const r = await fetch(h);
      const head = Buffer.from(await r.arrayBuffer()).subarray(0, 5).toString();
      must(r.status === 200 && head === "%PDF-", `${h} → ${r.status} ${head}`);
    }
    return `${hrefs.length} PDFs`;
  });

  await step(lang, "start button opens question 1 and the timer", async () => {
    await page.click("#start");
    await page.waitForSelector(`.msg.bot:has-text("${t.q(1)}")`, { timeout: 5000 });
    must(await page.isVisible("#timer"), "timer hidden");
  });

  const answers = SAMPLES.find((s) => s.slug === t.sample)!.answers;
  await step(lang, "a thin answer gets one nudge, the reply moves on", async () => {
    await page.fill("#input", lang === "zh" ? "做贸易的" : "trade");
    await page.click("#send");
    await page.waitForSelector(`.msg.bot:has-text("${t.nudge}")`, { timeout: 5000 });
    await page.fill("#input", answers.business!);
    await page.keyboard.press("Enter");
    await page.waitForSelector(`.msg.bot:has-text("${t.q(2)}")`, { timeout: 5000 });
  });

  await step(lang, "a quick-answer chip fills the box and Send sends it", async () => {
    const chip = page.locator("#chips button").first();
    const label = (await chip.textContent())!.trim();
    await chip.click();
    must((await page.inputValue("#input")) === label, `box has "${await page.inputValue("#input")}"`);
    await page.click("#send");
    await page.waitForSelector(`.msg.me:has-text("${label}")`, { timeout: 5000 });
    await page.waitForSelector(`.msg.bot:has-text("${t.q(3)}")`, { timeout: 5000 });
    return `chip "${label}"`;
  });

  await step(lang, "Skip records a skipped answer and moves on", async () => {
    await page.click("#skip");
    await page.waitForSelector(`.msg.me.skip:has-text("${t.skipped}")`, { timeout: 5000 });
    await page.waitForSelector(`.msg.bot:has-text("${t.q(4)}")`, { timeout: 5000 });
  });

  await step(lang, "questions 4–10 answered with Enter", async () => {
    for (let n = 4; n <= 10; n++) {
      await page.waitForSelector(`.msg.bot:has-text("${t.q(n)}")`, { timeout: 5000 });
      await page.fill("#input", answers[QUESTIONS[n - 1]!.id] || "-");
      await page.keyboard.press("Enter");
    }
    await page.waitForSelector(`#writing h2:has-text("${t.writing}")`, { timeout: 5000 });
  });

  const t0 = Date.now();
  await step(lang, "a real report comes back", async () => {
    await page.waitForSelector(`#result h2:has-text("${t.ready}")`, { timeout: 300_000 });
    return `${((Date.now() - t0) / 1000).toFixed(0)} s`;
  });

  await step(lang, "Download PDF downloads a PDF", async () => {
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.click(`#result a:has-text("${t.pdf}")`)]);
    const path = await dl.path();
    const { readFileSync } = await import("node:fs");
    const buf = readFileSync(path!);
    must(buf.subarray(0, 5).toString() === "%PDF-", "not a PDF");
    return `${dl.suggestedFilename()} (${buf.length} bytes)`;
  });

  let reportUrl = "";
  await step(lang, "Open in a new tab shows the report", async () => {
    const [popup] = await Promise.all([ctx.waitForEvent("page"), page.click(`#result a:has-text("${t.open}")`)]);
    await popup.waitForLoadState();
    reportUrl = popup.url();
    const title = await popup.title();
    must(title.startsWith(t.title), `title "${title}"`);
    await popup.close();
    return title;
  });

  await step(lang, "every link inside the report works", async () => {
    const frame = page.frameLocator("#result iframe");
    const hrefs = await frame.locator("a[href]").evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
    must(hrefs.length >= 2, `${hrefs.length} links`);
    for (const h of hrefs) {
      const r = await fetch(h, { headers: { "User-Agent": UA }, redirect: "follow" });
      must(r.status === 200, `${h} → ${r.status}`);
    }
    return `${hrefs.length} links: ${hrefs.map((h) => new URL(h).host).join(", ")}`;
  });

  await step(lang, "New check-up starts over", async () => {
    await page.click(`#result button:has-text("${t.again}")`);
    await page.waitForSelector("#start", { state: "visible", timeout: 10_000 });
  });

  await step(lang, "no script errors on the page", async () => {
    must(!errors.length, errors.join("; "));
  });
  await ctx.close();
  return reportUrl;
}

async function errorPath(browser: Browser, lang: "zh" | "en") {
  const t = L[lang];
  const page: Page = await browser.newPage();
  let posts = 0;
  await page.route("**/api/report", (route) => {
    posts++;
    return route.fulfill({ status: 500, json: { error: lang === "zh" ? "测试用的错误" : "test error" } });
  });
  await page.goto(base);
  await page.click(`#lang button[data-l="${lang}"]`);
  await page.click("#start");
  for (let n = 1; n <= 10; n++) {
    await page.waitForSelector(`.msg.bot:has-text("${t.q(n)}")`, { timeout: 5000 });
    await page.fill("#input", lang === "zh" ? "这是一个足够长的测试回答" : "this is a long enough test answer");
    await page.keyboard.press("Enter");
  }
  await step(lang, "a failed report shows the error and a Retry button", async () => {
    await page.waitForSelector(`#writing button:has-text("${t.retry}")`, { timeout: 10_000 });
  });
  await step(lang, "Retry sends the report request again", async () => {
    await page.click(`#writing button:has-text("${t.retry}")`);
    await page.waitForSelector(`#writing button:has-text("${t.retry}")`, { timeout: 10_000 });
    must(posts === 2, `${posts} requests`);
    return "2 requests";
  });
  await page.close();
}

async function notFound(browser: Browser) {
  const page = await browser.newPage();
  await step("zh+en", "a missing report shows a 404 page in both languages", async () => {
    const res = await page.goto(`${base}/r/AAAAAAAAAAAAAAAAAAAAAA`);
    const body = (await page.textContent("body"))!;
    must(res?.status() === 404 && body.includes("找不到这份报告") && body.includes("Report not found"), body.slice(0, 80));
  });
  for (const text of ["返回首页", "Back to the check-up"]) {
    await step("zh+en", `404 page link "${text}" goes home`, async () => {
      await page.goto(`${base}/r/AAAAAAAAAAAAAAAAAAAAAA`);
      await page.click(`a:has-text("${text}")`);
      await page.waitForSelector("#start", { timeout: 10_000 });
    });
  }
  await page.close();
}

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
await Promise.all([fullRun(browser, "zh"), fullRun(browser, "en"), errorPath(browser, "zh"), errorPath(browser, "en"), notFound(browser)]);
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `, FAILED: ${failed.map((f) => `[${f.lang}] ${f.check}`).join("; ")}` : ""}`);
process.exit(failed.length ? 1 : 0);
