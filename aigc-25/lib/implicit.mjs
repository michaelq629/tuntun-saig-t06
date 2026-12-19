import crypto from 'node:crypto';
import exifr from 'exifr';
import sharp from 'sharp';
import {
  decodePngText,
  detectFormat,
  encodePngInternationalText,
  isJpegXmpSegment,
  jpegXmpPacket,
  makeJpegXmpSegment,
  makeWebpExtendedHeader,
  pngXmpKeyword,
  readJpegSegments,
  readPngChunks,
  readWebpChunks,
  withWebpXmpFlag,
  writeJpegSegments,
  writePngChunks,
  writeWebpChunks
} from './containers.mjs';

export { detectFormat };

export const STANDARD_FIELDS = ['Label', 'ContentProducer', 'ProduceID', 'ReservedCode1', 'ContentPropagator', 'PropagateID', 'ReservedCode2'];
export const AI_LABEL_VALUES = { 1: 'ai-generated', 2: 'possibly-ai', 3: 'suspected-ai' };

const TC260_NAMESPACE = 'http://www.tc260.org.cn/ns/AIGC/1.0/';
const IPTC_EXT_NAMESPACE = 'http://iptc.org/std/Iptc4xmpExt/2008-02-29/';
const IPTC_AI_SOURCE = 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia';
const IPTC_AI_SOURCE_PATTERN = /(compositeWith)?trainedAlgorithmicMedia|algorithmicMedia/;
const PNG_LABEL_KEYWORD = 'AIGC';
const MAX_FIELD_LENGTH = 128;
const PIXEL_HASH_LENGTH = 16;
const SUPPORTED_FORMATS = ['png', 'jpeg', 'webp'];

const AI_TOOL_NAMES = [
  'Midjourney', 'DALL-E', 'DALL·E', 'OpenAI', 'ChatGPT', 'Stable Diffusion', 'NovelAI', 'Firefly', 'Imagen', 'Gemini',
  'Grok', 'Aurora', 'Doubao', 'Jimeng', 'Dreamina', 'Seedream', 'Tongyi', 'Wanx', 'ERNIE', 'Kling', 'Hunyuan',
  'ComfyUI', 'Leonardo', 'Ideogram', 'FLUX', 'Flux', '豆包', '即梦', '通义', '万相', '文心', '可灵', '混元', '星火'
];
const DIFFUSION_PARAMETER_KEYS = ['parameters', 'prompt', 'workflow', 'sd-metadata', 'invokeai_metadata', 'Dream'];

export class LabelPreservationError extends Error {}
export class UnsupportedImageError extends Error {}

function decodeXmlEntities(text) {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (match, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (match, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, '&');
}

function encodeXmlAttribute(text) {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function parseStandardLabelJson(text) {
  if (typeof text !== 'string' || !text.includes('{')) {
    return null;
  }
  let parsed;
  try {
    parsed = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  } catch {
    return null;
  }
  const candidate = parsed && typeof parsed.AIGC === 'object' ? parsed.AIGC : parsed;
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }
  const hasStandardShape = candidate.Label !== undefined || candidate.ContentProducer !== undefined;
  if (!hasStandardShape) {
    return null;
  }
  return Object.fromEntries(STANDARD_FIELDS.filter((field) => candidate[field] !== undefined).map((field) => [field, String(candidate[field])]));
}

function standardLabelFromXmp(packet) {
  const attribute = packet.match(/\b[\w-]+:AIGC\s*=\s*"([^"]*)"/) ?? packet.match(/\b[\w-]+:AIGC\s*=\s*'([^']*)'/);
  if (attribute) {
    return parseStandardLabelJson(decodeXmlEntities(attribute[1]));
  }
  const element = packet.match(/<([\w-]+):AIGC(?:\s[^>]*)?>([\s\S]*?)<\/\1:AIGC>/);
  return element ? parseStandardLabelJson(decodeXmlEntities(element[2].replace(/<[^>]+>/g, ''))) : null;
}

