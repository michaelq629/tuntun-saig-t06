import { chromium, type Browser, type BrowserContextOptions } from "playwright-core";
import { existsSync, readdirSync, readFileSync } from "node:fs";
export function findChrome(): string | undefined {
  if (process.env.CHROME) return process.env.CHROME;
  const root = `${process.env.HOME}/.cache/ms-playwright`;
  if (!existsSync(root)) return undefined;
  for (const d of readdirSync(root).filter((d) => d.startsWith("chromium-")).sort().reverse()) {
    for (const sub of ["chrome-linux64", "chrome-linux"]) { const p = `${root}/${d}/${sub}/chrome`; if (existsSync(p)) return p; }
  }
  for (const d of readdirSync(root).filter((d) => d.startsWith("chromium_headless_shell-")).sort().reverse()) {
    const p = `${root}/${d}/chrome-headless-shell-linux64/chrome-headless-shell`; if (existsSync(p)) return p;
  }
}
export const BASE = (process.env.BASE ?? "http://localhost:5772").replace(/\/$/, "");
export const TEST_KEY = (() => { try { return readFileSync(process.env.ORDER17_TEST_KEY_FILE ?? "", "utf8").trim(); } catch { return ""; } })();
export const launch = () => chromium.launch({ executablePath: findChrome(), headless: true, args: ["--disable-gpu", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
export const PHONE: BrowserContextOptions = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
export const MAC: BrowserContextOptions = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
export async function ctx(browser: Browser, opts: BrowserContextOptions, { tour = false, test = true } = {}) {
  const c = await browser.newContext(opts);
  const origin = new URL(BASE).origin;
  if (test) await c.route((u) => u.origin === origin, (route) => route.continue({ headers: { ...route.request().headers(), "x-order17-test": TEST_KEY } }));
  if (!tour) await c.addInitScript(() => { try { localStorage.setItem("tourDone", "1"); } catch { return; } });
  return c;
}
