import { PDFDocument } from 'pdf-lib';
import QRCode from 'qrcode';
import { embedFonts } from './fonts.mjs';
import { mm, wrapText, hexToCmyk } from './pdf-text.mjs';
import { clockText, shortDateText, chinaParts, dateTimeText } from './china-time.mjs';
import { RED_LINE_SHORT } from './privacy.mjs';
import { signupLink } from './copy.mjs';

export const TRIM_MM = { w: 297, h: 420 };
export const BLEED_MM = 3;
export const SAFE_MM = 10;
export const MARGIN_MM = 20;
export const MIN_TEXT_PT = 14;
export const TITLE_MAX_PT = 120;
export const TITLE_MIN_PT = 48;
export const QR_SIZE_MM = 56;
export const QR_QUIET_MODULES = 4;
export const BLOCK_BOTTOM_MM = 228;
const TITLE_TOP_MM = 42;
const ROUTE_STRIP_TOP_MM = 356;
const STRIP_SEGMENT = /[^→·]+[→·]\s*|[^→·]+$/g;
const TITLE_MAX_HEIGHT_MM = 118;
const TITLE_MAX_LINES = 4;
const LINE_HEIGHT = 1.18;
const ASCENT = 0.88;

export const POSTER_THEMES = {
  brick: { name: { zh: '红砖', en: 'Red brick' }, accent: '#8E3B2E', dark: '#5C2219', paper: '#F6F0E6', ink: '#2B211C', onAccent: '#FFFFFF', soft: '#E9D9C4' },
  river: { name: { zh: '江水蓝', en: 'River blue' }, accent: '#1F4E6E', dark: '#11314A', paper: '#F1F4F3', ink: '#1C252B', onAccent: '#FFFFFF', soft: '#CFDCE3' },
  ink: { name: { zh: '墨色', en: 'Ink' }, accent: '#2C2B29', dark: '#141413', paper: '#F4F0E8', ink: '#1F1E1C', onAccent: '#FFFFFF', soft: '#D9D3C7' },
};
export const DEFAULT_THEME = 'brick';

const SKYLINE = [
  'M0 64 L0 34 L26 34 L26 26 L44 26 L44 64 Z',
  'M44 64 L44 20 L70 20 L70 12 Q76 -4 82 12 L82 20 L96 20 L96 64 Z',
  'M96 64 L96 30 L132 30 L132 22 L140 22 L140 30 L150 30 L150 64 Z',
  'M150 64 L150 16 L168 6 L186 16 L186 64 Z',
  'M186 64 L186 28 L214 28 L214 18 Q222 6 230 18 L230 28 L246 28 L246 64 Z',
  'M246 64 L246 36 L272 36 L272 24 L290 24 L290 36 L303 36 L303 64 Z',
].join(' ');
const SKYLINE_HEIGHT = 64;

function windowsPath() {
  const parts = [];
  const rows = [[4, 40, 5, 8], [48, 28, 7, 10], [100, 38, 9, 8], [154, 24, 5, 10], [190, 34, 9, 8], [250, 42, 9, 6]];
  for (const [startX, topY, count, gap] of rows) {
    for (let index = 0; index < count && startX + index * gap + 5 < 300; index += 1) {
      for (const rowY of [topY, topY + 13]) {
        const x = startX + index * gap;
        if (rowY + 9 > SKYLINE_HEIGHT - 2) continue;
        parts.push(`M${x} ${rowY + 9} L${x} ${rowY + 2.5} Q${x + 2} ${rowY - 1} ${x + 4} ${rowY + 2.5} L${x + 4} ${rowY + 9} Z`);
      }
    }
  }
  return parts.join(' ');
}

class PosterCanvas {
  constructor(page, fonts, colors) {
    this.page = page;
    this.fonts = fonts;
    this.colors = colors;
    this.items = [];
  }

  x(value) {
    return mm(value + BLEED_MM);
  }

  y(value) {
    return mm(TRIM_MM.h + BLEED_MM - value);
  }

  rect(box, colorHex, { opacity = 1 } = {}) {
    this.page.drawRectangle({ x: this.x(box.x), y: this.y(box.y + box.h), width: mm(box.w), height: mm(box.h), color: hexToCmyk(colorHex), opacity });
  }

  path(pathData, { x, y, scale, colorHex, opacity = 1 }) {
    this.page.drawSvgPath(pathData, { x: this.x(x), y: this.y(y), scale: mm(scale), color: hexToCmyk(colorHex), opacity, borderWidth: 0 });
  }

  lines(lines, { x, y, size, weight = 'regular', colorHex, backgroundHex, role }) {
    const font = this.fonts[weight];
    const lineMm = (size * LINE_HEIGHT) / mm(1);
    lines.forEach((line, index) => {
      this.page.drawText(line, { x: this.x(x), y: this.y(y + index * lineMm) - size * ASCENT, size, font, color: hexToCmyk(colorHex) });
    });
    const width = Math.max(0, ...lines.map((line) => font.widthOfTextAtSize(line, size))) / mm(1);
    const height = lines.length * lineMm;
    this.items.push({ type: 'text', role, text: lines.join(''), size, color: colorHex, background: backgroundHex, box: { x, y, w: width, h: height } });
    return y + height;
  }

