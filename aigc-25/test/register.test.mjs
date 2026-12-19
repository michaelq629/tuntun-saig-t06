import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { assessWork, createLedgerStore, summarise, toCsv, toXlsx } from '../lib/register.mjs';

const SEED = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'seed-register.json');

async function freshStore() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'aigc-register-'));
  await fs.copyFile(SEED, path.join(dir, 'seed-register.json'));
  return createLedgerStore(dir);
}

test('a new ledger starts from the 6 fictional sample works', async () => {
  const works = await (await freshStore()).list();
  assert.equal(works.length, 6);
  assert.equal(works[0].workId, 'MY-2026-0001');
});

test('adding and editing a work keeps its id and registration time, and flags missing labels and unknown sources', async () => {
  const store = await freshStore();
  const added = await store.add({ title: '新年海报', aiShare: 'generated', explicitLabel: 'yes', implicitLabel: 'no', materials: [{ name: '背景', licence: 'unknown' }] });
  assert.equal(added.workId, 'MY-2026-0007');
  assert.deepEqual(added.issues, ['missing-implicit', 'unknown-licence']);
  const updated = await store.update(added.workId, { implicitLabel: 'yes', materials: [{ name: '背景', licence: 'cc0' }] });
  assert.equal(updated.registeredAt, added.registeredAt);
  assert.equal(updated.isReady, true);
  assert.equal((await store.list()).length, 7);
  assert.equal(await store.update('MY-0000-9999', { title: 'x' }), null);
  await assert.rejects(() => store.add({ title: '   ' }), /title is required/);
});

test('AI-assisted works also need both labels; works without AI do not', () => {
  assert.deepEqual(assessWork({ aiShare: 'assisted', explicitLabel: 'no', implicitLabel: 'yes', materials: [{ licence: 'own' }] }).issues, ['missing-explicit']);
  assert.equal(assessWork({ aiShare: 'none', explicitLabel: 'unchecked', implicitLabel: 'unchecked', materials: [{ licence: 'own' }] }).isReady, true);
});

test('rubric 20: CSV export has a BOM, a bilingual header and one row per work, with quotes escaped', async () => {
  const works = await (await freshStore()).list();
  works[0].title = '带"引号",和逗号';
  const csv = toCsv(works);
  assert.ok(csv.startsWith('﻿登记编号 Work ID,'));
  const lines = csv.trim().split('\r\n');
  assert.equal(lines.length, works.length + 1);
  assert.ok(lines[1].includes('"带""引号"",和逗号"'));
});

test('rubric 20: XLSX export reopens with summary first, works and materials sheets, and no formulas', async () => {
  const works = await (await freshStore()).list();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await toXlsx(works));
  assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), ['汇总 Summary', '作品登记 Works', '素材明细 Materials']);
  assert.equal(workbook.worksheets[1].actualRowCount, works.length + 1);
  assert.equal(workbook.worksheets[2].actualRowCount, works.reduce((sum, work) => sum + work.materials.length, 0) + 1);
  assert.equal(workbook.worksheets[0].getCell('B2').value, works.length);
  assert.equal(workbook.worksheets[1].views[0].state, 'frozen');
  let formulas = 0;
  workbook.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell((cell) => { formulas += cell.formula ? 1 : 0; })));
  assert.equal(formulas, 0);
});

test('summary numbers match the seed data', async () => {
  const summary = summarise(await (await freshStore()).list());
  assert.deepEqual(summary, { works: 6, aiGenerated: 4, fullyLabelled: 1, missingLabels: 3, materials: 11, unknownLicence: 1, ready: 3 });
});
