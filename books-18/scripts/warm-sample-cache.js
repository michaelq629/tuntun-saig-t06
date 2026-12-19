import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { askLlm, cacheKey } from '../lib/extract.js';
import { normalizeText } from '../lib/rules.js';

const SEED = new URL('../seed/sample-cache.json', import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(`../eval/${name}`, import.meta.url), 'utf8'));
const results = existsSync(new URL('../eval/results.json', import.meta.url)) ? read('results.json') : {};
const heard = ['main', 'holdout'].flatMap((set) => results[set]?.voice?.rows ?? []).map((row) => row.heard).filter(Boolean);
const texts = [...read('sentences.json').sentences, ...read('holdout.json').sentences].map((s) => s.text);
const memory = existsSync(SEED) ? JSON.parse(readFileSync(SEED, 'utf8')) : {};
const cache = { get: (key) => memory[key], set: (key, value) => { memory[key] = value; } };
let asked = 0;
for (const text of [...new Set([...texts, ...heard].map(normalizeText))]) {
  if (memory[cacheKey(text)]) continue;
  await askLlm(text, cache);
  asked += 1;
}
writeFileSync(SEED, JSON.stringify(memory));
process.stdout.write(`sample cache: ${Object.keys(memory).length} sentences (${asked} newly asked)\n`);