  paragraph(value, options) {
    const lines = wrapText(value, this.fonts[options.weight ?? 'regular'], options.size, mm(options.width), { keepTogether: options.keepTogether });
    return this.lines(lines, options);
  }
}

const PHRASE_BREAK = /(?=\s*[+＋|｜·・：:])/;
const PHRASE_SIZE_ALLOWANCE_PT = 16;

function phraseLines(theme, font, size, widthMm) {
  return theme.split(PHRASE_BREAK).map((phrase) => phrase.trim()).filter(Boolean).flatMap((phrase) => wrapText(phrase, font, size, mm(widthMm)));
}

function largestFit(layout) {
  for (let size = TITLE_MAX_PT; size >= TITLE_MIN_PT; size -= 4) {
    const lines = layout(size);
    const heightMm = (lines.length * size * LINE_HEIGHT) / mm(1);
    if (lines.length <= TITLE_MAX_LINES && heightMm <= TITLE_MAX_HEIGHT_MM) return { size, lines };
  }
  return null;
}

export function fitTitle(theme, font, widthMm) {
  const byPhrase = largestFit((size) => phraseLines(theme, font, size, widthMm));
  const byWord = largestFit((size) => wrapText(theme, font, size, mm(widthMm)));
  if (byPhrase && (!byWord || byPhrase.size >= byWord.size - PHRASE_SIZE_ALLOWANCE_PT)) return byPhrase;
  if (byWord) return byWord;
  return { size: TITLE_MIN_PT, lines: wrapText(theme, font, TITLE_MIN_PT, mm(widthMm)).slice(0, TITLE_MAX_LINES) };
}

function drawQr(canvas, url, box) {
  const qr = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const count = qr.modules.size;
  const moduleMm = box.w / (count + QR_QUIET_MODULES * 2);
  canvas.rect(box, '#FFFFFF');
  const darkHex = '#000000';
  for (let row = 0; row < count; row += 1) {
    let runStart = -1;
    for (let column = 0; column <= count; column += 1) {
      const isDark = column < count && qr.modules.get(row, column);
      if (isDark && runStart < 0) runStart = column;
      if (!isDark && runStart >= 0) {
        canvas.rect({ x: box.x + (QR_QUIET_MODULES + runStart) * moduleMm, y: box.y + (QR_QUIET_MODULES + row) * moduleMm, w: (column - runStart) * moduleMm + 0.02, h: moduleMm + 0.02 }, darkHex);
        runStart = -1;
      }
    }
  }
  canvas.items.push({ type: 'qr', url, modules: count, moduleMm, box });
}

function stripText(plan) {
  if (plan.route) return plan.route.stops.map((stop) => stop.nameZh.replace(/（.*）/, '')).join(' → ') + (plan.formats.includes('workshop') ? ' → 手作工作坊' : '');
  return plan.timeline.filter((block) => !block.isStaffOnly).map((block) => `${clockText(block.startAt)} ${block.title.zh}`).join(' · ');
}

function posterDate(plan) {
  const parts = chinaParts(plan.startAt);
  return `${parts.month}.${String(parts.day).padStart(2, '0')}`;
}

