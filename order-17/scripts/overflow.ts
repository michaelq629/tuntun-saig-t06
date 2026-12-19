import { launch, ctx, BASE, PHONE, MAC } from "./browser.ts";
const pages = (process.argv[2] ?? "/,/m?t=1&s=qr,/kitchen,/admin,/admin#orders,/admin#qr,/judge,/guide").split(",");
const b = await launch();
let bad = 0;
for (const [vn, vp] of [["phone", PHONE], ["mac", MAC]] as const) for (const lang of ["zh", "en"]) {
  const c = await ctx(b, vp); const p = await c.newPage();
  await p.goto(`${BASE}/kitchen`); if (await p.$("#pin")) { await p.fill("#pin", "2026"); await p.click("#pinGo"); }
  for (const u of pages) {
    await p.goto("about:blank");
    const [path, hash] = u.split("#");
    await p.goto(`${BASE}${path}${path.includes("?") ? "&" : "?"}lang=${lang}${hash ? "#" + hash : ""}`); await p.waitForTimeout(u.startsWith("/judge") ? 2500 : 900);
    const r = await p.evaluate((W) => {
      const out: string[] = [], small: string[] = [], low: string[] = [];
      for (const el of document.querySelectorAll("body *")) {
        const e = el as HTMLElement; if (!e.offsetParent && getComputedStyle(e).position !== "fixed") continue;
        const rc = e.getBoundingClientRect(); if (!rc.width) continue;
        if (rc.right > W + 1 && !e.closest(".scroll-x, .chat-chips, .cats, iframe")) out.push(`${e.tagName}.${e.className}#${e.id} right=${Math.round(rc.right)} "${(e.textContent || "").trim().slice(0, 25)}"`);
        if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) { const f = parseFloat(getComputedStyle(e).fontSize); if (f < 12) small.push(`${f}px ${e.tagName}.${e.className} "${(e.textContent || "").trim().slice(0, 15)}"`); }
        if ((e.tagName === "BUTTON" || (e.tagName === "A" && e.classList.contains("btn"))) && rc.height < 43.5 && !e.closest(".tk-btns")) low.push(`${Math.round(rc.height)}px ${e.tagName}.${e.className} "${(e.textContent || e.getAttribute("aria-label") || "").trim().slice(0, 15)}"`);
      }
      return { sw: document.documentElement.scrollWidth, W, out: out.slice(0, 8), small: [...new Set(small)].slice(0, 6), low: [...new Set(low)].slice(0, 8) };
    }, vp.viewport!.width);
    const issues = (r.sw > r.W + 1 ? 1 : 0) + r.small.length + r.low.length;
    if (issues) { bad++; console.log(`\n${vn} ${lang} ${u}: scrollWidth ${r.sw}/${r.W}`); for (const x of [...r.out, ...r.small, ...r.low]) console.log("   ", x); }
  }
  await c.close();
}
await b.close();
console.log(bad ? `\n${bad} page(s) with issues` : "all pages clean");
