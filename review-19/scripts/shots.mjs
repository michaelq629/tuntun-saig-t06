import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
const base = process.argv[2] ?? "http://localhost:5775";
const out = process.argv[3] ?? new URL("../shots/raw/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--disable-dev-shm-usage"] });
try {
  for (const [dev, vp] of [["desk", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
    for (const lang of ["zh", "en"]) {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
      await ctx.addInitScript((l) => { localStorage.setItem("r19-lang", l); localStorage.setItem("r19-tour-done", "1"); }, lang);
      const page = await ctx.newPage();
      const errs = [];
      page.on("pageerror", (e) => errs.push(String(e)));
      for (const v of ["inbox", "sent", "dash", "judge", "guide"]) {
        await page.goto(`${base}/#${v}`);
        await page.waitForTimeout(700);
        if (v === "inbox" && dev === "desk") { await page.click("#list .item.isbad"); await page.waitForTimeout(300); }
        await page.screenshot({ path: `${out}/${dev}-${lang}-${v}.png`, fullPage: false });
        const m = await page.evaluate(() => ({ hs: document.documentElement.scrollWidth > innerWidth, tiny: [...document.querySelectorAll("body *")].filter((e) => e.offsetParent && e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12).map((e) => e.className || e.tagName).slice(0, 5), small: [...document.querySelectorAll("button, a.btnlike, .tabs a")].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44 && e.getBoundingClientRect().height > 0).map((e) => (e.id || e.className) + ":" + Math.round(e.getBoundingClientRect().height)).slice(0, 6) }));
        if (m.hs || m.tiny.length || m.small.length) console.log(dev, lang, v, JSON.stringify(m));
      }
      if (errs.length) console.log(dev, lang, "ERR", errs);
      await ctx.close();
    }
  }
} finally { await browser.close(); }
console.log("ok", out);