function findToolNames(text) {
  return AI_TOOL_NAMES.filter((name) => text.includes(name));
}

function collectPngMetadata(buffer) {
  const chunks = readPngChunks(buffer);
  const texts = chunks.map(decodePngText).filter(Boolean);
  return {
    xmpPackets: texts.filter((entry) => entry.keyword === pngXmpKeyword()).map((entry) => entry.text),
    texts: texts.filter((entry) => entry.keyword !== pngXmpKeyword()),
    hasC2pa: chunks.some((chunk) => chunk.type === 'caBX'),
    c2paBytes: Buffer.concat(chunks.filter((chunk) => chunk.type === 'caBX').map((chunk) => chunk.data))
  };
}

function collectJpegMetadata(buffer) {
  const { segments } = readJpegSegments(buffer);
  const jumbfSegments = segments.filter((segment) => segment.marker === 0xeb);
  return {
    xmpPackets: segments.filter(isJpegXmpSegment).map(jpegXmpPacket),
    texts: segments.filter((segment) => segment.marker === 0xfe).map((segment) => ({ keyword: 'Comment', text: segment.data.toString('utf8') })),
    hasC2pa: jumbfSegments.some((segment) => segment.data.includes('c2pa')),
    c2paBytes: Buffer.concat(jumbfSegments.map((segment) => segment.data))
  };
}

function collectWebpMetadata(buffer) {
  const chunks = readWebpChunks(buffer);
  const c2paChunks = chunks.filter((chunk) => chunk.fourcc === 'C2PA');
  return {
    xmpPackets: chunks.filter((chunk) => chunk.fourcc === 'XMP ').map((chunk) => chunk.data.toString('utf8')),
    texts: [],
    hasC2pa: c2paChunks.length > 0,
    c2paBytes: Buffer.concat(c2paChunks.map((chunk) => chunk.data))
  };
}

function collectContainerMetadata(buffer, format) {
  if (format === 'png') {
    return collectPngMetadata(buffer);
  }
  if (format === 'jpeg') {
    return collectJpegMetadata(buffer);
  }
  return collectWebpMetadata(buffer);
}

async function readExifText(buffer) {
  try {
    const exif = await exifr.parse(buffer, { tiff: true, exif: true, xmp: false, iptc: false, icc: false, userComment: true, mergeOutput: true });
    if (!exif) {
      return {};
    }
    const fields = ['Software', 'Artist', 'ImageDescription', 'UserComment', 'Make', 'Model', 'Copyright'];
    return Object.fromEntries(fields.filter((field) => exif[field] !== undefined).map((field) => [field, textFromExifValue(exif[field])]));
  } catch (error) {
    return { unreadable: error.message };
  }
}

function textFromExifValue(value) {
  if (value instanceof Uint8Array) {
    return Buffer.from(value).toString('utf8').replace(/^(ASCII|UNICODE|JIS)?\0*/, '').replace(/\0/g, '');
  }
  return String(value);
}

function standardLabelFromSources(metadata, exifText) {
  for (const packet of metadata.xmpPackets) {
    const label = standardLabelFromXmp(packet);
    if (label) {
      return { label, source: 'XMP TC260:AIGC' };
    }
  }
  const pngLabel = metadata.texts.find((entry) => entry.keyword === PNG_LABEL_KEYWORD);
  if (pngLabel && parseStandardLabelJson(pngLabel.text)) {
    return { label: parseStandardLabelJson(pngLabel.text), source: 'PNG iTXt AIGC' };
  }
  for (const [field, text] of Object.entries(exifText)) {
    const label = parseStandardLabelJson(text);
    if (label) {
      return { label, source: `EXIF ${field}` };
    }
  }
  return null;
}

