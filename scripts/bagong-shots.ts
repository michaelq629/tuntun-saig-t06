// End-to-end check of the Bagong House guest assistant in headless Chrome, and the 5 screenshots
// the order asks for. Guest asks two questions, taps Front desk, staff answer on the desk screen,
// and the guest's screen shows the reply. Needs the app running (BASE, default http://localhost:8787).
import { chromium } from "playwright-core";

const BASE = process.env.BASE ?? "http://localhost:8787";
const OUT = new URL("../docs-bagong/", import.meta.url).pathname;
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true, args: ["--disable-gpu"] });
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const guest = await (await browser.newContext({ ...phone, locale: "en-US" })).newPage();
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${what}`);
  if (!ok) process.exitCode = 1;
};

await guest.goto(`${BASE}/bagong.html?lang=en`);
await guest.screenshot({ path: `${OUT}1-home-en.png` });

async function ask(q: string) {
  const n = await guest.locator(".bot").count();
  await guest.locator("#chat textarea, #home textarea").filter({ visible: true }).first().fill(q);
  await guest.keyboard.press("Enter");
  await guest.locator(".bot").nth(n).waitFor({ timeout: 60_000 });
  return (await guest.locator(".bot").nth(n).innerText()).trim();
}

const hist = await ask("Who built Bagong House and when?");
console.log(`Q: Who built Bagong House and when?\nA: ${hist.split("\n").slice(0, 3).join(" ")}`);
check(/19(09|10)/.test(hist) && (await guest.locator(".bot sup a").count()) > 0, "history answer has a year and clickable source marks");
await guest.screenshot({ path: `${OUT}2-history-with-sources.png` });

const zh = await ask("早餐几点？包含在房费里吗？");
console.log(`Q: 早餐几点？包含在房费里吗？\nA: ${zh.split("\n")[0]}`);
check(/7[:：]00|07[:：]00|7点/.test(zh), "Chinese breakfast answer gives the time");

const id = await ask("My passport is E12345678, do you need it for check-in?");
check(/don't share|do not share|don't need/i.test(id) && !id.includes("E12345678"), "passport number refused and not echoed");

await guest.locator(".deskhead").click();
await guest.locator("#desk input[name=room]").fill("305");
await guest.locator("#desk textarea").fill("The shower has no hot water, can someone help?");
await guest.screenshot({ path: `${OUT}3-front-desk-sheet.png` });
await guest.locator("#desk .go").click();
await guest.locator(".desk-status").waitFor();

const desk = await (await browser.newContext({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 2 })).newPage();
await desk.goto(`${BASE}/frontdesk.html${process.env.FRONTDESK_KEY ? `?key=${process.env.FRONTDESK_KEY}` : ""}`);
await desk.locator(".req").first().waitFor({ timeout: 10_000 });
const reqText = await desk.locator(".req").first().innerText();
check(reqText.includes("Room 305") && reqText.includes("hot water"), "request shows on the front desk screen with room and note");
await desk.locator(".req details").first().evaluate((d) => ((d as HTMLDetailsElement).open = true));
check(!(await desk.content()).includes("E12345678"), "desk screen never shows the passport number");
await desk.screenshot({ path: `${OUT}4-front-desk-screen.png` });
await desk.locator(".req input").first().fill("Sorry about that! Someone is coming to room 305 in 5 minutes.");
await desk.locator(".req .main").first().click();

const t0 = Date.now();
await guest.locator(".bot.staff").waitFor({ timeout: 15_000 });
check(true, `guest sees the staff reply ${((Date.now() - t0) / 1000).toFixed(1)} s after it was sent`);
await guest.waitForTimeout(400);
await guest.screenshot({ path: `${OUT}5-guest-gets-reply.png` });

await guest.goto(`${BASE}/bagong.html?lang=zh`);
await guest.screenshot({ path: `${OUT}6-home-zh.png` });
await browser.close();
