// Tiny test helpers: pass/fail log, Chromium path, compressed screenshots.
import fs from 'node:fs';
let pass = 0, fail = 0;
export function check(name, ok, info = '') {
  if (ok) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}${info ? ` — ${info}` : ''}`); }
}
export function done() { console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); }
export function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const p = `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`;
  return fs.existsSync(p) ? p : undefined;
}
// JPEG keeps screenshots small (<250 KB) for the repo.
export const shot = (page, path, opts = {}) => page.screenshot({ path: path.replace(/\.png$/, '.jpg'), type: 'jpeg', quality: 72, ...opts });
