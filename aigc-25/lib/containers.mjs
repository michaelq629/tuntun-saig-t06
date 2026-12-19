import zlib from 'node:zlib';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_SOI = 0xd8;
const JPEG_SOS = 0xda;
const JPEG_EOI = 0xd9;
const JPEG_STANDALONE_MARKERS = new Set([0x01, 0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7]);
const XMP_APP1_HEADER = Buffer.from('http://ns.adobe.com/xap/1.0/\0', 'latin1');
const EXIF_APP1_HEADER = Buffer.from('Exif\0\0', 'latin1');
const PNG_XMP_KEYWORD = 'XML:com.adobe.xmp';
const WEBP_XMP_FLAG = 0x04;
const WEBP_ALPHA_FLAG = 0x10;

const CRC_TABLE = Array.from({ length: 256 }, (unused, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return crc >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function detectFormat(buffer) {
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return 'png';
  }
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === JPEG_SOI) {
    return 'jpeg';
  }
  if (buffer.length > 12 && buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') {
    return 'webp';
  }
  return 'unknown';
}

export function readPngChunks(buffer) {
  const chunks = [];
  let offset = PNG_SIGNATURE.length;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    const end = offset + 12 + length;
    if (end > buffer.length) {
      throw new Error('PNG chunk runs past the end of the file');
    }
    chunks.push({ type, data: buffer.subarray(offset + 8, offset + 8 + length) });
    offset = end;
    if (type === 'IEND') {
      break;
    }
  }
  return chunks;
}

export function writePngChunks(chunks) {
  const parts = [PNG_SIGNATURE];
  for (const { type, data } of chunks) {
    const header = Buffer.alloc(8);
    header.writeUInt32BE(data.length, 0);
    header.write(type, 4, 'latin1');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([header.subarray(4), data])), 0);
    parts.push(header, data, crc);
  }
  return Buffer.concat(parts);
}

export function decodePngText(chunk) {
  const separator = chunk.data.indexOf(0);
  if (separator < 0) {
    return null;
  }
  const keyword = chunk.data.toString('latin1', 0, separator);
  if (chunk.type === 'tEXt') {
    return { keyword, text: chunk.data.subarray(separator + 1).toString('latin1') };
  }
  if (chunk.type === 'zTXt') {
    return { keyword, text: zlib.inflateSync(chunk.data.subarray(separator + 2)).toString('latin1') };
  }
  if (chunk.type === 'iTXt') {
    const isCompressed = chunk.data[separator + 1] === 1;
    const languageEnd = chunk.data.indexOf(0, separator + 3);
    const translatedEnd = chunk.data.indexOf(0, languageEnd + 1);
    const body = chunk.data.subarray(translatedEnd + 1);
    return { keyword, text: (isCompressed ? zlib.inflateSync(body) : body).toString('utf8') };
  }
  return null;
}

export function encodePngInternationalText(keyword, text) {
  return {
    type: 'iTXt',
    data: Buffer.concat([Buffer.from(keyword, 'latin1'), Buffer.from([0, 0, 0, 0, 0]), Buffer.from(text, 'utf8')])
  };
}

export function pngXmpKeyword() {
  return PNG_XMP_KEYWORD;
}

export function readJpegSegments(buffer) {
  const segments = [];
  let offset = 2;
  while (offset + 4 <= buffer.length) {
    if (buffer[offset] !== 0xff) {
      throw new Error('JPEG marker expected');
    }
    const marker = buffer[offset + 1];
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (JPEG_STANDALONE_MARKERS.has(marker)) {
      segments.push({ marker, data: Buffer.alloc(0) });
      offset += 2;
      continue;
    }
    if (marker === JPEG_SOS || marker === JPEG_EOI) {
      return { segments, imageData: buffer.subarray(offset) };
    }
    const length = buffer.readUInt16BE(offset + 2);
    segments.push({ marker, data: buffer.subarray(offset + 4, offset + 2 + length) });
    offset += 2 + length;
  }
  throw new Error('JPEG has no image data');
}

export function writeJpegSegments({ segments, imageData }) {
  const parts = [Buffer.from([0xff, JPEG_SOI])];
  for (const { marker, data } of segments) {
    if (JPEG_STANDALONE_MARKERS.has(marker)) {
      parts.push(Buffer.from([0xff, marker]));
      continue;
    }
    const header = Buffer.from([0xff, marker, 0, 0]);
    header.writeUInt16BE(data.length + 2, 2);
    parts.push(header, data);
  }
  parts.push(imageData);
  return Buffer.concat(parts);
}

export function isJpegXmpSegment(segment) {
  return segment.marker === 0xe1 && segment.data.subarray(0, XMP_APP1_HEADER.length).equals(XMP_APP1_HEADER);
}

export function isJpegExifSegment(segment) {
  return segment.marker === 0xe1 && segment.data.subarray(0, EXIF_APP1_HEADER.length).equals(EXIF_APP1_HEADER);
}

export function jpegXmpPacket(segment) {
  return segment.data.subarray(XMP_APP1_HEADER.length).toString('utf8');
}

export function makeJpegXmpSegment(packet) {
  return { marker: 0xe1, data: Buffer.concat([XMP_APP1_HEADER, Buffer.from(packet, 'utf8')]) };
}

export function readWebpChunks(buffer) {
  const chunks = [];
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const fourcc = buffer.toString('latin1', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    if (offset + 8 + size > buffer.length) {
      throw new Error('WebP chunk runs past the end of the file');
    }
    chunks.push({ fourcc, data: buffer.subarray(offset + 8, offset + 8 + size) });
    offset += 8 + size + (size % 2);
  }
  return chunks;
}

export function writeWebpChunks(chunks) {
  const parts = [];
  for (const { fourcc, data } of chunks) {
    const header = Buffer.alloc(8);
    header.write(fourcc, 0, 'latin1');
    header.writeUInt32LE(data.length, 4);
    parts.push(header, data);
    if (data.length % 2 === 1) {
      parts.push(Buffer.alloc(1));
    }
  }
  const body = Buffer.concat(parts);
  const riffHeader = Buffer.alloc(12);
  riffHeader.write('RIFF', 0, 'latin1');
  riffHeader.writeUInt32LE(body.length + 4, 4);
  riffHeader.write('WEBP', 8, 'latin1');
  return Buffer.concat([riffHeader, body]);
}

export function makeWebpExtendedHeader({ width, height, hasAlpha }) {
  const data = Buffer.alloc(10);
  data[0] = WEBP_XMP_FLAG | (hasAlpha ? WEBP_ALPHA_FLAG : 0);
  data.writeUIntLE(width - 1, 4, 3);
  data.writeUIntLE(height - 1, 7, 3);
  return { fourcc: 'VP8X', data };
}

export function withWebpXmpFlag(extendedHeader) {
  const data = Buffer.from(extendedHeader.data);
  data[0] |= WEBP_XMP_FLAG;
  return { fourcc: 'VP8X', data };
}
