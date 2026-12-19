import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'head-fp32.json');
export const HEAD = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : null;
const logit = (p) => Math.log(Math.max(1e-6, p) / Math.max(1e-6, 1 - p));
const EMBED_DIM = 512;
export function blendFight(zsFight, emb, head = HEAD) {
  let headLogit = head.b; for (let i = 0; i < EMBED_DIM; i++) headLogit += head.w[i] * emb[i];
  return 1 / (1 + Math.exp(-(head.blend * logit(zsFight) + (1 - head.blend) * headLogit)));
}
