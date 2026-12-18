import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { createAdaptorServer, serve } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getCookie, setCookie } from "hono/cookie";
import { ask, type Deps } from "./answer.ts";
import { AnswerCache } from "./cache.ts";
import { Caps, capConfigFromEnv } from "./caps.ts";
import { ipGroup, validIp } from "./ip.ts";
import { loadKnowledge } from "./kb.ts";
import { llmFromEnv } from "./llm.ts";
import { Stats } from "./stats.ts";
import { GREETING, baseLang, speechParts, speechSeconds, spoken, tripSpeech, ttsLang, voiceFromEnv, wavSeconds, type Voice } from "./voice.ts";
import type { Turn } from "./types.ts";

export function createApp(deps: Deps, voice: Voice | null = null) {
  const app = new Hono();
  type Spoken = { parts: string[]; lang: string; person: string; at: number };
  const speech = new Map<string, Spoken>();
  const synth = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();
  const audioFor = (key: string, text: string, lang: string) => {
    let job = synth.get(key);
    if (!job && voice) {
      job = voice.tts(text, ttsLang(lang)).then(({ audio }) => audio);
      job.catch(() => synth.delete(key));
      synth.set(key, job);
      setTimeout(() => synth.delete(key), 5 * 60_000).unref?.();
    }
    return job;
  };
  const remember = (id: string, text: string, lang: string, person: string): string[] => {
    const now = Date.now();
    for (const [k, v] of speech) if (now - v.at > 15 * 60_000 || speech.size > 500) speech.delete(k);
    const parts = speechParts(text);
    speech.set(id, { parts, lang, person, at: now });
    parts.forEach((part, i) => void audioFor(`${id}/${i}`, part, lang)?.catch(() => {}));
    return parts.map((_, i) => `/api/tts/${id}/${i}`);
  };

  const person = (c: Context) => {
    let id = getCookie(c, "tt");
    if (!id || !/^[a-f0-9-]{36}$/.test(id)) {
      id = randomUUID();
      setCookie(c, "tt", id, { httpOnly: true, sameSite: "Lax", maxAge: 60 * 60 * 24 * 365, path: "/" });
    }
    return id;
  };

  const ipOf = (c: Context) => {
    let peer = "";
    try {
      peer = getConnInfo(c).remote.address ?? "";
    } catch {
      peer = "";
    }
    if (process.env.TUNTUN_TRUST_PROXY === "cloudflare" && (Boolean(process.env.TUNTUN_SOCKET) || /^(127\.|::1$|::ffff:127\.)/.test(peer))) {
      const real = c.req.header("cf-connecting-ip")?.trim();
      if (real && validIp(real)) return ipGroup(real);
    }
    if (process.env.TUNTUN_TRUST_PROXY === "1") {
      const hops = (c.req.header("x-forwarded-for") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
      const last = hops[hops.length - 1];
      if (last && validIp(last)) return ipGroup(last);
    }
    return ipGroup(peer);
  };

  const tooLong = (c: Context) => c.json({ error: "too long" }, 413);
  const smallBody = bodyLimit({ maxSize: 100_000, onError: tooLong });
  const audioBody = bodyLimit({ maxSize: 700_000, onError: tooLong });
  app.use("/api/*", (c, next) => (c.req.path === "/api/stt" ? audioBody(c, next) : smallBody(c, next)));

  app.get("/api/health", (c) => c.json({ ok: true, kb: deps.know.kb.version }));

  app.get("/api/kb", (c) =>
    c.json({
      version: deps.know.kb.version,
      builtAt: deps.know.kb.builtAt,
      facts: deps.know.kb.facts.length,
      places: deps.know.kb.places.length,
      faq: deps.know.kb.faq.length,
    }),
  );

  app.post("/api/chat", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { q?: unknown; lang?: string; history?: Turn[]; voice?: boolean; speakLang?: string } | null;
    if (!body || typeof body !== "object" || Array.isArray(body)) return c.json({ error: "bad json" }, 400);
    if (typeof body.q !== "string") return c.json({ error: "q must be a string" }, 400);
    const q = body.q;
    if (!q.trim()) return c.json({ error: "empty" }, 400);
    const history = Array.isArray(body.history)
      ? body.history.filter((h) => h && (h.role === "user" || h.role === "assistant") && typeof h.content === "string")
      : [];
    const p = person(c);
    const ip = ipOf(c);
    const answer = await ask(deps, { q, lang: body.lang, history, person: p, ip, voice: body.voice === true });
    if (body.voice !== true || !voice) return c.json({ ...answer, left: deps.caps.check(p, ip).left });
    const lang = baseLang(answer.tier === "planner" || answer.tier === "faq" ? answer.lang : (body.speakLang ?? answer.lang)) || answer.lang;
    const say = answer.trip?.days.length
      ? answer.tier === "planner"
        ? tripSpeech(answer.trip, lang)
        : [spoken(answer.text, lang), tripSpeech(answer.trip, lang)].filter(Boolean).join(baseLang(lang) === "zh" ? "" : " ")
      : spoken(answer.text, lang);
    const cost = speechSeconds(say);
    const canSpeak = cost <= deps.caps.voiceLeft(p, ip) && deps.caps.voiceTurn(p, ip);
    if (canSpeak) deps.caps.consumeVoice(p, cost, ip);
    const audio = canSpeak ? remember(answer.id, say, lang, p) : [];
    return c.json({ ...answer, left: deps.caps.check(p, ip).left, speech: say, audio });
  });

  app.post("/api/stt", async (c) => {
    if (!voice) return c.json({ error: "voice off" }, 503);
    const p = person(c);
    const ip = ipOf(c);
    if (deps.caps.voiceLeft(p, ip) <= 0) return c.json({ error: "voice cap" }, 429);
    if (!deps.caps.voiceTurn(p, ip)) return c.json({ error: "slow down" }, 429);
    if (Number(c.req.header("content-length") ?? 0) > 700_000) return c.json({ error: "too long" }, 413);
    const buf = new Uint8Array(await c.req.arrayBuffer());
    if (buf.length > 700_000) return c.json({ error: "too long" }, 413);
    const seconds = wavSeconds(buf);
    if (seconds === null) return c.json({ error: "send 16 kHz mono 16-bit wav" }, 415);
    if (seconds < 0.3) return c.json({ text: "", lang: "" });
    const reserved = Math.ceil(seconds);
    if (reserved > deps.caps.voiceLeft(p, ip)) return c.json({ error: "voice cap" }, 429);
    deps.caps.consumeVoice(p, reserved, ip);
    try {
      const heard = await voice.stt(buf, "audio/wav");
      if (heard.seconds > reserved) deps.caps.consumeVoice(p, heard.seconds - reserved, ip);
      return c.json({ text: heard.text.slice(0, 600), lang: baseLang(heard.language) });
    } catch (e) {
      console.warn(String(e).slice(0, 200));
      return c.json({ error: "stt failed" }, 502);
    }
  });

  app.get("/api/tts/:id/:part?", async (c) => {
    if (!voice) return c.json({ error: "voice off" }, 503);
    const id = c.req.param("id");
    const part = Number(c.req.param("part") ?? 0);
    const greet = /^greet-(en|zh)$/.exec(id);
    const p = person(c);
    const ip = ipOf(c);
    const item = greet ? { parts: [GREETING[greet[1] ?? "en"] ?? ""], lang: greet[1] ?? "en", person: p } : speech.get(id);
    const text = item?.parts[part];
    if (!item || item.person !== p || !text) return c.json({ error: "not found" }, 404);
    if (greet) {
      const cost = speechSeconds(text);
      if (cost > deps.caps.voiceLeft(p, ip) || !deps.caps.voiceTurn(p, ip)) return c.json({ error: "voice cap" }, 429);
      deps.caps.consumeVoice(p, cost, ip);
    }
    try {
      const audio = await audioFor(greet ? `greet/${item.lang}` : `${id}/${part}`, text, item.lang);
      if (!audio) return c.json({ error: "voice off" }, 503);
      return c.body(audio, 200, { "content-type": "audio/mpeg", "cache-control": "private, max-age=900" });
    } catch (e) {
      console.warn(String(e).slice(0, 200));
      return c.json({ error: "tts failed" }, 502);
    }
  });

  app.post("/api/feedback", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { id?: string; vote?: number; note?: string };
    if (!body.id || (body.vote !== 1 && body.vote !== -1)) return c.json({ error: "bad" }, 400);
    deps.stats?.feedback(body.id, body.vote, body.note ? String(body.note).slice(0, 500) : null);
    return c.json({ ok: true });
  });

  app.get("/api/stats", (c) => {
    let quality: unknown = {};
    try {
      quality = JSON.parse(readFileSync(new URL("../eval/scores.json", import.meta.url), "utf8"));
    } catch {
      quality = {};
    }
    return c.json({ ...(deps.stats?.summary() ?? {}), caps: deps.caps.config, kb: deps.know.kb.version, quality });
  });

  app.use("/*", serveStatic({ root: "./web/dist" }));

  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const know = loadKnowledge();
  const deps: Deps = {
    know,
    cache: new AnswerCache(know.kb.faq),
    llm: llmFromEnv(),
    caps: new Caps(capConfigFromEnv()),
    stats: new Stats(),
  };
  const fetch = createApp(deps, voiceFromEnv()).fetch;
  const ready = (where: string) => console.log(`tuntun on ${where} kb=${know.kb.version} facts=${know.kb.facts.length} places=${know.kb.places.length}`);
  const sock = process.env.TUNTUN_SOCKET;
  if (sock) {
    if (existsSync(sock)) unlinkSync(sock);
    createAdaptorServer({ fetch }).listen(sock, () => ready(`unix:${sock}`));
  } else {
    const port = Number(process.env.PORT ?? 8787);
    serve({ fetch, port }, () => ready(`http://localhost:${port}`));
  }
}
