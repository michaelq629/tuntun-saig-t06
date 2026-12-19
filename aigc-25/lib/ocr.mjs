import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ort from 'onnxruntime-node';
import sharp from 'sharp';

const MODEL_DIR = process.env.OCR_MODEL_DIR ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'models');
const DET_MODEL_FILE = 'ch_PP-OCRv4_det_infer.onnx';
const REC_MODEL_FILE = 'ch_PP-OCRv4_rec_infer.onnx';
const KEYS_FILE = 'ppocr_keys_v1.txt';
const ONNX_THREADS = Number(process.env.OCR_THREADS ?? 4);

const DET_STRIDE = 32;
const DET_MEAN = [0.485, 0.456, 0.406];
const DET_STD = [0.229, 0.224, 0.225];
const DET_PIXEL_THRESHOLD = 0.3;
const DET_BOX_SCORE_THRESHOLD = 0.5;
const DET_MIN_BOX_SIDE = 3;
const DET_UNCLIP_RATIO = 1.6;

const REC_HEIGHT = 48;
const REC_MIN_WIDTH = 48;
const REC_MAX_WIDTH = 960;
const REC_MIN_CONFIDENCE = Number(process.env.OCR_MIN_CONFIDENCE ?? 0.5);
const VERTICAL_TEXT_RATIO = 1.5;

let enginePromise = null;

function loadEngine() {
  if (enginePromise === null) {
    const options = { intraOpNumThreads: ONNX_THREADS, interOpNumThreads: 1, graphOptimizationLevel: 'all', enableCpuMemArena: false, enableMemPattern: false };
    enginePromise = Promise.all([
      ort.InferenceSession.create(path.join(MODEL_DIR, DET_MODEL_FILE), options),
      ort.InferenceSession.create(path.join(MODEL_DIR, REC_MODEL_FILE), options)
    ]).then(([detector, recognizer]) => {
      const keys = fs.readFileSync(path.join(MODEL_DIR, KEYS_FILE), 'utf8').split('\n').filter((line, index, all) => index < all.length - 1 || line !== '');
      return { detector, recognizer, alphabet: ['', ...keys, ' '] };
    });
  }
  return enginePromise;
}

export function ocrModelsPresent() {
  return [DET_MODEL_FILE, REC_MODEL_FILE, KEYS_FILE].every((file) => fs.existsSync(path.join(MODEL_DIR, file)));
}

function roundToStride(value) {
  return Math.max(DET_STRIDE, Math.round(value / DET_STRIDE) * DET_STRIDE);
}

async function toDetectorTensor(view, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(view.width, view.height));
  const width = roundToStride(view.width * scale);
  const height = roundToStride(view.height * scale);
  const { data } = await sharp(view.rgb, { raw: { width: view.width, height: view.height, channels: 3 } })
    .resize(width, height, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const plane = width * height;
  const input = new Float32Array(3 * plane);
  for (let pixel = 0; pixel < plane; pixel += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      input[channel * plane + pixel] = (data[pixel * 3 + channel] / 255 - DET_MEAN[channel]) / DET_STD[channel];
    }
  }
  return { tensor: new ort.Tensor('float32', input, [1, 3, height, width]), width, height };
}

function componentsAboveThreshold(probabilities, width, height) {
  const labels = new Int32Array(width * height).fill(-1);
  const boxes = [];
  const stack = [];
  for (let start = 0; start < labels.length; start += 1) {
    if (labels[start] !== -1 || probabilities[start] < DET_PIXEL_THRESHOLD) {
      continue;
    }
    const box = { x0: width, y0: height, x1: 0, y1: 0, area: 0, scoreSum: 0 };
    labels[start] = boxes.length;
    stack.push(start);
    while (stack.length > 0) {
      const index = stack.pop();
      const x = index % width;
      const y = (index - x) / width;
      box.area += 1;
      box.scoreSum += probabilities[index];
      box.x0 = Math.min(box.x0, x);
      box.y0 = Math.min(box.y0, y);
      box.x1 = Math.max(box.x1, x + 1);
      box.y1 = Math.max(box.y1, y + 1);
      for (const next of [index - 1, index + 1, index - width, index + width]) {
        const nextX = next % width;
        const isHorizontalWrap = Math.abs(nextX - x) > 1;
        if (next < 0 || next >= labels.length || isHorizontalWrap) {
          continue;
        }
        if (labels[next] === -1 && probabilities[next] >= DET_PIXEL_THRESHOLD) {
          labels[next] = boxes.length;
          stack.push(next);
        }
      }
    }
    boxes.push(box);
  }
  return boxes;
}

function unclipBox(box) {
  const boxWidth = box.x1 - box.x0;
  const boxHeight = box.y1 - box.y0;
  const distance = (boxWidth * boxHeight * DET_UNCLIP_RATIO) / (2 * (boxWidth + boxHeight));
  return { x0: box.x0 - distance, y0: box.y0 - distance, x1: box.x1 + distance, y1: box.y1 + distance };
}

