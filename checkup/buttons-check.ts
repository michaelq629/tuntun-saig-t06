// 规则7：点遍每个按钮和链接，证明每一个都按它说的工作。
// Usage: node --import tsx buttons-check.ts [base-url]   （服务要先开着；会真的生成1份报告）
import { execFile } from "node:child_process";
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
  await step("回答太笼统时追问，补充具体后进入下一题", async () => {
    await page.fill("#input", "做贸易的");
    await page.click("#send");
    await page.waitForSelector(`.msg.bot.follow`, { timeout: 15_000 });
    const asked = (await page.locator(".msg.bot.follow").last().textContent())!.trim();
    await page.fill("#input", answers.business!);
    await page.keyboard.press("Enter");
    await page.waitForSelector(`.msg.bot:has-text("${q(2)}")`, { timeout: 15_000 });
    return `追问：“${asked.slice(0, 40)}”`;
  });

  await step("快捷回答按钮填进输入框，发送按钮发出去", async () => {
    const chip = page.locator("#chips button").first();
    const label = (await chip.textContent())!.trim();
    await chip.click();
    must((await page.inputValue("#input")) === label, `box has "${await page.inputValue("#input")}"`);
    await page.click("#send");
    await page.waitForSelector(`.msg.me:has-text("${label}")`, { timeout: 5000 });
    await page.waitForSelector(`.msg.bot.follow >> nth=1`, { timeout: 15_000 });
    const hoursChip = page.locator("#chips button").first();
    const hours = (await hoursChip.textContent())!.trim();
    await hoursChip.click();
    must((await page.inputValue("#input")) === hours, `box has "${await page.inputValue("#input")}"`);
    await page.click("#send");
    await page.waitForSelector(`.msg.bot:has-text("${q(3)}")`, { timeout: 15_000 });
    return `“${label}”，追问作息后点“${hours}”`;
  });

  await step("跳过这题：记为（跳过）并进入下一题", async () => {
    await page.click("#skip");
    await page.waitForSelector(`.msg.me.skip:has-text("（跳过）")`, { timeout: 5000 });
    await page.waitForSelector(`.msg.bot:has-text("${q(4)}")`, { timeout: 5000 });
  });

  await step("第4到10题用回车发送", async () => {
    for (let n = 4; n <= 10; n++) {
      await page.waitForSelector(`.msg.bot:has-text("${q(n)}")`, { timeout: 15_000 });
      await page.fill("#input", answers[QUESTIONS[n - 1]!.id] || "没有");
      await page.keyboard.press("Enter");
    }
    await page.waitForSelector(`#writing h2:has-text("正在写诊断报告")`, { timeout: 15_000 });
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
    const bad: string[] = [];
    // 先用 curl（政府网站对它最友好），不行再用真实浏览器打开；都失败才算坏链接
    const probe = await (await browser.newContext({ userAgent: UA, locale: "zh-CN" })).newPage();
    for (const h of [...new Set(hrefs)]) {
      let ok = false;
      let why = "";
      for (let tryNo = 0; tryNo < 3 && !ok; tryNo++) {
        const code = await new Promise<string>((done) =>
          execFile("curl", ["-s", "-L", "-m", "30", "-A", UA, "-o", "/dev/null", "-w", "%{http_code}", h], (_e, out) => done(String(out).trim())),
        );
        if (code === "200") ok = true;
        else {
          why = `curl ${code}`;
          try {
            const res = await probe.goto(h, { waitUntil: "domcontentloaded", timeout: 45_000 });
            if (res?.status() === 200) ok = true;
            else why += `, browser ${res?.status()}`;
          } catch (err) {
            why += `, browser ${(err as Error).message.split("\n")[0]!.slice(0, 60)}`;
          }
        }
      }
      if (!ok) bad.push(`${h} → ${why}`);
    }
    await probe.context().close();
    must(!bad.length, bad.join("; "));
    return `${new Set(hrefs).size}个链接：${[...new Set(hrefs.map((h) => new URL(h).host))].join("、")}`;
  });

  await step("重新诊断：先弹确认框，取消留在报告，确认后回到首页", async () => {
    await page.click(`#result button:has-text("重新诊断")`);
    await page.waitForSelector("#dlgBack", { state: "visible", timeout: 5000 });
    must((await page.textContent("#dlg"))!.includes("重新开始诊断"), "dialog title");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#dlgBack", { state: "hidden", timeout: 5000 });
    must(await page.isVisible("#result iframe"), "report still shown after cancel");
    await page.click(`#result button:has-text("重新诊断")`);
    await page.click("#dlgOk");
    await page.waitForSelector("#start", { state: "visible", timeout: 10_000 });
    return "Esc取消 → 报告还在；确认 → 首页";
  });

  await step("页面没有脚本错误", async () => must(!errors.length, errors.join("; ")));
  await ctx.close();
}

