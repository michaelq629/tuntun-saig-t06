import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { parseByRules } from '../lib/rules.js';
import { validateEntry, sameEntry } from '../lib/validate.js';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5796';
const TEST_KEY = process.env.BOOKS18_TEST_KEY_FILE && existsSync(process.env.BOOKS18_TEST_KEY_FILE) ? readFileSync(process.env.BOOKS18_TEST_KEY_FILE, 'utf8').trim() : '';
const RESULTS_FILE = new URL('../eval/results.json', import.meta.url);
const SETS = { main: 'sentences.json', holdout: 'holdout.json' };
const setName = process.argv.includes('--holdout') ? 'holdout' : 'main';
const { sentences } = JSON.parse(readFileSync(new URL(`../eval/${SETS[setName]}`, import.meta.url), 'utf8'));
const modes = process.argv.includes('--voice') ? ['rules', 'text', 'voice'] : ['rules', 'text'];

const headers = (token, extra = {}) => ({ authorization: `Bearer ${token}`, 'x-books18-test': TEST_KEY, ...extra });

async function call(path, { token, body, raw } = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: headers(token, raw ? { 'content-type': 'application/octet-stream' } : { 'content-type': 'application/json' }),
    body: raw ?? JSON.stringify(body ?? {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(`${path} ${response.status} ${data.error?.en ?? ''}`);
  return data;
}

function score(entries, expect) {
  const correct = entries.length === expect.length && expect.every((e) => entries.some((g) => sameEntry(g, e)));
  return { correct, got: entries.map((e) => ({ kind: e.kind, itemId: e.itemId, specId: e.specId, qty: e.qty, unit: e.unit, amount: e.amount, agree: e.agree ?? null })) };
}

async function runMode(mode, token) {
  const rows = [];
  for (const sentence of sentences) {
    const row = { id: sentence.id, said: sentence.text, judge: sentence.judge };
    try {
      if (mode === 'rules') {
        Object.assign(row, score(parseByRules(sentence.text).map(validateEntry), sentence.expect));
      } else {
        let text = sentence.text;
        if (mode === 'voice') {
          const heard = await call('/api/stt', { token, raw: readFileSync(new URL(`../eval/audio/${sentence.id}.mp3`, import.meta.url)) });
          text = heard.text;
          row.heard = text;
          row.sttMs = heard.ms;
        }
        const parsed = await call('/api/parse', { token, body: { text } });
        row.method = parsed.method;
        row.parseMs = parsed.ms;
        Object.assign(row, score(parsed.entries, sentence.expect));
      }
    } catch (error) {
      Object.assign(row, { correct: false, error: error.message });
    }
    process.stdout.write(`${mode} ${row.id} ${row.correct ? 'OK ' : 'MISS'} ${row.heard ?? ''}\n`);
    rows.push(row);
  }
  const judgeRows = rows.filter((r) => r.judge);
  return {
    correct: rows.filter((r) => r.correct).length,
    total: rows.length,
    judgeCorrect: judgeRows.filter((r) => r.correct).length,
    judgeTotal: judgeRows.length,
    entries: sentences.reduce((n, s) => n + s.expect.length, 0),
    rows,
  };
}

const account = { name: `评测${Date.now().toString(36)}`, pin: String(100000 + Math.floor(Math.random() * 899999)) };
const { token } = await call('/api/signup', { body: account });
const previous = existsSync(RESULTS_FILE) ? JSON.parse(readFileSync(RESULTS_FILE, 'utf8')) : {};
const results = { ...previous, measuredAt: new Date().toISOString(), base: BASE };
try {
  results[setName] = { ...(previous[setName] ?? {}) };
  for (const mode of modes) results[setName][mode] = await runMode(mode, token);
} finally {
  await call('/api/account/delete', { token });
}
writeFileSync(RESULTS_FILE, JSON.stringify(results, null, 1));
for (const mode of modes) process.stdout.write(`${setName} ${mode}: ${results[setName][mode].correct}/${results[setName][mode].total} sentences, judge set ${results[setName][mode].judgeCorrect}/${results[setName][mode].judgeTotal}\n`);