async function detectTextBoxes(engine, view, maxSide) {
  const { tensor, width, height } = await toDetectorTensor(view, maxSide);
  const output = await engine.detector.run({ [engine.detector.inputNames[0]]: tensor });
  const probabilities = output[engine.detector.outputNames[0]].data;
  const scaleX = view.width / width;
  const scaleY = view.height / height;
  return componentsAboveThreshold(probabilities, width, height)
    .filter((box) => box.scoreSum / box.area >= DET_BOX_SCORE_THRESHOLD)
    .filter((box) => Math.min(box.x1 - box.x0, box.y1 - box.y0) >= DET_MIN_BOX_SIDE)
    .map((box) => {
      const grown = unclipBox(box);
      const x0 = Math.max(0, Math.floor(grown.x0 * scaleX));
      const y0 = Math.max(0, Math.floor(grown.y0 * scaleY));
      const x1 = Math.min(view.width, Math.ceil(grown.x1 * scaleX));
      const y1 = Math.min(view.height, Math.ceil(grown.y1 * scaleY));
      return { x: x0, y: y0, width: x1 - x0, height: y1 - y0, detectorScore: box.scoreSum / box.area };
    })
    .filter((box) => box.width > 1 && box.height > 1);
}

async function toRecognizerTensor(view, box) {
  const isVertical = box.height > box.width * VERTICAL_TEXT_RATIO;
  let pipeline = sharp(view.rgb, { raw: { width: view.width, height: view.height, channels: 3 } })
    .extract({ left: box.x, top: box.y, width: box.width, height: box.height });
  if (isVertical) {
    pipeline = sharp(await pipeline.png().toBuffer()).rotate(-90);
  }
  const textWidth = isVertical ? box.height : box.width;
  const textHeight = isVertical ? box.width : box.height;
  const width = Math.min(REC_MAX_WIDTH, Math.max(REC_MIN_WIDTH, Math.ceil((REC_HEIGHT * textWidth) / textHeight)));
  const { data } = await pipeline.resize(width, REC_HEIGHT, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const plane = width * REC_HEIGHT;
  const input = new Float32Array(3 * plane);
  for (let pixel = 0; pixel < plane; pixel += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      input[channel * plane + pixel] = (data[pixel * 3 + channel] / 255 - 0.5) / 0.5;
    }
  }
  return new ort.Tensor('float32', input, [1, 3, REC_HEIGHT, width]);
}

function decodeCtc(output, alphabet) {
  const [, steps, classes] = output.dims;
  let text = '';
  let previous = -1;
  let confidenceSum = 0;
  let kept = 0;
  for (let step = 0; step < steps; step += 1) {
    let best = 0;
    let bestScore = -1;
    for (let index = 0; index < classes; index += 1) {
      const score = output.data[step * classes + index];
      if (score > bestScore) {
        bestScore = score;
        best = index;
      }
    }
    if (best !== 0 && best !== previous) {
      text += alphabet[best] ?? '';
      confidenceSum += bestScore;
      kept += 1;
    }
    previous = best;
  }
  return { text, confidence: kept === 0 ? 0 : confidenceSum / kept };
}

async function recognizeBox(engine, view, box) {
  const tensor = await toRecognizerTensor(view, box);
  const output = await engine.recognizer.run({ [engine.recognizer.inputNames[0]]: tensor });
  return decodeCtc(output[engine.recognizer.outputNames[0]], engine.alphabet);
}

export async function decodeToView(buffer, maxSide) {
  const { data, info } = await sharp(buffer, { failOn: 'none' })
    .rotate()
    .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { rgb: data, width: info.width, height: info.height };
}

export async function cropView(view, region, { scale = 1, normalise = false } = {}) {
  let pipeline = sharp(view.rgb, { raw: { width: view.width, height: view.height, channels: 3 } })
    .extract({ left: region.x, top: region.y, width: region.width, height: region.height });
  if (scale !== 1) {
    pipeline = sharp(await pipeline.png().toBuffer()).resize(Math.round(region.width * scale), Math.round(region.height * scale), { kernel: 'cubic' });
  }
  if (normalise) {
    pipeline = pipeline.normalise();
  }
  const { data, info } = await pipeline.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { rgb: data, width: info.width, height: info.height };
}

export async function readTextLines(view, { detectorMaxSide }) {
  const engine = await loadEngine();
  const boxes = await detectTextBoxes(engine, view, detectorMaxSide);
  const lines = [];
  for (const box of boxes) {
    const { text, confidence } = await recognizeBox(engine, view, box);
    if (text.trim() !== '' && confidence >= REC_MIN_CONFIDENCE) {
      lines.push({ text, confidence, box });
    }
  }
  return lines;
}
