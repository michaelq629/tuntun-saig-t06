import ExcelJS from 'exceljs';
import { WEEKDAY_ZH, WEEKDAY_EN } from './dates.js';
import { weatherById } from './weather.js';
import { describeEntry } from './reports.js';

const YUAN_FORMAT = '"¥"#,##0.00';
const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF6EFE7' } };
const BAND_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFBF8F4' } };
const EN = {"项目": "Item", "数值": "Value", "怎么算的": "How it is worked out", "名称": "Name", "规格": "Size", "数量": "Qty", "单位": "Unit", "金额（元）": "Amount (yuan)", "日期": "Date", "类型": "Type", "单价（元）": "Unit price (yuan)", "来源": "Source", "店主原话": "Owner's words", "卖出": "Sale", "进货": "Purchase", "语音": "Voice", "打字": "Typed", "手填": "Manual", "模拟": "Simulated", "日报汇总": "Daily summary", "店名": "Shop", "天气": "Weather", "演示用模拟天气，不是真实记录": "Simulated weather for the demo, not a real record", "营业额": "Revenue", "当天所有“卖出”记录的金额相加；每条金额 = 菜单价 × 份数": "Sum of all sales that day; each line = menu price x quantity", "进货支出": "Purchases", "当天所有“进货”记录的金额相加": "Sum of all purchases that day", "当天结余": "Net for the day", "营业额 − 进货支出（粗算，没算房租、人工、水电）": "Revenue - purchases (rough: rent, wages and utilities not included)", "卖出面（份）": "Noodle portions sold", "按配方折算：一碗面算 1 份，双人套餐 2 份，加面 0.5 份": "From the recipes: one bowl = 1 portion, set for two = 2, extra noodles = 0.5", "记账条数": "Ledger lines", "卖出明细": "Sales", "进货明细": "Purchases", "原始流水": "Raw ledger", "周报汇总": "Weekly summary", "周": "Week", "周一到周日": "Monday to Sunday", "本周营业额": "Revenue this week", "本周每天营业额相加": "Sum of each day this week", "本周进货支出": "Purchases this week", "本周每天进货金额相加": "Sum of each day this week", "本周结余": "Net this week", "营业额 − 进货支出（粗算）": "Revenue - purchases (rough)", "有记账的天数": "Days with records", "日均营业额": "Average daily revenue", "本周营业额 ÷ 有记账的天数": "Revenue this week / days with records", "按配方折算": "From the recipes", "每天": "By day", "星期": "Day", "营业额（元）": "Revenue (yuan)", "进货（元）": "Purchases (yuan)", "结余（元）": "Net (yuan)", "面（份）": "Noodles (portions)", "汇总": "Summary", "至": "to", "（模拟）": " (simulated)"};
const translator = (lang) => (text) => (lang === 'en' ? EN[text] ?? text : text);
const yuan = (fen) => Math.round(fen) / 100;
const pick = (pair, lang) => (pair ? pair[lang] ?? pair.zh : '');

function weatherText(w, lang) {
  if (!w) return '';
  const kind = weatherById(w.weather);
  return `${lang === 'en' ? kind?.en ?? '' : kind?.zh ?? ''} ${w.tempC}°C${translator(lang)('（模拟）')}`;
}

function styleHeader(sheet) {
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).height = 22;
  sheet.getRow(1).eachCell((cell) => { cell.fill = HEADER_FILL; cell.alignment = { vertical: 'middle' }; });
}

function addTable(workbook, lang, title, columns, rows) {
  const tr = translator(lang);
  const sheet = workbook.addWorksheet(tr(title), { views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }] });
  sheet.columns = columns.map((c) => ({ header: tr(c.header), key: c.key, width: c.width }));
  styleHeader(sheet);
  rows.forEach((row, i) => {
    const added = sheet.addRow(row);
    if (i % 2 === 1) added.eachCell((cell) => { cell.fill = BAND_FILL; });
  });
  columns.forEach((c, i) => {
    const column = sheet.getColumn(i + 1);
    if (c.money) column.numFmt = YUAN_FORMAT;
    if (c.money || c.number) column.alignment = { horizontal: 'right' };
  });
}

