import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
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
import { Handoffs, redactIds } from "./handoff.ts";
import { loadSheet } from "./sheet.ts";
import { Stats } from "./stats.ts";
import { GREETING, baseLang, speechParts, speechSeconds, spoken, tripSpeech, ttsLang, voiceFromEnv, wavSeconds, type Voice } from "./voice.ts";
import type { Turn } from "./types.ts";

export function createApp(deps: Deps, voice: Voice | null = null, handoffs: Handoffs = new Handoffs(":memory:")) {
  const app = new Hono();
  // "no-transform" tells Cloudflare not to rewrite pages (it would otherwise inject its analytics beacon).
  app.use("*", async (c, next) => {
    await next();
    const cc = c.res.headers.get("cache-control");
    c.res.headers.set("cache-control", cc ? `${cc}, no-transform` : "no-transform");
  });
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

  // Presenter unlock: the form at /unlock sets a cookie, and that browser skips every usage cap
  // (text and voice). Everyone else keeps the normal caps. The cookie holds a hash, never the key.
  // A separate presenter secret (PRESENTER_KEY or the file named by PRESENTER_KEY_FILE): it only lifts
  // usage caps and opens nothing else. It is typed into a form, never put in a URL.
  const presenterKey = () => {
    if (process.env.PRESENTER_KEY) return process.env.PRESENTER_KEY;
    try {
      return process.env.PRESENTER_KEY_FILE ? readFileSync(process.env.PRESENTER_KEY_FILE, "utf8").trim() : "";
    } catch {
      return "";
    }
  };
  const unlockToken = () => {
    const k = presenterKey();
    return k.length >= 16 ? createHash("sha256").update(`${k}:unlimited`).digest("hex") : "";
  };
  const unlimited = (c: Context) => {
    const want = unlockToken();
    const got = getCookie(c, "tt_un") ?? "";
    return Boolean(want) && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
  };
  const free = { check: () => ({ ok: true, left: 9999 }), consume: () => {}, voiceLeft: () => 1e9, voiceTurn: () => true, consumeVoice: () => {}, config: deps.caps.config } as unknown as Caps;
  const capsFor = (c: Context) => (unlimited(c) ? free : deps.caps);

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
    const body = (await c.req.json().catch(() => null)) as { q?: unknown; lang?: string; history?: Turn[]; voice?: boolean; speakLang?: string; mode?: string } | null;
    if (!body || typeof body !== "object" || Array.isArray(body)) return c.json({ error: "bad json" }, 400);
    if (typeof body.q !== "string") return c.json({ error: "q must be a string" }, 400);
    const q = body.q;
    if (!q.trim()) return c.json({ error: "empty" }, 400);
    const mode = body.mode === "bagong" ? "bagong" : undefined;
    const history = (Array.isArray(body.history) ? body.history.filter((h) => h && (h.role === "user" || h.role === "assistant") && typeof h.content === "string") : []).map((h) =>
      mode ? { ...h, content: redactIds(h.content) } : h,
    );
    const p = person(c);
    const ip = ipOf(c);
    const caps = capsFor(c);
    const answer = await ask({ ...deps, caps }, { q, lang: body.lang, history, person: p, ip, voice: body.voice === true, ...(mode ? { mode } : {}) });
    if (body.voice !== true || !voice) return c.json({ ...answer, left: caps.check(p, ip).left });
    const lang = baseLang(answer.tier === "planner" || answer.tier === "faq" ? answer.lang : (body.speakLang ?? answer.lang)) || answer.lang;
    const say = answer.trip?.days.length
      ? answer.tier === "planner"
        ? tripSpeech(answer.trip, lang)
        : [spoken(answer.text, lang), tripSpeech(answer.trip, lang)].filter(Boolean).join(baseLang(lang) === "zh" ? "" : " ")
      : spoken(answer.text, lang);
    const cost = speechSeconds(say);
    const canSpeak = cost <= caps.voiceLeft(p, ip) && caps.voiceTurn(p, ip);
    if (canSpeak) caps.consumeVoice(p, cost, ip);
    const audio = canSpeak ? remember(answer.id, say, lang, p) : [];
    return c.json({ ...answer, left: caps.check(p, ip).left, speech: say, audio });
  });

  app.post("/api/stt", async (c) => {
    if (!voice) return c.json({ error: "voice off" }, 503);
    const p = person(c);
    const ip = ipOf(c);
    const caps = capsFor(c);
    if (caps.voiceLeft(p, ip) <= 0) return c.json({ error: "voice cap" }, 429);
    if (!caps.voiceTurn(p, ip)) return c.json({ error: "slow down" }, 429);
    if (Number(c.req.header("content-length") ?? 0) > 700_000) return c.json({ error: "too long" }, 413);
    const buf = new Uint8Array(await c.req.arrayBuffer());
    if (buf.length > 700_000) return c.json({ error: "too long" }, 413);
    const seconds = wavSeconds(buf);
    if (seconds === null) return c.json({ error: "send 16 kHz mono 16-bit wav" }, 415);
    if (seconds < 0.3) return c.json({ text: "", lang: "" });
    const reserved = Math.ceil(seconds);
    if (reserved > caps.voiceLeft(p, ip)) return c.json({ error: "voice cap" }, 429);
    caps.consumeVoice(p, reserved, ip);
    try {
      const heard = await voice.stt(buf, "audio/wav");
      if (heard.seconds > reserved) caps.consumeVoice(p, heard.seconds - reserved, ip);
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
    const greet = /^greet-((?:bagong-)?(?:en|zh))$/.exec(id);
    const p = person(c);
    const ip = ipOf(c);
    const item = greet ? { parts: [GREETING[greet[1] ?? "en"] ?? ""], lang: (greet[1] ?? "en").replace("bagong-", ""), person: p } : speech.get(id);
    const text = item?.parts[part];
    if (!item || item.person !== p || !text) return c.json({ error: "not found" }, 404);
    if (greet) {
      const cost = speechSeconds(text);
      const caps = capsFor(c);
      if (cost > caps.voiceLeft(p, ip) || !caps.voiceTurn(p, ip)) return c.json({ error: "voice cap" }, 429);
      caps.consumeVoice(p, cost, ip);
    }
    try {
      const audio = await audioFor(greet ? `greet/${greet[1]}` : `${id}/${part}`, text, item.lang);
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
    deps.stats?.feedback(body.id, body.vote, body.note ? redactIds(String(body.note)).slice(0, 500) : null);
    return c.json({ ok: true });
  });

  // Bagong House: "transfer to front desk". Guests create a request and poll its status;
  // the front desk screen lists requests and answers them. FRONTDESK_KEY guards the staff side (locked when unset).
  const deskByIp = new Map<string, number[]>();
  app.post("/api/handoff", async (c) => {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return c.json({ error: "bad json" }, 400);
    const p = person(c);
    if (handoffs.openCount(p) >= 3) return c.json({ error: "too many open requests" }, 429);
    // A new cookie is a new "guest", so also cap per network (30 an hour: a venue shares one Wi-Fi) and site-wide (200 open).
    const ip = ipOf(c);
    const now = Date.now();
    const recent = (deskByIp.get(ip) ?? []).filter((t) => now - t < 60 * 60_000);
    if (recent.length >= 30 || handoffs.openTotal() >= 200) return c.json({ error: "too many open requests" }, 429);
    deskByIp.set(ip, [...recent, now]);
    if (deskByIp.size > 5000) deskByIp.clear();
    const h = handoffs.create(body, p);
    return c.json({ id: h.id, status: h.status, room: h.room, kind: h.kind, note: h.note });
  });
  app.get("/api/handoff/:id", (c) => {
    const h = handoffs.get(c.req.param("id"));
    if (!h || h.person !== person(c)) return c.json({ error: "not found" }, 404);
    return c.json({ id: h.id, status: h.status, reply: h.reply });
  });
  // The key comes from FRONTDESK_KEY, or from the file named by FRONTDESK_KEY_FILE (so it never sits on a command line).
  const deskKey = () => {
    if (process.env.FRONTDESK_KEY) return process.env.FRONTDESK_KEY;
    try {
      return process.env.FRONTDESK_KEY_FILE ? readFileSync(process.env.FRONTDESK_KEY_FILE, "utf8").trim() : "";
    } catch {
      return "";
    }
  };
  // Deny by default: with no key set, nobody can read or answer guest requests.
  // The front desk admin page also opens with a short PIN (ADMIN_PIN, default 2026 for the demo; set ADMIN_PIN
  // to a longer one for a real hotel). 10 wrong PINs from one network lock that network out for 15 minutes, and
  // 50 wrong PINs site-wide shut PIN login for everyone for 15 minutes, so trying all 10,000 PINs from many
  // addresses does not work either. The long front desk key keeps working throughout.
  const adminPin = () => process.env.ADMIN_PIN || "2026";
  const pinFails = new Map<string, number[]>();
  let siteFails: number[] = [];
  const pinOk = (c: Context) => {
    const got = c.req.header("x-admin-pin");
    if (got === undefined) return false;
    const ip = ipOf(c);
    const now = Date.now();
    const recent = (t: number) => now - t < 15 * 60_000;
    siteFails = siteFails.filter(recent);
    const fails = (pinFails.get(ip) ?? []).filter(recent);
    if (fails.length >= 10 || siteFails.length >= 50) return false;
    const pin = adminPin();
    if (got.length === pin.length && timingSafeEqual(Buffer.from(got), Buffer.from(pin))) return true;
    siteFails.push(now);
    pinFails.delete(ip);
    pinFails.set(ip, [...fails, now]);
    if (pinFails.size > 5000) pinFails.delete(pinFails.keys().next().value!);
    return false;
  };
  const staff = (c: Context) => {
    if (pinOk(c)) return true;
    const k = deskKey();
    const got = c.req.header("x-frontdesk-key") ?? "";
    return k.length >= 8 && got.length === k.length && timingSafeEqual(Buffer.from(got), Buffer.from(k));
  };
  const unlockPage = (msg = "") =>
    `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>演示解锁 Presenter Unlock</title><style>body{font:16px/1.5 system-ui,sans-serif;background:#F6F7F9;color:#0B1B33;margin:0}main{max-width:360px;margin:15vh auto;padding:0 16px}input,button{font:inherit;width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid #E7EAF0;margin-top:10px}button{background:#081A3A;color:#fff;border:0;font-weight:700}p{color:#5E6B80;font-size:14px}</style></head><body><main><h1>演示解锁 · Presenter unlock</h1><p>只对这个浏览器取消使用次数限制。<br>Lifts the usage limits for this browser only.</p>${msg ? `<p style="color:#B42318">${msg}</p>` : ""}<form method="post" action="/unlock"><input name="key" type="password" autocomplete="current-password" placeholder="演示密钥 Presenter key" required><button>解锁 Unlock</button></form></main></body></html>`;
  app.get("/unlock", (c) => c.html(unlockPage()));
  app.post("/unlock", bodyLimit({ maxSize: 2_000, onError: tooLong }), async (c) => {
    const form = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
    const key = typeof form.key === "string" ? form.key.trim() : "";
    const k = presenterKey();
    const ok = k.length >= 16 && key.length === k.length && timingSafeEqual(Buffer.from(key), Buffer.from(k));
    if (!ok) return c.html(unlockPage("密钥不对。Wrong key."), 401);
    setCookie(c, "tt_un", unlockToken(), { httpOnly: true, sameSite: "Lax", secure: c.req.url.startsWith("https") || c.req.header("x-forwarded-proto") === "https", maxAge: 60 * 60 * 24 * 30, path: "/" });
    return c.redirect("/bagong.html", 303);
  });
  app.get("/api/unlocked", (c) => c.json({ unlimited: unlimited(c) }));

  app.get("/api/frontdesk", (c) => {
    if (!staff(c)) return c.json({ error: "staff only" }, 401);
    return c.json({ requests: handoffs.list().map(({ person: _p, ...h }) => h) });
  });
  app.post("/api/frontdesk/:id", async (c) => {
    if (!staff(c)) return c.json({ error: "staff only" }, 401);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const h = handoffs.update(c.req.param("id"), body);
    if (!h) return c.json({ error: "not found" }, 404);
    const { person: _p, ...out } = h;
    return c.json(out);
  });

  // Today's numbers for the front desk admin. "Today" starts at midnight China time (UTC+8), whatever the server's zone.
  app.get("/api/admin/today", (c) => {
    if (!staff(c)) return c.json({ error: "staff only" }, 401);
    const day = 24 * 60 * 60_000;
    const cst = 8 * 60 * 60_000;
    const since = Math.floor((Date.now() + cst) / day) * day - cst;
    const t = deps.stats?.today(since) ?? { questions: 0, direct: 0, p50ms: 0 };
    return c.json({ since, questions: t.questions, directPct: t.questions ? Math.round((t.direct / t.questions) * 100) : null, handoffs: handoffs.countSince(since), p50ms: t.p50ms });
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

  app.get("/bagong-rules.html", (c) => c.html(loadSheet(new URL("../", import.meta.url))));
  app.get("/bagong", (c) => c.redirect("/bagong.html"));
  app.get("/admin", (c) => c.redirect("/admin.html"));
  // Bagong House has its own hostname (bagong-t06.besafr.app): its root is the guest page, not the Wuhan receptionist.
  app.get("/", async (c, next) => {
    if (!/^bagong[-.]/i.test(c.req.header("host") ?? "")) return next();
    try {
      return c.html(readFileSync(new URL("../web/dist/bagong.html", import.meta.url), "utf8"));
    } catch {
      return next();
    }
  });
  app.get("/frontdesk", (c) => c.redirect(`/frontdesk.html${c.req.query("key") ? `?key=${encodeURIComponent(c.req.query("key") ?? "")}` : ""}`));

  app.use("/*", serveStatic({ root: "./web/dist" }));
  app.notFound((c) => (c.req.path.startsWith("/api/") ? c.json({ error: "not found" }, 404) : c.html('<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>页面不存在 Page Not Found</title></head><body style="font:16px/1.6 system-ui,sans-serif;text-align:center;padding:20vh 16px;color:#0B1B33;background:#F6F7F9"><h1>页面不存在 · Page not found</h1><p><a href="/bagong.html">巴公房子住客助手 · Bagong House guest assistant</a></p></body></html>', 404)));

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
  const fetch = createApp(deps, voiceFromEnv(), new Handoffs()).fetch;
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
