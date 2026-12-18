// Screenshots at MacBook Pro 14 (1512×982), Mac 1440×900 and phone 390×844 → shots/*.jpg (<250 KB each).
import { chromium } from 'playwright-core';
import { chromePath, shot } from './util.mjs';
const BASE = process.argv[2] || 'http://localhost:5751';
const b = await chromium.launch({ executablePath: chromePath() });
const sizes = [[1512, 982, 'mbp14'], [1440, 900, 'mac'], [390, 844, 'phone']];
for (const [w, h, tag] of sizes) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto(BASE + '/#notour'); await p.waitForFunction(() => window.__c01);
  await p.evaluate(() => window.__c01.runSeq('seq01'));
  await shot(p, `shots/01-sequence-${tag}.png`, { fullPage: tag === 'phone' });
  await p.click('[data-tab=thr]'); await shot(p, `shots/01-thresholds-${tag}.png`);
  await p.evaluate(() => window.__c01.runSample(3));
  await p.hover('#kpiCount'); await shot(p, `shots/01-dense-tooltip-${tag}.png`);
  await p.close();
}
await b.close();
