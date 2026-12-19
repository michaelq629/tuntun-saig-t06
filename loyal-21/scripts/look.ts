import { launch, ctx, PHONE, MAC, BASE } from "./browser.ts";
const [path = "/", dev = "phone", lang = "zh", out = "/tmp/look.png", act = ""] = process.argv.slice(2);
const b = await launch();
try {
  const c = await ctx(b, dev === "mac" ? MAC : PHONE, { lang, tour: act === "tour" });
  const p = await c.newPage();
  const errs: string[] = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  await p.goto(`${BASE}${path}${path.includes("?") ? "&" : "?"}lang=${lang}`, { waitUntil: "networkidle" });
  if (act === "order-join" || act === "member" || act === "inbox") {
    await p.click(".addbtn >> nth=2"); await p.click("#openCart"); await p.waitForTimeout(500); await p.click("#placeOrder");
    await p.waitForSelector("#joinBtn"); if (act === "order-join") await p.waitForTimeout(300);
    if (act !== "order-join") { await p.click("#joinBtn"); await p.waitForSelector("#welcome"); await p.click("[data-consent=wechat]"); await p.waitForTimeout(400); }
    if (act === "member") { await p.click("[data-tab=Member]"); await p.selectOption("#bdM", "12"); await p.selectOption("#bdD", "20"); await p.click("#bdSave"); await p.waitForTimeout(3200); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200); }
    if (act === "inbox") {
      const key = await p.evaluate(() => localStorage.getItem("loyalKey"));
      const me = await (await c.request.get(`${BASE}/api/me`, { headers: { "x-member-key": key! } })).json();
      const k = (await (await c.request.post(`${BASE}/api/staff/login`, { data: { pin: "2026" } })).json()).k;
      await c.request.post(`${BASE}/api/admin/send`, { headers: { "x-staff-key": k }, data: { member: me.member.id, kind: "comeback", demo: true } });
      await p.click("[data-tab=Inbox]"); await p.waitForSelector(".msg");
    }
  }
  if (act.startsWith("admin")) {
    await p.waitForSelector("#pinGo"); await p.click("#pinGo"); await p.waitForSelector("#tileRep");
    if (act === "admin-mem") { await p.click("[data-atab=mem]"); await p.waitForSelector("[data-mid]"); await p.click("[data-mid] >> nth=0"); await p.waitForTimeout(600); }
    if (act === "admin-send") { await p.click("[data-atab=send]"); await p.waitForSelector("#sendBtn"); }
    if (act === "admin-counter") { await p.click("[data-atab=counter]"); await p.click("#cPick"); await p.waitForSelector("#cGo"); }
  }
  if (act.startsWith("judge-")) { await p.click(`[data-run="${act.slice(6)}"]`); await p.waitForFunction((id) => !(document.querySelector(`[data-run="${id}"]`) as HTMLButtonElement).disabled, act.slice(6), { timeout: 90000 }); await p.evaluate((id) => document.getElementById(`step${id}`)!.scrollIntoView(), act.slice(6)); }
  if (act === "tour") await p.waitForSelector(".tour-tip");
  await p.waitForTimeout(500);
  const m = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, small: [...document.querySelectorAll("body *")].filter((e) => e.childElementCount === 0 && (e as HTMLElement).offsetParent && e.textContent!.trim() && parseFloat(getComputedStyle(e).fontSize) < 12).length }));
  await p.screenshot({ path: out, fullPage: process.env.FULL === "1" });
  if (act.startsWith("judge-")) console.log(await p.evaluate((id) => document.getElementById(`res${id}`)!.innerText.slice(0, 3000), act.slice(6)));
  console.log(JSON.stringify({ path, dev, lang, act, ...m, hscroll: m.sw > m.iw, errs }));
} finally { await b.close(); }
