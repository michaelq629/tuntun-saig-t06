import { PDFDocument } from 'pdf-lib';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';
import { PT_PER_MM, contrastRatio } from './pdf-text.mjs';
import { renderPng, extractText } from './pdf-render.mjs';
import { TRIM_MM, BLEED_MM, SAFE_MM, MIN_TEXT_PT, TITLE_MIN_PT } from './poster.mjs';
import { BANNED_WORDS } from './copy.mjs';
import { chinaParts, clockText } from './china-time.mjs';

export const SHARE_DPI = 100;
export const MIN_CONTRAST = 4.5;
export const MIN_QR_MM = 25;
export const MIN_MODULE_MM = 0.5;
const SIZE_TOLERANCE_MM = 0.1;
const NEAR_WHITE = 250;
const BLEED_SAMPLE_PX = 3;

const text = (zh, en) => ({ zh, en });
const round = (value, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;

async function measureBoxes(bytes) {
  const doc = await PDFDocument.load(bytes);
  const page = doc.getPage(0);
  const toMm = (box) => ({ x: box.x / PT_PER_MM, y: box.y / PT_PER_MM, w: box.width / PT_PER_MM, h: box.height / PT_PER_MM });
  return { pages: doc.getPageCount(), media: toMm(page.getMediaBox()), trim: toMm(page.getTrimBox()), bleed: toMm(page.getBleedBox()) };
}

function bleedWhitePixels(png, bleedPx, pageMm) {
  let white = 0;
  let sampled = 0;
  const strip = Math.min(BLEED_SAMPLE_PX, Math.max(1, Math.floor(bleedPx)));
  const width = Math.min(png.width, Math.floor((pageMm.w / 25.4) * SHARE_DPI));
  const height = Math.min(png.height, Math.floor((pageMm.h / 25.4) * SHARE_DPI));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const isEdge = x < strip || y < strip || x >= width - strip || y >= height - strip;
      if (!isEdge) continue;
      const index = (y * png.width + x) * 4;
      sampled += 1;
      if (png.data[index] >= NEAR_WHITE && png.data[index + 1] >= NEAR_WHITE && png.data[index + 2] >= NEAR_WHITE) white += 1;
    }
  }
  return { white, sampled };
}

function isInsideSafeArea(box) {
  return box.x >= SAFE_MM && box.y >= SAFE_MM && box.x + box.w <= TRIM_MM.w - SAFE_MM && box.y + box.h <= TRIM_MM.h - SAFE_MM;
}

function requiredStrings(event) {
  const plan = event.plan;
  const parts = chinaParts(plan.startAt);
  return [
    { label: text('主题', 'theme'), value: plan.input.theme.replace(/\s/g, '').slice(0, 6) },
    { label: text('日期', 'date'), value: `${parts.month}.${String(parts.day).padStart(2, '0')}` },
    { label: text('时间', 'time'), value: clockText(plan.startAt) },
    { label: text('报名入口', 'sign-up call'), value: '扫码报名' },
    { label: text('名额', 'capacity'), value: `限 ${plan.input.capacity} 人` },
    { label: text('截止时间', 'deadline'), value: '截止' },
    { label: text('主办方', 'organiser'), value: plan.input.organiser },
    { label: text('红线声明', 'red-line note'), value: '仅用于本次活动' },
  ];
}

