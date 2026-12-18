import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tokenSource, wholeChars } from "./llm.ts";
import { closedWords } from "./planner.ts";
import type { Trip } from "./types.ts";

export type Heard = { text: string; language: string; seconds: number };

export interface Voice {
  stt(audio: Uint8Array<ArrayBuffer>, mime: string): Promise<Heard>;
  tts(text: string, lang: string): Promise<{ audio: Uint8Array<ArrayBuffer>; cached: boolean }>;
}

const TTS_LANGS = new Set(["en", "zh", "ja", "ko", "es", "fr", "de", "ru", "ar", "pt", "it"]);

const NAME_FIXES: [RegExp, string][] = [
  [/[庶树术书署束数宿素速苏舒恕暑鼠属](?:命|名|民|明|鸣|敏|铭)(?=\s*(?:SPU|spu|科技|社区|国际|AI|城市))/g, "数命"],
  [/(?:智|知|治|志|制|致)[名明敏民呜鸣铭闽岷皿]里/g, "智民里"],
  [/平和(?:大包|打包|搭包)厂/g, "平和打包厂"],
  [/(?:屯屯|囤囤|吞吞)(?=[，,。!！?？\s]|$)/g, "豚豚"],
];

export function fixNames(text: string): string {
  return NAME_FIXES.reduce((t, [re, to]) => t.replace(re, to), text);
}

export function baseLang(lang: string | undefined): string {
  return (lang ?? "").toLowerCase().split(/[-_]/)[0] ?? "";
}

export function ttsLang(lang: string | undefined): string {
  const l = baseLang(lang);
  return TTS_LANGS.has(l) ? l : "en";
}