function collectSignals(metadata, exifText, standard) {
  const signals = [];
  if (standard) {
    signals.push({ key: 'standard-label', strength: 'standard', detail: standard.source });
  }
  const xmpText = metadata.xmpPackets.join('\n');
  const iptcSource = xmpText.match(IPTC_AI_SOURCE_PATTERN);
  if (iptcSource) {
    signals.push({ key: 'iptc-digital-source', strength: 'strong', detail: iptcSource[0] });
  }
  if (metadata.hasC2pa) {
    const tools = findToolNames(metadata.c2paBytes.toString('latin1'));
    const aiAssertion = IPTC_AI_SOURCE_PATTERN.test(metadata.c2paBytes.toString('latin1'));
    signals.push({ key: 'c2pa-manifest', strength: aiAssertion || tools.length > 0 ? 'strong' : 'hint', detail: tools.join(', ') || 'C2PA' });
  }
  const parameterKeys = metadata.texts.filter((entry) => DIFFUSION_PARAMETER_KEYS.includes(entry.keyword)).map((entry) => entry.keyword);
  if (parameterKeys.length > 0) {
    signals.push({ key: 'generator-parameters', strength: 'strong', detail: parameterKeys.join(', ') });
  }
  const toolText = [...metadata.texts.filter((entry) => entry.keyword !== PNG_LABEL_KEYWORD).map((entry) => entry.text), ...Object.values(exifText), xmpText.replace(/[\w-]+:AIGC\s*=\s*"[^"]*"/g, '')].join('\n');
  const tools = findToolNames(toolText);
  if (tools.length > 0) {
    signals.push({ key: 'ai-tool-name', strength: 'hint', detail: [...new Set(tools)].join(', ') });
  }
  return signals;
}

export async function readImplicitLabels(buffer) {
  const format = detectFormat(buffer);
  if (!SUPPORTED_FORMATS.includes(format)) {
    throw new UnsupportedImageError('Only PNG, JPEG and WebP images are supported');
  }
  const metadata = collectContainerMetadata(buffer, format);
  const exifText = await readExifText(buffer);
  const standard = standardLabelFromSources(metadata, exifText);
  const signals = collectSignals(metadata, exifText, standard);
  return {
    format,
    standardLabel: standard ? standard.label : null,
    standardLabelSource: standard ? standard.source : null,
    signals,
    hasStandardLabel: standard !== null,
    hasImplicitLabel: signals.some((signal) => signal.strength !== 'hint'),
    exif: exifText,
    pngText: metadata.texts.map((entry) => ({ keyword: entry.keyword, text: entry.text.slice(0, 300) }))
  };
}

export async function pixelFingerprint(buffer) {
  const { data, info } = await sharp(buffer, { failOn: 'none' }).raw().toBuffer({ resolveWithObject: true });
  const hash = crypto.createHash('sha256').update(data).update(`${info.width}x${info.height}x${info.channels}`).digest('hex');
  return hash.slice(0, PIXEL_HASH_LENGTH);
}

function cleanField(value) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_FIELD_LENGTH);
}

function defaultProduceId(fingerprint) {
  return `MY-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${fingerprint.slice(0, 8).toUpperCase()}`;
}

export function planLabel(existingLabel, request, fingerprint) {
  const wanted = {
    Label: ['1', '2', '3'].includes(String(request.label)) ? String(request.label) : '1',
    ContentProducer: cleanField(request.contentProducer),
    ProduceID: cleanField(request.produceId) || defaultProduceId(fingerprint),
    ReservedCode1: `sha256-${PIXEL_HASH_LENGTH}:${fingerprint}`,
    ContentPropagator: cleanField(request.contentPropagator),
    PropagateID: cleanField(request.propagateId),
    ReservedCode2: ''
  };
  if (!existingLabel) {
    if (wanted.ContentProducer === '') {
      throw new RangeError('请填写制作者 · ContentProducer is required for a new label');
    }
    return { label: wanted, preserved: [], added: STANDARD_FIELDS.filter((field) => wanted[field] !== '') };
  }
  const label = { ...Object.fromEntries(STANDARD_FIELDS.map((field) => [field, ''])), ...existingLabel };
  const preserved = STANDARD_FIELDS.filter((field) => existingLabel[field] !== undefined && existingLabel[field] !== '');
  const fillable = ['ContentPropagator', 'PropagateID'];
  const added = fillable.filter((field) => label[field] === '' && wanted[field] !== '');
  for (const field of added) {
    label[field] = wanted[field];
  }
  return { label, preserved, added };
}

