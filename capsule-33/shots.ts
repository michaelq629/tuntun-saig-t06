// End-to-end browser run on a phone viewport against the live server, with real model calls.
// A scripted person answers the 4 questions; we save the transcript, the letter, timings and screenshots.
// Usage: node capsule-33/shots.ts [zh|en]   (server must be running on BASE, default http://localhost:5733)
import { chromium, type Page } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.BASE ?? "http://localhost:5733";
const lang = (process.argv[2] ?? "zh") as "zh" | "en";
const OUT = join(here, "screenshots");
const SAMPLES = join(here, "samples");
mkdirSync(OUT, { recursive: true });
mkdirSync(SAMPLES, { recursive: true });

const PERSONA = {
  zh: {
    name: "小林",
    answers: [
      "今天在武汉光谷的黑客松现场，写了一晚上代码，楼下的热干面已经凉了。",
      "最放不下的是我妈，她今年刚退休，一直说想去新疆看雪，我老说等忙完这阵。",
      "想问十年后的我：你带她去新疆了吗？还有，你还会为了一个想法熬夜写代码吗？",
      "别再说等忙完这阵了。",
    ],
    pin: "2580",
  },
  en: {
    name: "Sam",
    answers: [
      "I'm in a co-working space in Wuhan, my third coffee is going cold and I'm fixing a bug at 2am.",
      "My little sister Lily starts university next year and I promised to teach her to code before she goes.",
      "Did you keep the promise to Lily? And are you still building things just because they're fun?",
      "Stop waiting for the perfect time.",
    ],
    pin: "2580",
  },
}[lang];

const MAC = process.env.MAC === "1"; // rule 16: the same run at 1440×900
const tag = (lang === "zh" ? "" : "-en") + (MAC ? "-mac" : "");
// headless Chrome sometimes refuses the first capture right after a navigation; wait a frame and retry
async function shot(p: Page, name: string, full = false) {
  for (let i = 0; ; i++) {
    try {
      await p.waitForTimeout(400);
      return await p.screenshot({ path: join(OUT, `${name}${tag}.png`), fullPage: full });
    } catch (e) {
      if (i >= 4) throw e;
      console.warn(`[shot] ${name} retry ${i + 1}: ${(e as Error).message.split("\n")[0]}`);
    }
  }
}

const CHROME = process.env.CHROME ?? `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`;
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--disable-gpu"] });
const phone = MAC ? { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: lang === "zh" ? "zh-CN" : "en-US" } : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: lang === "zh" ? "zh-CN" : "en-US" };
const ctx = await browser.newContext(phone);
await ctx.addInitScript(() => { try { localStorage.setItem("capsule33.tourDone", "1"); } catch {} }); // the tour has its own check
const page = await ctx.newPage();
page.on("pageerror", (e) => console.error("[page error]", e.message));

const t0 = Date.now();
const waits: number[] = [];
await page.goto(`${BASE}/?lang=${lang}`);
await shot(page, "01-intro");

await page.fill("#name", PERSONA.name);
await page.click("#start");
const aiCount = () => page.locator(".msg.ai:not(:has(.typing))").count();
async function waitAi(n: number) {
  const s = Date.now();
  await page.waitForFunction((n) => document.querySelectorAll(".msg.ai").length >= n && !document.querySelector(".typing"), n, { timeout: 60_000 });
  waits.push(Date.now() - s);
}
await waitAi(1);
for (let i = 0; i < PERSONA.answers.length; i++) {
  await page.fill("#input", PERSONA.answers[i]);
  await page.click("#sendBtn");
  if (i < PERSONA.answers.length - 1) {
    await waitAi(i + 2);
    if (i === 2) {
      await page.waitForTimeout(900);
      await shot(page, "02-chat");
    }
  }
}
await page.waitForSelector("#s-choices:not([hidden])", { timeout: 30_000 });
await page.waitForTimeout(400);
await shot(page, "02b-choices");
await page.click("#writeIt");
const s = Date.now();
await page.waitForSelector("#draftView:not([hidden])", { timeout: 120_000 });
const draftMs = Date.now() - s;
// let the picture arrive (AI or built-in fallback)
const si = Date.now();
await page.waitForFunction(() => !document.querySelector("#artFrame.shimmer"), null, { timeout: 120_000 });
const imageMs = Date.now() - si;
const transcript = await page.$$eval(".msg", (els) =>
  els.map((e) => {
    const echo = e.querySelector(".echo")?.textContent;
    const text = echo ? `${echo}\n${e.lastChild?.textContent ?? ""}` : (e as HTMLElement).innerText;
    return { role: e.classList.contains("me") ? "me" : "ai", text };
  }),
);
await shot(page, "03-draft", true);

await page.fill("#pin", PERSONA.pin);
await page.check("#agree");
await page.locator("#confirmBox").scrollIntoViewIfNeeded();
await shot(page, "04-confirm");
const draft = await page.evaluate(() => ({
  title: document.querySelector("#dTitle")!.textContent,
  letter: (document.querySelector("#dLetter") as HTMLElement).innerText,
  own: [...document.querySelectorAll("#dLetter mark")].map((m) => m.textContent),
  meter: document.querySelector("#meter")!.textContent,
  ai: !!document.querySelector("#artTag")?.textContent?.includes("AI"),
}));
await page.click("#save");
await page.waitForURL(/\/c\/[A-Za-z0-9_-]{22}(\?.*)?$/, { timeout: 30_000 });
const total = Date.now() - t0;
await page.waitForLoadState("networkidle");
await shot(page, "05-card-owner", true);
const cardUrl = page.url().split("?")[0];

// a stranger taps the same NFC card on their own phone: sealed
const stranger = await (await browser.newContext(phone)).newPage();
await stranger.goto(cardUrl);
const strangerSeesLetter = (await stranger.content()).includes(PERSONA.answers[3].slice(0, 6));
await shot(stranger, "06-card-stranger-sealed", true);
const imgStatus = await stranger.evaluate(async (u) => (await fetch(u + "/img")).status, cardUrl);

const result = {
  lang,
  persona: PERSONA.name,
  transcript,
  draft,
  timing: { totalSec: +(total / 1000).toFixed(1), modelWaitsMs: waits, draftMs, imageMs },
  cardUrl: cardUrl.replace(/\/c\/.+$/, "/c/<token>"),
  privacy: { strangerSeesLetter, strangerImageStatus: imgStatus },
};
writeFileSync(join(SAMPLES, `sample-${lang}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
