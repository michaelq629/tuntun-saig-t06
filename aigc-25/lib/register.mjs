import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';

const LEDGER_FILE = 'register.json';
const SEED_FILE = 'seed-register.json';
const CSV_BOM = '﻿';
const MAX_TEXT_LENGTH = 300;
const MAX_MATERIALS = 30;
const MAX_WORKS = 2000;

export const AI_SHARES = ['none', 'assisted', 'generated'];
export const LABEL_STATES = ['yes', 'no', 'unchecked'];
export const LICENCES = ['own', 'commercial', 'cc-by', 'cc0', 'public-domain', 'ai-generated', 'unknown'];

const SHARE_NAMES = { none: '无 AI None', assisted: 'AI 辅助 AI-assisted', generated: 'AI 生成 AI-generated' };
const LABEL_NAMES = { yes: '有 Yes', no: '无 No', unchecked: '未检查 Not checked' };
const LICENCE_NAMES = {
  own: '自有/原创 Own work',
  commercial: '商用授权 Commercial licence',
  'cc-by': 'CC BY 署名',
  cc0: 'CC0',
  'public-domain': '公有领域 Public domain',
  'ai-generated': 'AI 生成素材 AI-generated',
  unknown: '来源不明 Unknown'
};

export class LedgerInputError extends Error {}

function text(value) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, MAX_TEXT_LENGTH);
}

