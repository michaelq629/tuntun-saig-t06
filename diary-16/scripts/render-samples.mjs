import os from 'node:os';
import fs from 'node:fs';
import { chromium } from 'playwright-core';
const base = process.argv[2] || 'http://localhost:5762';
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || `${os.homedir()}/.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--renderer-process-limit=1', '--disable-gpu'] });
try {
  const p = await b.newPage();
  await p.addInitScript(() => localStorage.setItem('tour16', '1'));
  await p.goto(`${base}/guide`, { waitUntil: 'networkidle' });
  for (const lang of ['zh', 'en']) {
    const out = await p.evaluate(async (lang) => {
      const v = document.querySelector('script[src^="/guide.js"]').src.split('?v=')[1];
      const { renderShare } = await import(`/share.js?v=${v}`);
      const [meta, samples] = await Promise.all([fetch('/api/meta').then((r) => r.json()), fetch('/api/samples').then((r) => r.json())]);
      const res = [];
      for (const s of samples) {
        const r = await renderShare(s, { lang, meta });
        const buf = await r.blob.arrayBuffer();
        res.push({ id: s.sample, w: r.w, h: r.h, checks: r.checks, b64: btoa(String.fromCharCode(...new Uint8Array(buf)).replace(/[\s\S]/g, (c) => c)) });
      }
      return res;
    }, lang).catch(async () => {
      return p.evaluate(async (lang) => {
        const v = document.querySelector('script[src^="/guide.js"]').src.split('?v=')[1];
        const { renderShare } = await import(`/share.js?v=${v}`);
        const [meta, samples] = await Promise.all([fetch('/api/meta').then((r) => r.json()), fetch('/api/samples').then((r) => r.json())]);
        const res = [];
        for (const s of samples) {
          const r = await renderShare(s, { lang, meta });
          const u8 = new Uint8Array(await r.blob.arrayBuffer()); let bin = '';
          for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
          res.push({ id: s.sample, w: r.w, h: r.h, checks: r.checks, b64: btoa(bin) });
        }
        return res;
      }, lang);
    });
    for (const o of out) {
      const f = `samples/diary-${o.id}${lang === 'en' ? '-en' : ''}.png`;
      fs.writeFileSync(f, Buffer.from(o.b64, 'base64'));
      console.log(f, `${o.w}x${o.h}`, `${(fs.statSync(f).size / 1024).toFixed(0)}KB`, JSON.stringify(o.checks));
    }
  }
} finally { await b.close(); }
