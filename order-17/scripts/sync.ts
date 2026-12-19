import { chromium, type Page, type BrowserContext } from "playwright-core";
import { mkdirSync } from "node:fs";

const BASE = (process.env.BASE ?? "http://localhost:5772").replace(/\/$/, "");
const CHROME = process.env.CHROME ?? `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`;
const RUNS = Number(process.argv[2] ?? 3);
const SHOTS = process.env.SHOTS_DIR;
const PIN = process.env.ORDER17_PIN ?? "2026";
const KITCHEN_BUDGET_MS = 1000;
const WALL_BUDGET_MS = 3000;
const STEP_TIMEOUT_MS = 8000;

type Check = { run: number; name: string; ok: boolean; detail: string };
const checks: Check[] = [];
const pageErrors: string[] = [];
let run = 0;
const rec = (name: string, ok: boolean, detail = "") => { checks.push({ run, name, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  run ${run}  ${name}${detail ? `  (${detail})` : ""}`); };
const within = async (name: string, fn: () => Promise<unknown>) => { const t0 = Date.now(); try { await fn(); rec(name, true, `${Date.now() - t0} ms`); return true; } catch (e) { rec(name, false, (e as Error).message.split("\n")[0]); return false; } };

async function staffKey() {
  const r = await fetch(`${BASE}/api/staff/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: PIN }) });
  if (!r.ok) throw new Error(`staff login HTTP ${r.status}`);
  return (await r.json()).k as string;
}
async function openPage(ctx: BrowserContext, path: string, ready: string) {
  const p = await ctx.newPage();
  p.on("pageerror", (e) => pageErrors.push(`${path}: ${e.message}`));
  await p.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
  await p.waitForSelector(ready, { timeout: 15000 });
  return p;
}
const shot = async (p: Page, name: string) => { if (!SHOTS || run !== 1) return; for (let i = 0; i < 4; i++) { try { await p.screenshot({ path: `${SHOTS}/${name}.png`, timeout: 8000 }); return; } catch { await p.waitForTimeout(500); } } };

