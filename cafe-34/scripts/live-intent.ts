// One real check on the live site: a natural Chinese sentence, read by the language model, opens Hours and pay.
//   node --import tsx cafe-34/scripts/live-intent.ts
import { chromium } from "playwright-core";
import { readdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";
const BASE = process.env.BASE ?? "https://cafe-t06.besafr.app";
const cache = `${homedir()}/.cache/ms-playwright`;
const shell = existsSync(cache) ? readdirSync(cache).filter((d) => d.startsWith("chromium_headless_shell-")).sort().reverse().map((d) => `${cache}/${d}/chrome-headless-shell-linux64/chrome-headless-shell`).find(existsSync) : undefined;
const browser = await chromium.launch({ ...(shell ? { executablePath: shell } : {}), headless: true });
const p = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "zh-CN", timezoneId: "Asia/Shanghai" })).newPage();
await p.goto(`${BASE}/?lang=zh&me=s01&tab=shifts`);
await p.locator("#h-shifts").waitFor();
const said = "我想看看这周工资多少";
const t0 = Date.now();
const [resp] = await Promise.all([p.waitForResponse("**/api/intent"), p.locator("#cmd").fill(said).then(() => p.locator("#cmd").press("Enter"))]);
const intent = await resp.json();
await p.waitForFunction(() => document.getElementById("tab-pay")?.getAttribute("aria-selected") === "true", null, { timeout: 8000 });
const status = await p.locator("#status").innerText();
const ok = intent.ok === true && intent.action === "pay" && !/grok|model/i.test(status);
console.log(`${ok ? "PASS" : "FAIL"} live: "${said}" -> action ${intent.action} (read by the model: ${intent.ok}), Hours and pay opened in ${Date.now() - t0} ms\n  screen: ${status}`);
await browser.close();
process.exitCode = ok ? 0 : 1;
