import ExcelJS from 'exceljs';
import sharp from 'sharp';
import { readImplicitLabels, STANDARD_FIELDS, writeImplicitLabel } from './implicit.mjs';
import { toCsv, toXlsx } from './register.mjs';

const PROOF_FIELDS = { contentProducer: '江岸区墨以文化', produceId: 'MY-2026-DEMO-01', contentPropagator: '墨以文化公众号', propagateId: 'WX-20261219-01', label: '1' };
const PROOF_FORMATS = ['png', 'jpeg', 'webp'];

function expectedValue(field, label) {
  const requested = { ContentProducer: PROOF_FIELDS.contentProducer, ProduceID: PROOF_FIELDS.produceId, ContentPropagator: PROOF_FIELDS.contentPropagator, PropagateID: PROOF_FIELDS.propagateId, Label: PROOF_FIELDS.label };
  return requested[field] ?? label[field];
}

export async function roundTripProof(sourceImage) {
  const rows = [];
  for (const format of PROOF_FORMATS) {
    const original = await sharp(sourceImage).resize({ width: 640, withoutEnlargement: true })[format]().toBuffer();
    const written = await writeImplicitLabel(original, PROOF_FIELDS);
    const ours = await readImplicitLabels(written.buffer);
    const libvipsXmp = (await sharp(written.buffer).metadata()).xmp?.toString('utf8') ?? '';
    const fields = STANDARD_FIELDS.map((field) => ({ field, written: expectedValue(field, written.label), readBack: ours.standardLabel?.[field] ?? null }))
      .map((entry) => ({ ...entry, matches: entry.written === entry.readBack }));
    rows.push({
      format,
      bytesBefore: original.length,
      bytesAfter: written.buffer.length,
      fields,
      fieldsMatched: fields.filter((entry) => entry.matches).length,
      fieldsTotal: fields.length,
      independentReaderSeesLabel: libvipsXmp.includes('TC260:AIGC') && libvipsXmp.includes(PROOF_FIELDS.produceId),
      pixelsUnchanged: written.pixelsUnchanged
    });
  }
  return { fieldsWritten: PROOF_FIELDS, rows, allPassed: rows.every((row) => row.fieldsMatched === row.fieldsTotal && row.independentReaderSeesLabel && row.pixelsUnchanged) };
}

export async function exportProof(works) {
  const xlsx = await toXlsx(works);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(xlsx);
  const sheets = workbook.worksheets.map((sheet) => ({ name: sheet.name, rows: sheet.actualRowCount - 1 }));
  const formulaCells = workbook.worksheets.reduce((count, sheet) => {
    let found = 0;
    sheet.eachRow((row) => row.eachCell((cell) => { found += cell.formula ? 1 : 0; }));
    return count + found;
  }, 0);
  const csv = toCsv(works);
  const csvRows = csv.trim().split('\r\n').length - 1;
  return { works: works.length, xlsxBytes: xlsx.length, sheets, formulaCells, csvRows, csvHasBom: csv.startsWith('﻿'), allPassed: sheets[1].rows === works.length && csvRows === works.length && formulaCells === 0 };
}