function oneOf(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

function cleanMaterial(material) {
  return {
    name: text(material.name),
    source: text(material.source),
    licence: oneOf(material.licence, LICENCES, 'unknown'),
    url: text(material.url)
  };
}

export function assessWork(work) {
  const issues = [];
  const needsLabels = work.aiShare !== 'none';
  if (needsLabels && work.explicitLabel !== 'yes') {
    issues.push('missing-explicit');
  }
  if (needsLabels && work.implicitLabel !== 'yes') {
    issues.push('missing-implicit');
  }
  if (work.materials.some((material) => material.licence === 'unknown')) {
    issues.push('unknown-licence');
  }
  if (work.materials.length === 0) {
    issues.push('no-materials');
  }
  return { issues, isReady: issues.length === 0 };
}

export function cleanWork(input, existing = {}) {
  const title = text(input.title ?? existing.title);
  if (title === '') {
    throw new LedgerInputError('请填写作品名称 · title is required');
  }
  const materialsInput = Array.isArray(input.materials) ? input.materials : existing.materials ?? [];
  const work = {
    workId: existing.workId,
    title,
    author: text(input.author ?? existing.author),
    workType: text(input.workType ?? existing.workType),
    aiTool: text(input.aiTool ?? existing.aiTool),
    aiShare: oneOf(input.aiShare ?? existing.aiShare, AI_SHARES, 'generated'),
    promptSummary: text(input.promptSummary ?? existing.promptSummary),
    materials: materialsInput.slice(0, MAX_MATERIALS).map(cleanMaterial).filter((material) => material.name !== ''),
    explicitLabel: oneOf(input.explicitLabel ?? existing.explicitLabel, LABEL_STATES, 'unchecked'),
    implicitLabel: oneOf(input.implicitLabel ?? existing.implicitLabel, LABEL_STATES, 'unchecked'),
    fileName: text(input.fileName ?? existing.fileName),
    fingerprint: text(input.fingerprint ?? existing.fingerprint),
    registeredAt: existing.registeredAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  return { ...work, ...assessWork(work) };
}

function nextWorkId(works) {
  const year = new Date().getFullYear();
  const highest = works.reduce((max, work) => Math.max(max, Number(String(work.workId).split('-').pop()) || 0), 0);
  return `MY-${year}-${String(highest + 1).padStart(4, '0')}`;
}

export function createLedgerStore(dataDir) {
  const ledgerFile = path.join(dataDir, LEDGER_FILE);
  const seedFile = path.join(dataDir, SEED_FILE);

  async function readSeed() {
    const seed = JSON.parse(await fs.readFile(seedFile, 'utf8'));
    return seed.map((work, index) => cleanWork(work, { workId: `MY-2026-${String(index + 1).padStart(4, '0')}`, registeredAt: work.registeredAt }));
  }

  async function save(works) {
    const temporary = `${ledgerFile}.tmp`;
    await fs.writeFile(temporary, `${JSON.stringify(works, null, 2)}\n`);
    await fs.rename(temporary, ledgerFile);
    return works;
  }

  async function list() {
    try {
      return JSON.parse(await fs.readFile(ledgerFile, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
      return save(await readSeed());
    }
  }

  async function add(input) {
    const works = await list();
    if (works.length >= MAX_WORKS) {
      throw new LedgerInputError(`the ledger holds at most ${MAX_WORKS} works`);
    }
    const work = cleanWork(input, { workId: nextWorkId(works) });
    await save([...works, work]);
    return work;
  }

  async function update(workId, input) {
    const works = await list();
    const index = works.findIndex((work) => work.workId === workId);
    if (index < 0) {
      return null;
    }
    const work = cleanWork(input, works[index]);
    works[index] = work;
    await save(works);
    return work;
  }

  async function reset() {
    return save(await readSeed());
  }

  return { list, add, update, reset };
}

export function summarise(works) {
  const generated = works.filter((work) => work.aiShare !== 'none');
  const materials = works.flatMap((work) => work.materials);
  return {
    works: works.length,
    aiGenerated: generated.length,
    fullyLabelled: generated.filter((work) => work.explicitLabel === 'yes' && work.implicitLabel === 'yes').length,
    missingLabels: generated.filter((work) => work.issues.includes('missing-explicit') || work.issues.includes('missing-implicit')).length,
    materials: materials.length,
    unknownLicence: materials.filter((material) => material.licence === 'unknown').length,
    ready: works.filter((work) => work.isReady).length
  };
}

const ISSUE_NAMES = {
  'missing-explicit': '缺显式标识 Missing visible label',
  'missing-implicit': '缺隐式标识 Missing metadata label',
  'unknown-licence': '素材来源不明 Unknown material licence',
  'no-materials': '未登记素材 No materials listed'
};

const WORK_COLUMNS = [
  { header: '登记编号 Work ID', key: 'workId', width: 16 },
  { header: '作品名称 Title', key: 'title', width: 24 },
  { header: '作者 Author', key: 'author', width: 14 },
  { header: '类型 Type', key: 'workType', width: 12 },
  { header: 'AI 参与 AI share', key: 'aiShare', width: 20 },
  { header: 'AI 工具 AI tool', key: 'aiTool', width: 16 },
  { header: '提示词摘要 Prompt summary', key: 'promptSummary', width: 32 },
  { header: '显式标识 Visible label', key: 'explicitLabel', width: 16 },
  { header: '隐式标识 Metadata label', key: 'implicitLabel', width: 16 },
  { header: '素材数 Materials', key: 'materialCount', width: 12 },
  { header: '素材来源 Material sources', key: 'materialList', width: 48 },
  { header: '待处理 To fix', key: 'issues', width: 36 },
  { header: '文件 File', key: 'fileName', width: 20 },
  { header: '登记时间 Registered', key: 'registeredAt', width: 18 }
];

function workRow(work) {
  return {
    workId: work.workId,
    title: work.title,
    author: work.author,
    workType: work.workType,
    aiShare: SHARE_NAMES[work.aiShare],
    aiTool: work.aiTool,
    promptSummary: work.promptSummary,
    explicitLabel: LABEL_NAMES[work.explicitLabel],
    implicitLabel: LABEL_NAMES[work.implicitLabel],
    materialCount: work.materials.length,
    materialList: work.materials.map((material) => `${material.name}（${LICENCE_NAMES[material.licence]}${material.source ? ` · ${material.source}` : ''}）`).join('；'),
    issues: work.issues.length === 0 ? '无 None' : work.issues.map((issue) => ISSUE_NAMES[issue]).join('；'),
    fileName: work.fileName,
    registeredAt: work.registeredAt.slice(0, 16).replace('T', ' ')
  };
}

function csvCell(value) {
  const cell = String(value ?? '');
  return /[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
}

export function toCsv(works) {
  const lines = [WORK_COLUMNS.map((column) => csvCell(column.header)).join(',')];
  for (const work of works) {
    const row = workRow(work);
    lines.push(WORK_COLUMNS.map((column) => csvCell(row[column.key])).join(','));
  }
  return `${CSV_BOM}${lines.join('\r\n')}\r\n`;
}

const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F5F7' } };
const BAND_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFAFC' } };

function styleTable(sheet) {
  sheet.views = [{ state: 'frozen', xSplit: 1, ySplit: 1 }];
  const header = sheet.getRow(1);
  header.font = { bold: true };
  header.fill = HEADER_FILL;
  header.height = 24;
  header.alignment = { vertical: 'middle', wrapText: true };
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber > 1) {
      row.alignment = { vertical: 'top', wrapText: true };
      if (rowNumber % 2 === 0) {
        row.fill = BAND_FILL;
      }
    }
  });
}

function addSummarySheet(workbook, works) {
  const totals = summarise(works);
  const sheet = workbook.addWorksheet('汇总 Summary');
  sheet.columns = [
    { header: '指标 Metric', key: 'metric', width: 30 },
    { header: '数量 Count', key: 'value', width: 12 },
    { header: '怎么算的 How it is counted', key: 'note', width: 64 }
  ];
  sheet.addRows([
    { metric: '登记作品 Works registered', value: totals.works, note: '登记表里的全部作品 Every work in this register' },
    { metric: 'AI 参与作品 Works using AI', value: totals.aiGenerated, note: '“AI 参与”选了“AI 生成”或“AI 辅助”的作品，都要加标识 Works marked AI-generated or AI-assisted; both need labels' },
    { metric: '双标识齐全 Both labels present', value: totals.fullyLabelled, note: '用了 AI 且显式、隐式标识都为“有” Uses AI and has both visible and metadata label' },
    { metric: '缺标识 Missing a label', value: totals.missingLabels, note: '用了 AI 但缺显式或隐式标识（按《标识办法》第四、五条须补上） Uses AI but misses a visible or metadata label' },
    { metric: '登记素材 Materials listed', value: totals.materials, note: '所有作品的素材条目之和 Sum of material entries across works' },
    { metric: '来源不明素材 Unknown-licence materials', value: totals.unknownLicence, note: '许可选了“来源不明”的素材，发布前需补授权 Materials whose licence is unknown' },
    { metric: '可以发布 Ready to publish', value: totals.ready, note: '没有任何待处理事项的作品 Works with nothing left to fix' }
  ]);
  sheet.getColumn('value').alignment = { horizontal: 'right' };
  sheet.addRow({});
  sheet.addRow({ metric: `导出时间 Exported ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC` });
  styleTable(sheet);
}

function addWorksSheet(workbook, works) {
  const sheet = workbook.addWorksheet('作品登记 Works');
  sheet.columns = WORK_COLUMNS;
  sheet.addRows(works.map(workRow));
  sheet.getColumn('materialCount').alignment = { horizontal: 'right', vertical: 'top' };
  styleTable(sheet);
}

function addMaterialsSheet(workbook, works) {
  const sheet = workbook.addWorksheet('素材明细 Materials');
  sheet.columns = [
    { header: '登记编号 Work ID', key: 'workId', width: 16 },
    { header: '作品名称 Title', key: 'title', width: 24 },
    { header: '素材名称 Material', key: 'name', width: 24 },
    { header: '来源/作者 Source', key: 'source', width: 22 },
    { header: '许可 Licence', key: 'licence', width: 24 },
    { header: '链接 URL', key: 'url', width: 40 }
  ];
  sheet.addRows(works.flatMap((work) => work.materials.map((material) => ({ workId: work.workId, title: work.title, name: material.name, source: material.source, licence: LICENCE_NAMES[material.licence], url: material.url }))));
  styleTable(sheet);
}

export async function toXlsx(works) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'AIGC 标识自查工具';
  workbook.created = new Date();
  addSummarySheet(workbook, works);
  addWorksSheet(workbook, works);
  addMaterialsSheet(workbook, works);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
