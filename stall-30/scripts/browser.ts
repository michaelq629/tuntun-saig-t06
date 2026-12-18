// One place to launch Chromium for the scripts: the cached build, or $CHROME.
import { chromium } from "playwright-core";
import { existsSync, readdirSync } from "node:fs";
function findChrome(): string | undefined {
  if (process.env.CHROME) return process.env.CHROME;
  const root = `${process.env.HOME}/.cache/ms-playwright`;
  if (!existsSync(root)) return undefined;
  for (const d of readdirSync(root).filter((d) => d.startsWith("chromium-")).sort().reverse()) {
    for (const sub of ["chrome-linux64", "chrome-linux"]) {
      const p = `${root}/${d}/${sub}/chrome`;
      if (existsSync(p)) return p;
    }
  }
}
export const launch = () => chromium.launch({ executablePath: findChrome(), headless: true, args: ["--disable-gpu", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });

// A browser context for automated checks: its shops and questions are flagged as test traffic (kept out of the
// organiser's numbers), and the first-visit tour is marked as seen unless the test is about the tour.
import type { Browser, BrowserContextOptions } from "playwright-core";
import { readFileSync } from "node:fs";
// The secret that marks test traffic (outside the repo; the server reads the same file).
export const TEST_KEY = (() => { try { return readFileSync(process.env.STALL_TEST_KEY_FILE ?? `${process.env.HOME}/tuntun-public/data/stall-test-key`, "utf8").trim(); } catch { return ""; } })();
export async function testContext(browser: Browser, opts: BrowserContextOptions, { tour = false } = {}) {
  const ctx = await browser.newContext(opts);
  // The secret goes only to our own server, never to third parties (e.g. the analytics beacon the tunnel injects).
  const origin = new URL(process.env.BASE ?? "http://localhost:5730").origin;
  await ctx.route((u) => u.origin === origin, (route) => route.continue({ headers: { ...route.request().headers(), "x-stall-test": TEST_KEY } }));
  if (!tour) await ctx.addInitScript(() => { try { localStorage.setItem("tourDone", "1"); } catch {} });
  return ctx;
}