async function oneRun(browser: Awaited<ReturnType<typeof chromium.launch>>, k: string) {
  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const kitchenCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ownerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  for (const c of [phoneCtx, kitchenCtx, ownerCtx]) await c.addInitScript((key) => { try { localStorage.setItem("staffK", key); localStorage.setItem("tourDone", "1"); localStorage.setItem("lang", "zh"); } catch { return; } }, k);
  try {
    const kitchen = await openPage(kitchenCtx, "/kitchen?demo=1&lang=zh", "#conn.on");
    const owner = await openPage(ownerCtx, "/admin?demo=1&lang=zh#today", "#ownerConn.on");
    const phone = await openPage(phoneCtx, "/m?t=6&s=qr&demo=1&lang=zh", "#items .item");

    const dishIds: string[] = await phone.$$eval("#items .item:not(.out) [data-add]", (bs) => [...new Set(bs.map((b) => (b as HTMLElement).dataset.add!))].slice(0, 2));
    for (const id of dishIds) await phone.click(`#items [data-add="${id}"]`);
    await phone.click("#openCart");
    await phone.click("#cartSheet [data-mode=take]");
    await phone.click('#noteChips [data-note="no-scallion"]');
    const before = new Set(await kitchen.$$eval(".ticket", (ts) => ts.map((t) => (t as HTMLElement).dataset.no)));
    const tPlace = Date.now();
    await phone.click("#placeOrder");
    const arrived = await kitchen.waitForFunction((seen) => [...document.querySelectorAll<HTMLElement>(".ticket")].map((t) => t.dataset.no).find((no) => no && !seen.includes(no)), [...before], { timeout: STEP_TIMEOUT_MS, polling: 20 }).catch(() => null);
    const kitchenMs = Date.now() - tPlace;
    const no = arrived ? String(await arrived.jsonValue()) : "";
    const server = no ? await kitchen.waitForFunction(async ([n, key]) => {
      const r = await fetch("/api/kitchen/orders", { headers: { "x-staff-key": key } });
      const o = (await r.json()).orders.find((x: { no: string }) => x.no === n);
      return o?.kitchenAt ? { placeToKitchen: o.kitchenAt - o.placedAt, placeToPush: o.pushedAt ? o.pushedAt - o.placedAt : null } : null;
    }, [no, k] as const, { timeout: STEP_TIMEOUT_MS, polling: 200 }).then((h) => h.jsonValue()).catch(() => null) : null;
    rec("phone order reaches the kitchen screen within 1 s (server clock: placed → kitchen screen confirmed)", !!server && server.placeToKitchen <= KITCHEN_BUDGET_MS, server ? `${no}: ${server.placeToKitchen} ms, pushed after ${server.placeToPush} ms` : `${no}: kitchen never confirmed`);
    rec("phone tap → ticket visible on the kitchen screen within 3 s (tester's own network included)", !!no && kitchenMs <= WALL_BUDGET_MS, `${no} in ${kitchenMs} ms`);
    if (!no) return;
    const ticket = `.ticket[data-no="${no}"]`;
    const id = await kitchen.getAttribute(ticket, "data-id");
    rec("ticket shows the note highlighted", (await kitchen.textContent(`${ticket} .tk-notes`))?.includes("不要葱") ?? false);
    await within("owner live panel shows the new order", () => owner.waitForSelector(`[data-live="${id}"][data-status="new"]`, { timeout: STEP_TIMEOUT_MS }));
    const allday = await kitchen.textContent("#allday");
    rec("汇总 bar counts the dishes still to make", /×\d/.test(allday ?? ""), (allday ?? "").replace(/\s+/g, " ").trim().slice(0, 60));

    await kitchen.click(`${ticket} [data-op=start]`);
    await within("开始做 → phone shows 制作中", () => phone.waitForSelector('body[data-order-status="cooking"] #progress li:nth-child(2).on', { timeout: STEP_TIMEOUT_MS }));
    await within("开始做 → owner row shows 制作中", () => owner.waitForSelector(`[data-live="${id}"][data-status="cooking"]`, { timeout: STEP_TIMEOUT_MS }));

    const lines = await kitchen.$$eval(`${ticket} [data-line]`, (bs) => bs.length);
    for (let i = 0; i < lines; i++) {
      await kitchen.click(`${ticket} [data-line="${i}"]`);
      await kitchen.waitForSelector(`${ticket} [data-line="${i}"][aria-pressed="true"]`, { timeout: STEP_TIMEOUT_MS });
    }
    await within(`each dish ticked → phone shows ${lines}/${lines}`, () => phone.waitForFunction((n) => document.querySelector("#progress li:nth-child(2)")?.textContent?.includes(`${n}/${n}`), lines, { timeout: STEP_TIMEOUT_MS }));
    await within(`each dish ticked → owner shows ${lines}/${lines}`, () => owner.waitForFunction(([oid, n]) => document.querySelector(`[data-live="${oid}"] .st`)?.textContent?.includes(`${n}/${n}`), [id, lines] as const, { timeout: STEP_TIMEOUT_MS }));
    await shot(kitchen, "kitchen-mid");

    await kitchen.click(`${ticket} [data-op=serve]`);
    await within("出餐 · 叫号 → phone shows the pickup number", () => phone.waitForFunction((n) => { const c = document.getElementById("callout"); return c && !c.hidden && c.textContent!.includes(`${n} 可以取餐了`); }, no, { timeout: STEP_TIMEOUT_MS }));
    await within("出餐 · 叫号 → owner row shows 可取餐", () => owner.waitForSelector(`[data-live="${id}"][data-status="ready"]`, { timeout: STEP_TIMEOUT_MS }));
    await shot(phone, "phone-called");

    await kitchen.click("[data-tab=done]");
    await kitchen.click(`${ticket} [data-op=pickup]`);
    await within("已取走 → phone shows 已取餐", () => phone.waitForSelector('body[data-order-status="done"] #progress li:nth-child(4).on', { timeout: STEP_TIMEOUT_MS }));
    await within("已取走 → owner row shows 已取餐", () => owner.waitForSelector(`[data-live="${id}"][data-status="done"]`, { timeout: STEP_TIMEOUT_MS }));
    await kitchen.click("[data-tab=todo]");

    await phone.click("#again");
    await phone.waitForSelector("#items .item");
    const soldId = await phone.$eval("#items .item:not(.out):last-of-type", (el) => (el as HTMLElement).dataset.item!);
    const soldName = (await phone.textContent(`#items .item[data-item="${soldId}"] h3`))!.trim();
    await kitchen.click(".ad-sold");
    await kitchen.click(`#soldDlg [data-sold="${soldId}"][data-to="1"]`);
    await within("估清 from kitchen → phone menu shows sold out", () => phone.waitForSelector(`#items .item.out[data-item="${soldId}"]`, { timeout: STEP_TIMEOUT_MS }));
    await within("估清 from kitchen → owner sees it, marked as done by the kitchen", () => owner.waitForFunction((n) => { const f = document.getElementById("soldFeed"); return f && !f.hidden && f.textContent!.includes(n) && f.textContent!.includes("后厨"); }, soldName.slice(0, 4), { timeout: STEP_TIMEOUT_MS }));
    await shot(owner, "owner-today");
    await kitchen.click(`#soldDlg [data-sold="${soldId}"][data-to="0"]`);
    await within("restore → phone menu shows it on sale again", () => phone.waitForSelector(`#items .item:not(.out)[data-item="${soldId}"]`, { timeout: STEP_TIMEOUT_MS }));
    await within("restore → owner sold-out line clears", () => owner.waitForFunction((n) => { const f = document.getElementById("soldFeed"); return !f || f.hidden || !f.textContent!.includes(n); }, soldName.slice(0, 4), { timeout: STEP_TIMEOUT_MS }));
    await kitchen.keyboard.press("Escape");
  } finally {
    for (const c of [phoneCtx, kitchenCtx, ownerCtx]) await c.close();
  }
}

if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--disable-gpu"] });
try {
  const k = await staffKey();
  for (run = 1; run <= RUNS; run++) await oneRun(browser, k);
  await fetch(`${BASE}/api/kitchen/clear-demo`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ k }) });
} finally {
  await browser.close();
}
run = 0;
rec("0 page errors on all three screens", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
const failed = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed over ${RUNS} runs`);
process.exit(failed.length ? 1 : 0);
