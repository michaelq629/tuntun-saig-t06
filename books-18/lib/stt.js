import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as OpenCC from 'opencc-js';
import { SALE_ITEMS, INGREDIENTS } from './catalog.js';

const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const WHISPER_URL = process.env.WHISPER_URL ?? 'http://127.0.0.1:8910/inference';
export const STT_MAX_BYTES = 3 * 1024 * 1024;
export const STT_MAX_SECONDS = 30;
const WHISPER_TIMEOUT_MS = 40000;
const toSimplified = OpenCC.Converter({ from: 'tw', to: 'cn' });
const VOCABULARY_PROMPT = `以下是普通话，简体中文。面馆记账：${SALE_ITEMS.map((i) => i.name.zh).join('、')}；进货：${INGREDIENTS.slice(0, 10).map((i) => i.name.zh).join('、')}；碗、份、斤、公斤、块。`;

export class SttError extends Error {
  constructor(status, zh, en) {
    super(en);
    this.status = status;
    this.zh = zh;
    this.en = en;
  }
}

const unreadable = () => new SttError(422, '这段录音读不出来，请再录一次，或者直接打字。', 'That recording could not be read - record again, or type instead.');

export function audioFormat(buffer) {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) return 'matroska';
  const head = buffer.subarray(0, 12).toString('latin1');
  if (head.startsWith('OggS')) return 'ogg';
  if (head.slice(4, 8) === 'ftyp') return 'mov';
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WAVE') return 'wav';
  if (head.startsWith('ID3') || (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)) return 'mp3';
  return null;
}

const run = (command, args, timeout) => new Promise((resolve, reject) => {
  execFile(command, args, { timeout }, (error) => (error ? reject(error) : resolve()));
});

async function toWav(audio, format, dir) {
  const source = join(dir, 'in');
  const wav = join(dir, 'out.wav');
  await writeFile(source, audio);
  try {
    await run(FFMPEG, ['-nostdin', '-loglevel', 'error', '-y', '-protocol_whitelist', 'file', '-f', format, '-i', source, '-t', String(STT_MAX_SECONDS), '-ar', '16000', '-ac', '1', wav], 20000);
  } catch {
    throw unreadable();
  }
  return readFile(wav);
}

async function askWhisper(wav) {
  const form = new FormData();
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'audio.wav');
  form.append('response_format', 'json');
  form.append('language', 'zh');
  form.append('prompt', VOCABULARY_PROMPT);
  try {
    const response = await fetch(WHISPER_URL, { method: 'POST', body: form, signal: AbortSignal.timeout(WHISPER_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`whisper HTTP ${response.status}`);
    return String((await response.json())?.text ?? '');
  } catch {
    throw new SttError(503, '语音识别暂时不可用，请直接打字。', 'Speech recognition is unavailable right now - please type instead.');
  }
}

export function cleanTranscript(text) {
  const simplified = toSimplified(String(text ?? '').replace(/\s+/g, ' ').trim());
  if (/^\[.*\]$|^\(.*\)$/.test(simplified)) return '';
  return simplified.replace(/^以下是普通话[，,。]?/, '').trim();
}

export async function transcribe(audio) {
  const format = audioFormat(audio);
  if (!format) throw unreadable();
  const dir = await mkdtemp(join(tmpdir(), 'books18-stt-'));
  try {
    const started = Date.now();
    const text = cleanTranscript(await askWhisper(await toWav(audio, format, dir)));
    if (!text) throw new SttError(422, '没听清，请靠近手机再说一次，或者直接打字。', 'Nothing was heard - move closer and try again, or type.');
    return { text: text.slice(0, 300), ms: Date.now() - started };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
