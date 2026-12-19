import { writeFileSync, mkdirSync } from "node:fs";
import { launch, ctx, PHONE, MAC, BASE } from "./browser.ts";

const [page = "/", lang = "zh", dev = "phone"] = process.argv.slice(2);
const STEP_TIMEOUT_MS = 120_000;
const b = await launch();
const report = { page, lang, dev, clicked: [] as { key: string; effect: string }[], noEffect: [] as string[], disabled: [] as string[], links: [] as { href: string; status: number }[], errors: [] as string[], hscroll: [] as string[], extra: {} as Record<string, unknown> };
try {
  const c = await ctx(b, dev === "mac" ? MAC : PHONE, { lang });
  const p = await c.newPage();
  p.on("pageerror", (e) => report.errors.push(String(e)));
  p.on("dialog", (d) => d.dismiss());
  let reqs = 0; p.on("request", () => reqs++);
  let downloads = 0; p.on("download", () => downloads++);
  const url = `${BASE}${page}?lang=${lang}`;
  if (page === "/m" && lang === "en") {
    const o = await (await c.request.post(`${BASE}/api/order`, { data: { lines: [{ itemId: "lu-egg", specId: "std", qty: 1 }], demo: true } })).json();
    const j = await (await c.request.post(`${BASE}/api/join`, { data: { claim: o.claim, demo: true } })).json();
    await c.request.post(`${BASE}/api/me/consent`, { headers: { "x-member-key": j.key }, data: { ch: "wechat", on: true } });
    const k = (await (await c.request.post(`${BASE}/api/staff/login`, { data: { pin: "2026" } })).json()).k;
    await c.request.post(`${BASE}/api/admin/send`, { headers: { "x-staff-key": k }, data: { member: j.member.id, demo: true } });
    await c.addInitScript((key) => { if (location.protocol.startsWith("http")) localStorage.setItem("loyalKey", key); }, j.key);
    report.extra.startAs = `member ${j.member.code} with 1 message`;
  }
  await p.goto(url, { waitUntil: "networkidle" });
  if (page === "/admin") { await p.click("#pinGo"); await p.waitForSelector("#tileRep"); }
  const done = new Set<string>();
  const SKIP = '[data-act=lang], [data-act=tour], a.brand';
  const scan = () => p.evaluate((skip) => {
    const out: { key: string; tag: string; disabled: boolean; href: string | null; ext: boolean; pressed: boolean }[] = [];
    const rows = [...document.querySelectorAll("tr.click")].slice(0, 3);
    const els = [...document.querySelectorAll("button, a[href], [role=switch]"), ...rows] as HTMLElement[];
    els.forEach((el) => {
      if (el.closest("iframe") || el.matches(skip)) return;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(el).visibility === "hidden" || el.closest("[hidden]")) return;
      const attrs = [...el.attributes].filter((a) => a.name.startsWith("data-") && !["data-tip", "data-i", "data-i-aria", "data-i-tip"].includes(a.name)).map((a) => `${a.name}=${a.value.slice(0, 30)}`).join(",");
      const key = `${el.tagName}#${el.id}|${attrs}|${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 24)}`;
      const a = el as HTMLAnchorElement;
      out.push({ key, pressed: el.getAttribute("aria-pressed") === "true", tag: el.tagName, disabled: (el as HTMLButtonElement).disabled === true, href: el.tagName === "A" ? a.getAttribute("href") : null, ext: el.tagName === "A" && (a.target === "_blank" || !a.href.startsWith(location.origin) || a.pathname !== location.pathname) });
    });
    return out;
  }, SKIP);
  const sig = () => p.evaluate(() => `${location.href}|${document.body.innerHTML.length}|${[...document.querySelectorAll("[aria-checked],[aria-pressed],[aria-expanded]")].map((e) => e.getAttribute("aria-checked") ?? e.getAttribute("aria-pressed") ?? e.getAttribute("aria-expanded")).join("")}|${document.querySelectorAll("dialog[open]").length}|${scrollY}`);
  let guard = 0;
  for (;;) {
    if (++guard > 160) break;
    let list = (await scan()).filter((x) => !done.has(x.key));
    if (!list.length) {
      await p.keyboard.press("Escape"); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close()));
      for (const sel of await p.$$("[data-tab], [data-atab]")) {
        if (!(await sel.isVisible())) continue;
        const tabClicked = await sel.click({ timeout: 3000 }).then(() => true, () => false);
        if (!tabClicked) continue;
        await p.waitForTimeout(500);
        list = (await scan()).filter((x) => !done.has(x.key));
        if (list.length) break;
      }
      if (!list.length) break;
    }
    list.sort((a, b2) => Number(a.key.includes("data-dec=")) - Number(b2.key.includes("data-dec=")));
    const x = list[0]; done.add(x.key);
    if (x.disabled) { report.disabled.push(x.key); continue; }
    if (x.tag === "A" && x.href && !x.href.startsWith("#") && !x.href.startsWith("/api/") && x.ext) {
      const abs = new URL(x.href, url).href;
      const st = abs.startsWith(BASE) ? (await c.request.get(abs)).status() : 200;
      report.links.push({ href: x.href, status: st });
      continue;
    }
    const before = await sig(); const r0 = reqs, d0 = downloads;
    try {
      const handle = await p.evaluateHandle((key) => {
        const els = [...document.querySelectorAll("button, a[href], tr.click, [role=switch]")] as HTMLElement[];
        return els.find((el) => { const attrs = [...el.attributes].filter((a) => a.name.startsWith("data-") && !["data-tip", "data-i", "data-i-aria", "data-i-tip"].includes(a.name)).map((a) => `${a.name}=${a.value.slice(0, 30)}`).join(","); return `${el.tagName}#${el.id}|${attrs}|${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 24)}` === key; }) ?? null;
      }, x.key);
      const el = handle.asElement();
      if (!el) { report.noEffect.push(`${x.key} (gone)`); continue; }
      await el.scrollIntoViewIfNeeded();
      await el.click({ timeout: 3000 }).catch(async () => { await p.keyboard.press("Escape"); await p.waitForTimeout(300); await el.click({ timeout: 3000 }); });
    } catch (e) { report.noEffect.push(`${x.key} (click failed: ${String(e).slice(0, 80)})`); continue; }
    await p.waitForTimeout(450);
    await p.waitForFunction(() => ![...document.querySelectorAll("button")].some((b) => /正在演示|Running/.test(b.textContent || "")), null, { timeout: STEP_TIMEOUT_MS }).catch(() => report.noEffect.push(`${x.key} (still running after ${STEP_TIMEOUT_MS / 1000} s)`));
    const after = await sig();
    const wasCurrent = /data-(a)?tab=/.test(x.key) && before.includes("|") && await p.evaluate((k) => { const v = k.match(/data-a?tab=([^,|]+)/)?.[1]; return !!v && document.querySelector(`[data-tab="${v}"][aria-pressed=true], [data-atab="${v}"][aria-pressed=true]`) !== null; }, x.key);
    const effect = after !== before ? "dom" : reqs > r0 ? "request" : downloads > d0 ? "download" : wasCurrent || x.pressed ? "already-selected" : "";
    if (effect) report.clicked.push({ key: x.key, effect }); else report.noEffect.push(x.key);
    if (!p.url().startsWith(url.split("?")[0])) { report.clicked.at(-1)!.effect = `navigated ${p.url().replace(BASE, "")}`; await p.goto(url, { waitUntil: "networkidle" }); if (page === "/admin" && await p.$("#pinGo")) { await p.click("#pinGo"); await p.waitForSelector("#tileRep"); } }
    const hs = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    if (hs) report.hscroll.push(x.key);
  }
  const t0 = await p.evaluate(() => document.body.innerText.slice(0, 2000));
  await p.click("[data-act=lang]");
  await p.waitForTimeout(500);
  const t1 = await p.evaluate(() => ({ text: document.body.innerText.slice(0, 2000), lang: document.documentElement.lang, cjk: (document.body.innerText.match(/[一-鿿]/g) || []).length, latin: (document.body.innerText.match(/[A-Za-z]/g) || []).length }));
  report.extra.lang = { changed: t0 !== t1.text, htmlLang: t1.lang, cjk: t1.cjk, latin: t1.latin };
  if (await p.$("[data-act=tour]")) {
    await p.goto(url, { waitUntil: "networkidle" });
    await p.click("[data-act=tour]");
    await p.waitForSelector(".tour-tip", { timeout: 8000 }).then(() => (report.extra.tour = "tip shown"), () => (report.extra.tour = "NO TIP"));
  }
} catch (e) { report.errors.push(`FATAL ${String(e).slice(0, 300)}`); }
finally { await b.close(); }
mkdirSync(new URL("../eval/", import.meta.url), { recursive: true });
const name = `clicks-${page.replace(/\W+/g, "") || "home"}-${lang}-${dev}`;
writeFileSync(new URL(`../eval/${name}.json`, import.meta.url), JSON.stringify(report, null, 1));
const badLinks = report.links.filter((l) => l.status !== 200);
console.log(`${name}: clicked ${report.clicked.length}, noEffect ${report.noEffect.length}, disabled ${report.disabled.length}, links ${report.links.length} (bad ${badLinks.length}), errors ${report.errors.length}, hscroll ${report.hscroll.length}, lang ${JSON.stringify(report.extra.lang)}, tour ${report.extra.tour ?? "-"}`);
if (report.noEffect.length) console.log("  noEffect:", report.noEffect.join(" ; "));
if (report.errors.length) console.log("  errors:", report.errors.join(" ; "));
if (badLinks.length) console.log("  badLinks:", JSON.stringify(badLinks));
