import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MODEL_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'models');
const MODELS = [
  { file: 'ch_PP-OCRv4_det_infer.onnx', url: 'https://huggingface.co/SWHL/RapidOCR/resolve/main/PP-OCRv4/ch_PP-OCRv4_det_infer.onnx', sha256: 'd2a7720d45a54257208b1e13e36a8479894cb74155a5efe29462512d42f49da9' },
  { file: 'ch_PP-OCRv4_rec_infer.onnx', url: 'https://huggingface.co/SWHL/RapidOCR/resolve/main/PP-OCRv4/ch_PP-OCRv4_rec_infer.onnx', sha256: '48fc40f24f6d2a207a2b1091d3437eb3cc3eb6b676dc3ef9c37384005483683b' },
  { file: 'ppocr_keys_v1.txt', url: 'https://raw.githubusercontent.com/PaddlePaddle/PaddleOCR/release/2.7/ppocr/utils/ppocr_keys_v1.txt', sha256: '28b2362ad4ab2dc38769aa72feb535e3a9ddb3fd2a7585a05920e6393b1dc7f7' }
];

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function ensureModel(model) {
  const target = path.join(MODEL_DIR, model.file);
  const existing = await fs.readFile(target).catch(() => null);
  if (existing && sha256(existing) === model.sha256) {
    return 'present';
  }
  const response = await fetch(model.url);
  if (!response.ok) {
    throw new Error(`${model.file}: HTTP ${response.status}`);
  }
  const body = Buffer.from(await response.arrayBuffer());
  if (sha256(body) !== model.sha256) {
    throw new Error(`${model.file}: checksum mismatch`);
  }
  await fs.writeFile(target, body);
  return 'downloaded';
}

await fs.mkdir(MODEL_DIR, { recursive: true });
for (const model of MODELS) {
  process.stdout.write(`${model.file}: ${await ensureModel(model)}\n`);
}
