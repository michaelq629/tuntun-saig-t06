// Speech to text on our own server: the browser records audio (MediaRecorder), we convert it with ffmpeg
// to 16 kHz mono WAV and send it to the local open-source Whisper server (whisper.cpp). No audio leaves
// this machine; no Google, no cloud speech service.
import { execFile } from "node:child_process";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as OpenCC from "opencc-js";

const FFMPEG = process.env.FFMPEG ?? "/usr/bin/ffmpeg";
const WHISPER = process.env.WHISPER_URL ?? "http://127.0.0.1:8910/inference";
export const STT_MAX_BYTES = 2 * 1024 * 1024;
const toSimplified = OpenCC.Converter({ from: "tw", to: "cn" });

export class SttError extends Error {
  constructor(public status: number, public zh: string, public en: string) { super(en); }
}

const run = (cmd: string, args: string[], timeout: number) =>
  new Promise<void>((resolve, reject) => execFile(cmd, args, { timeout }, (err) => (err ? reject(err) : resolve())));

// Only the containers browsers record (WebM/Matroska, Ogg, MP4/M4A) plus MP3 and WAV are accepted, checked by
// magic bytes, and ffmpeg is told the exact demuxer and may read local files only (no URLs, no playlists).
export function audioFormat(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "matroska";
  if (b.subarray(0, 4).toString("latin1") === "OggS") return "ogg";
  if (b.subarray(4, 8).toString("latin1") === "ftyp") return "mov";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WAVE") return "wav";
  if (b.subarray(0, 3).toString("latin1") === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "mp3";
  return null;
}

export async function transcribe(audio: Buffer, lang: "zh" | "en"): Promise<string> {
  const fmt = audioFormat(audio);
  if (!fmt) throw new SttError(422, "这段录音读不出来，请再录一次，或者直接打字。", "Couldn't read that recording — please record again, or type.");
  const dir = await mkdtemp(join(tmpdir(), "stall-stt-"));
  try {
    const src = join(dir, "in"), wav = join(dir, "out.wav");
    await writeFile(src, audio);
    try {
      await run(FFMPEG, ["-nostdin", "-loglevel", "error", "-y", "-protocol_whitelist", "file", "-f", fmt, "-i", src, "-t", "10", "-ar", "16000", "-ac", "1", wav], 15000);
    } catch {
      throw new SttError(422, "这段录音读不出来，请再录一次，或者直接打字。", "Couldn't read that recording — please record again, or type.");
    }
    const form = new FormData();
    form.append("file", new Blob([await readFile(wav)], { type: "audio/wav" }), "audio.wav");
    form.append("response_format", "json");
    form.append("language", lang);
    if (lang === "zh") form.append("prompt", "以下是普通话，请用简体中文。");
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 25000);
    let data: any;
    try {
      const r = await fetch(WHISPER, { method: "POST", body: form, signal: ctl.signal });
      if (!r.ok) throw new Error(`whisper HTTP ${r.status}`);
      data = await r.json();
    } catch (e) {
      console.error("stt:", (e as Error).message);
      throw new SttError(503, "语音识别暂时不可用，请直接打字。", "Speech recognition is unavailable right now — please type instead.");
    } finally {
      clearTimeout(timer);
    }
    let text = String(data?.text ?? "").replace(/\s+/g, " ").trim();
    if (/^\[.*\]$|^\(.*\)$/.test(text)) text = ""; // "[BLANK_AUDIO]", "(music)"
    if (lang === "zh") text = toSimplified(text);
    if (!text) throw new SttError(422, "没听清，请靠近手机再说一次，或者直接打字。", "Didn't catch anything — move closer and try again, or type.");
    return text.slice(0, 400);
  } finally {
    rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
