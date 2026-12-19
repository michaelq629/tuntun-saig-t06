import * as fontkit from 'fontkit';
import { existsSync, readFileSync } from 'node:fs';
import { Readable } from 'node:stream';

const PROBE = '黎黄陂路报名Aa0';
const REGULAR_CANDIDATES = [
  { path: '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc', face: 'NotoSansCJKsc-Regular' },
  { path: '/System/Library/Fonts/PingFang.ttc', face: 'PingFangSC-Regular' },
  { path: '/System/Library/Fonts/Supplemental/Arial Unicode.ttf' },
  { path: '/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf' },
];
const BOLD_CANDIDATES = [
  { path: '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', face: 'NotoSansCJKsc-Bold' },
  { path: '/System/Library/Fonts/PingFang.ttc', face: 'PingFangSC-Semibold' },
  ...REGULAR_CANDIDATES,
];

export class MissingFontError extends Error {
  constructor() {
    super('No usable CJK font found. Set CJK_FONT_REGULAR and CJK_FONT_BOLD to .ttf/.otf/.ttc files.');
  }
}

function pickFace(font, faceName) {
  if (!font.fonts) return font;
  return font.fonts.find((face) => face.postscriptName === faceName) ?? font.fonts.find((face) => [...PROBE].every((char) => face.hasGlyphForCodePoint(char.codePointAt(0)))) ?? font.fonts[0];
}

function covers(face) {
  return [...PROBE].every((char) => face.hasGlyphForCodePoint(char.codePointAt(0)));
}

function loadFirst(candidates) {
  for (const candidate of candidates) {
    if (!candidate.path || !existsSync(candidate.path)) continue;
    const bytes = readFileSync(candidate.path);
    const face = pickFace(fontkit.create(bytes), candidate.face);
    if (covers(face)) return { bytes, faceName: face.postscriptName };
  }
  throw new MissingFontError();
}

let cached = null;

export function posterFonts() {
  if (cached) return cached;
  cached = {
    regular: loadFirst([{ path: process.env.CJK_FONT_REGULAR }, ...REGULAR_CANDIDATES]),
    bold: loadFirst([{ path: process.env.CJK_FONT_BOLD }, ...BOLD_CANDIDATES]),
  };
  return cached;
}

const parsedFaces = new Map();

function fontkitFor(faceName) {
  return {
    create(bytes) {
      if (parsedFaces.has(faceName)) return parsedFaces.get(faceName);
      const face = pickFace(fontkit.create(Buffer.from(bytes)), faceName);
      const createSubset = face.createSubset.bind(face);
      face.createSubset = () => {
        const subset = createSubset();
        subset.encodeStream = () => Readable.from([Buffer.from(subset.encode())]);
        return subset;
      };
      parsedFaces.set(faceName, face);
      return face;
    },
  };
}

export async function embedFonts(doc) {
  const fonts = posterFonts();
  doc.registerFontkit(fontkitFor(fonts.regular.faceName));
  const regular = await doc.embedFont(fonts.regular.bytes, { subset: true });
  doc.registerFontkit(fontkitFor(fonts.bold.faceName));
  const bold = await doc.embedFont(fonts.bold.bytes, { subset: true });
  return { regular, bold };
}
