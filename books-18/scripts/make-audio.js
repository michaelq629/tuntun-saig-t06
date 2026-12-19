import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { speak } from '../lib/llm.js';

const AUDIO_DIR = new URL('../eval/audio/', import.meta.url);
const sentences = ['sentences.json', 'holdout.json'].flatMap((file) => JSON.parse(readFileSync(new URL(`../eval/${file}`, import.meta.url), 'utf8')).sentences);
mkdirSync(AUDIO_DIR, { recursive: true });

let made = 0;
for (const sentence of sentences) {
  const file = new URL(`${sentence.id}.mp3`, AUDIO_DIR);
  if (existsSync(file)) continue;
  writeFileSync(file, await speak(sentence.text, sentence.voice));
  made += 1;
  process.stdout.write(`${sentence.id} `);
}
process.stdout.write(`\nmade ${made}, cached ${sentences.length - made}\n`);