function newXmpPacket(labelJson) {
  return `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>\n<x:xmpmeta xmlns:x="adobe:ns:meta/">\n <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">\n  <rdf:Description rdf:about="" xmlns:TC260="${TC260_NAMESPACE}" xmlns:Iptc4xmpExt="${IPTC_EXT_NAMESPACE}" TC260:AIGC="${encodeXmlAttribute(labelJson)}" Iptc4xmpExt:DigitalSourceType="${IPTC_AI_SOURCE}"/>\n </rdf:RDF>\n</x:xmpmeta>\n<?xpacket end="w"?>`;
}

function upsertXmpPacket(packet, labelJson) {
  const encoded = encodeXmlAttribute(labelJson);
  if (/\b[\w-]+:AIGC\s*=\s*"[^"]*"/.test(packet)) {
    return packet.replace(/\b([\w-]+):AIGC\s*=\s*"[^"]*"/, (match, prefix) => `${prefix}:AIGC="${encoded}"`);
  }
  if (/<([\w-]+):AIGC(?:\s[^>]*)?>[\s\S]*?<\/\1:AIGC>/.test(packet)) {
    return packet.replace(/<([\w-]+):AIGC((?:\s[^>]*)?)>[\s\S]*?<\/\1:AIGC>/, (match, prefix, attributes) => `<${prefix}:AIGC${attributes}>${encoded}</${prefix}:AIGC>`);
  }
  const iptcAttributes = packet.includes('DigitalSourceType') ? '' : ` xmlns:Iptc4xmpExt="${IPTC_EXT_NAMESPACE}" Iptc4xmpExt:DigitalSourceType="${IPTC_AI_SOURCE}"`;
  const insertion = ` xmlns:TC260="${TC260_NAMESPACE}" TC260:AIGC="${encoded}"${iptcAttributes}`;
  if (packet.includes('<rdf:Description')) {
    return packet.replace('<rdf:Description', `<rdf:Description${insertion}`);
  }
  if (packet.includes('</rdf:RDF>')) {
    return packet.replace('</rdf:RDF>', `<rdf:Description rdf:about=""${insertion}/></rdf:RDF>`);
  }
  throw new UnsupportedImageError('The existing XMP packet has no RDF block to extend');
}

function writePngLabel(buffer, labelJson) {
  const chunks = readPngChunks(buffer);
  const xmpIndex = chunks.findIndex((chunk) => chunk.type === 'iTXt' && decodePngText(chunk)?.keyword === pngXmpKeyword());
  const packet = xmpIndex >= 0 ? upsertXmpPacket(decodePngText(chunks[xmpIndex]).text, labelJson) : newXmpPacket(labelJson);
  const xmpChunk = encodePngInternationalText(pngXmpKeyword(), packet);
  const labelChunk = encodePngInternationalText(PNG_LABEL_KEYWORD, labelJson);
  const labelIndex = chunks.findIndex((chunk) => ['tEXt', 'iTXt', 'zTXt'].includes(chunk.type) && decodePngText(chunk)?.keyword === PNG_LABEL_KEYWORD);
  const updated = [...chunks];
  if (xmpIndex >= 0) {
    updated[xmpIndex] = xmpChunk;
  }
  if (labelIndex >= 0) {
    updated[labelIndex] = labelChunk;
  }
  const inserts = [xmpIndex >= 0 ? null : xmpChunk, labelIndex >= 0 ? null : labelChunk].filter(Boolean);
  updated.splice(1, 0, ...inserts);
  return writePngChunks(updated);
}

