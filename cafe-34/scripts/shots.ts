import { chromium, type Page } from "playwright-core";
import { homedir } from "node:os";
import { mkdirSync, copyFileSync, existsSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:5734";
const OUT = new URL("../screenshots/", import.meta.url).pathname;
const COPY_TO = process.argv[2];
const EXE = process.env.CHROME ?? [`${homedir()}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`, `${homedir()}/.t3/tools/chrome-headless-shell/linux64/158.0.8127.88/chrome-headless-shell`].find((x) => existsSync(x))!;
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: EXE, args: ["--disable-gpu", "--disable-dev-shm-usage"] });
const saved: string[] = [];
async function shot(page: Page, name: string, fullPage = false) {
  await page.mouse.move(1, 1);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.screenshot({ path: `${OUT}${name}`, fullPage });
  saved.push(name);
}
try {
  const data = await (await fetch(`${BASE}/api/bootstrap`)).json();
  const wed = data.shifts.find((s: { date: string; start: string }) => s.date > data.now.date && s.start >= "12:00" && new Date(`${s.date}T00:00:00Z`).getUTCDay() === 3);
  const asker = data.requests.find((r: { status: string; kind: string }) => r.status === "pending" && r.kind === "early")?.staffId ?? wed.staffId;

  const desk = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "zh-CN", timezoneId: "Asia/Shanghai" })).newPage();
  await desk.goto(`${BASE}/?lang=zh`);
  await desk.evaluate(() => localStorage.clear());
  await desk.goto(`${BASE}/?lang=zh`);
  await desk.waitForSelector("#entry-h");
  await desk.waitForTimeout(2500);
  await shot(desk, "1-entry-zh.png", true);
  await desk.click("#go-admin");
  await desk.fill("#pin", "2026");
  await desk.click("#pin-form button[type=submit]");
  await desk.waitForSelector("#admin-h");
  await shot(desk, "2-admin-dashboard-zh.png");
  const keys = await desk.$$eval(".blk[data-key]:not(.past)", (els) => els.map((e) => (e as HTMLElement).dataset.key!));
  let pick = keys[0];
  for (const k of keys) {
    const c = await (await fetch(`${BASE}/api/candidates?key=${encodeURIComponent(k)}`)).json();
    if (c.staffIds.length >= 2) { pick = k; break; }
  }
  await desk.click(`.blk[data-key="${pick}"]`);
  await desk.waitForSelector("#sheet[open]");
  await desk.waitForFunction(() => !document.querySelector("#cands")?.textContent?.includes("正在加载"));
  await shot(desk, "3-admin-reassign-zh.png");
  await desk.keyboard.press("Escape");
  await desk.locator("#pay-h").scrollIntoViewIfNeeded();
  await desk.evaluate(() => window.scrollBy(0, -16));
  await shot(desk, "4-admin-payroll-zh.png");
  await desk.locator(".pay-card").screenshot({ path: `${OUT}9-admin-payroll-focused-zh.png` });
  saved.push("9-admin-payroll-focused-zh.png");
  await desk.evaluate(() => scrollTo(0, 0));
  await desk.click("#assist-btn");
  await desk.waitForSelector("#assist:not([hidden])");
  await shot(desk, "12-admin-assistant-empty-zh.png");
  await desk.click('#assist-chips [data-say="本周谁有缺卡或迟到"]');
  await desk.waitForSelector("#assist-log .view-msg");
  await shot(desk, "10-admin-generated-view-zh.png");
  await desk.fill("#assist-q", "批准王乐宁的提前走");
  await desk.press("#assist-q", "Enter");
  await desk.waitForSelector("#assist-log .action-msg .act-yes");
  await shot(desk, "11-admin-command-confirm-zh.png");
  await desk.click("#assist-close");
  await desk.goto(`${BASE}/guide/${encodeURIComponent("店长")}?lang=zh`);
  await desk.waitForSelector("h1");
  await shot(desk, "8-guide-admin-zh.png");

  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "zh-CN", timezoneId: "Asia/Shanghai" })).newPage();
  await phone.goto(`${BASE}/?lang=zh`);
  await phone.evaluate(() => localStorage.clear());
  await phone.goto(`${BASE}/?lang=zh`);
  await phone.waitForSelector("#go-staff");
  await phone.waitForTimeout(2500);
  await shot(phone, "1-entry-zh-390.png", true);
  await phone.click("#go-staff");
  await phone.click(`[data-staff="${wed.staffId}"]`);
  await phone.waitForSelector("#hello");
  await shot(phone, "5-staff-home-zh.png", true);
  const weekday = Date.parse(`${wed.date}T00:00:00Z`) - Date.parse(`${data.now.date}T00:00:00Z`) > 7 * 86_400_000 ? "下周三" : "周三";
  await phone.fill("#ask-input", `我${weekday}下午有课，帮我换个班`);
  await phone.click("#ask-form button[type=submit]");
  await phone.waitForSelector("#confirm:not([hidden])", { timeout: 20000 });
  await phone.locator(".ask").scrollIntoViewIfNeeded();
  await shot(phone, "6-staff-voice-confirm-zh.png");
  await phone.click("#confirm-no");
  await phone.click("#switch-btn");
  await phone.click("#go-staff");
  await phone.click(`[data-staff="${asker}"]`);
  await phone.waitForSelector("#req-h");
  await phone.locator("#req-h").scrollIntoViewIfNeeded();
  await phone.evaluate(() => window.scrollBy(0, -80));
  await shot(phone, "7-staff-requests-zh.png");
} finally {
  await browser.close();
}
if (COPY_TO) {
  mkdirSync(COPY_TO, { recursive: true });
  for (const f of saved) copyFileSync(`${OUT}${f}`, `${COPY_TO}/${f}`);
}
console.log(saved.join("\n"));
