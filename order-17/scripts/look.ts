import { launch, ctx, BASE, PHONE, MAC } from "./browser.ts";
import { mkdirSync } from "node:fs";
const out = process.argv[2] ?? "/tmp/claude-1001/o17look";
mkdirSync(out, { recursive: true });
const pages = ["/", "/m?t=3&s=qr", "/kitchen", "/admin", "/admin#orders", "/admin#qr", "/judge", "/guide"];
const b = await launch();
const errs: string[] = [];
for (const [name, opts] of [["mac", MAC], ["phone", PHONE]] as const) {
  for (const lang of ["zh", "en"]) {
    const c = await ctx(b, opts);
    const p = await c.newPage();
    p.on("console", (m) => m.type() === "error" && errs.push(`${name} ${p.url()}: ${m.text()}`));
    p.on("pageerror", (e) => errs.push(`${name} ${p.url()}: ${e.message}`));
    await p.goto(`${BASE}/kitchen`); await p.fill("#pin", "2026"); await p.click("#pinGo"); await p.waitForTimeout(500);
    for (const u of pages) {
      await p.goto("about:blank");
      await p.goto(`${BASE}${u}${u.includes("?") ? "&" : "?"}lang=${lang}`.replace(/(#\w+)\?lang=(\w+)/, "?lang=$2$1"));
      await p.waitForTimeout(u === "/judge" ? 3500 : 900);
      console.log(name, lang, u);
      await p.screenshot({ path: `${out}/${name}-${lang}-${u.replace(/[^a-z0-9]+/gi, "_") || "home"}.png`, fullPage: name === "phone" ? false : false });
    }
    await c.close();
  }
}
await b.close();
console.log(errs.length ? errs.join("\n") : "no console errors");
