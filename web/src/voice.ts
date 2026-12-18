export type CallState = "off" | "starting" | "listening" | "hearing" | "thinking" | "speaking" | "blocked";

export type CallHooks = {
  state(s: CallState): void;
  level(v: number): void;
  heard(text: string): void;
  reply(q: string, lang: string): Promise<{ audio?: string[]; speech?: string } | null>;
  problem(kind: "mic" | "cap" | "stt" | "net"): void;
};

const CHUNK = 2048;
const RATE = 16000;

function wav(chunks: Float32Array[], from: number): Blob {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const ratio = from / RATE;
  const out = new Int16Array(Math.floor(total / ratio));
  const flat = new Float32Array(total);
  let o = 0;
  for (const c of chunks) {
    flat.set(c, o);
    o += c.length;
  }
  for (let i = 0; i < out.length; i++) {
    const a = Math.floor(i * ratio);
    const b = Math.min(total, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = a; j < b; j++) sum += flat[j] ?? 0;
    const v = Math.max(-1, Math.min(1, sum / Math.max(1, b - a)));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  const head = new DataView(new ArrayBuffer(44));
  const str = (at: number, s: string) => [...s].forEach((ch, i) => head.setUint8(at + i, ch.charCodeAt(0)));
  str(0, "RIFF");
  head.setUint32(4, 36 + out.byteLength, true);
  str(8, "WAVE");
  str(12, "fmt ");
  head.setUint32(16, 16, true);
  head.setUint16(20, 1, true);
  head.setUint16(22, 1, true);
  head.setUint32(24, RATE, true);
  head.setUint32(28, RATE * 2, true);
  head.setUint16(32, 2, true);
  head.setUint16(34, 16, true);
  str(36, "data");
  head.setUint32(40, out.byteLength, true);
  return new Blob([head.buffer, out.buffer], { type: "audio/wav" });
}

export class Call {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: ScriptProcessorNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private readonly player = new Audio();
  private s: CallState = "off";
  private ring: Float32Array[] = [];
  private rec: Float32Array[] = [];
  private calib: number[] = [];
  private floor = 0.01;
  private loud = 0;
  private quietMs = 0;
  private talkMs = 0;
  private playStarted = 0;
  private gen = 0;
  private primed = false;
  muted = false;
  speakerOff = false;

  constructor(private readonly hooks: CallHooks) {
    this.player.preload = "auto";
    this.player.setAttribute("playsinline", "");
  }

  get state(): CallState {
    return this.s;
  }

  private set(s: CallState) {
    this.s = s;
    this.hooks.state(s);
  }

  prime() {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!this.ctx && Ctx) this.ctx = new Ctx();
    void this.ctx?.resume();
    if (!this.primed) {
      this.primed = true;
      this.player.src = URL.createObjectURL(wav([new Float32Array(800)], RATE));
      void this.player.play().catch(() => {});
    }
  }

  async start(greeting?: string) {
    if (this.s !== "off" && this.s !== "blocked") return;
    const gen = ++this.gen;
    this.set("starting");
    this.prime();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    } catch {
      this.set("blocked");
      this.hooks.problem("mic");
      return;
    }
    if (gen !== this.gen || !this.ctx) return this.release();
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.node = this.ctx.createScriptProcessor(CHUNK, 1, 1);
    this.node.onaudioprocess = (e) => this.chunk(e.inputBuffer.getChannelData(0));
    const sink = this.ctx.createGain();
    sink.gain.value = 0;
    this.source.connect(this.node);
    this.node.connect(sink);
    sink.connect(this.ctx.destination);
    this.calib = [];
    this.ring = [];
    if (greeting) await this.play([greeting], gen);
    else if (gen === this.gen) this.set("listening");
  }

  stop() {
    this.gen++;
    this.player.pause();
    this.release();
    this.set("off");
  }

  private release() {
    this.node?.disconnect();
    this.source?.disconnect();
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    this.node = null;
    this.source = null;
    this.stream = null;
  }

  interrupt() {
    if (this.s === "speaking") {
      this.player.pause();
      this.set("listening");
    }
  }

  private chunk(data: Float32Array) {
    const copy = new Float32Array(data);
    let sum = 0;
    for (let i = 0; i < copy.length; i++) sum += (copy[i] ?? 0) * (copy[i] ?? 0);
    const rms = Math.sqrt(sum / copy.length);
    const ms = (copy.length / (this.ctx?.sampleRate ?? 48000)) * 1000;
    this.hooks.level(this.muted ? 0 : Math.min(1, rms / Math.max(0.04, this.floor * 8)));
    if (this.calib.length < 8) {
      this.calib.push(rms);
      if (this.calib.length === 8) this.floor = Math.max(0.004, [...this.calib].sort((a, b) => a - b)[4] ?? 0.01);
      return;
    }
    if (this.muted) return;
    const start = Math.max(this.floor * 3.2, 0.012);
    if (this.s === "listening") {
      this.ring.push(copy);
      if (this.ring.length > 8) this.ring.shift();
      if (rms > start) this.loud++;
      else {
        this.loud = 0;
        if (rms < this.floor * 2) this.floor = this.floor * 0.97 + rms * 0.03;
      }
      if (this.loud >= 2) this.begin();
      return;
    }
    if (this.s === "speaking") {
      this.ring.push(copy);
      if (this.ring.length > 8) this.ring.shift();
      const barge = Math.max(this.floor * 7, 0.05);
      this.loud = rms > barge && performance.now() - this.playStarted > 700 ? this.loud + 1 : 0;
      if (this.loud >= 6) {
        this.player.pause();
        this.begin();
      }
      return;
    }
    if (this.s === "hearing") {
      this.rec.push(copy);
      this.talkMs += ms;
      this.quietMs = rms < Math.max(this.floor * 2.2, 0.009) ? this.quietMs + ms : 0;
      if (this.quietMs > 750 || this.talkMs > 15_000) void this.finish();
    }
  }

  private begin() {
    this.rec = [...this.ring];
    this.ring = [];
    this.loud = 0;
    this.quietMs = 0;
    this.talkMs = 0;
    this.set("hearing");
  }

  private async finish() {
    const gen = this.gen;
    const spoke = this.talkMs - this.quietMs;
    if (spoke < 350) {
      this.set("listening");
      return;
    }
    this.set("thinking");
    const audio = wav(this.rec, this.ctx?.sampleRate ?? 48000);
    this.rec = [];
    let heard: { text?: string; lang?: string; error?: string };
    try {
      const r = await fetch("/api/stt", { method: "POST", headers: { "content-type": "audio/wav" }, body: audio });
      heard = (await r.json()) as typeof heard;
      if (r.status === 429) {
        this.hooks.problem("cap");
        return this.stop();
      }
      if (!r.ok) throw new Error(heard.error ?? String(r.status));
    } catch {
      if (gen === this.gen) {
        this.hooks.problem("stt");
        this.set("listening");
      }
      return;
    }
    if (gen !== this.gen) return;
    const text = (heard.text ?? "").trim();
    if (!/[\p{L}\p{N}]/u.test(text)) {
      this.set("listening");
      return;
    }
    this.hooks.heard(text);
    const answer = await this.hooks.reply(text, heard.lang ?? "").catch(() => null);
    if (gen !== this.gen) return;
    if (!answer?.audio?.length || this.speakerOff) {
      if (!answer) this.hooks.problem("net");
      this.set("listening");
      return;
    }
    await this.play(answer.audio, gen);
  }

  private async play(urls: string[], gen: number) {
    this.set("speaking");
    this.playStarted = performance.now();
    this.loud = 0;
    for (const url of urls) {
      if (gen !== this.gen || this.s !== "speaking") return;
      try {
        this.player.src = url;
        await this.player.play();
        await new Promise<void>((done) => {
          const end = () => {
            this.player.removeEventListener("ended", end);
            this.player.removeEventListener("pause", end);
            this.player.removeEventListener("error", end);
            done();
          };
          this.player.addEventListener("ended", end);
          this.player.addEventListener("pause", end);
          this.player.addEventListener("error", end);
        });
      } catch {
        this.hooks.problem("net");
        break;
      }
    }
    if (gen === this.gen && this.s === "speaking") this.set("listening");
  }
}
