import { chromium, type Browser, type BrowserContextOptions } from "playwright-core";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { execSync } from "node:child_process";
function findChrome(): string | undefined {
  if (process.env.CHROME) return process.env.CHROME;
  const root = `${process.env.HOME}/.cache/ms-playwright`;
  if (!existsSync(root)) return undefined;
  for (const d of readdirSync(root).filter((d) => d.startsWith("chromium_headless_shell-")).sort().reverse()) {
    const p = `${root}/${d}/chrome-headless-shell-linux64/chrome-headless-shell`; if (existsSync(p)) return p;
  }
  for (const d of readdirSync(root).filter((d) => d.startsWith("chromium-")).sort().reverse()) { const p = `${root}/${d}/chrome-linux64/chrome`; if (existsSync(p)) return p; }
}
export const BASE = (process.env.BASE ?? "http://localhost:5778").replace(/\/$/, "");
export const TEST_KEY = (() => { try { return readFileSync(process.env.LOYAL_TEST_KEY_FILE ?? `${process.env.HOME}/tuntun-public/data/loyal21-test-key`, "utf8").trim(); } catch { return ""; } })();
export async function memGuard(minGb = 4) {
  for (let i = 0; i < 60; i++) {
    const kb = Number(execSync("awk '/MemAvailable/{print $2}' /proc/meminfo").toString().trim());
    if (kb / 1048576 >= minGb) return;
    console.error(`waiting for memory: ${(kb / 1048576).toFixed(1)} GB available`);
    await new Promise((r) => setTimeout(r, 10000));
  }
  throw new Error("not enough memory");
}
export async function launch() { await memGuard(); return chromium.launch({ executablePath: findChrome(), headless: true, args: ["--disable-gpu", "--disable-dev-shm-usage", "--no-zygote", "--renderer-process-limit=2"] }); }
export const PHONE: BrowserContextOptions = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
export const MAC: BrowserContextOptions = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
export async function ctx(browser: Browser, opts: BrowserContextOptions, { tour = false, test = true, lang = "zh" } = {}) {
  const c = await browser.newContext(opts);
  const origin = new URL(BASE).origin;
  if (test) await c.route((u) => u.origin === origin, (route) => route.continue({ headers: { ...route.request().headers(), "x-loyal-test": TEST_KEY } }));
  await c.addInitScript(([tourOn, l]) => { if (!location.protocol.startsWith("http")) return; if (!tourOn) localStorage.setItem("tourDone21", "1"); localStorage.setItem("lang", l as string); }, [tour, lang]);
  return c;
}
