import { existsSync } from "node:fs";
import { chromium, type Browser } from "playwright-core";

const CANDIDATES = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
let browser: Promise<Browser> | null = null;

function launch(): Promise<Browser> {
  const executablePath = CANDIDATES.find((p): p is string => Boolean(p && existsSync(p)));
  browser ??= chromium.launch({ executablePath, args: ["--no-sandbox"] });
  browser.catch(() => (browser = null));
  return browser;
}

export async function toPdf(html: string): Promise<Buffer> {
  const page = await (await launch()).newPage();
  try {
    await page.setContent(html, { waitUntil: "load" });
    return await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
  } finally {
    await page.close();
  }
}

export async function closePdf(): Promise<void> {
  if (browser) await (await browser).close();
  browser = null;
}
