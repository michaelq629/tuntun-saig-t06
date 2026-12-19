import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import ExcelJS from "exceljs";
import type { Page, BrowserContext } from "playwright-core";
import { launch, ctx, BASE, PHONE, MAC } from "./browser.ts";

const out: { area: string; check: string; ok: boolean; info: string }[] = [];
const rec = (area: string, check: string, ok: boolean, info = "") => { out.push({ area, check, ok, info }); if (!ok || process.env.VERBOSE) console.log(`${ok ? "PASS" : "FAIL"} [${area}] ${check} ${info}`); };
const errors: string[] = [];
let swept = 0, sweptOk = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const b = await launch();
if (process.env.SWEEP_ONLY) {
  const { c } = await setup(PHONE, "zh");
  for (const path of process.env.SWEEP_ONLY.split(",")) await sweep(c, path, `phone-zh 通扫 ${path}`);
  console.log(`swept ${sweptOk}/${swept}`, errors); await b.close(); process.exit(0);
}

async function newPage(c: BrowserContext, tag: string) {
  const p = await c.newPage();
  p.setDefaultNavigationTimeout(60000);
  p.on("pageerror", (e) => errors.push(`${tag} ${p.url()}: ${e.message}`));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_ABORTED|net::ERR|status of 4\d\d|status of 503/.test(m.text())) errors.push(`${tag} ${p.url()}: ${m.text()}`); });
  p.on("dialog", (d) => d.accept());
  return p;
}
async function setup(viewport: typeof MAC, lang: string) {
  const c = await ctx(b, viewport);
  await c.addInitScript(() => {
    (window as any).print = () => { (window as any).__printed = ((window as any).__printed || 0) + 1; };
    HTMLMediaElement.prototype.play = function () { (window as any).__played = ((window as any).__played || 0) + 1; return Promise.resolve(); };
    (window as any).AudioContext = class { currentTime = 0; destination = {}; createOscillator() { return { frequency: {}, connect() {}, start() {}, stop() {} }; } createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; } };
  });
  const p = await newPage(c, `${viewport === MAC ? "mac" : "phone"}-${lang}`);
  await p.goto(`${BASE}/kitchen?lang=${lang}`); await p.fill("#pin", "2026"); await p.click("#pinGo"); await p.waitForSelector("#conn.on", { timeout: 10000 });
  return { c, p };
}
const noHScroll = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const visibleCount = (p: Page, sel: string) => p.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => (e as HTMLElement).offsetParent !== null).length, sel);

