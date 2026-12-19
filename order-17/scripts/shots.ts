import { launch, ctx, BASE, PHONE, MAC } from "./browser.ts";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
const out = join(import.meta.dirname, "..", "shots");
mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) if (/^\d.*\.png$/.test(f)) rmSync(join(out, f));
const lang = process.env.SHOT_LANG ?? "zh";
const KITCHEN_SAMPLE = [
  { table: 5, mode: "dine", lines: [{ itemId: "yuzi-zhajiang", specId: "l", qty: 2 }, { itemId: "lu-egg", specId: "std", qty: 2 }], notes: ["no-scallion", "less-spicy"] },
  { table: 0, mode: "take", lines: [{ itemId: "set-solo", specId: "std", qty: 1 }], notes: [] },
  { table: 9, mode: "dine", lines: [{ itemId: "reganmian-yuzi", specId: "std", qty: 1 }, { itemId: "egg-wine", specId: "std", qty: 1 }], notes: ["no-cilantro"] },
];
const b = await launch();
const login = async (p: any) => { await p.goto(`${BASE}/kitchen?lang=${lang}`); if (await p.$("#pin")) { await p.fill("#pin", "2026"); await p.click("#pinGo"); } await p.waitForSelector("#app:not([hidden])"); };
const step = async (p: any, q: string) => {
  const before = await p.textContent("#wSay");
  if (q.startsWith("chip:")) await p.click(`[data-wsay=${q.slice(5)}]`); else await p.evaluate((x: string) => (window as any).__waiterSay(x), q);
  await p.waitForFunction((bf: string) => document.getElementById("wSay")?.textContent !== bf, before, { timeout: 30000 });
  await p.waitForTimeout(600);
};
try {
  let c = await ctx(b, MAC); let p = await c.newPage();
  await p.goto(`${BASE}/?lang=${lang}`); await p.waitForTimeout(800);
  await p.screenshot({ path: join(out, "1-home.png") }); await c.close();

  c = await ctx(b, PHONE); p = await c.newPage();
  await p.goto(`${BASE}/m?t=5&s=qr&lang=${lang}`); await p.waitForSelector("#items .item");
  await p.click("#waiterBtn"); await p.waitForFunction(() => /欢迎|Welcome/.test(document.getElementById("wSay")?.textContent ?? "") && !(document.getElementById("wTalk") as HTMLButtonElement).disabled);
  await step(p, lang === "zh" ? "来一碗鱼籽炸酱面大碗，再加两个卤蛋" : "One large fish-roe noodles and two braised eggs please");
  await step(p, lang === "zh" ? "就这些，在店里吃" : "That's all, eating here");
  await p.screenshot({ path: join(out, "2-phone-waiter.png") }); await c.close();

  c = await ctx(b, MAC, { test: false }); p = await c.newPage();
  await login(p);
  const ids = await p.evaluate(async (orders) => {
    const k = localStorage.getItem("staffK");
    const placed: string[] = [];
    for (const o of orders) {
      const quote = await (await fetch("/api/quote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lines: o.lines }) })).json();
      const page = await (await fetch(`/m?t=${o.table}&s=qr`)).text();
      const sid = JSON.parse(page.match(/<script id="data" type="application\/json">(.*?)<\/script>/s)![1]).sid;
      const r = await (await fetch("/api/orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sid, lines: o.lines, mode: o.mode, notes: o.notes, expectedTotal: quote.total, k, demo: true }) })).json();
      placed.push(r.order.id);
    }
    return placed;
  }, KITCHEN_SAMPLE);
  await p.waitForTimeout(2500);
  await p.screenshot({ path: join(out, "3-kitchen.png") });
  await p.evaluate(async (list) => { const k = localStorage.getItem("staffK"); for (const id of list) await fetch("/api/kitchen/status", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ k, id, status: "ready" }) }); }, ids);
  await p.goto(`${BASE}/admin?lang=${lang}#orders`); await p.waitForSelector("#tiles .tile"); await p.waitForTimeout(1200);
  await p.screenshot({ path: join(out, "4-owner-numbers.png") });
  await p.goto(`${BASE}/admin?lang=${lang}`); await p.waitForSelector(".mrow"); await p.waitForTimeout(600);
  await p.click('.switch[data-sold="set-duo"]'); await p.waitForTimeout(600);
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300);
  await p.screenshot({ path: join(out, "5-owner-menu.png") });
  await p.evaluate(async () => { const k = localStorage.getItem("staffK"); await fetch("/api/admin/reset", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ k }) }); });
  await c.close();
} finally { await b.close(); }
console.log("5 screenshots in", out);
