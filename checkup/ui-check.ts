// Browser check of the interview flow with the report call stubbed: nudges, skips and what the page posts.
// Usage: node --import tsx checkup/ui-check.ts   (server must be running)
import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 420, height: 860 }, locale: "zh-CN" });
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
let posted: any = null;
await page.route("**/api/report", async (route) => { posted = JSON.parse(route.request().postData()!); await route.fulfill({ status: 500, json: { error: "stubbed" } }); });
await page.goto("http://localhost:8731");
await page.click('#lang button[data-l="zh"]');
await page.click("#start");
const say = async (text: string | null) => { if (text === null) await page.click("#skip"); else { await page.fill("#input", text); await page.keyboard.press("Enter"); } await page.waitForTimeout(400); };
await say("做贸易的。");          // thin → nudge
await say("主要做五金工具出口，客户在东南亚");  // nudge answer
await say("二三十人吧");          // team: no nudge defined
await say("各种客户都有");
await say("不知道");              // timesink thin → nudge
await say(null);                  // skip the nudge
await say(null);                  // volume skipped
await say("Excel，微信。");       // tools thin → nudge
await say("订单在Excel里，客户都在老板微信上");
for (let k = 0; k < 4; k++) await say("还没有");
await page.waitForTimeout(800);
const bots = await page.$$eval(".msg.bot", (els) => els.map((e) => e.textContent));
console.log("question bubbles:", bots.filter((b) => b!.startsWith("问题")).length, "| nudges:", bots.filter((b) => /具体|估个数|哪怕/.test(b!)).length);
console.log("posted answers:", JSON.stringify(posted?.answers, null, 0));
console.log("error shown:", await page.textContent("#writing"));
await page.screenshot({ path: "/home/michael/tuntun-public/checkup-31/checkup/shots/mobile-nudge.png" });
await browser.close();