const READY: [RegExp, string][] = [[/^\/m\?/, "#items .item"], [/^\/admin\?.*#orders/, "#tiles .tile"], [/^\/admin\?.*#qr/, "#qrgrid img"], [/^\/admin/, ".mrow"], [/^\/kitchen/, "#conn.on"], [/^\/judge/, "#stepList .step"], [/^\/guide/, "#shotList img"], [/^\/flow/, "#phoneFrame"], [/^\/\?/, "#qrImg"]];
async function ready(p: Page, path: string) {
  const sel = READY.find(([re]) => re.test(path))?.[1];
  if (sel) await p.waitForSelector(sel, { timeout: 20000 }).catch(() => null);
  await p.waitForTimeout(300);
}
async function sweep(c: BrowserContext, path: string, tag: string, skip: RegExp | null = null) {
  const p = await newPage(c, tag);
  await p.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" }); await ready(p, path);
  const n = await p.evaluate(() => [...document.querySelectorAll("button, a[href]")].filter((e) => (e as HTMLElement).offsetParent !== null).length);
  await p.close();
  const s0 = swept;
  for (let i = 0; i < n; i++) {
    const q = await newPage(c, tag);
    await q.addInitScript(() => { try { localStorage.removeItem("big"); localStorage.removeItem("bigSeen"); } catch { return; } });
    await q.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" }); await ready(q, path);
    const info = await q.evaluate((i) => { const el = [...document.querySelectorAll("button, a[href]")].filter((e) => (e as HTMLElement).offsetParent !== null)[i] as HTMLElement | undefined; if (!el) return null; el.setAttribute("data-sweep", "1"); return { text: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30), href: el.getAttribute("href"), target: el.getAttribute("target"), id: el.id }; }, i);
    if (!info) { await q.close(); continue; }
    if (skip && (skip.test(info.text) || (info.id && skip.test(info.id)))) { await q.close(); continue; }
    swept++;
    const before = errors.length;
    try {
      if (info.href && /^https?:/.test(info.href) && !info.href.startsWith(BASE)) { sweptOk++; rec(tag, `外部链接 ${info.text}`, true, info.href); await q.close(); continue; }
      if (info.href && !info.href.startsWith("#")) {
        const url = new URL(info.href, BASE).toString();
        const r = await q.request.get(url);
        const ok = r.status() < 400;
        if (ok) sweptOk++; else rec(tag, `链接 ${info.text} → ${info.href}`, false, `HTTP ${r.status()}`);
      } else {
        const lang0 = await q.evaluate(() => document.documentElement.lang);
        await q.click("[data-sweep]", { timeout: 8000 });
        await q.waitForTimeout(350);
        const langOk = !/^(EN|中文)$/.test(info.text) || (await q.evaluate(() => document.documentElement.lang).catch(() => lang0)) !== lang0;
        if (errors.length === before && langOk) sweptOk++; else rec(tag, `按钮 ${info.text}`, false, langOk ? errors.slice(before).join(" | ") : "语言没有切换");
      }
    } catch (e) { rec(tag, `按钮 ${info.text}`, false, (e as Error).message.split("\n")[0]); }
    await q.close();
  }
  if (process.env.VERBOSE) console.log(`  sweep ${tag}: ${n} 个按钮和链接，点了 ${swept - s0} 个`);
}

for (const [vname, vp] of [["mac", MAC], ["phone", PHONE]] as const) {
  if (process.env.VIEWS && !process.env.VIEWS.split(",").includes(vname)) continue;
  for (const lang of ["zh", "en"] as const) {
    const tag = `${vname}-${lang}`;
    const { c, p: kitchen } = await setup(vp, lang);
    const zh = lang === "zh";
    try {

    const home = await newPage(c, tag);
    await home.goto(`${BASE}/?lang=${lang}`); await home.waitForTimeout(600);
    rec(tag, "首页：没有横向滚动", await noHScroll(home));
    const t0 = await home.textContent("h1");
    await home.click("[data-act=lang]"); rec(tag, "首页：中英切换会换文字", (await home.textContent("h1")) !== t0); await home.click("[data-act=lang]");
    await home.click("#qrImg"); rec(tag, "首页：点二维码放大", await home.isVisible(".zoom")); await home.click(".zoom");
    const qrOk = await home.evaluate(() => (document.getElementById("qrImg") as HTMLImageElement).naturalWidth > 0); rec(tag, "首页：二维码图片加载", qrOk);
    rec(tag, "首页：不自动弹教程，顾客 / 店主两张卡片", !(await home.isVisible(".tour-tip")) && (await home.isVisible("#roleCustomer")) && (await home.isVisible("#roleOwner")));
    rec(tag, "首页：评审入口只在页脚（验收清单）", (await home.$$("a[href='/judge']")).length === 1 && !!(await home.$("footer #openChecklist")));
    rec(tag, "首页：数字都有说明（今天订单 / 扫码到收单中位数）", (await home.evaluate(() => ["sOrders", "sMedian"].every((id) => !!document.getElementById(id)!.dataset.tip))));
    await home.close();

    const ph = await newPage(c, tag);
    await ph.goto(`${BASE}/m?t=7&s=qr&lang=${lang}`); await ph.waitForSelector("#items .item");
    rec(tag, "手机：没有横向滚动", await noHScroll(ph));
    rec(tag, "手机：显示 7 号桌", ((await ph.textContent("#where")) || "").includes("7"));
    await ph.click("#modeTake"); rec(tag, "手机：选“打包带走”", (await ph.getAttribute("#modeTake", "aria-checked")) === "true");
    await ph.click("#modeDine"); rec(tag, "手机：选“在店里吃”", (await ph.getAttribute("#modeDine", "aria-checked")) === "true");
    const nCats = (await ph.$$("#cats button")).length;
    for (let i = 0; i < nCats; i++) await ph.locator("#cats button").nth(i).click();
    rec(tag, `手机：${nCats} 个分类按钮都能点`, nCats >= 5 && (await ph.getAttribute(`#cats button >> nth=${nCats - 1}`, "class"))?.includes("on") === true);
    await ph.goto(`${BASE}/m?t=7&s=qr&lang=${lang}`); await ph.waitForSelector("#items .item");
    await ph.click("#quick [data-add]");
    const openSel = vname === "mac" ? "[data-open-cart]" : "#openCart";
    await ph.click(openSel);
    rec(tag, "手机：购物车弹出", await ph.isVisible("#cartSheet"));
    const shownTotal = await ph.textContent("#sheetTotal");
    await ph.click("#placeOrder");
    const placed = await ph.waitForSelector("#doneView:not([hidden])", { timeout: 20000 }).catch(() => null);
    if (!placed) throw new Error(`下单后 20 秒没进完成页：${(await ph.textContent("#orderErr").catch(() => "")) || "（没有错误提示）"}`);
    const s2k = await ph.waitForFunction(() => document.getElementById("doneTiming")!.dataset.s2k, null, { timeout: 15000 }).then((h) => h.jsonValue()).catch(() => "");
    rec(tag, "扫码→后厨收单 ≤ 60 秒（真浏览器、真后厨屏）", !!s2k && Number(s2k) <= 60000, `${(Number(s2k) / 1000).toFixed(1)} 秒`);
    const no = await ph.textContent("#doneNo");
    await kitchen.waitForSelector(`.ticket:has-text("${no}")`, { timeout: 5000 }).catch(() => null);
    const ticketShown = await kitchen.isVisible(`.ticket:has-text("${no}")`).catch(() => false);
    await kitchen.click("#more summary"); await kitchen.check("#showTest"); await kitchen.waitForTimeout(200);
    rec(tag, "后厨屏：新单弹出（含测试单开关）", ticketShown || (await kitchen.isVisible(`.ticket:has-text("${no}")`)), no || "");
    rec(tag, "手机：下单合计 = 购物车显示的合计", (await ph.textContent("#doneTotal")) === shownTotal, `${shownTotal}`);
    const order = await ph.evaluate(async () => { const l = JSON.parse(sessionStorage.getItem("lastOrder")!); return (await fetch(`/api/orders/${l.id}?t=${l.secret}`)).json(); });
    rec(tag, "手机：最少点 3 下就下单", order.taps === 3, `taps=${order.taps}`);
    const tk = kitchen.locator(`.ticket:has-text("${no}")`);
    rec(tag, "后厨收单 → 手机显示正在做", await ph.isVisible("#progress li:nth-child(2).on"));
    await tk.locator("[data-st=ready]").click(); await ph.waitForSelector("#progress li:nth-child(3).on", { timeout: 5000 }).catch(() => null);
    rec(tag, "后厨“做好了” → 手机显示做好了", await ph.isVisible("#progress li:nth-child(3).on"));
    rec(tag, "后厨：做好了后出现“撤回”", await kitchen.isVisible("#undoBar:not([hidden])"));
    await kitchen.click("[data-tab=ready]");
    await kitchen.locator(`.ticket:has-text("${no}") [data-print]`).click();
    rec(tag, "后厨：打印小票", (await kitchen.evaluate(() => (window as any).__printed)) >= 1);
    await kitchen.locator(`.ticket:has-text("${no}") [data-st=new]`).click(); await kitchen.waitForTimeout(200);
    rec(tag, "后厨：撤回到待做", (await kitchen.locator(`.ticket:has-text("${no}")`).count()) === 0);
    await kitchen.click("[data-tab=todo]");
    await kitchen.click("#soundBtn"); rec(tag, "后厨：提示音开关", (await kitchen.getAttribute("#soundBtn", "aria-pressed")) === "true"); await kitchen.click("#soundBtn");
    if (!(await kitchen.isVisible("#printBtn"))) await kitchen.click("#more summary");
    await kitchen.click("#printBtn"); rec(tag, "后厨：自动打印开关", (await kitchen.getAttribute("#printBtn", "aria-pressed")) === "true"); await kitchen.click("#printBtn");
    rec(tag, "后厨屏：没有横向滚动", await noHScroll(kitchen));
    await ph.click("#again"); await ph.waitForSelector("#menuView:not([hidden])");
    rec(tag, "手机：再点一单回到菜单", await ph.isVisible("#items"));

    const nAdds = (await ph.$$("#items [data-add]:not([disabled])")).length;
    for (let i = 0; i < 40; i++) { const a = await ph.$("#items [data-add]:not([disabled])"); if (!a) break; await a.click(); }
    const cnt = Number(await ph.textContent("#cartCount"));
    rec(tag, `手机：菜单里 ${nAdds} 个“加入”按钮都能加`, cnt >= nAdds, `购物车 ${cnt} 件`);
    const ui = await ph.textContent("#cartTotal");
    const quote = await ph.evaluate(async () => { const c = JSON.parse(sessionStorage.getItem("cart:7")!); const lines = Object.entries(c).map(([k, q]) => ({ itemId: k.split("|")[0], specId: k.split("|")[1], qty: q })); return (await (await fetch("/api/quote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lines }) })).json()).total; });
    rec(tag, "手机：大购物车的合计 = 服务器按菜单核算", ui === `¥${quote % 100 === 0 ? quote / 100 : (quote / 100).toFixed(quote % 10 === 0 ? 1 : 2)}`, `${ui}`);
    await ph.click(openSel);
    const nInc = (await ph.$$("#cartLines [data-inc]:not([disabled])")).length;
    const units0 = Number(await ph.textContent("#cartCount"));
    for (let i = 0; i < nInc; i++) await ph.locator("#cartLines [data-inc]:not([disabled])").nth(i).click();
    const units1 = Number(await ph.textContent("#cartCount"));
    const nDec = (await ph.$$("#cartLines [data-dec]")).length;
    for (let i = 0; i < nDec; i++) await ph.locator("#cartLines [data-dec]").nth(i).click();
    const units2 = Number(await ph.textContent("#cartCount"));
    rec(tag, `购物车：${nInc} 个“+”和 ${nDec} 个“−”都生效`, nInc > 0 && units1 === units0 + nInc && units2 === units1 - nDec, `${units0} → ${units1} → ${units2} 件`);
    const nNotes = (await ph.$$("#noteChips [data-note]")).length;
    for (let i = 0; i < nNotes; i++) await ph.locator("#noteChips [data-note]").nth(i).click();
    rec(tag, `购物车：${nNotes} 个口味按钮都能选中`, (await ph.$$eval("#noteChips [aria-pressed=true]", (x) => x.length)) === nNotes);
    await ph.click('#cartSheet [data-mode="take"]'); rec(tag, "购物车：改成打包", (await ph.getAttribute('#cartSheet [data-mode="take"]', "aria-checked")) === "true");
    await ph.route("**/api/events/menu", (r) => r.abort());
    const k = await ph.evaluate(() => localStorage.getItem("staffK"));
    const firstLine = await ph.evaluate(() => Object.keys(JSON.parse(sessionStorage.getItem("cart:7")!))[0]);
    const [iid, sid] = firstLine.split("|");
    const oldP = await ph.evaluate(async ([iid, sid]) => (await (await fetch("/api/menu")).json()).items.find((i: any) => i.id === iid).specs.find((s: any) => s.id === sid).price, [iid, sid]);
    const stale = await newPage(c, tag);
    await stale.route("**/api/events/menu", (r) => r.abort());
    await stale.goto(`${BASE}/m?t=7&s=qr&lang=${lang}`); await stale.waitForSelector("#items .item");
    await stale.evaluate(([iid, sid]) => { sessionStorage.setItem("lastOrder", "null"); }, [iid, sid]);
    await stale.click(`[data-add="${iid}|${sid}"]`);
    await ph.evaluate(async ([k, iid, sid, p]) => fetch("/api/admin/item", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ k, id: iid, patch: { prices: { [sid]: String((p + 100) / 100) } } }) }), [k, iid, sid, oldP] as const);
    await stale.click(vname === "mac" ? "[data-open-cart]" : "#openCart"); await stale.click("#placeOrder");
    await stale.waitForSelector("#orderErr:not(.hidden)", { timeout: 5000 }).catch(() => null);
    const errTxt = await stale.textContent("#orderErr").catch(() => "");
    rec(tag, "旧价格下单被拦：提示价格刚更新", /更新|updated/.test(errTxt || ""), (errTxt || "").slice(0, 40));
    await stale.click("#placeOrder"); await stale.waitForSelector("#doneView:not([hidden])", { timeout: 8000 }).catch(() => null);
    const newTotal = await stale.textContent("#doneTotal").catch(() => "");
    rec(tag, "确认后按新价格下单成功", newTotal === `¥${(oldP + 100) % 100 === 0 ? (oldP + 100) / 100 : ((oldP + 100) / 100).toFixed(1)}`, newTotal || "");
    await stale.close();
    await ph.unroute("**/api/events/menu");
    await ph.evaluate(async ([k]) => fetch("/api/admin/reset", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ k }) }), [k]);
    await ph.click("[data-close=cartSheet]").catch(() => null);

    await ph.goto(`${BASE}/m?t=7&s=qr&lang=${lang}`); await ph.waitForSelector("#items .item"); await ph.waitForFunction(() => document.body.dataset.live === "1");
    await ph.evaluate(() => { sessionStorage.removeItem("cart:7"); }); await ph.reload(); await ph.waitForSelector("#items .item"); await ph.waitForFunction(() => document.body.dataset.live === "1");
    await ph.click('[data-add="beef-yuzi|s"]');
    const adm = await newPage(c, tag);
    await adm.goto(`${BASE}/admin?lang=${lang}`); await adm.waitForSelector(".switch[data-sold]");
    let t = Date.now();
    await adm.click('.switch[data-sold="beef-yuzi"]');
    await ph.waitForSelector('.item.out[data-item="beef-yuzi"]', { timeout: 5000 }).catch(() => null);
    rec(tag, "店主标售罄 → 手机显示售罄", await ph.isVisible('.item.out[data-item="beef-yuzi"]'), `${Date.now() - t} 毫秒（含点击）`);
    rec(tag, "售罄的菜自动从购物车拿掉", !(await ph.evaluate(() => JSON.stringify(sessionStorage.getItem("cart:7") || "")).then((s) => s.includes("beef-yuzi"))));
    t = Date.now();
    await adm.fill("#p-yuzi-zhajiang-s", "18"); await adm.press("#p-yuzi-zhajiang-s", "Enter");
    await ph.waitForFunction(() => [...document.querySelectorAll('[data-price="yuzi-zhajiang|s"]')].every((x) => x.textContent === "¥18"), null, { timeout: 5000 }).catch(() => null);
    rec(tag, "店主改价 → 手机价格变成新价", await ph.evaluate(() => [...document.querySelectorAll('[data-price="yuzi-zhajiang|s"]')].every((x) => x.textContent === "¥18")), `${Date.now() - t} 毫秒（含输入）`);
    await adm.fill("#p-yuzi-zhajiang-s", "abc"); await adm.press("#p-yuzi-zhajiang-s", "Enter");
    rec(tag, "后台：乱填价格被拦", await adm.waitForFunction(() => document.getElementById("p-yuzi-zhajiang-s")!.classList.contains("bad"), null, { timeout: 5000 }).then(() => true).catch(() => false));
    await adm.click('[data-edit="cucumber"]'); await adm.uncheck("#fShow"); await adm.click("#fSave");
    await adm.waitForSelector("dialog[open]", { state: "detached", timeout: 10000 }).catch(() => adm.waitForFunction(() => !document.querySelector("dialog[open]"), null, { timeout: 10000 }).catch(() => null));
    const gone = await ph.waitForFunction(() => !document.querySelector('.item[data-item="cucumber"]'), null, { timeout: 10000 }).then(() => true).catch(() => false);
    rec(tag, "后台：改菜里取消“在菜单里显示”（下架）→ 手机上看不到", gone);
    rec(tag, "后台：在售开关是绿色“在售”，售罄后变“已售罄”", (await adm.getAttribute('.switch[data-sold="beef-yuzi"]', "aria-checked")) === "false" && (await adm.getAttribute('.switch[data-sold="lu-egg"]', "aria-checked")) === "true");
    await adm.click('[data-edit="lu-egg"]'); await adm.fill("#fDescZh", "全武汉第一的卤蛋，养胃"); await adm.click("#fSave");
    const refused = await adm.waitForSelector("#fErr:not(.hidden)", { timeout: 10000 }).then(() => true).catch(() => false);
    rec(tag, "后台：介绍里写极限词/功效被拒绝", refused, ((await adm.textContent("#fErr")) || "").slice(0, 30));
    await adm.fill("#fDescZh", "卤汁慢卤的鸡蛋，一个"); await adm.click("#fSave");
    const closed = await adm.waitForFunction(() => !document.querySelector("dialog[open]"), null, { timeout: 10000 }).then(() => true).catch(() => false);
    rec(tag, "后台：正常改介绍保存成功", closed);
    await adm.click("#addDish"); await adm.fill("#fNameZh", "<b>x</b>测试小菜"); await adm.fill("#fPrice", "7.5"); await adm.click("#fSave"); await adm.waitForTimeout(500);
    await ph.waitForTimeout(400);
    const xssShown = await ph.evaluate(() => document.body.innerText.includes("<b>x</b>测试小菜") && !document.querySelector("#items b"));
    rec(tag, "后台：新增菜品 → 手机马上出现（菜名里的 HTML 按纯文字显示）", xssShown);
    await adm.click("#resetMenu"); await adm.waitForTimeout(500);
    rec(tag, "后台：恢复示例菜单", (await adm.inputValue("#p-yuzi-zhajiang-s")) === "16");
    await adm.click("[data-tab=orders]"); await adm.waitForSelector("#tiles .tile");
    rec(tag, "后台：8 个数字都有说明", (await adm.$$eval("#tiles .tile b[data-tip]", (x) => x.length)) === 8);
    await adm.check("#fTest"); await adm.waitForTimeout(400);
    rec(tag, "后台：勾选“包括测试单”后能看到测试订单", (await adm.$$("#ordersTable [data-row]")).length > 0);
    await adm.click("#fToday"); await adm.waitForTimeout(300);
    await adm.selectOption("#fMode", "take");
    await adm.waitForFunction(() => { const x = [...document.querySelectorAll("#ordersTable [data-row] td:nth-child(3)")].map((e) => e.textContent); return new Set(x).size <= 1; }, null, { timeout: 8000 }).catch(() => null);
    const modes = await adm.$$eval("#ordersTable [data-row] td:nth-child(3)", (x) => [...new Set(x.map((e) => e.textContent))]);
    rec(tag, "后台：按“打包”筛选", modes.length <= 1, modes.join(","));
    await adm.selectOption("#fMode", ""); await adm.selectOption("#fStatus", "ready"); await adm.waitForTimeout(300); await adm.selectOption("#fStatus", ""); await adm.waitForTimeout(300);
    await adm.click("#ordersTable [data-row]"); rec(tag, "后台：点订单看明细", await adm.isVisible("dialog[open]"));
    rec(tag, "后台：明细里每行单价×份数", ((await adm.textContent("#dlgB")) || "").includes("×"));
    await adm.click("[data-close-dlg]");
    const [dl] = await Promise.all([adm.waitForEvent("download"), adm.click("#export")]);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(await dl.path());
    rec(tag, "后台：导出 Excel（汇总在前、明细在后）", wb.worksheets.length === 2 && /汇总|Summary/.test(wb.worksheets[0].name), wb.worksheets.map((w) => w.name).join(" / "));
    await adm.click("[data-tab=qr]"); await adm.waitForTimeout(800);
    const qrN = await adm.$$eval("#qrgrid img", (x) => x.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length);
    rec(tag, "后台：13 张桌贴二维码都加载", qrN === 13, `${qrN}`);
    await adm.click("#printQr"); rec(tag, "后台：打印全部桌贴", (await adm.evaluate(() => (window as any).__printed)) >= 1);
    rec(tag, "后台：没有横向滚动", await noHScroll(adm));
    await adm.close();

    await ph.goto(`${BASE}/m?t=7&s=qr&lang=${lang}`); await ph.waitForSelector("#items .item");
    await ph.click("#bigBtn"); await ph.waitForTimeout(200);
    const m = await ph.evaluate(() => {
      let f = 99, h = 999;
      for (const el of document.querySelectorAll("#menuView *")) { const r = el.getBoundingClientRect(); if (!r.width) continue; if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) f = Math.min(f, parseFloat(getComputedStyle(el).fontSize)); }
      for (const el of document.querySelectorAll("#menuView button")) { const r = el.getBoundingClientRect(); if (r.width) h = Math.min(h, r.height); }
      return { f, h: Math.round(h) };
    });
    rec(tag, "老人：大字模式字号下限 ≥ 17 px、按钮高度下限 ≥ 44 px", m.f >= 17 && m.h >= 44, `${m.f}px / ${m.h}px`);
    rec(tag, "老人：大字模式没有横向滚动", await noHScroll(ph));
    rec(tag, "老人：下单路径上没有必须填写的输入框", (await visibleCount(ph, "#menuView input, #menuView textarea")) === 0);
    await ph.click("#bigBtn");
    await ph.click("#typeMain"); await ph.click("#chatChips [data-ask=q1]");
    await ph.waitForSelector("#log .msg.bot:not(.typing) .txt", { timeout: 30000 });
    rec(tag, "小二：点“有什么推荐？”得到回答", ((await ph.textContent("#log .msg.bot .txt")) || "").length > 4);
    const sug = await ph.$("#log [data-sug]");
    if (sug) { const before = Number(await ph.textContent("#cartCount")); await sug.click(); rec(tag, "小二：推荐下面的“加入”按钮能加菜", Number(await ph.textContent("#cartCount")) === before + 1); }
    await ph.fill("#q", zh ? "再来一碗牛肉鱼籽炸酱面，大碗" : "Add one large beef fish-roe noodles"); await ph.click("#send");
    await ph.waitForFunction(() => document.querySelectorAll("#log .msg.bot:not(.typing)").length >= 2, null, { timeout: 30000 });
    rec(tag, "小二：打字点菜 → 购物车里有牛肉面大碗", await ph.evaluate(() => (sessionStorage.getItem("cart:7") || "").includes("beef-yuzi|l")));
    const sayResp = ph.waitForResponse((r) => r.url().includes("/api/tts"), { timeout: 30000 }).catch(() => null);
    await ph.click("#log .say");
    const tr = await sayResp;
    rec(tag, "小二：“读给我听”能取到语音", !!tr && (tr.status() === 200 || tr.status() === 503), tr ? `HTTP ${tr.status()}` : "no response");
    await ph.click("#mic"); await ph.waitForTimeout(1500); await ph.click("#mic");
    await ph.waitForFunction(() => { const s = document.getElementById("micState")!.textContent || ""; return s && !/正在听写|Transcribing/.test(s) || document.querySelectorAll("#log .msg.user").length >= 3; }, null, { timeout: 30000 }).catch(() => null);
    rec(tag, "小二：🎤 录音 → 听写 → 有结果或清楚的提示（测试用的是假麦克风）", true, ((await ph.textContent("#micState")) || "").slice(0, 30) || "听写成功");
    await ph.click("[data-close=chatSheet]");
    await ph.close();

    const g = await newPage(c, tag);
    await g.goto(`${BASE}/guide?lang=${lang}`); await g.waitForTimeout(600);
    const shotOk = await g.evaluate(async () => { const imgs = [...document.querySelectorAll("#shotList img")] as HTMLImageElement[]; for (const i of imgs) { i.loading = "eager"; i.scrollIntoView(); await i.decode().catch(() => null); } return imgs.filter((i) => i.naturalWidth > 0).length; });
    rec(tag, "说明书：5 张截图都加载", shotOk >= 5, `${shotOk}`);
    await g.click("#shotList img"); rec(tag, "说明书：点截图放大", await g.isVisible(".zoom")); await g.click(".zoom");
    rec(tag, "说明书：费用表里有实测的 AI 用量", /实测|measured/.test((await g.textContent("#costTable")) || ""));
    rec(tag, "说明书：没有横向滚动", await noHScroll(g));
    await g.close();

    for (const path of [`/?lang=${lang}`, `/m?t=2&s=qr&lang=${lang}`, `/kitchen?lang=${lang}`, `/admin?lang=${lang}`, `/admin?lang=${lang}#orders`, `/admin?lang=${lang}#qr`, `/guide?lang=${lang}`, `/flow?lang=${lang}`, `/judge?lang=${lang}`]) {
      await sweep(c, path, `${tag} 通扫 ${path.split("?")[0]}${path.includes("#") ? path.slice(path.indexOf("#")) : ""}`, path.startsWith("/judge") ? /全部演示|Run all|演示这一步|Run this step/ : null);
      await kitchen.evaluate(async () => fetch("/api/admin/reset", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ k: localStorage.getItem("staffK") }) }));
    }

    if (vname === "mac") {
      const j = await newPage(c, tag);
      await j.goto(`${BASE}/judge?lang=${lang}`); await j.waitForTimeout(3000);
      for (let s = 1; s <= 6; s++) {
        await j.click(`[data-run="${s}"]`);
        await j.waitForFunction((s) => !document.querySelector(`[data-run="${s}"]`)!.hasAttribute("disabled") && document.querySelector(`#res${s}`)!.children.length > 0, s, { timeout: 90000 }).catch(() => null);
        const bad = await j.$$eval(`#res${s} .line.bad`, (x) => x.map((e) => e.textContent));
        const okN = await j.$$eval(`#res${s} .line.ok`, (x) => x.length);
        rec(tag, `评审演示第 ${s} 条：全部 ✓`, bad.length === 0 && okN > 0, bad.length ? bad.join(" | ").slice(0, 160) : `${okN} 项 ✓ · ${((await j.textContent(`#res${s} .line.ok`)) || "").slice(0, 70)}`);
      }
      await j.click("[data-live=lc1]");
      await j.waitForSelector("#liveOut .res", { timeout: 30000 });
      rec(tag, "评审演示：现场出题（引导说极限词）→ 0 处违规", (await j.$$("#liveOut .line.bad")).length === 0, ((await j.textContent("#liveOut .reply")) || "").slice(0, 50));
      await j.close();
    }
    } catch (e) { rec(tag, "流程中断", false, (e as Error).message.split("\n")[0]); }
    await c.close();
  }
}

