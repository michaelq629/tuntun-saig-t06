// Rule 16: every screen at Mac laptop size (1440x900) and phone size (390x844), saved for a look.
//   node --import tsx cafe-34/scripts/shots.ts   (BASE defaults to http://localhost:5734)
import { chromium } from "playwright-core";
import { mkdirSync, readdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";
const BASE = process.env.BASE ?? "http://localhost:5734";
const OUT = new URL("../screenshots/", import.meta.url).pathname;
const cache = `${homedir()}/.cache/ms-playwright`;
const shell = existsSync(cache) ? readdirSync(cache).filter((d) => d.startsWith("chromium_headless_shell-")).sort().reverse().map((d) => `${cache}/${d}/chrome-headless-shell-linux64/chrome-headless-shell`).find(existsSync) : undefined;
const browser = await chromium.launch({ ...(shell ? { executablePath: shell } : {}), headless: true, args: ["--disable-gpu"] });
const TABS = (process.env.TABS ?? "shifts,clock,training,schedule,pay,dashboard,assumptions,sop").split(",");
const lang = process.env.LANG_UI ?? "zh";
for (const [size, vp] of [["mac", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
  mkdirSync(`${OUT}${size}`, { recursive: true });
  const p = await (await browser.newContext({ viewport: vp, deviceScaleFactor: size === "phone" ? 2 : 1, locale: lang === "zh" ? "zh-CN" : "en-US", timezoneId: "Asia/Shanghai" })).newPage();
  for (const tab of TABS) {
    await p.goto(`${BASE}/?lang=${lang}&me=s01&tab=${tab}`);
    await p.locator(`#h-${tab}`).waitFor();
    if (tab === "dashboard") await p.locator("#p-s10").click();
    await p.evaluate((t) => { (document.activeElement as HTMLElement)?.blur(); document.getElementById(`h-${t}`)!.scrollIntoView({ block: "start" }); window.scrollBy(0, -12); }, tab);
    await p.screenshot({ path: `${OUT}${size}/${tab}-${lang}.png`, fullPage: size === "mac" ? false : false });
  }
  // the tour, first step
  await p.goto(`${BASE}/?tour=1&lang=${lang}`);
  await p.locator("#tour:not([hidden])").waitFor();
  await p.screenshot({ path: `${OUT}${size}/tour-${lang}.png` });
}
await browser.close();
console.log("saved to", OUT);
