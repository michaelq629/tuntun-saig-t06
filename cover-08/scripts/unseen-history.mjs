import fs from 'node:fs';
import path from 'node:path';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const HISTORY = [
  { file: 'unseen2-live-r1.json', test: 2, model: 1, zh: '第一版（只用调参集训练）', en: 'Round 1 (tuning set only)' },
  { file: 'unseen2.json', test: 2, model: 2, zh: '第二轮', en: 'Round 2' },
  { file: 'unseen3-live-r2.json', test: 3, model: 2, zh: '第二轮', en: 'Round 2' },
  { file: 'unseen3-r3-candidate.json', test: 3, model: 3, zh: '第三轮候选（未上线）', en: 'Round-3 candidate (not shipped)' },
  { file: 'unseen4-live-r2.json', test: 4, model: 2, zh: '第二轮', en: 'Round 2' },
  { file: 'unseen4-r4-candidate.json', test: 4, model: 4, zh: '第四轮（现在上线）', en: 'Round 4 (live now)' },
];
const summarise = (rows) => {
  const pos = (kind) => rows.filter((r) => r.label === kind), neg = rows.filter((r) => !r.label);
  const falseAlarms = neg.filter((r) => r.hitCover || r.hitBundle).length;
  return { images: rows.length, cover: { pos: pos('cover').length, found: pos('cover').filter((r) => r.hitCover).length },
    bundle: { pos: pos('bundle').length, found: pos('bundle').filter((r) => r.hitBundle).length }, negatives: { n: neg.length, false: falseAlarms, rate: falseAlarms / neg.length } };
};
const resultsFile = path.join(here, 'eval', 'results.json');
const results = JSON.parse(fs.readFileSync(resultsFile, 'utf8'));
results.unseenHistory = HISTORY.map((h) => {
  const data = JSON.parse(fs.readFileSync(path.join(here, 'eval', h.file), 'utf8'));
  return { test: h.test, model: h.model, zh: h.zh, en: h.en, scoredAt: data.scoredAt, thresholds: data.thresholds, ...summarise(data.rows) };
});
delete results.laterUnseen;
delete results.unseenCombined;
fs.writeFileSync(resultsFile, JSON.stringify(results, null, 1));
console.log(results.unseenHistory.map((u) => `test ${u.test} model ${u.model}: face ${u.cover.found}/${u.cover.pos} bundle ${u.bundle.found}/${u.bundle.pos} fa ${u.negatives.false}/${u.negatives.n}`).join('\n'));
