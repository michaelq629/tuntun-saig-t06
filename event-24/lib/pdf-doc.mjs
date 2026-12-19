import { PDFDocument } from 'pdf-lib';
import { embedFonts } from './fonts.mjs';
import { mm, wrapText, hexToCmyk } from './pdf-text.mjs';

export const A4_MM = { w: 210, h: 297 };
const MARGIN_MM = 16;
const LINE_HEIGHT = 1.4;
const INK = '#1D1D1F';
const GREY = '#6E6E73';
const RULE = '#D2D2D7';

export class DocWriter {
  static async create({ title, author, createdAt, accent }) {
    const doc = await PDFDocument.create();
    doc.setTitle(title);
    doc.setAuthor(author);
    doc.setProducer('墨以文化活动助手 #24');
    doc.setCreator('墨以文化活动助手 #24');
    doc.setCreationDate(new Date(createdAt));
    doc.setModificationDate(new Date(createdAt));
    const fonts = await embedFonts(doc);
    const writer = new DocWriter(doc, fonts, accent);
    writer.addPage();
    return writer;
  }

  constructor(doc, fonts, accent) {
    this.doc = doc;
    this.fonts = fonts;
    this.accent = accent;
    this.width = A4_MM.w - MARGIN_MM * 2;
  }

  addPage() {
    this.page = this.doc.addPage([mm(A4_MM.w), mm(A4_MM.h)]);
    this.cursor = MARGIN_MM;
  }

  get remaining() {
    return A4_MM.h - MARGIN_MM - this.cursor;
  }

  ensure(heightMm) {
    if (heightMm > this.remaining) this.addPage();
  }

  drawLine(value, { x, y, size, weight = 'regular', color = INK }) {
    this.page.drawText(value, { x: mm(x), y: mm(A4_MM.h - y) - size * 0.88, size, font: this.fonts[weight], color: hexToCmyk(color) });
  }

  textBlock(value, { x = MARGIN_MM, width = this.width, size = 10, weight = 'regular', color = INK, gapAfter = 2 } = {}) {
    const lines = wrapText(value, this.fonts[weight], size, mm(width));
    const lineMm = (size * LINE_HEIGHT) / mm(1);
    this.ensure(lines.length * lineMm);
    lines.forEach((line, index) => this.drawLine(line, { x, y: this.cursor + index * lineMm, size, weight, color }));
    this.cursor += lines.length * lineMm + gapAfter;
  }

  heading(value, { size = 13 } = {}) {
    this.ensure(14);
    this.cursor += 3;
    this.textBlock(value, { size, weight: 'bold', color: this.accent, gapAfter: 2 });
  }

  title(value, subtitle, { size = 20 } = {}) {
    this.textBlock(value, { size, weight: 'bold', gapAfter: 1 });
    if (subtitle) this.textBlock(subtitle, { size: 10, color: GREY, gapAfter: 3 });
    this.rule();
  }

  rule() {
    this.page.drawRectangle({ x: mm(MARGIN_MM), y: mm(A4_MM.h - this.cursor), width: mm(this.width), height: 0.6, color: hexToCmyk(RULE) });
    this.cursor += 3;
  }

  table(columns, rows, { size = 9 } = {}) {
    const lineMm = (size * LINE_HEIGHT) / mm(1);
    const drawRow = (cells, weight, color) => {
      const wrapped = cells.map((cell, index) => wrapText(String(cell ?? ''), this.fonts[weight], size, mm(columns[index].width - 2)));
      const height = Math.max(...wrapped.map((lines) => lines.length)) * lineMm + 1.6;
      this.ensure(height);
      let x = MARGIN_MM;
      wrapped.forEach((lines, index) => {
        const column = columns[index];
        lines.forEach((line, lineIndex) => {
          const lineWidth = this.fonts[weight].widthOfTextAtSize(line, size) / mm(1);
          const left = column.align === 'right' ? x + column.width - 2 - lineWidth : x;
          this.drawLine(line, { x: left, y: this.cursor + 0.8 + lineIndex * lineMm, size, weight, color });
        });
        x += column.width;
      });
      this.cursor += height;
      this.page.drawRectangle({ x: mm(MARGIN_MM), y: mm(A4_MM.h - this.cursor), width: mm(this.width), height: 0.4, color: hexToCmyk(RULE) });
    };
    if (columns.some((column) => column.label)) drawRow(columns.map((column) => column.label), 'bold', GREY);
    for (const row of rows) drawRow(row, row.isTotal ? 'bold' : 'regular', INK);
    this.cursor += 3;
  }

  tiles(items) {
    const gap = 3;
    const width = (this.width - gap * (items.length - 1)) / items.length;
    const height = 18;
    this.ensure(height + 2);
    items.forEach((item, index) => {
      const x = MARGIN_MM + index * (width + gap);
      this.page.drawRectangle({ x: mm(x), y: mm(A4_MM.h - this.cursor - height), width: mm(width), height: mm(height), color: hexToCmyk('#F5F5F7') });
      this.drawLine(item.value, { x: x + 3, y: this.cursor + 2.5, size: 15, weight: 'bold', color: this.accent });
      this.drawLine(item.label, { x: x + 3, y: this.cursor + 10.5, size: 8, color: GREY });
    });
    this.cursor += height + 4;
  }

  bars(points, { height = 22, label }) {
    this.ensure(height + 8);
    const max = Math.max(1, ...points.map((point) => point.value));
    const barGap = 1;
    const barWidth = Math.min(8, (this.width - barGap * points.length) / Math.max(1, points.length));
    const baseY = this.cursor + height;
    points.forEach((point, index) => {
      const barHeight = (point.value / max) * (height - 6);
      const x = MARGIN_MM + index * (barWidth + barGap);
      this.page.drawRectangle({ x: mm(x), y: mm(A4_MM.h - baseY), width: mm(barWidth), height: mm(barHeight), color: hexToCmyk(this.accent) });
      if (index === 0 || index === points.length - 1) this.drawLine(point.label, { x, y: baseY + 1, size: 7, color: GREY });
    });
    if (label) this.drawLine(label, { x: MARGIN_MM + points.length * (barWidth + barGap) + 4, y: this.cursor + height - 6, size: 8, color: GREY });
    this.cursor = baseY + 6;
  }

  placeholders(labels, heightMm) {
    const gap = 3;
    const width = (this.width - gap * (labels.length - 1)) / labels.length;
    this.ensure(heightMm + 2);
    labels.forEach((label, index) => {
      const x = MARGIN_MM + index * (width + gap);
      this.page.drawRectangle({ x: mm(x), y: mm(A4_MM.h - this.cursor - heightMm), width: mm(width), height: mm(heightMm), color: hexToCmyk('#F5F5F7'), borderColor: hexToCmyk(RULE), borderWidth: 0.6, borderDashArray: [3, 2] });
      this.drawLine(label, { x: x + 3, y: this.cursor + heightMm / 2 - 2, size: 8, color: GREY });
    });
    this.cursor += heightMm + 3;
  }

  async save() {
    return this.doc.save({ useObjectStreams: false });
  }
}