export async function verifyPoster(event, poster) {
  const { bytes, layout } = poster;
  const boxes = await measureBoxes(bytes);
  const bleedEach = [boxes.trim.x - boxes.media.x, boxes.trim.y - boxes.media.y, boxes.media.w - boxes.trim.w - (boxes.trim.x - boxes.media.x), boxes.media.h - boxes.trim.h - (boxes.trim.y - boxes.media.y)];
  const isSizeOk = Math.abs(boxes.trim.w - TRIM_MM.w) <= SIZE_TOLERANCE_MM && Math.abs(boxes.trim.h - TRIM_MM.h) <= SIZE_TOLERANCE_MM && bleedEach.every((value) => Math.abs(value - BLEED_MM) <= SIZE_TOLERANCE_MM) && boxes.pages === 1;

  const pngBytes = await renderPng(bytes, SHARE_DPI);
  const png = PNG.sync.read(pngBytes);
  const bleedPx = (BLEED_MM / 25.4) * SHARE_DPI;
  const bleed = bleedWhitePixels(png, bleedPx, boxes.media);
  const decoded = jsQR(new Uint8ClampedArray(png.data.buffer, png.data.byteOffset, png.data.length), png.width, png.height);
  const qr = layout.items.find((item) => item.type === 'qr');

  const texts = layout.items.filter((item) => item.type === 'text');
  const outside = layout.items.filter((item) => item.box && !isInsideSafeArea(item.box));
  const minTextPt = Math.min(...texts.map((item) => item.size));
  const title = texts.find((item) => item.role === 'title');
  const contrasts = texts.map((item) => ({ role: item.role, ratio: contrastRatio(item.color, item.background) }));
  const weakest = contrasts.reduce((low, item) => (item.ratio < low.ratio ? item : low), contrasts[0]);

  const pdfText = (await extractText(bytes)).replace(/\s+/g, ' ');
  const compact = pdfText.replace(/\s/g, '');
  const required = requiredStrings(event);
  const missing = required.filter((item) => !compact.includes(item.value.replace(/\s/g, '')));
  const bannedFound = BANNED_WORDS.zh.filter((word) => compact.includes(word));

  const checks = [
    { id: 'size', isOk: isSizeOk, label: text('A3 成品 + 3 mm 出血', 'A3 trim + 3 mm bleed'),
      detail: text(`成品 ${round(boxes.trim.w)} × ${round(boxes.trim.h)} mm，四边出血 ${bleedEach.map((value) => round(value)).join(' / ')} mm，整页 ${round(boxes.media.w)} × ${round(boxes.media.h)} mm`, `Trim ${round(boxes.trim.w)} × ${round(boxes.trim.h)} mm, bleed ${bleedEach.map((value) => round(value)).join(' / ')} mm per side, page ${round(boxes.media.w)} × ${round(boxes.media.h)} mm`) },
    { id: 'bleed', isOk: bleed.white === 0, label: text('底色铺满出血区', 'Colour runs into the bleed'),
      detail: text(`渲染后检查最外圈 ${bleed.sampled} 个像素，白边 ${bleed.white} 个；裁歪 3 mm 内不露白`, `Rendered and checked ${bleed.sampled} edge pixels: ${bleed.white} white; a cut up to 3 mm off shows no white edge`) },
    { id: 'safe', isOk: outside.length === 0, label: text(`文字和二维码离裁切线 ≥ ${SAFE_MM} mm`, `Text and QR ≥ ${SAFE_MM} mm inside the trim`),
      detail: text(`${layout.items.length - outside.length} / ${layout.items.length} 个元素在安全区内`, `${layout.items.length - outside.length} / ${layout.items.length} elements inside the safe area`) },
    { id: 'type', isOk: minTextPt >= MIN_TEXT_PT && title.size >= TITLE_MIN_PT, label: text('字够大', 'Type is big enough'),
      detail: text(`最小字号 ${minTextPt} pt（≥ ${MIN_TEXT_PT} pt，A3 张贴 1.5 米外可读）；标题 ${title.size} pt`, `Smallest text ${minTextPt} pt (≥ ${MIN_TEXT_PT} pt, readable from 1.5 m on A3); title ${title.size} pt`) },
    { id: 'contrast', isOk: weakest.ratio >= MIN_CONTRAST, label: text('文字和底色对比够', 'Text contrast is high enough'),
      detail: text(`最低对比度 ${round(weakest.ratio, 2)}:1（${weakest.role}），标准 ≥ ${MIN_CONTRAST}:1（WCAG AA）`, `Lowest contrast ${round(weakest.ratio, 2)}:1 (${weakest.role}); rule ≥ ${MIN_CONTRAST}:1 (WCAG AA)`) },
    { id: 'qr', isOk: Boolean(decoded) && decoded.data === layout.signupUrl && qr.box.w >= MIN_QR_MM && qr.moduleMm >= MIN_MODULE_MM, label: text('二维码能扫、指向报名页', 'QR code scans to the sign-up page'),
      detail: text(`从 ${SHARE_DPI} dpi 渲染图解码得到 ${decoded ? decoded.data : '（解码失败）'}；码宽 ${round(qr.box.w)} mm，每格 ${round(qr.moduleMm, 2)} mm`, `Decoded from a ${SHARE_DPI} dpi render: ${decoded ? decoded.data : '(failed)'}; ${round(qr.box.w)} mm wide, ${round(qr.moduleMm, 2)} mm per module`) },
    { id: 'info', isOk: missing.length === 0, label: text('关键信息都在', 'All key information is there'),
      detail: missing.length === 0 ? text(`从 PDF 里读出文字，${required.length} 项全部找到：${required.map((item) => item.label.zh).join('、')}`, `Read the text back from the PDF; all ${required.length} found: ${required.map((item) => item.label.en).join(', ')}`) : text(`缺：${missing.map((item) => item.label.zh).join('、')}`, `Missing: ${missing.map((item) => item.label.en).join(', ')}`) },
    { id: 'words', isOk: bannedFound.length === 0, label: text('没有广告法禁用词', 'No banned advertising words'),
      detail: text(bannedFound.length ? `发现：${bannedFound.join('、')}` : `对照 ${BANNED_WORDS.zh.length} 个极限词，0 个`, bannedFound.length ? `Found: ${bannedFound.join(', ')}` : `Checked ${BANNED_WORDS.zh.length} superlatives: none`) },
  ];
  return {
    checks,
    passed: checks.filter((item) => item.isOk).length,
    total: checks.length,
    decodedUrl: decoded?.data ?? null,
    minContrast: round(weakest.ratio, 2),
    minTextPt,
    sharePng: pngBytes,
    sharePx: { w: png.width, h: png.height },
  };
}