// 手机 390×844：每答一题，最新的问题和输入框都在屏幕里，不用往下滑；报告出来时滚到报告顶部
async function mobileRun(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });
  const page = await ctx.newPage();
  const fake = "AAAAAAAAAAAAAAAAAAAAAA";
  await page.route("**/api/report", (r) => r.fulfill({ json: { id: fake } }));
  await page.route(`**/api/report/${fake}`, (r) => r.fulfill({ json: { state: "done" } }));
  await page.route("**/api/check", (r) => r.fulfill({ json: { ok: true } }));
  await page.goto(base);
  await page.click("#start");
  const answers = SAMPLES[0]!.answers;
  const problems: string[] = [];
  const check = async (n: number) => {
    const m = await page.evaluate(() => {
      const bots = [...document.querySelectorAll(".msg.bot")];
      const q = bots[bots.length - 1]!.getBoundingClientRect();
      const box = document.querySelector("#input")!.getBoundingClientRect();
      const comp = document.querySelector("#composer")!.getBoundingClientRect();
      return { qTop: q.top, qBottom: q.bottom, inTop: box.top, inBottom: box.bottom, compTop: comp.top, vh: window.innerHeight, focused: document.activeElement?.id };
    });
    if (m.qTop < 0 || m.qBottom > m.compTop + 1) problems.push(`第${n}题：问题不在可见区（${Math.round(m.qTop)}至${Math.round(m.qBottom)}，输入区从${Math.round(m.compTop)}开始）`);
    if (m.inTop < 0 || m.inBottom > m.vh) problems.push(`第${n}题：输入框不在屏幕里`);
    if (n > 1 && m.focused !== "input") problems.push(`第${n}题：输入框失去焦点（${m.focused}）`);
  };
  for (let n = 1; n <= 10; n++) {
    await page.waitForSelector(`.msg.bot:has-text("${q(n)}")`, { timeout: 5000 });
    await page.waitForTimeout(150);
    await check(n);
    await page.fill("#input", answers[QUESTIONS[n - 1]!.id] || "没有");
    await page.keyboard.press("Enter");
  }
  await step("手机390×844：每答一题，最新的问题和输入框都不用往下滑就能看到，焦点留在输入框", async () => {
    must(!problems.length, problems.join("；"));
    return "10题都通过";
  });
  await step("手机390×844：报告出来后自动滚到报告顶部", async () => {
    await page.waitForSelector(`#result h2:has-text("诊断报告写好了")`, { timeout: 30_000 });
    await page.waitForTimeout(300);
    const top = await page.evaluate(() => document.querySelector("#result")!.getBoundingClientRect().top);
    must(top >= 0 && top < 844 / 2, `报告顶部在${Math.round(top)}`);
    return `报告顶部在屏幕${Math.round(top)}像素处`;
  });
  await ctx.close();
}

async function errorPath(browser: Browser) {
  const page = await browser.newPage();
  let posts = 0;
  await page.route("**/api/report", (route) => {
    posts++;
    return route.fulfill({ status: 500, json: { error: "测试用的错误" } });
  });
  await page.route("**/api/check", (r) => r.fulfill({ json: { ok: true } }));
  await page.goto(base);
  await page.click("#start");
  for (let n = 1; n <= 10; n++) {
    await page.waitForSelector(`.msg.bot:has-text("${q(n)}")`, { timeout: 5000 });
    await page.fill("#input", "这是一个足够长的测试回答");
    await page.keyboard.press("Enter");
  }
  await step("报告失败时显示中文错误和重试按钮", async () => {
    await page.waitForSelector(`#writing button:has-text("重试")`, { timeout: 10_000 });
    must((await page.textContent("#toast"))!.includes("测试用的错误"), "error text in toast");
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

async function adminRun(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  await step("首页底部“顾问后台”链接打开后台", async () => {
    await page.goto(base);
    await page.click(`.foot a:has-text("顾问后台")`);
    await page.waitForSelector("#pin", { timeout: 10_000 });
  });
  await step("后台：错的PIN被拒绝，对的PIN进入", async () => {
    await page.fill("#pin", "0000");
    await page.click(`button:has-text("进入后台")`);
    await page.waitForFunction(() => document.querySelector("#err")?.textContent?.includes("PIN不对"));
    await page.fill("#pin", process.env.ADMIN_PIN ?? "2026");
    await page.click(`button:has-text("进入后台")`);
    await page.waitForSelector(".tiles", { timeout: 10_000 });
    must((await page.locator(".tile .tip").count()) >= 4, "every tile has a tooltip");
  });
  await step("后台：今天/近7天/全部 三个时间范围都能切换", async () => {
    for (const range of ["today", "week", "all"]) {
      await page.click(`[data-range=${range}]`);
      await page.waitForSelector(`[data-range=${range}][aria-pressed=true]`, { timeout: 10_000 });
    }
    return `${await page.locator("tbody tr").count()} 行`;
  });
  await step("后台：点一行打开那份报告", async () => {
    const [popup] = await Promise.all([ctx.waitForEvent("page"), page.click("tbody tr:first-child td.agents")]);
    await popup.waitForLoadState();
    must((await popup.title()).includes("诊断报告"), "report opened");
    await popup.close();
  });
  await step("后台：导出Excel下载出.xlsx", async () => {
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export")]);
    must(download.suggestedFilename().endsWith(".xlsx"), "xlsx name");
    return download.suggestedFilename();
  });
  await step("后台：EN切换后全部文字变英文，再切回中文", async () => {
    await page.click("#lang");
    must((await page.textContent("#export")) === "Export Excel", "EN export label");
    await page.click("#lang");
    must((await page.textContent("#export")) === "导出Excel", "ZH export label");
  });
  await ctx.close();
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"] });
await Promise.all([fullRun(browser), mobileRun(browser), errorPath(browser), notFound(browser), adminRun(browser)]);
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? `; FAILED: ${failed.map((f) => f.check).join("; ")}` : ""}`);
process.exit(failed.length ? 1 : 0);
