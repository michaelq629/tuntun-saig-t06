import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , BASE = 'http://localhost:5768', which = 'both'] = process.argv;
const CHROME = process.env.CHROME_PATH || `${os.homedir()}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`;
const MIN_FREE_GB = 4;
const DEMO = '谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5积分';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const outFile = (name, lang) => path.join(root, 'public', 'shots', `${name}${lang === 'en' ? '-en' : ''}.png`);

async function api(method, url, body) {
  const r = await fetch(BASE + url, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return r.json();
}
async function waitFor(fn, ms = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const v = await fn(); if (v) return v; await sleep(150); }
  throw new Error('timed out');
}
async function openPrompt(wid, uid, kind) {
  return waitFor(async () => {
    const s = await api('GET', `/api/world/${wid}/state`);
    const answered = new Set(s.log.filter((m) => m.type === 'owner_confirm' && m.from === `owner:${uid}`).map((m) => m.body.prompt_id));
    return s.log.filter((m) => m.type === 'confirm_request' && m.to === `owner:${uid}` && m.body.kind === kind && !answered.has(m.body.prompt_id)).at(-1) || null;
  });
}
const answer = (wid, uid, prompt, option) => api('POST', `/api/world/${wid}/answer`, { uid, prompt_id: prompt.body.prompt_id, option });

async function waitForMemory() {
  for (;;) {
    const availableKb = Number(/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1]);
    const freeGb = Math.floor(availableKb / 1048576);
    if (freeGb >= MIN_FREE_GB) return;
    console.log(`waiting for memory: ${freeGb} GB available`);
    await sleep(15000);
  }
}
async function shot({ url, lang, wid, file, scrollY = 0 }) {
  await waitForMemory();
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--renderer-process-limit=1', '--disable-gpu', '--disable-extensions'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(([l, w]) => { localStorage.setItem('tour11', '1'); localStorage.setItem('lang11', l); if (w) localStorage.setItem('wid11', w); }, [lang, wid]);
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    await page.waitForTimeout(900);
    if (scrollY) await page.evaluate((y) => scrollTo(0, y), scrollY);
    await page.screenshot({ path: file, animations: 'disabled', timeout: 60000 });
  } finally { await browser.close(); }
}

async function run(lang) {
  const { wid } = await api('POST', '/api/world');
  await api('POST', `/api/world/${wid}/say`, { uid: 'c01', text: DEMO });
  await answer(wid, 'c01', await openPrompt(wid, 'c01', 'post'), 'post');
  const takes = await Promise.all(['c02', 'c03', 'c04'].map((uid) => openPrompt(wid, uid, 'take')));
  await shot({ url: `${BASE}/`, lang, wid, file: outFile('2-screen', lang), scrollY: 180 });
  await answer(wid, 'c02', takes[0], 'take'); await answer(wid, 'c03', takes[1], 'no'); await answer(wid, 'c04', takes[2], 'take');
  await waitFor(async () => { const s = await api('GET', `/api/world/${wid}/state`); return !s.orders[0].contacted.some((c) => ['sent', 'asking'].includes(c.status)); });
  await sleep(1500);
  await shot({ url: `${BASE}/`, lang, wid, file: outFile('3-deal', lang), scrollY: 180 });
  const deal = await openPrompt(wid, 'c01', 'deal'); await answer(wid, 'c01', deal, deal.body.options[0].id);
  const order = await waitFor(async () => { const s = await api('GET', `/api/world/${wid}/state`); return s.orders[0].stage === 'deal' ? s.orders[0] : null; });
  for (const text of lang === 'en' ? ['I\'m heading out', 'Picked it up', 'On the way', 'Arrived downstairs', 'Delivered'] : ['我出发了', '取到了', '在路上了', '到楼下了', '送到了']) { await api('POST', `/api/world/${wid}/say`, { uid: order.deal.runner, text, thread: order.id }); await sleep(200); }
  await answer(wid, 'c01', await openPrompt(wid, 'c01', 'release'), 'got_it');
  await answer(wid, 'c01', await openPrompt(wid, 'c01', 'rate'), 's5');
  await answer(wid, order.deal.runner, await openPrompt(wid, order.deal.runner, 'rate'), 's5');
  await waitFor(async () => (await api('GET', `/api/world/${wid}/state`)).orders[0].stage === 'rated');
  await sleep(1200);
  await shot({ url: `${BASE}/`, lang, wid, file: outFile('4-done', lang) });

  const fresh = await api('POST', '/api/world');
  await api('POST', `/api/world/${fresh.wid}/say`, { uid: 'c01', text: DEMO });
  await openPrompt(fresh.wid, 'c01', 'post');
  await shot({ url: `${BASE}/`, lang, wid: fresh.wid, file: outFile('1-sentence', lang) });
  await shot({ url: `${BASE}/protocol#consent`, lang, file: outFile('5-protocol', lang) });
  console.log(lang, 'done');
}
for (const lang of which === 'both' ? ['zh', 'en'] : [which]) await run(lang);
