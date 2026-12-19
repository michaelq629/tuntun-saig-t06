import fs from 'node:fs/promises';
import path from 'node:path';
import { detectExplicitLabel } from '../lib/explicit.mjs';
import { readImplicitLabels } from '../lib/implicit.mjs';

const [targetDir, reportFile] = process.argv.slice(2);
if (!targetDir) {
  process.stderr.write('Usage: node scripts/evaluate.mjs <folder with truth.json> [report.json]\n');
  process.exit(1);
}

const truth = JSON.parse(await fs.readFile(path.join(targetDir, 'truth.json'), 'utf8'));
const rows = [];
for (const expected of truth) {
  const buffer = await fs.readFile(path.join(targetDir, expected.fileName));
  const explicit = await detectExplicitLabel(buffer);
  const implicit = await readImplicitLabels(buffer);
  rows.push({
    fileName: expected.fileName,
    kind: expected.kind,
    expectedExplicit: expected.hasExplicitLabel,
    gotExplicit: explicit.hasExplicitLabel,
    explicitCorrect: expected.hasExplicitLabel === explicit.hasExplicitLabel,
    implicitCorrect: expected.hasImplicitLabel === implicit.hasStandardLabel,
    labelText: expected.labelText,
    readText: explicit.textLines.map((line) => line.text).join(' | '),
    matched: explicit.best?.text ?? null,
    elapsedMs: explicit.elapsedMs
  });
  process.stdout.write(`${rows.at(-1).explicitCorrect ? 'ok  ' : 'MISS'} ${expected.fileName} ${expected.kind} expected=${expected.hasExplicitLabel} got=${explicit.hasExplicitLabel} label="${expected.labelText}" read="${rows.at(-1).readText.slice(0, 80)}"\n`);
}

const correct = rows.filter((row) => row.explicitCorrect).length;
const byKind = {};
for (const row of rows) {
  byKind[row.kind] ??= { total: 0, correct: 0 };
  byKind[row.kind].total += 1;
  byKind[row.kind].correct += row.explicitCorrect ? 1 : 0;
}
const summary = {
  folder: targetDir,
  images: rows.length,
  explicitCorrect: correct,
  explicitAccuracy: Number((correct / rows.length).toFixed(4)),
  falsePositives: rows.filter((row) => !row.expectedExplicit && row.gotExplicit).length,
  falseNegatives: rows.filter((row) => row.expectedExplicit && !row.gotExplicit).length,
  implicitCorrect: rows.filter((row) => row.implicitCorrect).length,
  averageMs: Math.round(rows.reduce((sum, row) => sum + row.elapsedMs, 0) / rows.length),
  byKind,
  misses: rows.filter((row) => !row.explicitCorrect)
};
process.stdout.write(`${JSON.stringify({ ...summary, misses: summary.misses.length }, null, 2)}\n`);
if (reportFile) {
  await fs.writeFile(reportFile, `${JSON.stringify(summary, null, 2)}\n`);
}
