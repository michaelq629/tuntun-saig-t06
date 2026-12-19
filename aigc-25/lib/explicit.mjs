import { cropView, decodeToView, readTextLines } from './ocr.mjs';

const ANALYSIS_MAX_SIDE = 2048;
const FULL_PASS_MAX_SIDE = 960;
const CORNER_WIDTH_FRACTION = 0.34;
const CORNER_HEIGHT_FRACTION = 0.24;
const CORNER_TARGET_SIDE = 1024;
const CORNER_MAX_UPSCALE = 3;
const CORNER_PASS_MAX_SIDE = 1280;
const MAX_LABEL_LINE_LENGTH = 24;

const LABEL_RULES = [
  { id: 'ai-generated-zh', pattern: /A[I1lі|!]?\s*[-·]?\s*(生成|合成|创作|绘制|制作|作图|绘图)|A[I1l]\s*生(?!活)/ },
  { id: 'by-ai-zh', pattern: /由\s*A[I1l|]?|由\s*人工智能/ },
  { id: 'ai-content-zh', pattern: /人工智能\s*(生成|合成)|智能生成|生成式人工智能|深度合成/ },
  { id: 'aigc', pattern: /AIG[CE€]/i },
  { id: 'ai-generated-en', pattern: /A[I1l]\s*[-–]?\s*generat|generated\s*(by|with|using)\s*A[I1l]|made\s*(with|by)\s*A[I1l]|created\s*(with|by)\s*A[I1l]|A[I1l]\s*[-–]?\s*created/i },
  { id: 'platform-mark', pattern: /豆包|即梦|通义万相|万相|文心一格|可灵|海螺|混元|星火|天工|Midjourney|DALL.?E|Firefly|Imagen|Dreamina|Jimeng|Doubao|Kling|Hailuo|Gemini|Grok/i }
];

const EVENT_WORDS = /大赛|比赛|论坛|大会|峰会|课程|报名|讲座|展览|展会|工作坊|招聘|培训|沙龙|发布会|研讨|征稿|征集|活动/;
const NEGATED_LABEL = /非\s*A[I1l]|不是\s*A[I1l]|无\s*A[I1l]|not\s*A[I1l]|no\s*A[I1l]|human[- ]made|人工绘制|手绘|实拍/i;

export function normaliseOcrText(text) {
  return text
    .replace(/[\s　]+/g, ' ')
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (character) => String.fromCharCode(character.charCodeAt(0) - 0xfee0))
    .replace(/(?<=A)[l|!1]/g, 'I')
    .trim();
}

export function matchLabelText(rawText) {
  const text = normaliseOcrText(rawText);
  if (text === '' || NEGATED_LABEL.test(text)) {
    return null;
  }
  const rule = LABEL_RULES.find((candidate) => candidate.pattern.test(text));
  if (!rule) {
    return null;
  }
  const compactLength = text.replace(/\s/g, '').length;
  const looksLikeEventTitle = EVENT_WORDS.test(text) && !/由|内容|本图|本作品|此图|标识/.test(text);
  if (looksLikeEventTitle || compactLength > MAX_LABEL_LINE_LENGTH) {
    return null;
  }
  return { ruleId: rule.id, text };
}

function cornerPasses(view) {
  const width = Math.max(16, Math.round(view.width * CORNER_WIDTH_FRACTION));
  const height = Math.max(16, Math.round(view.height * CORNER_HEIGHT_FRACTION));
  const scale = Math.min(CORNER_MAX_UPSCALE, Math.max(1, CORNER_TARGET_SIDE / Math.max(width, height)));
  return [['top-left', 0, 0], ['top-right', view.width - width, 0], ['bottom-left', 0, view.height - height], ['bottom-right', view.width - width, view.height - height]]
    .map(([name, x, y]) => ({ name, region: { x, y, width, height }, scale, detectorMaxSide: CORNER_PASS_MAX_SIDE }));
}