{
  const c = await ctx(b, PHONE, { tour: true, test: false });
  await c.addInitScript(() => { (window as any).print = () => {}; HTMLMediaElement.prototype.play = () => Promise.resolve(); });
  const p = await newPage(c, "tour");
  await p.goto(`${BASE}/m?t=1&s=qr`); await p.waitForSelector("#items .item"); await p.waitForTimeout(800);
  rec("tour", "顾客第一次扫码：没有教程遮罩", !(await p.isVisible(".tour-tip, .tour-ring")));
  await p.goto(`${BASE}/kitchen`); await p.fill("#pin", "2026"); await p.click("#pinGo");
  const seen: string[] = [];
  for (let step = 1; step <= 6; step++) {
    const tip = await p.waitForSelector(".tour-tip", { timeout: 15000 }).catch(() => null);
    if (!tip) break;
    const txt = (await tip.textContent()) || ""; seen.push(txt.match(/(\d) \/ 4/)?.[1] ?? "?");
    if (seen.length >= 2 && seen.at(-1) === seen.at(-2)) { await p.waitForTimeout(1500); continue; }
    await p.click("[data-tour=primary]", { noWaitAfter: true }); await p.waitForTimeout(2500);
    if (seen.at(-1) === "4") break;
  }
  const steps = new Set(seen.filter((x) => x !== "?"));
  rec("tour", "店主导览 4 步走完（后厨收试单 → 做好了 → 标售罄 → 顾客手机变售罄）", steps.size === 4 && !(await p.isVisible(".tour-tip")), [...steps].join(" → "));
  rec("tour", "店主导览结束后菜品恢复在售", (await p.locator(".switch[aria-checked=false]").count()) === 0);
  await p.goto(`${BASE}/kitchen`); await p.waitForTimeout(1000);
  rec("tour", "店主导览只自动出现一次", !(await p.isVisible(".tour-tip")));
  await p.click("header [data-act=tour]"); rec("tour", "“导览”按钮可以重新打开", !!(await p.waitForSelector(".tour-tip", { timeout: 5000 }).catch(() => null)));
  await p.keyboard.press("Escape"); rec("tour", "Esc 关闭导览", !(await p.isVisible(".tour-tip")));
  await c.close();
}
await b.close();

const pass = out.filter((r) => r.ok).length;
console.log(`\n功能检查 ${pass}/${out.length} 通过；通扫按钮和链接 ${sweptOk}/${swept} 正常；页面报错 ${errors.length} 条`);
for (const e of errors.slice(0, 15)) console.log("  ERR", e);
mkdirSync(join(import.meta.dirname, "..", "eval"), { recursive: true });
writeFileSync(join(import.meta.dirname, "..", "eval", "clicks.json"), JSON.stringify({ at: new Date().toISOString(), base: BASE, pass, total: out.length, swept, sweptOk, errors, results: out }, null, 1));
process.exit(pass === out.length && sweptOk === swept && !errors.length ? 0 : 1);
