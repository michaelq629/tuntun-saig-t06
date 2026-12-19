import zlib from 'node:zlib';

type Fmt = 'text' | 'int' | 'dec1' | 'pct' | 'datetime';
export type Cell = string | number | null;
export type Sheet = { name: string; title?: string; notes?: string[]; columns: { h: string; w?: number; fmt?: Fmt }[]; rows: Cell[][]; freezeCol?: boolean };

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf: Buffer) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

function zip(files: { name: string; data: string | Buffer }[]) {
  const locals: Buffer[] = []; const centrals: Buffer[] = []; let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8'); const raw = Buffer.from(f.data); const comp = zlib.deflateRawSync(raw); const crc = crc32(raw);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(0, 10); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(0, 12); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(offset, 42);
    locals.push(lh, name, comp); centrals.push(ch, name); offset += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(centrals); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

const esc = (s: unknown) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
const col = (i: number) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

const FMTS: Fmt[] = ['text', 'int', 'dec1', 'pct', 'datetime'];
const NUMFMT: Record<Fmt, number> = { text: 49, int: 1, dec1: 164, pct: 165, datetime: 166 };
function stylesXml() {
  const xfs: string[] = [];
  for (const f of FMTS) for (const kind of [0, 1, 2]) {
    const align = f === 'text' ? '<alignment vertical="top" wrapText="1"/>' : '<alignment horizontal="right" vertical="top"/>';
    xfs.push(`<xf numFmtId="${NUMFMT[f]}" fontId="${kind === 2 ? 1 : 0}" fillId="${kind === 1 ? 2 : kind === 2 ? 3 : 0}" borderId="${kind === 2 ? 1 : 0}" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1">${kind === 2 ? '<alignment vertical="center" wrapText="1"/>' : align}</xf>`);
  }
  xfs.push('<xf numFmtId="0" fontId="2" fillId="0" borderId="0" applyFont="1"/>');
  xfs.push('<xf numFmtId="0" fontId="3" fillId="0" borderId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="0.0"/><numFmt numFmtId="165" formatCode="0.0%"/><numFmt numFmtId="166" formatCode="yyyy-mm-dd hh:mm"/></numFmts>
<fonts count="4"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font><font><b/><sz val="15"/><name val="Arial"/></font><font><i/><sz val="10"/><color rgb="FF555555"/><name val="Arial"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF3F6FA"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCE6F2"/></patternFill></fill></fills>
<borders count="2"><border/><border><bottom style="thin"><color rgb="FF8899AA"/></bottom></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}
const TITLE = FMTS.length * 3; const NOTE = TITLE + 1;
const st = (fmt: Fmt, kind: number) => FMTS.indexOf(fmt) * 3 + kind;
const toSerial = (ms: number) => (ms + 8 * 3600e3) / 86400e3 + 25569;

function sheetXml(s: Sheet) {
  const out: string[] = []; let r = 0;
  const cell = (c: number, v: Cell | undefined, style: number) => {
    const ref = col(c) + (r + 1);
    if (v === null || v === undefined || v === '') return `<c r="${ref}" s="${style}"/>`;
    if (typeof v === 'number') return `<c r="${ref}" s="${style}"><v>${v}</v></c>`;
    return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  };
  if (s.title) { out.push(`<row r="${r + 1}" ht="24" customHeight="1">${cell(0, s.title, TITLE)}</row>`); r++; }
  for (const n of s.notes || []) { out.push(`<row r="${r + 1}">${cell(0, n, NOTE)}</row>`); r++; }
  if (s.title || (s.notes || []).length) { out.push(`<row r="${r + 1}"/>`); r++; }
  const headerRow = r + 1;
  out.push(`<row r="${r + 1}" ht="22" customHeight="1">${s.columns.map((c, i) => cell(i, c.h, st('text', 2))).join('')}</row>`); r++;
  s.rows.forEach((row, ri) => {
    const kind = ri % 2 ? 1 : 0;
    out.push(`<row r="${r + 1}">${row.map((v, i) => {
      const fmt: Fmt = s.columns[i]?.fmt || 'text';
      if (fmt === 'datetime' && v) v = toSerial(new Date(v).getTime());
      return cell(i, v, st(typeof v === 'string' && fmt !== 'text' ? 'text' : fmt, kind));
    }).join('')}</row>`); r++;
  });
  const fc = s.freezeCol ? 1 : 0;
  const pane = `<pane ${fc ? 'xSplit="1" ' : ''}ySplit="${headerRow}" topLeftCell="${col(fc)}${headerRow + 1}" activePane="${fc ? 'bottomRight' : 'bottomLeft'}" state="frozen"/>`;
  const cols = s.columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.w || 14}" customWidth="1"/>`).join('');
  const merge = s.title ? `<mergeCells count="${1 + (s.notes || []).length}">${[s.title, ...(s.notes || [])].map((_, i) => `<mergeCell ref="A${i + 1}:${col(Math.max(s.columns.length - 1, 3))}${i + 1}"/>`).join('')}</mergeCells>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="16"/><cols>${cols}</cols><sheetData>${out.join('')}</sheetData>${merge}</worksheet>`;
}

export function buildXlsx(sheets: Sheet[]): Buffer {
  const files: { name: string; data: string | Buffer }[] = [];
  files.push({ name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` });
  files.push({ name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` });
  files.push({ name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` });
  files.push({ name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` });
  files.push({ name: 'xl/styles.xml', data: stylesXml() });
  sheets.forEach((s, i) => files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) }));
  return zip(files);
}
