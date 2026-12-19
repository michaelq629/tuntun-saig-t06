import sharp from 'sharp';
import {
  decodePngText,
  detectFormat,
  readJpegSegments,
  readPngChunks,
  readWebpChunks,
  writeJpegSegments,
  writePngChunks,
  writeWebpChunks
} from './containers.mjs';

export const LABEL_TEXTS = ['AI生成', '由AI生成', 'AI生成内容'];
export const CORNERS = ['bottom-right', 'bottom-left', 'top-right', 'top-left'];

const LABEL_HEIGHT_SHARE = 0.05;
const MIN_LABEL_FONT_PX = 14;
const MARGIN_SHARE = 0.02;
const PLATE_OPACITY = 0.55;
const JPEG_QUALITY = 92;
const WEBP_QUALITY = 90;
const PNG_METADATA_CHUNKS = ['tEXt', 'iTXt', 'zTXt', 'eXIf', 'caBX', 'iCCP'];
const WEBP_METADATA_CHUNKS = ['EXIF', 'XMP ', 'ICCP', 'C2PA'];
const WEBP_FLAGS = { ICCP: 0x20, EXIF: 0x08, 'XMP ': 0x04 };

function labelGeometry(width, height, text) {
  const fontSize = Math.max(MIN_LABEL_FONT_PX, Math.round(Math.min(width, height) * LABEL_HEIGHT_SHARE));
  const glyphs = [...text].reduce((sum, character) => sum + (character.charCodeAt(0) > 255 ? 1 : 0.62), 0);
  const padding = Math.round(fontSize * 0.4);
  return { fontSize, padding, plateWidth: Math.round(glyphs * fontSize + padding * 2), plateHeight: Math.round(fontSize * 1.45), margin: Math.round(Math.min(width, height) * MARGIN_SHARE) };
}

function plateBox(corner, width, height, geometry) {
  return {
    x: corner.endsWith('right') ? width - geometry.margin - geometry.plateWidth : geometry.margin,
    y: corner.startsWith('bottom') ? height - geometry.margin - geometry.plateHeight : geometry.margin,
    width: geometry.plateWidth,
    height: geometry.plateHeight
  };
}

function overlaps(first, second) {
  return first.x < second.x + second.width && second.x < first.x + first.width && first.y < second.y + second.height && second.y < first.y + first.height;
}

export function chooseCorner({ preferred, width, height, text, occupied }) {
  const geometry = labelGeometry(width, height, text);
  const order = CORNERS.includes(preferred) ? [preferred, ...CORNERS.filter((corner) => corner !== preferred)] : CORNERS;
  const pixelBoxes = occupied.map((box) => ({ x: box.x * width, y: box.y * height, width: box.width * width, height: box.height * height }));
  const free = order.find((corner) => !pixelBoxes.some((box) => overlaps(plateBox(corner, width, height, geometry), box)));
  return free ? { corner: free, box: plateBox(free, width, height, geometry), geometry } : null;
}

function labelSvg({ width, height, text, box, geometry }) {
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" rx="${Math.round(box.height * 0.25)}" fill="#000" fill-opacity="${PLATE_OPACITY}"/><text x="${box.x + geometry.padding}" y="${box.y + Math.round(box.height * 0.74)}" font-family="Noto Sans CJK SC, PingFang SC, Microsoft YaHei, sans-serif" font-weight="700" font-size="${geometry.fontSize}" fill="#fff">${escaped}</text></svg>`);
}

function transplantPng(original, rendered) {
  const kept = readPngChunks(original).filter((chunk) => PNG_METADATA_CHUNKS.includes(chunk.type));
  const keptTextKeys = new Set(kept.map((chunk) => `${chunk.type}:${decodePngText(chunk)?.keyword ?? ''}`));
  const fresh = readPngChunks(rendered).filter((chunk) => !keptTextKeys.has(`${chunk.type}:${decodePngText(chunk)?.keyword ?? ''}`) && !(chunk.type === 'iCCP' && kept.some((other) => other.type === 'iCCP')));
  return writePngChunks([fresh[0], ...kept, ...fresh.slice(1)]);
}

function transplantJpeg(original, rendered) {
  const isMetadata = (segment) => (segment.marker >= 0xe1 && segment.marker <= 0xef) || segment.marker === 0xfe;
  const kept = readJpegSegments(original).segments.filter(isMetadata);
  const fresh = readJpegSegments(rendered);
  const base = fresh.segments.filter((segment) => !isMetadata(segment));
  const afterApp0 = base.findIndex((segment) => segment.marker !== 0xe0);
  return writeJpegSegments({ segments: [...base.slice(0, afterApp0), ...kept, ...base.slice(afterApp0)], imageData: fresh.imageData });
}

function extendedHeader(chunks, { width, height }) {
  if (chunks[0].fourcc === 'VP8X') {
    return Buffer.from(chunks[0].data);
  }
  const header = Buffer.alloc(10);
  header.writeUIntLE(width - 1, 4, 3);
  header.writeUIntLE(height - 1, 7, 3);
  return header;
}

function transplantWebp(original, rendered, size) {
  const kept = readWebpChunks(original).filter((chunk) => WEBP_METADATA_CHUNKS.includes(chunk.fourcc));
  const all = readWebpChunks(rendered);
  if (kept.length === 0) {
    return rendered;
  }
  const header = extendedHeader(all, size);
  header[0] |= kept.reduce((flags, chunk) => flags | (WEBP_FLAGS[chunk.fourcc] ?? 0), 0);
  const imageChunks = all.filter((chunk) => chunk.fourcc !== 'VP8X' && !WEBP_METADATA_CHUNKS.includes(chunk.fourcc));
  const iccp = kept.filter((chunk) => chunk.fourcc === 'ICCP');
  const trailing = kept.filter((chunk) => chunk.fourcc !== 'ICCP');
  return writeWebpChunks([{ fourcc: 'VP8X', data: header }, ...iccp, ...imageChunks, ...trailing]);
}

export async function stampVisibleLabel(buffer, { text = LABEL_TEXTS[0], corner = 'bottom-right', occupied = [] } = {}) {
  const format = detectFormat(buffer);
  const labelText = LABEL_TEXTS.includes(text) ? text : LABEL_TEXTS[0];
  const { width, height } = await sharp(buffer).metadata();
  const placement = chooseCorner({ preferred: corner, width, height, text: labelText, occupied });
  if (!placement) {
    return { buffer, stamped: false, reason: 'no-free-corner' };
  }
  const image = sharp(buffer).composite([{ input: labelSvg({ width, height, text: labelText, ...placement }), top: 0, left: 0 }]);
  const encoders = {
    png: () => image.png({ compressionLevel: 9 }),
    jpeg: () => image.jpeg({ quality: JPEG_QUALITY, mozjpeg: true }),
    webp: () => image.webp({ quality: WEBP_QUALITY })
  };
  const rendered = await encoders[format]().toBuffer();
  const transplant = { png: transplantPng, jpeg: transplantJpeg, webp: transplantWebp };
  return {
    buffer: transplant[format](buffer, rendered, { width, height }),
    stamped: true,
    corner: placement.corner,
    box: { x: placement.box.x / width, y: placement.box.y / height, width: placement.box.width / width, height: placement.box.height / height },
    fontSize: placement.geometry.fontSize,
    text: labelText
  };
}
