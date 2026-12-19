import { launch, ctx, BASE, PHONE, MAC } from "./browser.ts";
const OUT = process.argv[2] ?? "shots/firstrun";
const b = await launch();
const results: string[] = [];
const rec = (name: string, ok: boolean, note = "") => results.push(`${ok ? "PASS" : "FAIL"} ${name}${note ? ` (${note})` : ""}`);
try {
  for (const [vn, vp] of [["1440", MAC], ["390", PHONE]] as const) for (const lang of ["zh", "en"]) {
    const c = await ctx(b, vp, { tour: true }); const p = await c.newPage();
    await p.goto(`${BASE}/?lang=${lang}`); await p.waitForSelector("#qrImg"); await p.waitForTimeout(600);
    rec(`home ${vn} ${lang}: no tour, three view cards`, !(await p.isVisible(".tour-tip")) && (await p.isVisible("#roleCustomer")) && (await p.isVisible("#roleKitchen")) && (await p.isVisible("#roleOwner")));
    rec(`home ${vn} ${lang}: no horizontal scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.screenshot({ path: `${OUT}/home-${vn}-${lang}.png`, fullPage: true });
    await c.close();
  }
  for (const lang of ["zh", "en"]) {
    const c = await ctx(b, PHONE, { tour: true }); const p = await c.newPage();
    await p.goto(`${BASE}/m?t=1&s=qr&lang=${lang}`); await p.waitForSelector("#items .item"); await p.waitForTimeout(800);
    rec(`/m first scan ${lang}: no tour overlay`, !(await p.isVisible(".tour-tip, .tour-ring")));
    await p.screenshot({ path: `${OUT}/m-first-390-${lang}.png` });
    await c.close();
  }
  for (const [vn, vp] of [["1440", MAC], ["390", PHONE]] as const) {
    const lang = vn === "1440" ? "zh" : "en";
    const c = await ctx(b, vp, { tour: true, test: false }); const p = await c.newPage();
    await p.goto(`${BASE}/kitchen?lang=${lang}`); await p.fill("#pin", "2026"); await p.click("#pinGo");
    await p.waitForSelector(".tour-tip"); await p.waitForTimeout(500);
    await p.screenshot({ path: `${OUT}/owner-${vn}-1-kitchen.png` });
    await p.click("[data-tour=primary]");
    await p.waitForFunction(() => /2 \/ 5/.test(document.querySelector(".tour-tip")?.textContent ?? ""), null, { timeout: 15000 }); await p.waitForTimeout(500);
    rec(`owner tour ${vn}: test order arrives on kitchen`, await p.isVisible(".ticket"));
    await p.screenshot({ path: `${OUT}/owner-${vn}-2-ready.png` });
    await p.click("[data-tour=primary]");
    await p.waitForURL(/\/admin/); await p.waitForSelector(".tour-phone iframe"); await p.waitForTimeout(2500);
    await p.screenshot({ path: `${OUT}/owner-${vn}-3-soldout.png` });
    await p.click("[data-tour=primary]");
    await p.waitForFunction(() => /4 \/ 5/.test(document.querySelector(".tour-tip")?.textContent ?? ""), null, { timeout: 10000 });
    await p.frameLocator(".tour-phone iframe").locator(".item.out").first().waitFor({ timeout: 10000 }).catch(() => null);
    const phoneShowsSold = await p.frameLocator(".tour-phone iframe").locator(".item.out").count();
    rec(`owner tour ${vn}: customer phone shows sold out`, phoneShowsSold > 0);
    await p.screenshot({ path: `${OUT}/owner-${vn}-4-phone.png` });
    await p.click("[data-tour=primary]");
    await p.waitForFunction(() => /5 \/ 5/.test(document.querySelector(".tour-tip")?.textContent ?? ""), null, { timeout: 10000 }); await p.waitForTimeout(500);
    rec(`owner tour ${vn}: step 5 points at the owner's-pick toggles`, (await p.isVisible("#menuList .rec-chip")) && /店长推荐|Owner's pick/.test((await p.textContent(".tour-tip")) ?? ""));
    await p.screenshot({ path: `${OUT}/owner-${vn}-5-picks.png` });
    await p.click("[data-tour=primary]"); await p.waitForTimeout(1500);
    rec(`owner tour ${vn}: finish restores dish and closes`, !(await p.isVisible(".tour-tip")) && (await p.locator(".switch[aria-checked=false]").count()) === 0);
    await p.goto(`${BASE}/kitchen?lang=${lang}`); await p.waitForTimeout(800);
    rec(`owner tour ${vn}: does not auto-run a second time`, !(await p.isVisible(".tour-tip")));
    await p.click("header [data-act=tour]"); await p.waitForSelector(".tour-tip");
    rec(`owner tour ${vn}: Tour button reopens it`, true);
    await p.keyboard.press("Escape");
    rec(`owner tour ${vn}: Esc closes it`, !(await p.isVisible(".tour-tip")));
    await c.close();
  }
  {
    const c = await ctx(b, MAC, { test: false }); const p = await c.newPage();
    await p.goto(`${BASE}/flow?view=3&lang=en`); await p.waitForSelector("#startBtn");
    if (await p.isVisible("#pinRow")) await p.fill("#pin", "2026");
    await p.click("#startBtn");
    const phone = p.frameLocator("#phoneFrame"), kitchen = p.frameLocator("#kitchenFrame"), owner = p.frameLocator("#ownerFrame");
    await phone.locator("#items .item").first().waitFor({ timeout: 15000 });
    rec("flow view=3: three panes, phone iframe has menu", (await p.isVisible("#ownerFrame")) && (await phone.locator("#items .item").count()) > 0);
    await kitchen.locator("#conn.on").waitFor({ timeout: 10000 });
    await owner.locator("#ownerConn.on").waitFor({ timeout: 10000 });
    await p.screenshot({ path: `${OUT}/flow-1440-en.png` });
    await phone.locator("#quick [data-add]").first().click(); await phone.locator("#openCart").click(); await phone.locator("#placeOrder").click();
    await phone.locator("#doneView:not([hidden])").waitFor({ timeout: 10000 });
    const no = (await phone.locator("#doneNo").textContent())?.trim() ?? "";
    const ticket = kitchen.locator(`.ticket[data-no="${no}"]`);
    const arrived = await ticket.waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
    rec("flow: order placed on the phone appears on the kitchen screen", arrived, `#${no}`);
    const id = (await ticket.getAttribute("data-id").catch(() => "")) ?? "";
    rec("flow: the owner's Today list shows it too", await owner.locator(`[data-live="${id}"]`).waitFor({ timeout: 10000 }).then(() => true).catch(() => false));
    await ticket.locator("[data-op=start]").click();
    rec("flow: Start on the kitchen → phone shows cooking", await phone.locator("#progress li:nth-child(2).on").waitFor({ timeout: 10000 }).then(() => true).catch(() => false));
    rec("flow: Start on the kitchen → owner row shows cooking", await owner.locator(`[data-live="${id}"][data-status="cooking"]`).waitFor({ timeout: 10000 }).then(() => true).catch(() => false));
    await p.screenshot({ path: `${OUT}/flow-1440-en-ordered.png` });
    await p.click("[data-view='2']");
    rec("flow: switching to two screens hides the owner pane", !(await p.isVisible("#ownerFrame")) && new URL(p.url()).searchParams.get("view") === "2");
    await p.click("#clearDemo");
    rec("flow: Clear demo orders removes the ticket", await ticket.waitFor({ state: "detached", timeout: 10000 }).then(() => true).catch(() => false));
    await c.close();
  }
} finally { await b.close(); }
console.log(results.join("\n"));
console.log(`${results.filter((r) => r.startsWith("PASS")).length}/${results.length} passed`);