function summarySheet(workbook, lang, title, pairs) {
  const tr = translator(lang);
  const sheet = workbook.addWorksheet(tr(title), { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = [{ header: tr('项目'), key: 'k', width: 24 }, { header: tr('数值'), key: 'v', width: 22 }, { header: tr('怎么算的'), key: 'how', width: 66 }];
  styleHeader(sheet);
  for (const [k, v, how, money] of pairs) {
    const row = sheet.addRow({ k: tr(k), v: money ? yuan(v) : v, how: tr(how) });
    if (money) row.getCell(2).numFmt = YUAN_FORMAT;
    row.getCell(2).alignment = { horizontal: 'right' };
  }
}

const itemColumns = [
  { header: '名称', key: 'name', width: 26 }, { header: '规格', key: 'spec', width: 8 }, { header: '数量', key: 'qty', width: 10, number: true },
  { header: '单位', key: 'unit', width: 6 }, { header: '金额（元）', key: 'amount', width: 14, money: true },
];
const itemRow = (line, lang) => ({ name: pick(line.name, lang), spec: pick(line.specName, lang), qty: line.qty, unit: line.unit, amount: yuan(line.amount) });

const ledgerColumns = [
  { header: '日期', key: 'day', width: 12 }, { header: '类型', key: 'kind', width: 9 }, { header: '名称', key: 'name', width: 24 },
  { header: '规格', key: 'spec', width: 8 }, { header: '数量', key: 'qty', width: 9, number: true }, { header: '单位', key: 'unit', width: 6 },
  { header: '单价（元）', key: 'unitPrice', width: 12, money: true }, { header: '金额（元）', key: 'amount', width: 12, money: true },
  { header: '来源', key: 'source', width: 10 }, { header: '店主原话', key: 'said', width: 60 },
];
const SOURCE_ZH = { voice: '语音', text: '打字', manual: '手填', sim: '模拟' };

function ledgerRow(entry, lang) {
  const tr = translator(lang);
  const e = describeEntry(entry);
  return {
    day: e.day, kind: tr(e.kind === 'sale' ? '卖出' : '进货'), name: pick(e.name, lang), spec: pick(e.specName, lang), qty: e.qty, unit: e.unit,
    unitPrice: e.unitPrice === null || e.unitPrice === undefined ? null : yuan(e.unitPrice), amount: yuan(e.amount), source: tr(SOURCE_ZH[e.source] ?? e.source), said: e.said ?? '',
  };
}

export async function dayWorkbook(report, shopName, lang = 'zh') {
  const workbook = new ExcelJS.Workbook();
  const t = report.totals;
  const weekday = lang === 'en' ? WEEKDAY_EN[report.weekday] : WEEKDAY_ZH[report.weekday];
  summarySheet(workbook, lang, '日报汇总', [
    ['店名', shopName, ''],
    ['日期', `${report.day} ${weekday}`, ''],
    ['天气', weatherText(report.weather, lang), '演示用模拟天气，不是真实记录'],
    ['营业额', t.revenue, '当天所有“卖出”记录的金额相加；每条金额 = 菜单价 × 份数', true],
    ['进货支出', t.cost, '当天所有“进货”记录的金额相加', true],
    ['当天结余', t.net, '营业额 − 进货支出（粗算，没算房租、人工、水电）', true],
    ['卖出面（份）', t.noodles, '按配方折算：一碗面算 1 份，双人套餐 2 份，加面 0.5 份'],
    ['记账条数', t.entryCount, ''],
  ]);
  addTable(workbook, lang, '卖出明细', itemColumns, report.sales.map((l) => itemRow(l, lang)));
  addTable(workbook, lang, '进货明细', itemColumns, report.purchases.map((l) => itemRow(l, lang)));
  addTable(workbook, lang, '原始流水', ledgerColumns, report.entries.map((e) => ledgerRow(e, lang)));
  return workbook.xlsx.writeBuffer();
}

export async function weekWorkbook(report, entries, shopName, lang = 'zh') {
  const workbook = new ExcelJS.Workbook();
  const t = report.totals;
  summarySheet(workbook, lang, '周报汇总', [
    ['店名', shopName, ''],
    ['周', `${report.start} – ${report.end}`, '周一到周日'],
    ['本周营业额', t.revenue, '本周每天营业额相加', true],
    ['本周进货支出', t.cost, '本周每天进货金额相加', true],
    ['本周结余', t.net, '营业额 − 进货支出（粗算）', true],
    ['有记账的天数', t.daysWithData, ''],
    ['日均营业额', t.avgRevenue, '本周营业额 ÷ 有记账的天数', true],
    ['卖出面（份）', t.noodles, '按配方折算'],
  ]);
  addTable(workbook, lang, '每天', [
    { header: '日期', key: 'day', width: 12 }, { header: '星期', key: 'weekday', width: 6 }, { header: '天气', key: 'weather', width: 22 },
    { header: '营业额（元）', key: 'revenue', width: 15, money: true }, { header: '进货（元）', key: 'cost', width: 15, money: true },
    { header: '结余（元）', key: 'net', width: 13, money: true }, { header: '面（份）', key: 'noodles', width: 12, number: true },
  ], report.perDay.map((d) => ({ day: d.day, weekday: lang === 'en' ? WEEKDAY_EN[d.weekday] : WEEKDAY_ZH[d.weekday], weather: weatherText(d.weather, lang), revenue: yuan(d.revenue), cost: yuan(d.cost), net: yuan(d.net), noodles: d.noodles })));
  addTable(workbook, lang, '卖出明细', itemColumns, report.sales.map((l) => itemRow(l, lang)));
  addTable(workbook, lang, '进货明细', itemColumns, report.purchases.map((l) => itemRow(l, lang)));
  addTable(workbook, lang, '原始流水', ledgerColumns, entries.map((e) => ledgerRow(e, lang)));
  return workbook.xlsx.writeBuffer();
}
