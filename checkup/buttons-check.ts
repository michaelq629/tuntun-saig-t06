// 规则7：点遍每个按钮和链接，证明每一个都按它说的工作。
// Usage: node --import tsx checkup/buttons-check.ts [base-url]   （服务要先开着；会真的生成1份报告）
import { readFileSync } from "node:fs";
import { chromium, type Browser } from "playwright-core";
import { QUESTIONS } from "./questions.ts";
import { SAMPLES } from "./samples/companies.ts";

const base = process.argv[2] ?? "http://localhost:8732";
const results: { check: string; ok: boolean; detail: string }[] = [];
async function step(check: string, fn: () => Promise<string | void>) {
  try {
    const detail = (await fn()) ?? "";
    results.push({ check, ok: true, detail });
    console.log(`PASS ${check}${detail ? ` — ${detail}` : ""}`);
  } catch (err) {
    const detail = (err as Error).message.split("\n")[0]!.slice(0, 160);
    results.push({ check, ok: false, detail });
    console.log(`FAIL ${check} — ${detail}`);
  }
}
const must = (cond: unknown, msg: string) => {
  if (!cond) throw new Error(msg);
};
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36";
const q = (n: number) => `第${n}题，共10题`;
const noDashes = (text: string, where: string) => must(!/[—–]/.test(text), `${where} has a dash: ${text.match(/.{0,15}[—–].{0,15}/)?.[0]}`);

async function fullRun(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);

  await step("首页：标题、开始诊断按钮、AI标识，没有破折号", async () => {
    must((await page.title()) === "企业AI转型快速诊断", `title ${await page.title()}`);
    must((await page.textContent("#start"))?.trim() === "开始诊断", "start button");
    const body = (await page.textContent("body"))!;
    must(body.includes("报告内容由AI生成"), "AI label missing");
    noDashes(body, "home page");
  });

  await step("每个样例报告链接都打开一份PDF", async () => {
    const links = await page.$$eval(".samples a", (as) => as.map((a) => ({ href: (a as HTMLAnchorElement).href, text: a.textContent })));
    must(links.length === SAMPLES.length, `${links.length} links`);
    for (const l of links) {
      const r = await fetch(l.href);
      const head = Buffer.from(await r.arrayBuffer()).subarray(0, 5).toString();
      must(r.status === 200 && head === "%PDF-", `${l.href} → ${r.status}`);
    }
    return links.map((l) => l.text).join("、");
  });

  await step("开始诊断：出现第1题和计时器", async () => {
    await page.click("#start");
    await page.waitForSelector(`.msg.bot:has-text("${q(1)}")`, { timeout: 5000 });
    must(await page.isVisible("#timer"), "timer hidden");
  });

  const answers = SAMPLES[0]!.answers;
  await step("回答太笼统时追问一次，补充后进入下一题", async () => {
    await page.fill("#input", "做贸易的");
    await page.click("#send");
    await page.waitForSelector(`.msg.bot:has-text("能再说具体一点吗")`, { timeout: 5000 });
    await page.fill("#input", answers.business!);
    await page.keyboard.press("Enter");
    await page.waitForSelector(`.msg.bot:has-text("${q(2)}")`, { timeout: 5000 });
  });

  await step("快捷回答按钮填进输入框，发送按钮发出去", async () => {
    const chip = page.locator("#chips button").first();
    const label = (await chip.textContent())!.trim();
    await chip.click();
    must((await page.inputValue("#input")) === label, `box has "${await page.inputValue("#input")}"`);
    await page.click("#send");
    await page.waitForSelector(`.msg.me:has-text("${label}")`, { timeout: 5000 });
    await page.waitForSelector(`.msg.bot:has-text("${q(3)}")`, { timeout: 5000 });
    return `“${label}”`;
  });

  await step("跳过这题：记为（跳过）并进入下一题", async () => {
    await page.click("#skip");
    await page.waitForSelector(`.msg.me.skip:has-text("（跳过）")`, { timeout: 5000 });
    await page.waitForSelector(`.msg.bot:has-text("${q(4)}")`, { timeout: 5000 });
  });

  await step("第4到10题用回车发送", async () => {
    for (let n = 4; n <= 10; n++) {
      await page.waitForSelector(`.msg.bot:has-text("${q(n)}")`, { timeout: 5000 });
      await page.fill("#input", answers[QUESTIONS[n - 1]!.id] || "没有");
      await page.keyboard.press("Enter");
    }
    await page.waitForSelector(`#writing h2:has-text("正在写诊断报告")`, { timeout: 5000 });
  });

  const t0 = Date.now();
  await step("真的生成一份报告", async () => {
    await page.waitForSelector(`#result h2:has-text("诊断报告写好了")`, { timeout: 300_000 });
    return `${((Date.now() - t0) / 1000).toFixed(0)}秒`;
  });

  await step("下载PDF：下载到的是PDF", async () => {
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.click(`#result a:has-text("下载PDF")`)]);
    const buf = readFileSync((await dl.path())!);
    must(buf.subarray(0, 5).toString() === "%PDF-", "not a PDF");
    return `${dl.suggestedFilename()}（${buf.length}字节）`;
  });

  await step("在新页面打开：显示报告，有AI标识，没有破折号", async () => {
    const [popup] = await Promise.all([ctx.waitForEvent("page"), page.click(`#result a:has-text("在新页面打开")`)]);
    await popup.waitForLoadState();
    const title = await popup.title();
    must(title.startsWith("企业AI转型快速诊断报告"), `title "${title}"`);
    const body = (await popup.textContent("body"))!;
    must(body.includes("本报告由AI生成"), "AI label missing");
    noDashes(body, "report");
    await popup.close();
    return title;
  });

  await step("报告里的每个链接都能打开", async () => {
    const hrefs = await page.frameLocator("#result iframe").locator("a[href]").evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
    must(hrefs.length >= 2, `${hrefs.length} links`);
    for (const h of hrefs) {
      const r = await fetch(h, { headers: { "User-Agent": UA }, redirect: "follow" });
      must(r.status === 200, `${h} → ${r.status}`);
    }
    return hrefs.map((h) => new URL(h).host).join("、");
  });

  await step("重新诊断：回到首页", async () => {
    await page.click(`#result button:has-text("重新诊断")`);
    await page.waitForSelector("#start", { state: "visible", timeout: 10_000 });
  });

  await step("页面没有脚本错误", async () => must(!errors.length, errors.join("; ")));
  await ctx.close();
}

