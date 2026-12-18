// Booking request and voice-call buttons, end to end in headless Chrome.
import { chromium } from "playwright-core";
const BASE = process.env.BASE ?? "http://localhost:8787";
const KEY = process.env.FRONTDESK_KEY ?? "";
const OUT = new URL("../docs-bagong/", import.meta.url).pathname;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${what}`);
  if (!ok) process.exitCode = 1;
};
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true, args: ["--disable-gpu", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ["microphone"] })).newPage();
await guest.goto(`${BASE}/bagong.html?lang=en`);

// 1. Asking to book gets the Book a room button, at zero model cost.
await guest.locator("#home textarea").fill("Can I book a room for this Saturday?");
await guest.keyboard.press("Enter");
await guest.locator(".bot").nth(1).waitFor({ timeout: 60_000 });
const ans = await guest.locator(".bot").nth(1).innerText();
console.log(`A: ${ans.split("\n")[0]}`);
check(/Book a room/.test(ans) && (await guest.locator(".bot").nth(1).locator(".deskbtn", { hasText: "Book a room" }).count()) === 1, "booking question shows a Book a room button under the answer");
check(!/[—–]/.test(ans), "no em or en dash in the answer");

// 2. The booking sheet: dates, nights, guests, room type; no name/ID/card field.
await guest.locator(".bot").nth(1).locator(".deskbtn", { hasText: "Book a room" }).click();
const fields = await guest.locator("#book input, #book select, #book textarea").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).name));
check(JSON.stringify(fields) === JSON.stringify(["date", "nights", "guests", "roomType", "room", "note"]), `booking form fields: ${fields.join(", ")} (no name, ID, phone or card)`);
await guest.locator("#book input[name=nights]").fill("2");
await guest.locator("#book input[name=guests]").fill("2");
await guest.locator("#book select").selectOption("suite");
await guest.screenshot({ path: `${OUT}7-book-a-room.png` });
await guest.locator("#book .go").click();
await guest.locator(".desk-status").waitFor();

// 3. The desk sees a booking, replies, the guest sees it.
const desk = await (await browser.newContext({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 2 })).newPage();
await desk.goto(`${BASE}/frontdesk.html?key=${KEY}`);
await desk.locator(".req.booking").first().waitFor({ timeout: 10_000 });
const req = await desk.locator(".req.booking").first().innerText();
check(/Booking 订房/.test(req) && /2 nights, 2 guests, Bagong suite/.test(req), "desk screen shows the booking: 2 nights, 2 guests, Bagong suite");
await desk.locator(".req.booking input").first().fill("A Bagong suite is free for those dates. We'll hold it until 18:00; please confirm at the desk.");
await desk.locator(".req.booking .main").first().click();
await guest.locator(".bot.staff").waitFor({ timeout: 15_000 });
check(true, "guest sees the desk's booking reply");
await guest.screenshot({ path: `${OUT}8-booking-reply.png` });

// 4. Voice call screen: both buttons exist; tapping one ends the call and opens its form.
await guest.goto(`${BASE}/bagong.html?lang=en#call`);
await guest.waitForTimeout(1500);
check((await guest.locator("[data-call-desk]").isVisible()) && (await guest.locator("[data-call-book]").isVisible()), "call screen shows Front desk and Book a room buttons");
await guest.screenshot({ path: `${OUT}9-call-buttons.png` });
await guest.locator("[data-call-desk]").click();
await guest.waitForTimeout(500);
check((await guest.locator("#desk").evaluate((d) => (d as HTMLDialogElement).open)) && (await guest.evaluate(() => location.hash)) === "#chat", "tapping Front desk on the call ends the call and opens the front desk form");
await browser.close();
