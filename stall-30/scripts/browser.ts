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
