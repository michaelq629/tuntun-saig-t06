import { launch, ctx, PHONE, MAC, BASE } from "./browser.ts";
const [lang = "zh", dev = "phone"] = process.argv.slice(2);
const b = await launch();
const out: string[] = []; let fail = 0; let currentStep = 0; let currentUrl = "";
try {
  const c = await ctx(b, dev === "mac" ? MAC : PHONE, { lang, tour: true });
  const p = await c.newPage();
  p.on("pageerror", (e) => { fail++; out.push(`pageerror ${e}`); });
  await p.goto(`${BASE}/admin?lang=${lang}`, { waitUntil: "networkidle" });
  if (await p.$("#pinGo")) { await p.click("#pinGo"); }
  for (let n = 1; n <= 3; n++) {
    currentStep = n; currentUrl = p.url();
    await p.waitForFunction((k) => document.querySelector(".tour-tip")?.textContent?.includes(` ${k} / 3`), n, { timeout: 15000 });
    await p.waitForTimeout(400);
    const g = await p.evaluate(() => {
      const tip = document.querySelector(".tour-tip")!.getBoundingClientRect(), ring = document.querySelector(".tour-ring")!.getBoundingClientRect();
      const overlap = !(tip.bottom <= ring.top + 4 || tip.top >= ring.bottom - 4 || tip.right <= ring.left + 4 || tip.left >= ring.right - 4);
      return { inView: tip.left >= 0 && tip.right <= innerWidth && tip.top >= 0 && tip.bottom <= innerHeight, overlap, text: document.querySelector(".tour-tip")!.textContent!.slice(0, 40) };
    });
    const ok = g.inView && !g.overlap;
    if (!ok) fail++;
    out.push(`${ok ? "PASS" : "FAIL"} step ${n} ${p.url().replace(BASE, "")} inView=${g.inView} overlap=${g.overlap} "${g.text}"`);
    if (n < 3) await p.click(".tour-tip [data-tour=next]");
    else await p.click(".tour-tip [data-tour=finish]");
  }
  await p.goto(`${BASE}/admin?lang=${lang}`, { waitUntil: "networkidle" });
  if (await p.$("#pinGo")) { await p.click("#pinGo"); await p.waitForSelector("#tileRep"); }
  await p.waitForTimeout(800);
  const again = await p.$(".tour-tip");
  if (again) fail++;
  out.push(`${again ? "FAIL" : "PASS"} after finishing, the tour does not pop up again`);
  await p.click("[data-act=tour]");
  const replay = await p.waitForSelector(".tour-tip", { timeout: 5000 }).then(() => true, () => false);
  if (!replay) fail++;
  out.push(`${replay ? "PASS" : "FAIL"} “${lang === "en" ? "Tour" : "导览"}” replays it`);
} catch (e) { fail++; out.push(`FATAL at step ${currentStep} (${currentUrl}) ${String(e).slice(0, 200)}`); }
finally { await b.close(); }
console.log(`tour ${lang} ${dev}: ${fail ? "FAIL" : "PASS"}\n  ${out.join("\n  ")}`);
process.exit(fail ? 1 : 0);