export async function buildPoster(event, { theme = event.posterTheme ?? DEFAULT_THEME } = {}) {
  const colors = POSTER_THEMES[theme] ?? POSTER_THEMES[DEFAULT_THEME];
  const plan = event.plan;
  const doc = await PDFDocument.create();
  doc.setTitle(`${plan.input.theme} · A3 海报`);
  doc.setAuthor(plan.input.organiser);
  doc.setProducer('墨以文化活动助手 #24');
  doc.setCreator('墨以文化活动助手 #24');
  doc.setCreationDate(new Date(plan.createdAt));
  doc.setModificationDate(new Date(plan.createdAt));
  const fonts = await embedFonts(doc);
  const pageW = TRIM_MM.w + BLEED_MM * 2;
  const pageH = TRIM_MM.h + BLEED_MM * 2;
  const page = doc.addPage([mm(pageW), mm(pageH)]);
  page.setMediaBox(0, 0, mm(pageW), mm(pageH));
  page.setBleedBox(0, 0, mm(pageW), mm(pageH));
  page.setTrimBox(mm(BLEED_MM), mm(BLEED_MM), mm(TRIM_MM.w), mm(TRIM_MM.h));
  const canvas = new PosterCanvas(page, fonts, colors);
  const full = { x: -BLEED_MM, w: pageW };
  const contentW = TRIM_MM.w - MARGIN_MM * 2;

  canvas.rect({ ...full, y: -BLEED_MM, h: pageH }, colors.paper);
  canvas.rect({ ...full, y: -BLEED_MM, h: BLOCK_BOTTOM_MM + BLEED_MM }, colors.accent);
  canvas.path(SKYLINE, { x: -BLEED_MM, y: BLOCK_BOTTOM_MM - SKYLINE_HEIGHT, scale: 1, colorHex: colors.dark });
  canvas.path(windowsPath(), { x: -BLEED_MM, y: BLOCK_BOTTOM_MM - SKYLINE_HEIGHT, scale: 1, colorHex: colors.soft, opacity: 0.35 });

  canvas.lines([`${plan.input.organiser} · ${plan.formatNames.map((name) => name.zh).join(' + ')}`], { x: MARGIN_MM, y: 20, size: 18, weight: 'bold', colorHex: colors.onAccent, backgroundHex: colors.accent, role: 'kicker' });
  const title = fitTitle(plan.input.theme, fonts.bold, contentW);
  canvas.lines(title.lines, { x: MARGIN_MM, y: TITLE_TOP_MM, size: title.size, weight: 'bold', colorHex: colors.onAccent, backgroundHex: colors.accent, role: 'title' });

  const lowerTop = BLOCK_BOTTOM_MM + 14;
  const qrX = TRIM_MM.w - MARGIN_MM - QR_SIZE_MM;
  const leftW = qrX - MARGIN_MM - 12;
  canvas.lines([posterDate(plan)], { x: MARGIN_MM, y: lowerTop, size: 88, weight: 'bold', colorHex: colors.accent, backgroundHex: colors.paper, role: 'date' });
  const day = shortDateText(plan.startAt);
  let cursor = canvas.lines([`${day.zh.replace(/^\d+月\d+日/, '')} ${clockText(plan.startAt)}–${clockText(plan.endAt)}`], { x: MARGIN_MM, y: lowerTop + 33, size: 28, weight: 'bold', colorHex: colors.ink, backgroundHex: colors.paper, role: 'time' });
  cursor = canvas.paragraph(`集合：${plan.meetingPoint.zh}`, { x: MARGIN_MM, y: cursor + 4, width: leftW, size: 20, colorHex: colors.ink, backgroundHex: colors.paper, role: 'venue' });
  cursor += 8;
  plan.highlights.forEach((highlight, index) => {
    canvas.lines([`0${index + 1}`], { x: MARGIN_MM, y: cursor, size: 22, weight: 'bold', colorHex: colors.accent, backgroundHex: colors.paper, role: 'highlight-number' });
    cursor = canvas.paragraph(highlight.zh, { x: MARGIN_MM + 14, y: cursor, width: leftW - 14, size: 22, colorHex: colors.ink, backgroundHex: colors.paper, role: 'highlight' }) + 4;
  });
  const stripTop = Math.max(cursor + 8, ROUTE_STRIP_TOP_MM);
  canvas.rect({ x: MARGIN_MM, y: stripTop - 4, w: contentW, h: 0.6 }, colors.soft);
  canvas.lines([plan.route ? '路线' : '流程'], { x: MARGIN_MM, y: stripTop + 2, size: 18, weight: 'bold', colorHex: colors.accent, backgroundHex: colors.paper, role: 'strip-label' });
  canvas.paragraph(stripText(plan), { x: MARGIN_MM + 18, y: stripTop + 2, width: contentW - 18, size: 18, colorHex: colors.ink, backgroundHex: colors.paper, role: 'strip', keepTogether: STRIP_SEGMENT });

  const qrBox = { x: qrX, y: lowerTop + 2, w: QR_SIZE_MM, h: QR_SIZE_MM };
  drawQr(canvas, signupLink(event), qrBox);
  let qrCursor = canvas.lines(['扫码报名'], { x: qrX, y: qrBox.y + QR_SIZE_MM + 5, size: 26, weight: 'bold', colorHex: colors.accent, backgroundHex: colors.paper, role: 'cta' });
  qrCursor = canvas.lines([`限 ${plan.input.capacity} 人 · 满额候补`], { x: qrX, y: qrCursor + 2, size: 16, colorHex: colors.ink, backgroundHex: colors.paper, role: 'capacity' });
  const deadline = dateTimeText(plan.signupDeadlineAt).zh.replace(/^\d+年/, '').replace(/ 周./, '');
  canvas.paragraph(`${deadline} 截止`, { x: qrX, y: qrCursor + 1, width: QR_SIZE_MM, size: 16, colorHex: colors.ink, backgroundHex: colors.paper, role: 'deadline' });

  const footerTop = TRIM_MM.h - 30;
  canvas.rect({ ...full, y: footerTop, h: 30 + BLEED_MM }, colors.dark);
  canvas.lines([`主办：${plan.input.organiser}   地点：${plan.input.venue}`], { x: MARGIN_MM, y: footerTop + 6, size: 15, colorHex: colors.onAccent, backgroundHex: colors.dark, role: 'organiser' });
  canvas.lines([RED_LINE_SHORT.zh], { x: MARGIN_MM, y: footerTop + 14, size: 14, colorHex: colors.soft, backgroundHex: colors.dark, role: 'redline' });

  const bytes = await doc.save({ useObjectStreams: false });
  return { bytes, layout: { theme, colors, pageMm: { w: pageW, h: pageH }, trimMm: TRIM_MM, bleedMm: BLEED_MM, items: canvas.items, signupUrl: signupLink(event) } };
}
