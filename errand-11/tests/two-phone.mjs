import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE = (process.argv[2] || 'http://localhost:5768').replace(/\/$/, '');
const SHOTS = process.argv[3] || 'docs/e2e/two-phone';
const BROWSER = process.env.CHROME_PATH || undefined;
const STEP_MS = 20000;
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

const results = [];
const check = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };

async function openPhone(browser, label) {
  const context = await browser.newContext(PHONE);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return { label, context, page, errors };
}
const tap = async (phone, selector) => { const el = phone.page.locator(selector).first(); await el.waitFor({ state: 'visible', timeout: STEP_MS }); await el.click(); };
const waitText = (phone, selector, pattern) => phone.page.waitForFunction(([s, src]) => new RegExp(src).test(document.querySelector(s)?.textContent || ''), [selector, pattern.source], { timeout: STEP_MS });
const markLoaded = (phone) => phone.page.evaluate(() => { window.__sameLoad = 'still-here'; });
const sameLoad = (phone) => phone.page.evaluate(() => window.__sameLoad === 'still-here');
const shot = (phone, name) => phone.page.screenshot({ path: path.join(SHOTS, `${name}-${phone.label}.png`) });

async function answerWithToken(phone, body) {
  const { wid, token } = await phone.page.evaluate(() => window.__duo.state);
  const r = await fetch(`${BASE}/api/world/${wid}/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, token: body.token ?? token }) });
  return r.status;
}
async function openPromptId(phone, uid, kind) {
  return phone.page.evaluate(async ([u, k]) => {
    const st = await (await fetch(`/api/world/${window.__duo.state.wid}/state`)).json();
    const answered = new Set(st.log.filter((m) => m.type === 'owner_confirm').map((m) => m.body.prompt_id));
    return st.log.filter((m) => m.to === `owner:${u}` && m.type === 'confirm_request' && m.body.kind === k && !answered.has(m.body.prompt_id)).at(-1)?.body.prompt_id;
  }, [uid, kind]);
}

async function run() {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch({ executablePath: BROWSER, args: ['--disable-dev-shm-usage', '--no-sandbox'] });
  try {
    const host = await openPhone(browser, 'host');
    const guest = await openPhone(browser, 'guest');

    await host.page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
    await tap(host, '#btnDuo');
    await host.page.waitForURL(/\/duo$/, { timeout: STEP_MS });
    await host.page.locator('.duo-qr').waitFor({ timeout: STEP_MS });
    const qrOk = await host.page.locator('.duo-qr').evaluate((img) => img.complete && img.naturalWidth > 0);
    const linkText = (await host.page.locator('#joinLink').textContent()).trim();
    const joinUrl = `${new URL(BASE).protocol}//${linkText}`;
    check('host taps invite and sees a QR code plus a short link', qrOk && /\/j\/[a-z2-9]{6}$/.test(linkText), linkText);
    await markLoaded(host);

    await guest.page.goto(joinUrl, { waitUntil: 'domcontentloaded' });
    await waitText(guest, '#phTop', /王可可|Wang Keke/);
    await markLoaded(guest);
    check('guest joins by the link and becomes Wang Keke', true);
    await waitText(host, '#peer', /已加入|joined/);
    await host.page.locator('.mask').waitFor({ state: 'detached', timeout: STEP_MS });
    check('host phone sees the join live and closes the QR sheet', true);

    await tap(host, '[data-sample]');
    await tap(host, '#btnSend');
    await tap(host, '.ask[data-kind="post"] [data-opt="post"]');
    check('host posts the errand after approving the post card', true);

    await guest.page.locator('.ask[data-kind="take"]:not(.done) button.pri').waitFor({ timeout: STEP_MS });
    check('guest receives the take card without reload', await sameLoad(guest));
    await waitText(host, '#progL', /在商量|Negotiating/);
    await shot(host, '1-negotiating'); await shot(guest, '1-negotiating');

    const takeId = await openPromptId(host, 'c02', 'take');
    const asGuestSeat = await answerWithToken(host, { uid: 'c02', prompt_id: takeId, option: 'counter' });
    const asOwnSeat = await answerWithToken(host, { uid: 'c01', prompt_id: takeId, option: 'counter' });
    const noToken = await answerWithToken(host, { uid: 'c02', prompt_id: takeId, option: 'counter', token: '' });
    const stillOpen = await openPromptId(guest, 'c02', 'take');
    check('host phone cannot answer the guest\'s card (server refuses)', asGuestSeat === 403 && asOwnSeat === 404 && noToken === 403 && stillOpen === takeId, `as c02: ${asGuestSeat}, as c01: ${asOwnSeat}, no token: ${noToken}`);

    await tap(guest, '.ask[data-kind="take"]:not(.done) button.pri');
    await host.page.locator('.ask[data-kind="deal"]:not(.done) button.pri').waitFor({ timeout: STEP_MS });
    const dealText = await host.page.locator('.ask[data-kind="deal"]:not(.done)').textContent();
    check('host gets the counter-offer as a deal card in ¥', /¥6/.test(dealText) && !/积分|pts/.test(dealText), dealText.replace(/\s+/g, ' ').slice(0, 80));
    await shot(host, '2-deal'); await shot(guest, '2-deal');

    await tap(host, '.ask[data-kind="deal"]:not(.done) button.pri');
    await tap(guest, '[data-run][data-stage="heading_out"]');
    await waitText(host, '#progL', /已成交|出发|Deal|Heading/);
    await tap(guest, '[data-run][data-stage="delivered"]');
    await tap(host, '.ask[data-kind="release"]:not(.done) button.pri');
    check('runner delivers and host confirms receipt on their own phone', true);

    await tap(host, '.ask[data-kind="rate"]:not(.done) [data-opt="s5"]');
    await tap(guest, '.ask[data-kind="rate"]:not(.done) [data-opt="s5"]');
    await waitText(host, '#progL', /完成|Done/);
    await waitText(guest, '#progL', /完成|Done/);
    check('both phones show the errand as done', true);
    await host.page.waitForTimeout(1200);
    const wallets = await Promise.all([host, guest].map((p) => p.page.locator('.duo-wallet b').textContent()));
    check('demo wallets settle in ¥ (host −6, guest +6)', /¥94/.test(wallets[0]) && /¥106/.test(wallets[1]), wallets.join(' / '));
    await shot(host, '3-done'); await shot(guest, '3-done');

    check('both pages updated live with no reload', (await sameLoad(host)) && (await sameLoad(guest)));

    const spare = await openPhone(browser, 'spare');
    await spare.page.goto(joinUrl, { waitUntil: 'domcontentloaded' });
    await waitText(spare, '#peer', /已经有两位同学|already has two students/);
    const spareButtons = await spare.page.locator('[data-prompt], #btnSend').count();
    check('a third scanner gets a polite read-only view', spareButtons === 0);
    await spare.context.close();

    const errors = [...host.errors, ...guest.errors];
    check('zero page errors on both phones', errors.length === 0, errors.slice(0, 3).join(' | '));
    await host.context.close(); await guest.context.close();
  } finally {
    await browser.close();
  }
  const passed = results.filter((r) => r.pass).length;
  console.log(`two-phone: ${passed}/${results.length}`);
  process.exit(passed === results.length ? 0 : 1);
}

run().catch((e) => { console.error(`FAIL two-phone crashed — ${e.message.split('\n')[0]}`); console.log(`two-phone: ${results.filter((r) => r.pass).length}/${results.length + 1}`); process.exit(1); });
