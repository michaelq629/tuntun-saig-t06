// Page weight and timings on a throttled "Slow 3G"-like link (Chrome DevTools preset: 400 ms RTT, ~400 kbit/s each way).
// Usage: node tests/slow3g.mjs [baseUrl]
import { chromium } from 'playwright-core';
import { check, done, chromePath, shot } from './util.mjs';
const BASE = process.argv[2] || 'http://localhost:5751';
const b = await chromium.launch({ executablePath: chromePath() });
const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8 });
let bytes = 0; cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
const t0 = Date.now();
await page.goto(BASE + '/#notour', { waitUntil: 'load' });
await page.waitForFunction(() => window.__c01 && document.querySelectorAll('#samples img').length && [...document.querySelectorAll('#samples img')].every((i) => i.complete));
const tLoad = Date.now() - t0; const kbLoad = Math.round(bytes / 1024);
console.log(`page ready with thumbnails: ${(tLoad / 1000).toFixed(1)} s, ${kbLoad} KB`);
check('page usable within 10 s on Slow 3G', tLoad < 10000);
let t = Date.now(); bytes = 0;
await page.click('#samples button:nth-child(1)');
await page.waitForFunction(() => !window.__c01.S.busy && window.__c01.S.frames.length === 1 && window.__c01.S.frames[0].img, null, { timeout: 60000 });
const tFirst = Date.now() - t; console.log(`first sample result shown: ${(tFirst / 1000).toFixed(1)} s, ${Math.round(bytes / 1024)} KB`);
check('first result within 6 s on Slow 3G', tFirst < 6000);
t = Date.now(); bytes = 0;
await page.click('#btnSeq');
await page.waitForFunction(() => !window.__c01.S.busy && window.__c01.S.frames.length === 12 && /^\d+$/.test(document.querySelector('#kFore').textContent), null, { timeout: 60000 });
const tSeq = Date.now() - t; console.log(`12-frame sequence + 10-min forecast shown: ${(tSeq / 1000).toFixed(1)} s, ${Math.round(bytes / 1024)} KB`);
check('forecast within 10 s on Slow 3G', tSeq < 10000);
await shot(page, 'shots/01-slow3g-sequence.png');
await b.close(); done();