function writeJpegLabel(buffer, labelJson) {
  const parsed = readJpegSegments(buffer);
  const xmpIndex = parsed.segments.findIndex(isJpegXmpSegment);
  const segments = [...parsed.segments];
  if (xmpIndex >= 0) {
    segments[xmpIndex] = makeJpegXmpSegment(upsertXmpPacket(jpegXmpPacket(segments[xmpIndex]), labelJson));
  } else {
    const afterAppSegments = segments.findIndex((segment) => segment.marker < 0xe0 || segment.marker > 0xef);
    const insertAt = afterAppSegments < 0 ? segments.length : afterAppSegments;
    segments.splice(insertAt, 0, makeJpegXmpSegment(newXmpPacket(labelJson)));
  }
  return writeJpegSegments({ segments, imageData: parsed.imageData });
}

async function writeWebpLabel(buffer, labelJson) {
  const chunks = readWebpChunks(buffer);
  const xmpIndex = chunks.findIndex((chunk) => chunk.fourcc === 'XMP ');
  const packet = xmpIndex >= 0 ? upsertXmpPacket(chunks[xmpIndex].data.toString('utf8'), labelJson) : newXmpPacket(labelJson);
  const xmpChunk = { fourcc: 'XMP ', data: Buffer.from(packet, 'utf8') };
  const updated = [...chunks];
  if (xmpIndex >= 0) {
    updated[xmpIndex] = xmpChunk;
  } else {
    updated.push(xmpChunk);
  }
  if (updated[0].fourcc === 'VP8X') {
    updated[0] = withWebpXmpFlag(updated[0]);
  } else {
    const { width, height, hasAlpha } = await sharp(buffer).metadata();
    updated.unshift(makeWebpExtendedHeader({ width, height, hasAlpha }));
  }
  return writeWebpChunks(updated);
}

function signalKeys(info) {
  return info.signals.map((signal) => `${signal.key}|${signal.detail}`);
}

function assertNothingRemoved(before, after, preserved) {
  const lostSignals = signalKeys(before).filter((key) => key.startsWith('standard-label') ? !after.hasStandardLabel : !signalKeys(after).includes(key));
  const changedFields = preserved.filter((field) => before.standardLabel?.[field] !== after.standardLabel?.[field]);
  if (lostSignals.length > 0 || changedFields.length > 0) {
    throw new LabelPreservationError(`已拒绝：这次写入会改动已有标识（${[...lostSignals, ...changedFields].join(', ')}）· Refused: writing would change existing labels`);
  }
}

export function assertImplicitLabelsKept(before, after) {
  assertNothingRemoved(before, after, STANDARD_FIELDS.filter((field) => before.standardLabel?.[field]));
}

export async function writeImplicitLabel(buffer, request) {
  const before = await readImplicitLabels(buffer);
  const fingerprint = await pixelFingerprint(buffer);
  const plan = planLabel(before.standardLabel, request, fingerprint);
  if (before.hasStandardLabel && plan.added.length === 0) {
    return { buffer, format: before.format, label: before.standardLabel, preserved: plan.preserved, added: [], unchanged: true, readBack: before, pixelsUnchanged: true };
  }
  const labelJson = JSON.stringify(Object.fromEntries(STANDARD_FIELDS.map((field) => [field, plan.label[field] ?? ''])));
  const writers = { png: writePngLabel, jpeg: writeJpegLabel, webp: writeWebpLabel };
  const output = await writers[before.format](buffer, labelJson);
  const readBack = await readImplicitLabels(output);
  assertNothingRemoved(before, readBack, plan.preserved);
  const pixelsUnchanged = (await pixelFingerprint(output)) === fingerprint;
  if (!pixelsUnchanged) {
    throw new LabelPreservationError('已拒绝：写入元数据改动了像素 · Refused: writing metadata changed the pixels');
  }
  return { buffer: output, format: before.format, label: readBack.standardLabel, preserved: plan.preserved, added: plan.added, unchanged: false, readBack, pixelsUnchanged };
}