export function wavSeconds(buf: Uint8Array): number | null {
  if (buf.length < 44) return null;
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const tag = (at: number) => String.fromCharCode(buf[at] ?? 0, buf[at + 1] ?? 0, buf[at + 2] ?? 0, buf[at + 3] ?? 0);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let fmt = false;
  for (let at = 12; at + 8 <= buf.length; ) {
    const id = tag(at);
    const size = v.getUint32(at + 4, true);
    if (id === "fmt ") {
      if (at + 24 > buf.length || v.getUint16(at + 8, true) !== 1 || v.getUint16(at + 10, true) !== 1 || v.getUint32(at + 12, true) !== 16000 || v.getUint16(at + 22, true) !== 16) return null;
      fmt = true;
    } else if (id === "data") {
      return fmt ? (buf.length - at - 8) / 32000 : null;
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

export function speechSeconds(text: string): number {
  const han = (text.match(/[㐀-鿿]/g) ?? []).length;
  return Math.ceil(han / 4.5 + (text.length - han) / 15);
}

export function spoken(text: string, lang: string, max?: number): string {
  const zh = baseLang(lang) === "zh";
  let s = text
    .replace(/\[\d+\]/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_#`>|]/g, "")
    .replace(/^\s*(?:[-•]|\d+[.)])\s+/gm, "")
    .replace(/\s*→\s*/g, zh ? "，然后" : ", then ");
  if (zh) s = s.replace(/([。！？，、：；])\s+/g, "$1");
  if (!zh) s = s.replace(/["“「]([^"”」]*[㐀-鿿][^"”」]*)["”」]\s*[(（]([^)）]+)[)）]/g, "\"$2\"").replace(/\s*["“「][^"”」]*[㐀-鿿][^"”」]*["”」]/g, "");
  s = s.replace(/\s*\n+\s*/g, zh ? "" : " ").replace(/\s{2,}/g, " ").replace(/\s+([.,!?;:])/g, "$1").trim();
  const limit = max ?? (zh ? 170 : 420);
  if (s.length <= limit) return s;
  const cut = wholeChars(s.slice(0, limit));
  const end = Math.max(...[". ", "! ", "? ", "。", "！", "？"].map((p) => cut.lastIndexOf(p)));
  return end > limit * 0.35 ? cut.slice(0, end + 1).trim() : `${cut.replace(/\s+\S*$/, "")}…`;
}

export function speechParts(text: string): string[] {
  const sentences = text.match(/[^.!?。！？]+(?:[.!?。！？]+["”」)]?|$)/g)?.map((x) => x.trim()).filter(Boolean) ?? [];
  if (sentences.length < 2) return text.trim() ? [text.trim()] : [];
  let first = sentences.shift() ?? "";
  while (first.length < 14 && sentences.length > 1) first += ` ${sentences.shift() ?? ""}`;
  const rest = sentences.join(" ").trim();
  return rest ? [first, rest] : [first];
}

const AREA_ZH: Record<string, string> = { Wuchang: "武昌", Hankou: "汉口", Hanyang: "汉阳", Huangpi: "黄陂", Jiangxia: "江夏", Caidian: "蔡甸", Xinzhou: "新洲", Dongxihu: "东西湖", Qingshan: "青山", "Optics Valley": "光谷", Hongshan: "洪山" };

export function tripSpeech(trip: Trip, lang: string): string {
  const zh = baseLang(lang) === "zh";
  const n = trip.days.length;
  const days = trip.days.map((d) => {
    const area = (d.areas?.length ? d.areas : [d.area]).filter(Boolean).map((a) => (zh ? (AREA_ZH[a] ?? a) : a)).join(zh ? "到" : " and ");
    const names = d.stops.filter((s) => s.kind !== "food" && s.kind !== "rest").slice(0, 3).map((s) => (zh ? s.nameZh || s.nameEn : s.nameEn || s.nameZh));
    const list = names.length > 1 ? `${names.slice(0, -1).join(zh ? "、" : ", ")}${zh ? "，然后" : ", then "}${names[names.length - 1]}` : (names[0] ?? "");
    return zh ? `第${d.day}天在${area}：${list}。` : `Day ${d.day} in ${area}: ${list}.`;
  });
  const spu = trip.days.some((d) => d.stops.some((s) => s.placeId === "zhiminli"))
    ? zh
      ? "智民里的开放时间和能否直接进入还没公布，去之前先看SAIG官网。"
      : " Zhiminli's hours and walk-in rules aren't published yet, so check the SAIG site before you go."
    : "";
  const shut = closedWords(trip, zh);
  return (zh
    ? `给你排好了${n}天。${days.join("")}${shut}吃饭的地方和步行路线都在屏幕上。`
    : `Here is your ${n}-day plan. ${days.join(" ")}${shut ? ` ${shut}` : ""} Meals and walking times are on your screen.`) + spu;
}

export const GREETING: Record<string, string> = {
  "bagong-en": "Welcome to Bagong House. I'm Tuntun. Ask me about your stay, the building's history or the neighbourhood.",
  "bagong-zh": "欢迎入住巴公房子，我是豚豚。入住、这栋楼的历史、周边怎么玩，都可以问我。",
  en: "Hi, I'm Tuntun. Ask me anything about Wuhan, the SPU community or SAIG, or tell me how many days you have and I'll plan your trip.",
  zh: "你好，我是豚豚。武汉、数命 SPU 社区、SAIG，想问什么都可以，也可以告诉我你玩几天，我帮你排行程。",
};

export function voiceFromEnv(env = process.env): Voice | null {
  const token = tokenSource(env);
  if (!token) return null;
  const base = env.XAI_BASE_URL ?? "https://api.x.ai/v1";
  const speaker = env.TUNTUN_VOICE ?? "ara";
  const dir = env.TUNTUN_TTS_CACHE ?? join(process.cwd(), ".cache", "tts");
  mkdirSync(dir, { recursive: true });
  return {
    async stt(audio, mime) {
      const form = new FormData();
      const ext = /wav/.test(mime) ? "wav" : /mp4|m4a|aac/.test(mime) ? "m4a" : /ogg/.test(mime) ? "ogg" : "webm";
      form.append("file", new Blob([audio], { type: mime }), `speech.${ext}`);
      const r = await fetch(`${base}/stt`, { method: "POST", headers: { authorization: `Bearer ${await token()}` }, body: form, signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(`stt ${r.status}: ${(await r.text()).slice(0, 200)}`);
      const j = (await r.json()) as { text?: string; language?: string; duration?: number };
      return { text: fixNames((j.text ?? "").trim()), language: j.language ?? "", seconds: Number(j.duration) || 0 };
    },
    async tts(text, lang) {
      const l = ttsLang(lang);
      const file = join(dir, `${createHash("sha256").update(`${speaker}|${l}|${text}`).digest("hex").slice(0, 32)}.mp3`);
      if (existsSync(file)) return { audio: new Uint8Array(readFileSync(file)), cached: true };
      const r = await fetch(`${base}/tts`, {
        method: "POST",
        headers: { authorization: `Bearer ${await token()}`, "content-type": "application/json" },
        body: JSON.stringify({ text, language: l, voice: speaker }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!r.ok) throw new Error(`tts ${r.status}: ${(await r.text()).slice(0, 200)}`);
      const audio = new Uint8Array(await r.arrayBuffer());
      writeFileSync(file, audio);
      return { audio, cached: false };
    },
  };
}
