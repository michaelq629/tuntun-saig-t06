import { cmyk } from 'pdf-lib';

export const PT_PER_MM = 72 / 25.4;
export const mm = (value) => value * PT_PER_MM;

const NO_LINE_START = /^[，。、；：！？）」』》〉,.;:!?)\]]/;
const LATIN_RUN = /^[A-Za-z0-9'’.\-/:@%¥]+/;
const KEEP_TOGETHER_WORDS = [
  '黎黄陂路', '工作坊', '手绘', '明信片', '老建筑', '城市漫步', '宋庆龄', '汉口', '巴公房子', '东正教堂', '詹天佑', '江岸区', '老照片', '分享会',
  '扎染', '拓印', '冬至', '汤圆', '春联', '窗花', '月饼', '粽子', '香囊', '花灯', '灯谜', '重阳糕', '青团', '茶艺', '书法', '读书会', '沿江大道', '旧居', '路口',
].sort((a, b) => b.length - a.length);
const segmenter = new Intl.Segmenter('zh', { granularity: 'word' });

export function wordTokens(value) {
  const textValue = String(value);
  const segmentAt = new Map([...segmenter.segment(textValue)].map((part) => [part.index, part.segment]));
  const tokens = [];
  let index = 0;
  while (index < textValue.length) {
    const rest = textValue.slice(index);
    const word = KEEP_TOGETHER_WORDS.find((item) => rest.startsWith(item)) ?? rest.match(LATIN_RUN)?.[0] ?? segmentAt.get(index) ?? [...rest][0];
    tokens.push(word);
    index += word.length;
  }
  return tokens;
}

function splitOversized(tokens, font, size, maxWidth) {
  return tokens.flatMap((token) => (font.widthOfTextAtSize(token, size) > maxWidth ? [...token] : [token]));
}

export function wrapText(value, font, size, maxWidth, { keepTogether = null } = {}) {
  const tokens = splitOversized(keepTogether ? String(value).match(keepTogether) ?? [] : wordTokens(value), font, size, maxWidth);
  const lines = [];
  let line = '';
  for (const token of tokens) {
    const candidate = line + token;
    if (!line || font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (NO_LINE_START.test(token)) {
      line = candidate;
      continue;
    }
    lines.push(line.trimEnd());
    line = /^\s+$/.test(token) ? '' : token;
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines;
}

export function hexToRgb(hex) {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function hexToCmyk(hex) {
  const [r, g, b] = hexToRgb(hex).map((channel) => channel / 255);
  const k = 1 - Math.max(r, g, b);
  if (k >= 1) return cmyk(0, 0, 0, 1);
  return cmyk((1 - r - k) / (1 - k), (1 - g - k) / (1 - k), (1 - b - k) / (1 - k), k);
}

function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foreground, background) {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}
