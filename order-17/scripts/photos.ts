import { launch, ctx, BASE, PHONE, MAC } from "./browser.ts";
const S = process.env.SHOTS_DIR; const res: [string, boolean, string][] = [];
const rec = (n: string, ok: boolean, info = "") => { res.push([n, ok, info]); console.log(`${ok ? "PASS" : "FAIL"} ${n} ${info}`); };
const k = (await (await fetch(`${BASE}/api/staff/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: "2026" }) })).json()).k;
const post = (path: string, body: object) => fetch(`${BASE}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ k, ...body }) }).then((r) => r.json());
await post("/api/admin/reset", {});
const b = await launch(); const errs: string[] = [];
const loaded = (p: any, sel: string) => p.waitForFunction((s: string) => { const xs = [...document.querySelectorAll(s)] as HTMLImageElement[]; xs.forEach((i) => (i.loading = "eager")); return xs.length > 0 && xs.every((i) => i.complete); }, sel, { timeout: 20000 }).then(() => p.$$eval(sel, (xs: HTMLImageElement[]) => ({ n: xs.length, ok: xs.filter((i) => i.naturalWidth > 0).length })));
{
  const c = await ctx(b, PHONE); await c.addInitScript(() => { localStorage.setItem("lang", "zh"); });
  const p = await c.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${BASE}/m?t=1&s=qr&demo=1`); await p.waitForSelector("#items .item");
  const items = await loaded(p, "#items .item .pic img");
  rec("菜单：18 道菜每道都有实拍图且加载成功", items.n === 18 && items.ok === 18, JSON.stringify(items));
  const quick = await loaded(p, "#quick .qcard .pic img");
  rec("店长推荐卡片：图都加载", quick.n > 0 && quick.ok === quick.n, JSON.stringify(quick));
  rec("手机无横向滚动", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await p.click('#items [data-item="set-duo"] [data-add]'); await p.click("#openCart");
  const cart = await loaded(p, "#cartLines .cline .pic img");
  rec("购物车：每行带菜品图", cart.n === 1 && cart.ok === 1, JSON.stringify(cart));
  await p.click('[data-close="cartSheet"]');
  await p.evaluate(() => (window as any).openChat());
  await p.evaluate(() => (window as any).send("有什么推荐？"));
  const sug = await p.waitForSelector("#log .dish-sug .pic img", { timeout: 30000 }).then(() => loaded(p, "#log .dish-sug .pic img")).catch(() => null);
  rec("服务员推荐的菜品按钮带图", !!sug && sug.ok === sug.n, JSON.stringify(sug));
  if (S) await p.screenshot({ path: `${S}/photo-chat-chips.png` });
  await c.close();
}
{
  const c = await ctx(b, PHONE); await c.addInitScript(() => { localStorage.setItem("lang", "zh"); });
  await c.route("**/dishes/lu-egg.webp*", (r) => r.fulfill({ status: 404, body: "" }));
  const p = await c.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${BASE}/m?t=1&s=qr&demo=1`); await p.waitForSelector("#items .item");
  await p.$eval('#items [data-item="lu-egg"]', (e) => e.scrollIntoView());
  const fb = await p.waitForFunction(() => { const pic = document.querySelector('#items [data-item="lu-egg"] .pic')!; return !pic.querySelector("img") && pic.querySelector(".ph")!.textContent === "卤"; }, null, { timeout: 10000 }).then(() => true).catch(() => false);
  rec("图片加载失败 → 换成菜名首字占位，不显示破图", fb);
  await p.$eval('#items [data-item="lu-egg"]', (e) => e.scrollIntoView({ block: "center" })); if (S) await p.screenshot({ path: `${S}/photo-fallback.png` });
  await c.close();
}
{
  const c = await ctx(b, MAC); await c.addInitScript((key) => { localStorage.setItem("staffK", key); localStorage.setItem("tourDone", "1"); localStorage.setItem("lang", "zh"); }, k);
  const a = await c.newPage(); a.on("pageerror", (e) => errs.push(e.message));
  await a.goto(`${BASE}/admin?demo=1#menu`); await a.waitForSelector(".mrow");
  const rows = await loaded(a, ".mrow .pic img");
  rec("后台菜单：每行带实拍图", rows.n === 18 && rows.ok === 18, JSON.stringify(rows));
  await a.click('[data-edit="cucumber"]');
  rec("后台改菜：表单里没有“图标”emoji 输入框", !(await a.$("#fEmoji")));
  await a.fill("#fDesc", "蒜泥和醋拌的，清爽"); await a.click("#fSave");
  rec("后台改菜：保存成功", await a.waitForFunction(() => !document.querySelector("dialog[open]"), null, { timeout: 15000 }).then(() => true).catch(() => false));
  const m1 = await (await fetch(`${BASE}/api/menu`)).json();
  rec("改菜后照片还在", (m1.items.find((i: any) => i.id === "cucumber")?.photo || "").startsWith("/dishes/cucumber.webp"));
  await a.click("#addDish"); await a.fill("#fName", "酸梅汤"); await a.fill("#fPrice", "5"); await a.click("#fSave");
  await a.waitForFunction(() => !document.querySelector("dialog[open]"), null, { timeout: 15000 }).catch(() => null);
  const m2 = await (await fetch(`${BASE}/api/menu`)).json(); const nd = m2.items.find((i: any) => i.name.zh === "酸梅汤");
  rec("新增菜品：没有照片字段，也没有 emoji", !!nd && !nd.photo && !("emoji" in nd), JSON.stringify(nd && { id: nd.id, photo: nd.photo }));
  const ph = await a.$eval(`.mrow[data-id="${nd.id}"] .pic`, (e) => ({ img: !!e.querySelector("img"), ch: e.querySelector(".ph")!.textContent }));
  rec("新增菜品：后台显示干净的首字占位", !ph.img && ph.ch === "酸", JSON.stringify(ph));
  await a.$eval(`.mrow[data-id="${nd.id}"]`, (e) => e.scrollIntoView({ block: "center" })); if (S) await a.screenshot({ path: `${S}/photo-admin-new.png` });
  const c2 = await ctx(b, PHONE); const p = await c2.newPage(); await p.goto(`${BASE}/m?t=1&s=qr&demo=1&lang=zh`); await p.waitForSelector(`#items [data-item="${nd.id}"]`);
  const pp = await p.$eval(`#items [data-item="${nd.id}"] .pic`, (e) => ({ img: !!e.querySelector("img"), ch: e.querySelector(".ph")!.textContent }));
  rec("新增菜品：顾客菜单显示首字占位", !pp.img && pp.ch === "酸", JSON.stringify(pp));
  await p.$eval(`#items [data-item="${nd.id}"]`, (e) => e.scrollIntoView({ block: "center" })); if (S) await p.screenshot({ path: `${S}/photo-phone-new.png` });
  await c2.close(); await c.close();
}
await post("/api/admin/reset", {});
rec("0 页面报错", errs.length === 0, errs.join(" | "));
await b.close();
const bad = res.filter((r) => !r[1]); console.log(`${res.length - bad.length}/${res.length} passed`); process.exit(bad.length ? 1 : 0);
