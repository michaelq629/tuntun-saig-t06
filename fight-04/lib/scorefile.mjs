import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const FP32_SCORES = path.join(here, '..', 'eval', 'scores-fp32.jsonl.gz');
export const isFp32 = (visModel) => visModel === 'clip-vision.onnx';

export function loadFp32Scores(file = FP32_SCORES) {
  if (!fs.existsSync(file)) return null;
  const lines = zlib.gunzipSync(fs.readFileSync(file)).toString('utf8').trim().split('\n');
  const head = JSON.parse(lines[0]), K = head.kinds, out = new Map();
  for (const l of lines.slice(1)) {
    const r = JSON.parse(l);
    if (!r[1]) { out.set(r[0], null); continue; }
    const by = Object.fromEntries(K.map((k, i) => [k, r[6 + i]]));
    const alt = Object.entries(by).filter(([k]) => k !== 'fight').sort((a, b) => b[1] - a[1])[0];
    out.set(r[0], { n: r[1], box: r.slice(2, 6), by, fight: r[13] ?? by.fight, zs: by.fight, alt: alt[0], altP: alt[1] });
  }
  out.head = head;
  return out;
}