async function errorPath(browser: Browser) {
  const page = await browser.newPage();
  let posts = 0;
  await page.route("**/api/report", (route) => {
    posts++;
    return route.fulfill({ status: 500, json: { error: "测试用的错误" } });
  });
  await page.goto(base);
  await page.click("#start");
  for (let n = 1; n <= 10; n++) {
    await page.waitForSelector(`.msg.bot:has-text("${q(n)}")`, { timeout: 5000 });
    await page.fill("#input", "这是一个足够长的测试回答");
    await page.keyboard.press("Enter");
  }
  await step("报告失败时显示中文错误和重试按钮", async () => {
    await page.waitForSelector(`#writing button:has-text("重试")`, { timeout: 10_000 });
    must((await page.textContent("#writing"))!.includes("测试用的错误"), "error text");
  });
  await step("重试按钮会重新发请求", async () => {
    await page.click(`#writing button:has-text("重试")`);
    await page.waitForSelector(`#writing button:has-text("重试")`, { timeout: 10_000 });
    must(posts === 2, `${posts} requests`);
    return "发了2次";
  });
  await page.close();
}

async function notFound(browser: Browser) {
  const page = await browser.newPage();
  await step("找不到的报告显示中文404页", async () => {
    const res = await page.goto(`${base}/r/AAAAAAAAAAAAAAAAAAAAAA`);
    must(res?.status() === 404 && (await page.textContent("body"))!.includes("找不到这份报告"), "404 page");
  });
  await step("404页的“返回首页”回到首页", async () => {
    await page.click(`a:has-text("返回首页")`);
    await page.waitForSelector("#start", { timeout: 10_000 });
  });
  await page.close();
}

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
await Promise.all([fullRun(browser), errorPath(browser), notFound(browser)]);
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `; FAILED: ${failed.map((f) => f.check).join("; ")}` : ""}`);
process.exit(failed.length ? 1 : 0);
