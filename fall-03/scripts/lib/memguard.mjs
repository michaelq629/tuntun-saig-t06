import fs from 'node:fs';
const MIN = Number(process.env.MIN_FREE_GB || 5) * 1024 * 1024;
const availKb = () => { try { return Number(/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1]); } catch { return Infinity; } };
export async function waitForMemory() {
  let warned = false;
  while (availKb() < MIN) {
    if (!warned) { console.log(`内存不足（可用 ${(availKb() / 1048576).toFixed(1)} GB），暂停… / pausing for memory`); warned = true; }
    await new Promise((r) => setTimeout(r, 10000));
  }
}
