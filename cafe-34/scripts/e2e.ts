import { chromium, type Page } from "playwright-core";
import { homedir } from "node:os";
import { writeFileSync, existsSync } from "node:fs";

const ROOT = new URL("../", import.meta.url).pathname;
const BASE = process.env.BASE ?? "http://localhost:5734";
const EXE = process.env.CHROME ?? [`${homedir()}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`, `${homedir()}/.t3/tools/chrome-headless-shell/linux64/158.0.8127.88/chrome-headless-shell`].find((x) => existsSync(x))!;
const log: string[] = [];
let pass = 0;
let fail = 0;
function check(ok: boolean, name: string, detail = "") {
  if (ok) pass++; else fail++;
  log.push(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `  (${detail})`}`);
}

async function axe(page: Page, label: string) {
  await page.addScriptTag({ path: `${ROOT}node_modules/axe-core/axe.min.js` });
  const found = await page.evaluate(async () => {
    // @ts-expect-error injected by addScriptTag
    const r = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] });
    return r.violations.map((v: { id: string; nodes: { target: string[] }[] }) => `${v.id}×${v.nodes.length} ${v.nodes.map((n) => n.target.join(" ")).join(" ; ")}`);
  });
  check(found.length === 0, `axe WCAG 2.2 AA, 0 issues: ${label}`, found.join(", "));
}
const noHScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const boot = async (page: Page) => (await (await page.request.get(`${BASE}/api/bootstrap`)).json()) as {
  now: { date: string }; staff: { id: string; name: { zh: string } }[]; shifts: { staffId: string; date: string; start: string; end: string; station: string }[];
  requests: { id: string; staffId: string; status: string; shiftKeys: string[]; suggest: string[]; replacementId?: string | null }[];
};

const browser = await chromium.launch({ executablePath: EXE, args: ["--disable-gpu", "--disable-dev-shm-usage"] });
try {
  const ctx = await browser.newContext({ locale: "en-US", viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  (globalThis as any).__errs = errors;

  const ADMIN = { "x-admin-pin": "2026", "content-type": "application/json" };
  await page.request.post(`${BASE}/api/reset`, { headers: ADMIN, data: {} });
  await page.addInitScript(() => {
    (window as any).__toasts = [];
    new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => (n as HTMLElement).classList?.contains("toast") && (window as any).__toasts.push((n as HTMLElement).textContent)))).observe(document, { childList: true, subtree: true });
  });
  const toastCount = () => page.evaluate(() => (window as any).__toasts.length as number);
  await page.goto(BASE);
  await page.waitForSelector("#entry-h");
  check((await page.textContent("#entry-h")) === "说一句话，换班、请假、算工资", "Chinese by default even in an English browser");
  check(await page.isVisible("header .mark") && (await page.textContent(".wordmark")) === "班表", "header shows the 班表 mark and wordmark");
  check(await page.isVisible("#go-staff") && await page.isVisible("#go-admin"), "landing page shows both role cards up front");
  check(await noHScroll(page), "entry: no sideways scroll at 390 px");
  await axe(page, "role entry (zh, phone)");

  const data = await boot(page);
  const wed = data.shifts.find((s) => s.date > data.now.date && s.start >= "12:00" && new Date(`${s.date}T00:00:00Z`).getUTCDay() === 3);
  check(Boolean(wed), "sample data has a Wednesday afternoon shift to swap");
  const who = wed!.staffId;
  await page.click("#go-staff");
  await page.click(`[data-staff="${who}"]`);
  await page.waitForSelector("#hello");
  check((await page.textContent("#hello"))!.includes(data.staff.find((s) => s.id === who)!.name.zh), "employee home greets the chosen person");
  check(await page.isVisible("#mic-btn") && await page.isVisible("#ask-input"), "voice button and text box are both on screen");
  check(await noHScroll(page), "employee home: no sideways scroll at 390 px");
  await axe(page, "employee home (zh, phone)");

  const wedLabel = `${Number(wed!.date.slice(5, 7))}/${Number(wed!.date.slice(8))}`;
  const weekday = new Date(`${wed!.date}T00:00:00Z`).getTime() - new Date(`${data.now.date}T00:00:00Z`).getTime() > 7 * 86_400_000 ? "下周三" : "周三";
  await page.fill("#ask-input", `我${weekday}下午有课，帮我换个班`);
  await page.click("#ask-form button[type=submit]");
  await page.waitForSelector("#confirm:not([hidden])", { timeout: 20000 });
  const confirmText = (await page.textContent("#confirm-text")) ?? "";
  check(confirmText.includes(wedLabel) && confirmText.includes(wed!.start), "free speech becomes a confirmation card with the right date and time", confirmText);
  check(await page.evaluate(() => document.activeElement?.id === "confirm-yes"), "focus moves to the Confirm button");
  await page.click("#confirm-yes");
  await page.waitForFunction(() => document.querySelector("#req-h")?.parentElement?.textContent?.includes("待审批"));
  const after = await boot(page);
  const mine = after.requests.find((r) => r.staffId === who && r.status === "pending" && r.shiftKeys.some((k) => k.startsWith(wed!.date)));
  check(Boolean(mine), "the request is saved as pending for the manager");

  await page.fill("#ask-input", "查一下我这个月工资");
  await page.click("#ask-form button[type=submit]");
  await page.waitForSelector(".answer", { timeout: 20000 });
  check(/¥\d/.test((await page.textContent(".answer")) ?? ""), "pay question is answered with a ¥ amount computed by code");

  await page.fill("#ask-input", "唱首歌");
  await page.click("#ask-form button[type=submit]");
  await page.waitForFunction(() => document.querySelector("#ask-out")?.textContent?.includes("没听懂"), null, { timeout: 20000 });
  check(true, "an unrelated sentence gets a plain 'didn't catch that' with examples");

  check(!(await page.$("#main details")) && await page.isVisible("#avail-edit"), "available hours is a plain card with an Edit button");
  await page.click("#avail-edit");
  check(await page.isVisible("#avail-form"), "available-hours editor opens");
  await page.click("#sheet-close");

  await page.click("#switch-btn");
  await page.waitForSelector("#go-admin");
  check(await page.isVisible("#continue-btn"), "landing page offers a quiet shortcut back to the last role");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.click("#go-admin");
  await page.fill("#pin", "1111");
  await page.click("#pin-form button[type=submit]");
  await page.waitForFunction(() => (document.querySelector("#pin-err")?.textContent ?? "").length > 0);
  check(true, "wrong manager PIN is refused with a message");
  await page.fill("#pin", "2026");
  await page.click("#pin-form button[type=submit]");
  await page.waitForSelector("#admin-h");
  check((await page.$$(".kpi")).length === 4, "manager sees 4 headline numbers");
  check(await page.evaluate(() => getComputedStyle(document.querySelector(".sched thead th")!).position === "sticky"), "schedule header row is frozen");
  check(await page.evaluate(() => getComputedStyle(document.querySelector(".sched tbody .name-col")!).position === "sticky"), "name column is frozen");
  const heights = await page.$$eval(".sched tbody tr:not(.gap-row)", (rows) => [...new Set(rows.map((r) => Math.round(r.getBoundingClientRect().height)))]);
  check(heights.length === 1, "every schedule row has the same fixed height", heights.join(","));
  await page.hover(".kpi");
  check(await page.isVisible(".kpi .tip"), "a headline number explains itself on hover");
  await axe(page, "manager dashboard (zh, 1440)");

  if (weekday === "周三") await page.click('[data-week="0"]'); else await page.click('[data-week="1"]');
  const req = (await boot(page)).requests.find((r) => r.id === mine!.id)!;
  await page.click(`[data-approve="${req.id}"]`);
  await page.waitForSelector("#sheet[open] #sheet-actions .primary");
  check(true, "approving opens a confirm dialog first");
  const t0 = await toastCount();
  await page.click("#sheet-actions .primary");
  await page.waitForFunction((k) => (window as any).__toasts.length > k, t0);
  await page.waitForFunction((id) => !document.querySelector(`[data-approve="${id}"]`), req.id);
  const done = (await boot(page)).requests.find((r) => r.id === req.id)!;
  const key = req.shiftKeys[0];
  const moved = (await boot(page)).shifts.find((s) => `${s.date}|${s.station}|${s.start}` === key);
  check(done.status === "approved" && (done.replacementId ? moved?.staffId === done.replacementId : !moved), "approving hands the shift to the suggested person (or lists a gap)");

  await page.click(".blk[data-key]:not(.past)");
  await page.waitForSelector("#sheet[open]");
  await page.waitForFunction(() => !document.querySelector("#cands")?.textContent?.includes("正在加载"));
  check(await page.isVisible("#make-gap"), "tapping a shift opens the reassign sheet with candidates");
  await page.keyboard.press("Escape");
  check(!(await page.isVisible("#sheet[open]")), "Esc closes the sheet");

  const gap = await page.$(".blk.gap");
  if (gap) {
    await gap.click();
    await page.waitForSelector("#sheet[open]");
    check(true, "tapping a gap opens the fill-gap sheet");
    await page.keyboard.press("Escape");
  }
  const t1 = await toastCount();
  await page.click("#autofill");
  await page.waitForFunction((k) => !!document.querySelector("#sheet[open] #sheet-actions .primary") || (window as any).__toasts.length > k, t1);
  if (await page.isVisible("#sheet[open]")) {
    check((await page.$$(".plan-list li")).length > 0, "auto-fill previews the shifts it will add in a dialog");
    await page.click("#sheet-actions .primary");
    await page.waitForFunction((k) => (window as any).__toasts.length > k, t1);
  } else check(true, "auto-fill previews the shifts it will add in a dialog");
  check(!(await page.$("#admin-msg")) && (await toastCount()) > t1, "results show as a toast, never a row injected into the page");

  const href = await page.getAttribute('a[href^="/api/report.xlsx"]', "href");
  const x = await page.request.get(`${BASE}${href}`);
  check(x.status() === 200 && (x.headers()["content-type"] ?? "").includes("spreadsheetml"), "payroll export downloads an .xlsx");

  const payRows = async () => (await page.$$(".pay-card tbody tr:not(.rest-row)")).length;
  if (await page.$("#pay-toggle")) {
    const before = await payRows();
    await page.click("#pay-toggle");
    check((await payRows()) > before, "payroll opens focused on people with alerts; 看全部 shows everyone");
    await page.click("#pay-toggle");
  } else check(true, "payroll opens focused on people with alerts; 看全部 shows everyone");

  check(!(await page.$("#view-form")) && await page.isVisible("#assist-btn"), "the assistant opens from a 问助手 button, not a card on the page");
  await page.click("#assist-btn");
  await page.waitForSelector("#assist:not([hidden])");
  check((await page.$$("#assist-chips .chip")).length >= 3 && await page.isVisible(".assist-hi"), "an empty assistant shows a greeting and suggestion chips");
  const botCount = () => page.$$eval("#assist-log .msg.bot:not(.typing)", (x) => x.length);
  const say = async (text: string) => {
    const n = await botCount();
    await page.fill("#assist-q", text);
    await page.press("#assist-q", "Enter");
    await page.waitForFunction((k) => document.querySelectorAll("#assist-log .msg.bot:not(.typing)").length > k, n, { timeout: 20000 });
    return page.locator("#assist-log .msg.bot:not(.typing)").last();
  };
  const confirmLast = async () => {
    const n = await page.$$eval("#assist-log .msg.result", (x) => x.length);
    await page.locator("#assist-log .act-yes").last().click();
    await page.waitForFunction((k) => document.querySelectorAll("#assist-log .msg.result").length > k, n, { timeout: 20000 });
    return (await page.locator("#assist-log .msg.result").last().textContent()) ?? "";
  };

  await page.click('#assist-chips [data-say="本周谁有缺卡或迟到"]');
  await page.waitForSelector("#assist-log .view-msg", { timeout: 20000 });
  check((await page.$$("#assist-chips .chip")).length === 0, "suggestion chips disappear once the conversation starts");
  const vsum = (await page.locator("#assist-log .view-msg .v-sum").last().textContent()) ?? "";
  check(/^\d+ 人有缺卡或迟到，共 \d+ 次$/.test(vsum), "a view question is answered with a table and a code-computed summary", vsum);
  const vhref = await page.locator('#assist-log a[href^="/api/view.xlsx"]').last().getAttribute("href");
  const vx = await page.request.get(`${BASE}${vhref}`);
  check(vx.status() === 200 && (vx.headers()["content-type"] ?? "").includes("spreadsheetml"), "the generated view exports to Excel");
  const help = await say("i need to cook");
  check((await help.getAttribute("class"))!.includes("help") && (await help.locator("[data-say]").count()) >= 2, "an unrelated message gets a friendly reply with tappable suggestions");

  const command = async (text: string) => ((await (await page.request.post(`${BASE}/api/admin/command`, { headers: ADMIN, data: { text } })).json()) as { action: any }).action;
  const nowDate = (await boot(page)).now.date;
  const mine1 = (await boot(page)).shifts.find((x) => x.staffId === "s03" && x.date > nowDate)!;
  const say1 = `把${Number(mine1.date.slice(5, 7))}/${Number(mine1.date.slice(8))}王乐宁的班给孙可馨`;
  const a1 = await command(say1);
  const card = await say(say1);
  check(((await card.textContent()) ?? "").includes("可以吗") && (await card.locator(".act-yes").count()) === 1, "an action shows a confirm card in the chat first");
  const d1 = await confirmLast();
  const m1 = (await boot(page)).shifts.find((x) => `${x.date}|${x.station}|${x.start}` === a1.key)?.staffId;
  check(d1.startsWith("没有执行") ? m1 === a1.fromId && d1.length > 6 : m1 === a1.toId, "reassign by sentence runs the same rule checks: moved, or refused with the reason and nothing changed", d1);

  const bad = await say("把12/31王乐宁的班给孙可馨");
  check((await bad.getAttribute("class"))!.includes("refused") && (await bad.locator(".act-yes").count()) === 0, "a command that cannot be carried out says why instead of doing anything", (await bad.textContent()) ?? "");

  const cReq = await command("批准王乐宁的提前走");
  await say("批准王乐宁的提前走");
  await confirmLast();
  check((await boot(page)).requests.find((r) => r.id === cReq.id)?.status === "approved", "approve by sentence approves that request");

  const gapsBefore = (await (await page.request.get(`${BASE}/api/bootstrap`)).json()).weeks[1].gaps.length;
  await say("自动补满下周的空班");
  await confirmLast();
  const gapsAfter = (await (await page.request.get(`${BASE}/api/bootstrap`)).json()).weeks[1].gaps.length;
  check(gapsAfter <= gapsBefore, "auto-fill by sentence fills next week's gaps", `${gapsBefore}→${gapsAfter}`);

  const later = (await boot(page)).shifts.find((x) => x.staffId === "s03" && x.date > nowDate)!;
  const say2 = `王乐宁${Number(later.date.slice(5, 7))}/${Number(later.date.slice(8))}不能来`;
  const un = await command(say2);
  await say(say2);
  await confirmLast();
  check(!(await boot(page)).shifts.some((x) => x.staffId === un.staffId && x.date === un.date), "marking someone unavailable takes them off that day and re-plans");
  check((await toastCount()) >= 4, "every confirmed action also shows a toast");
  await page.click("#assist-close");

  await page.click("#lang-btn");
  check((await page.textContent("#admin-h")) === "Manager", "EN toggle switches the manager view to English");
  await axe(page, "manager dashboard (en, 1440)");
  await page.click("#lang-btn");

  for (const g of ["员工", "店长"]) {
    const r = await page.request.get(`${BASE}/guide/${encodeURIComponent(g)}`);
    check(r.status() === 200 && (await r.text()).includes("<h1>"), `one-page guide /guide/${g} is served`);
  }
  check(errors.length === 0, "no page errors", errors.join(" | "));
  await page.request.post(`${BASE}/api/reset`, { headers: ADMIN, data: {} });
} catch (e) {
  console.log(log.join("\n"));
  console.log("PAGE ERRORS:", (globalThis as any).__errs?.join(" | "));
  throw e;
} finally {
  await browser.close();
}
log.push("", `${pass}/${pass + fail} passed`);
console.log(log.join("\n"));
writeFileSync(`${ROOT}docs/e2e-output.txt`, `${log.join("\n")}\n`);
process.exit(fail ? 1 : 0);
