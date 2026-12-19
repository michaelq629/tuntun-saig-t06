// The 5 key screenshots for the submission (shots/01-05), taken from a running server.
// Usage: node tests/shots.mjs [baseUrl]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const BASE = process.argv[2] || 'http://localhost:5757';
const CH = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
const OUT = new URL('../shots/', import.meta.url).pathname;
const b = await chromium.launch({ executablePath: CH, headless: true });
const shot = async (p, f) => { for (let i = 0; i < 4; i++) { try { await p.screenshot({ path: OUT + f, timeout: 10000 }); return; } catch {} } };
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto(BASE); await p.waitForSelector('.demo'); if (await p.isVisible('#tour:not(.hidden)')) await p.click('#tourSkip');
await p.click('.demo[data-target="T1"]'); await p.waitForSelector('.box.on'); await p.click('#goBtn'); await p.waitForSelector('.tl'); await p.waitForTimeout(2500);
await p.evaluate(() => window.scrollTo(0, 120)); await shot(p, '01-route.png');
await p.click('.tl:nth-child(3)'); await p.waitForSelector('#lightbox:not(.hidden)', { timeout: 10000 }); await p.waitForTimeout(300); await shot(p, '02-lightbox.png'); await p.click('#lightbox');
await p.click('#judgeBtn'); await p.waitForSelector('.sheet.open'); await p.waitForTimeout(400); await shot(p, '03-judge.png'); await p.click('#sheetClose');
await p.goto(BASE + '/guide'); await p.waitForSelector('#edge tr'); await p.evaluate(() => window.scrollTo(0, document.querySelector('#edge').getBoundingClientRect().top + scrollY - 300)); await shot(p, '04-guide-edge.png');
const m = await b.newPage({ viewport: { width: 390, height: 844 } });
await m.goto(BASE); await m.waitForSelector('.demo'); if (await m.isVisible('#tour:not(.hidden)')) await m.click('#tourSkip');
await m.click('.demo[data-target="T2"]'); await m.waitForSelector('.box.on'); await m.click('#goBtn'); await m.waitForSelector('.tl'); await m.waitForTimeout(2500);
await m.evaluate(() => document.querySelector('#mapCard').scrollIntoView()); await shot(m, '05-phone.png');
await b.close(); console.log('shots written to', OUT);
