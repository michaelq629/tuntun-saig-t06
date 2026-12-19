// Monkey test: 300 random taps per language on visible, enabled controls of the LIVE site (real models), phone viewport.
// Fails on any console error (other than the browser's log of a 4xx we send on purpose), uncaught page error,
// HTTP 5xx, a spinner stuck past the 100 s tunnel limit, or a page with no visible way forward.
// Usage: BASE=https://capsule-t06.besafr.app node capsule-33/monkey.ts [zh|en] [actions]
import { chromium, type Page } from "playwright-core";

type L = "zh" | "en";
const BASE = process.env.BASE ?? "https://capsule-t06.besafr.app";
const langs = (process.argv[2] ? [process.argv[2]] : ["zh", "en"]) as L[];
const N = Number(process.argv[3] ?? 300);
const CHROME = process.env.CHROME ?? `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`;
let seed = Number(process.env.SEED ?? 33);
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
const TEXT = {
  zh: ["还好", "不知道", "今天在武汉光谷的黑客松现场，楼下的热干面已经凉了。", "最放不下的是我妈，她一直说想去新疆看雪。", "😀🎉✨", "别再说等忙完这阵了。", "长".repeat(1200), "<script>alert(1)</script>", "   "],
  en: ["fine", "idk", "I'm in a co-working space in Wuhan, my coffee is cold.", "My sister Lily starts university next year.", "😀🎉✨", "Stop waiting for the perfect time.", "long ".repeat(400), "<img src=x onerror=alert(1)>", "   "],
};
const CONTROLS = "button:visible:enabled, a[href]:visible, summary:visible, input[type=checkbox]:visible:enabled, textarea:visible, input.field:visible";

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--disable-gpu"] });
const problems: string[] = [];
let total = 0;
for (const lang of langs) {
  const mac = process.env.MAC === "1";
  const ctx = await browser.newContext(mac ? { viewport: { width: 1440, height: 900 }, locale: lang === "zh" ? "zh-CN" : "en-US" } : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: lang === "zh" ? "zh-CN" : "en-US" });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  const p: Page = await ctx.newPage();
  const where = () => p.url().replace(BASE, "").replace(/\/c\/[^/?]+/, "/c/<card>");
  p.on("console", (m) => {
    if (m.type() === "error" && !/status of 4\d\d/.test(m.text())) problems.push(`[${lang}] console @${where()}: ${m.text().slice(0, 150)}`);
  });
  p.on("pageerror", (e) => problems.push(`[${lang}] pageerror @${where()}: ${e.message.slice(0, 150)}`));
  p.on("response", (r) => r.status() >= 500 && problems.push(`[${lang}] HTTP ${r.status()} ${r.url().replace(BASE, "").split("?")[0]}`));
  p.on("dialog", (d) => (rnd() < 0.5 ? d.accept() : d.dismiss()).catch(() => undefined));
  await p.goto(`${BASE}/?lang=${lang}`);
  let draftingSince = 0;
  const log: string[] = [];
  for (let i = 0; i < N; i++) {
    total++;
    if (!p.url().startsWith(BASE)) await p.goto(`${BASE}/?lang=${lang}`); // left the site (e.g. history ran out)
    const all = p.locator(CONTROLS);
    let n = await all.count().catch(() => 0);
    if (!n) {
      await p.waitForTimeout(3000);
      n = await all.count().catch(() => 0);
      if (!n) problems.push(`[${lang}] dead end @${where()}: no visible control after 3 s`);
      if (!n) await p.goto(`${BASE}/?lang=${lang}`);
      continue;
    }
    const el = all.nth(Math.floor(rnd() * n));
    const tag = await el.evaluate((e) => `${e.tagName.toLowerCase()}#${e.id || (e as HTMLElement).className || (e as HTMLElement).innerText.slice(0, 12)}`).catch(() => "?");
    try {
      if (tag.startsWith("textarea") || tag.startsWith("input#name") || tag.startsWith("input#eTitle")) {
        await el.fill(pick(TEXT[lang]).slice(0, 1000), { timeout: 2000 });
        if (tag === "textarea#input" && rnd() < 0.7) await el.press("Enter", { timeout: 2000 });
      } else if (tag.startsWith("input#pin")) {
        await el.fill(pick(["", "1", "123", "2580", "123456789", "abcd"]), { timeout: 2000 });
      } else {
        await el.click({ timeout: 2000, clickCount: rnd() < 0.15 ? 2 : 1 });
      }
      log.push(tag);
    } catch {
      // element moved or went away between count and click: not an app error
    }
    if (rnd() < 0.04) await p.goBack().catch(() => undefined);
    if (rnd() < 0.03) await p.reload().catch(() => undefined);
    await p.waitForTimeout(250 + rnd() * 250);
    const drafting = await p.locator("#drafting:visible").count().catch(() => 0);
    if (drafting) {
      draftingSince ||= Date.now();
      if (Date.now() - draftingSince > 100_000) {
        problems.push(`[${lang}] spinner stuck > 100 s`);
        draftingSince = 0;
        await p.goto(`${BASE}/?lang=${lang}`);
      }
    } else draftingSince = 0;
  }
  const kinds = [...new Set(log.map((t) => t.split("#")[0]))];
  console.log(`[${lang}] ${N} random actions done (${log.length} landed; element kinds: ${kinds.join(", ")}); ended @${where()}`);
  await ctx.close();
}
await browser.close();
console.log(`\nmonkey: ${total} actions in ${langs.join(" + ")}, problems: ${problems.length}`);
for (const x of [...new Set(problems)]) console.log("  PROBLEM " + x);
process.exit(problems.length ? 1 : 0);