function toImageBox(box, region, scale, view) {
  return {
    x: (region.x + box.x / scale) / view.width,
    y: (region.y + box.y / scale) / view.height,
    width: box.width / scale / view.width,
    height: box.height / scale / view.height
  };
}

function cornerOf(box) {
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const vertical = centerY < 1 / 3 ? 'top' : centerY > 2 / 3 ? 'bottom' : 'middle';
  const horizontal = centerX < 1 / 3 ? 'left' : centerX > 2 / 3 ? 'right' : 'center';
  return `${vertical}-${horizontal}`;
}

async function runPass(view, pass) {
  const scale = pass.scale ?? 1;
  const source = pass.region ? await cropView(view, pass.region, { scale, normalise: pass.normalise }) : view;
  const lines = await readTextLines(source, { detectorMaxSide: pass.detectorMaxSide });
  const region = pass.region ?? { x: 0, y: 0, width: view.width, height: view.height };
  return lines.map((line) => ({ ...line, pass: pass.name, box: toImageBox(line.box, region, scale, view) }));
}

function sameRow(first, second) {
  const height = Math.max(first.box.height, second.box.height);
  const centerGap = Math.abs(first.box.y + first.box.height / 2 - (second.box.y + second.box.height / 2));
  const horizontalGap = second.box.x - (first.box.x + first.box.width);
  return centerGap < height * 0.5 && horizontalGap > -height && horizontalGap < height * 2.5;
}

function joinRowNeighbours(lines) {
  const ordered = [...lines].sort((first, second) => first.box.x - second.box.x);
  const joined = [];
  for (const line of ordered) {
    const left = ordered.find((other) => other !== line && sameRow(other, line));
    if (left) {
      joined.push({ ...line, text: `${left.text}${line.text}`, confidence: Math.min(left.confidence, line.confidence), box: { x: left.box.x, y: Math.min(left.box.y, line.box.y), width: line.box.x + line.box.width - left.box.x, height: Math.max(left.box.height, line.box.height) } });
    }
  }
  return [...lines, ...joined];
}

function mergeLines(lines) {
  const kept = [];
  for (const line of lines.sort((first, second) => second.confidence - first.confidence)) {
    const duplicate = kept.find((other) => other.text === line.text && Math.abs(other.box.x - line.box.x) < 0.05 && Math.abs(other.box.y - line.box.y) < 0.05);
    if (!duplicate) {
      kept.push(line);
    }
  }
  return kept;
}

export async function detectExplicitLabel(buffer) {
  const startedAt = Date.now();
  const view = await decodeToView(buffer, ANALYSIS_MAX_SIDE);
  const passes = [{ name: 'full', detectorMaxSide: FULL_PASS_MAX_SIDE }, ...cornerPasses(view)];
  const allLines = [];
  const passesRun = [];
  for (const pass of passes) {
    allLines.push(...await runPass(view, pass));
    passesRun.push(pass.name);
    if (allLines.some((line) => matchLabelText(line.text) !== null)) {
      break;
    }
  }
  const lines = mergeLines(allLines);
  const matches = joinRowNeighbours(lines)
    .map((line) => ({ line, match: matchLabelText(line.text) }))
    .filter((entry) => entry.match !== null)
    .map(({ line, match }) => ({ text: line.text, ruleId: match.ruleId, confidence: Number(line.confidence.toFixed(3)), box: line.box, position: cornerOf(line.box) }));
  const best = matches.sort((first, second) => second.confidence - first.confidence)[0] ?? null;
  return {
    hasExplicitLabel: best !== null,
    best,
    matches,
    textLines: lines.map((line) => ({ text: line.text, confidence: Number(line.confidence.toFixed(3)), box: line.box })),
    imageSize: { width: view.width, height: view.height },
    passes: passesRun,
    elapsedMs: Date.now() - startedAt
  };
}
