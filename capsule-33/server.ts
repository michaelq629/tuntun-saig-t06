import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createCipheriv, createDecipheriv, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { readdirSync, rmSync, statSync } from "node:fs";
import { numbers, renderSop } from "./sop.ts";
import { Events, exportXlsx, renderAdmin, renderLogin, today, type Filter } from "./admin.ts";
import { ILLUSTRATION, sealSvg } from "./art.ts";
import { serveDl } from "./dl.ts";
import { renderCard, renderGone, renderSealed } from "./card.ts";
import { image } from "./llm.ts";
import { SAMPLE, cleanChoices, detectLang, draftLetter, fmtDate, highlight, imagePromptFor, nextTurn, openingQuestion, sampleLetter, scriptedQuestion, templateLetter, userTextOf, YEARS, type Choices, type Lang, type Turn } from "./letter.ts";
import { checkOwnerKey, checkPin, hashPin, newToken, pinFailed, pinLocked, pinOk, sha256, Store, type Card } from "./store.ts";

// Order #33 · Mark印 time capsule. Plain node:http, no framework.
const here = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(here, "public");
// The owner cookie lasts 30 minutes: booth tablets are shared, so after that the PIN is needed on this phone too.
const OWNER_COOKIE_S = 30 * 60;

type Draft = { id: string; key: Buffer; at: number; lang: Lang; name: string; userText: string; title: string; letter: string; imagePrompt: string; choices: Choices; sample?: boolean; img?: { bytes: Buffer; mime: string }; imgJob?: Promise<boolean> };
const DRAFT_TTL_MS = 2 * 3600_000; // unsealed drafts are deleted after 2 hours

// Drafts survive a server restart (the tunnel or the process can drop mid-letter), but stay unreadable on disk:
// each draft is AES-256-GCM encrypted with its own random key, and that key lives only in the person's browser.
function seal(key: Buffer, data: Buffer): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([c.update(data), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]);
}
function unseal(key: Buffer, blob: Buffer): Buffer | null {
  try {
    const d = createDecipheriv("aes-256-gcm", key, blob.subarray(0, 12));
    d.setAuthTag(blob.subarray(12, 28));
    return Buffer.concat([d.update(blob.subarray(28)), d.final()]);
  } catch {
    return null;
  }
}

export function start(opts: { port: number; dataDir: string; offline?: boolean; maxImages?: number; quiet?: boolean }) {
  const store = new Store(opts.dataDir);
  const events = new Events(join(opts.dataDir, "events.jsonl")); // anonymised: no letter content, ever
  const ref = (id: string) => sha256("ref:" + id).slice(0, 10); // a card reference that reveals nothing
  const ADMIN_PIN = process.env.CAPSULE_ADMIN_PIN ?? "2033"; // demo default (the README says so); set CAPSULE_ADMIN_PIN for a real event
  if (!process.env.CAPSULE_ADMIN_PIN && !opts.quiet) console.warn("[capsule] /admin uses the demo organiser PIN; set CAPSULE_ADMIN_PIN for a real event");
  const adminSessions = new Map<string, number>(); // token → expiry
  // wrong organiser PINs are counted per client (behind the tunnel every request comes from localhost, so use
  // Cloudflare's client address); one stranger can't lock the organiser out
  const adminFails = new Map<string, { n: number; until: number }>();
  const clientOf = (req: IncomingMessage) => String(req.headers["cf-connecting-ip"] ?? req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "?").split(",")[0].trim();
  const drafts = new Map<string, Draft>();
  const draftDir = join(opts.dataDir, "drafts");
  mkdirSync(draftDir, { recursive: true });
  const dpath = (id: string, kind: "json" | "img") => join(draftDir, `${id}.${kind}.enc`);
  const persist = (d: Draft) => {
    const { key, img, imgJob, ...rest } = d;
    writeFileSync(dpath(d.id, "json"), seal(key, Buffer.from(JSON.stringify({ ...rest, imgMime: img?.mime }))), { mode: 0o600 });
    if (img) writeFileSync(dpath(d.id, "img"), seal(key, img.bytes), { mode: 0o600 });
  };
  const forget = (id: string) => {
    drafts.delete(id);
    rmSync(dpath(id, "json"), { force: true });
    rmSync(dpath(id, "img"), { force: true });
  };
  /** The draft for this id, only with the browser's key. Falls back to the encrypted copy on disk after a restart. */
  const getDraft = (id: unknown, k: unknown): Draft | null => {
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id) || typeof k !== "string") return null;
    const key = Buffer.from(k, "base64url");
    if (key.length !== 32) return null;
    const mem = drafts.get(id);
    if (mem) return mem.key.equals(key) ? mem : null;
    if (!existsSync(dpath(id, "json"))) return null;
    const plain = unseal(key, readFileSync(dpath(id, "json")));
    if (!plain) return null;
    const j = JSON.parse(plain.toString("utf8")) as Omit<Draft, "key" | "img" | "imgJob"> & { imgMime?: string };
    if (Date.now() - j.at > DRAFT_TTL_MS) return forget(id), null;
    const imgBytes = j.imgMime && existsSync(dpath(id, "img")) ? unseal(key, readFileSync(dpath(id, "img"))) : null;
    const d: Draft = { ...j, key, img: imgBytes && j.imgMime ? { bytes: imgBytes, mime: j.imgMime } : undefined };
    drafts.set(id, d);
    return d;
  };
  const countFile = join(opts.dataDir, "ai-images.json");
  const maxImages = opts.maxImages ?? 600; // ≈ one event day at full use: see "Event load & cost" in the README
  const imagesUsed = () => (existsSync(countFile) ? (JSON.parse(readFileSync(countFile, "utf8")) as { count: number }).count : 0);
  mkdirSync(opts.dataDir, { recursive: true });

  setInterval(() => {
    sweep();
  }, 600_000).unref();
  function sweep() {
    for (const [k, v] of drafts) if (Date.now() - v.at > DRAFT_TTL_MS) forget(k);
    for (const f of readdirSync(draftDir)) if (Date.now() - statSync(join(draftDir, f)).mtimeMs > DRAFT_TTL_MS) rmSync(join(draftDir, f), { force: true });
  }
  sweep();

  const server = createServer(async (req, res) => {
    const t0 = Date.now();
    try {
      await route(req, res);
    } catch (err) {
      console.error("[capsule] error:", (err as Error).message);
      if (!res.headersSent) send(res, 500, { error: "server_error" });
    } finally {
      if (!opts.quiet) console.log(`${req.method} ${(req.url ?? "").split("?")[0].replace(/\/c\/[A-Za-z0-9_-]{22}/, "/c/<card>").replace(/\/api\/draft-image\/[^/?]+/, "/api/draft-image/<d>")} ${res.statusCode} ${Date.now() - t0}ms`);
    }
  });

  async function route(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? "/", "http://x");
    const p = url.pathname;
    const m = req.method ?? "GET";

    if ((m === "GET" || m === "HEAD") && p.startsWith("/dl/") && serveDl(req, res, join(here, "dl"), decodeURIComponent(p.slice(4)))) return;
    if (m === "GET" && (p === "/" || p === "/index.html")) return file(res, "index.html", "text/html; charset=utf-8");
    if (m === "GET" && p === "/mark.css") return file(res, "mark.css", "text/css; charset=utf-8");
    if (m === "GET" && p === "/tour.js") return file(res, "tour.js", "text/javascript; charset=utf-8");
    if (m === "GET" && p === "/ui.js") return file(res, "ui.js", "text/javascript; charset=utf-8");
    if (m === "GET" && p === "/favicon.svg") return raw(res, 200, "image/svg+xml", sealSvg(64, "i").replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" '));
    if (m === "GET" && p === "/art.svg") return raw(res, 200, "image/svg+xml", ILLUSTRATION.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" '));
    // ---- organiser dashboard: counts and timings only (admin.ts never reads a card) ----
    if (p === "/admin" || p.startsWith("/admin/")) {
      const alang = pickLang(url.searchParams.get("lang"), acceptLang(req));
      const tok = cookies(req)["mk_admin"];
      const authed = !!tok && (adminSessions.get(tok) ?? 0) > Date.now();
      if (m === "POST" && p === "/admin/login") {
        const form = new URLSearchParams(await body(req));
        const lang = pickLang(form.get("lang"), alang);
        const who = clientOf(req);
        const fail = adminFails.get(who) ?? { n: 0, until: 0 };
        if (fail.until > Date.now()) return redirect(res, `/admin?lang=${lang}&e=locked`);
        const pin = form.get("pin") ?? "";
        const a = Buffer.from(sha256(pin)), b2 = Buffer.from(sha256(ADMIN_PIN));
        if (!(a.length === b2.length && timingSafeEqual(a, b2))) {
          fail.n++;
          if (fail.n >= 5) Object.assign(fail, { n: 0, until: Date.now() + 15 * 60_000 });
          adminFails.set(who, fail);
          return redirect(res, `/admin?lang=${lang}&e=${fail.until > Date.now() ? "locked" : "wrong"}`);
        }
        adminFails.delete(who);
        const t = newToken(32);
        adminSessions.set(t, Date.now() + 8 * 3600_000);
        res.setHeader("Set-Cookie", `mk_admin=${t}; Path=/admin; Max-Age=${8 * 3600}; HttpOnly; SameSite=Lax${isHttps(req) ? "; Secure" : ""}`);
        return redirect(res, `/admin?lang=${lang}`);
      }
      if (m === "POST" && p === "/admin/logout") {
        if (tok) adminSessions.delete(tok);
        const lang = pickLang(new URLSearchParams(await body(req)).get("lang"), alang);
        res.setHeader("Set-Cookie", "mk_admin=; Path=/admin; Max-Age=0; HttpOnly; SameSite=Lax");
        return redirect(res, `/admin?lang=${lang}`);
      }
      if (!authed) {
        const e = url.searchParams.get("e");
        return raw(res, p === "/admin" ? 200 : 401, "text/html; charset=utf-8", renderLogin(alang, e === "wrong" || e === "locked" ? e : undefined, process.env.CAPSULE_ADMIN_PIN ? undefined : ADMIN_PIN), privateHeaders());
      }
      const d0 = today();
      const okDate = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
      const f: Filter = { from: okDate(url.searchParams.get("from")) ?? d0, to: okDate(url.searchParams.get("to")) ?? d0, tutorial: url.searchParams.get("tutorial") === "1", day: okDate(url.searchParams.get("day")) ?? undefined };
      if (f.from > f.to) [f.from, f.to] = [f.to, f.from];
      if (m === "GET" && p === "/admin") return raw(res, 200, "text/html; charset=utf-8", renderAdmin(alang, events.all(), f), privateHeaders());
      if (m === "GET" && p === "/admin/export.xlsx") {
        const buf = await exportXlsx(alang, events.all(), f);
        return raw(res, 200, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buf, { ...privateHeaders(), "Content-Disposition": `attachment; filename="mark-capsule-${f.from}_${f.to}.xlsx"` });
      }
    }
    if (m === "GET" && (p === "/sop" || p === "/numbers")) return raw(res, 200, "text/html; charset=utf-8", renderSop(pickLang(url.searchParams.get("lang"), acceptLang(req)), p), { "Cache-Control": "no-cache" });
    if (m === "GET" && p === "/api/sample") {
      const s = SAMPLE[pickLang(url.searchParams.get("lang"), "zh")];
      return send(res, 200, { name: s.name, answers: s.answers });
    }
    if (m === "GET" && p === "/api/numbers") return send(res, 200, numbers(pickLang(url.searchParams.get("lang"), "zh")));
    if (m === "GET" && p === "/healthz") return send(res, 200, { ok: true, imagesUsed: imagesUsed(), maxImages });

    // ---- chat ----
    if (m === "POST" && p === "/api/turn") {
      const b = await json(req);
      const history = cleanHistory(b.history);
      const name = cleanName(b.name);
      const lang = detectLang(userTextOf(history), b.lang === "en" ? "en" : "zh");
      const t = await nextTurn(history, lang, name, b.skip === true, !!opts.offline || b.sample === true); // the tour runs without model calls
      if (!history.length) events.log("start", { lang, sample: b.sample === true || undefined });
      const { source, ...pub } = t; // which model answered stays in the server log, never in the browser
      if (!opts.quiet) console.log(`[turn] ${source}${t.nudge ? " nudge" : ""}`);
      return send(res, 200, { ...pub, lang });
    }

    if (m === "POST" && p === "/api/draft") {
      const b = await json(req);
      const history = cleanHistory(b.history);
      const name = cleanName(b.name);
      const lang = detectLang(userTextOf(history), b.lang === "en" ? "en" : "zh");
      if (!history.some((t) => t.role === "user")) return send(res, 400, { error: "no_answers" });
      const userText = userTextOf(history);
      const choices = cleanChoices(b.choices);
      const sample = b.sample === true; // the guided tour: built-in letter, no model call
      const d = sample
        ? { ...sampleLetter(lang), imagePrompt: "", source: "sample" }
        : opts.offline
          ? { ...templateLetter(history, lang, new Date().getFullYear() + YEARS, fmtDate(new Date())), source: "template" }
          : await draftLetter(history, lang, name, new Date(), choices);
      const id = randomUUID();
      const prev = getDraft(b.prevDraftId, b.prevDraftKey);
      // a new version keeps the picture already made, unless the person changed the picture choice or style
      const keepImg = prev && choices.picture === "ai" && prev.choices.picture === "ai" && prev.choices.style === choices.style;
      const key = randomBytes(32);
      const nd: Draft = { id, key, at: Date.now(), lang, name, userText, title: d.title, letter: d.letter, imagePrompt: d.imagePrompt || prev?.imagePrompt || "", choices, sample, img: keepImg ? prev.img : undefined };
      if (keepImg && !prev.img && prev.imgJob) nd.imgJob = prev.imgJob.then((ok) => { if (prev.img) { nd.img = prev.img; persist(nd); } return ok; });
      events.log("draft", { lang, tone: choices.tone, length: choices.length, sample: sample || undefined });
      drafts.set(id, nd);
      persist(nd);
      const h = highlight(d.letter, userText);
      if (!opts.quiet) console.log(`[draft] served ${d.source} own=${Math.round(h.ownRatio * 100)}%`);
      return send(res, 200, { draftId: id, draftKey: key.toString("base64url"), title: d.title, letter: d.letter, segments: h.segments, ownRatio: h.ownRatio, lang, choices, imagesLeft: sample || choices.picture === "none" ? 0 : Math.max(0, maxImages - imagesUsed()) });
    }

    if (m === "POST" && p === "/api/highlight") {
      const b = await json(req);
      const d = getDraft(b.draftId, b.draftKey);
      if (!d) return send(res, 410, { error: "draft_expired" });
      const h = highlight(String(b.letter ?? "").slice(0, 4000), d.userText);
      return send(res, 200, h);
    }

    if (m === "POST" && p === "/api/image") {
      const b = await json(req);
      const d = getDraft(b.draftId, b.draftKey);
      if (!d) return send(res, 410, { error: "draft_expired" });
      const imgUrl = `/api/draft-image/${d.id}?k=${d.key.toString("base64url")}`;
      if (d.choices.picture === "none" || d.sample) return send(res, 200, { ok: false, reason: "not_chosen" });
      if (d.img) return send(res, 200, { ok: true, url: imgUrl });
      if (!d.imgJob) {
        if (opts.offline) {
          // tests: a stand-in "AI" picture (the built-in art with a cinnabar wash), no quota spent
          d.img = { bytes: Buffer.from(ILLUSTRATION.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ').replace("</svg>", '<rect width="400" height="300" fill="#b8322a" opacity=".18"/></svg>')), mime: "image/svg+xml" };
          persist(d);
          return send(res, 200, { ok: true, url: imgUrl });
        }
        if (imagesUsed() >= maxImages) return send(res, 200, { ok: false, reason: "quota" });
        writeFileSync(countFile, JSON.stringify({ count: imagesUsed() + 1 }));
        events.log("image", { lang: d.lang });
        d.imgJob = image(imagePromptFor(d.imagePrompt, d.choices.style))
          .then((r) => {
            d.img = { bytes: r.bytes, mime: r.mime };
            persist(d);
            console.log(`[capsule] image ${r.model} ${r.ms}ms ${r.bytes.length}B`);
            return true;
          })
          .catch((e) => {
            console.warn("[capsule] image failed:", (e as Error).message);
            return false;
          });
      }
      const ok = await d.imgJob;
      return send(res, 200, ok ? { ok: true, url: imgUrl } : { ok: false, reason: "failed" });
    }

    let mm: RegExpMatchArray | null = p.match(/^\/api\/draft-image\/([0-9a-f-]{36})$/);
    if (m === "GET" && mm) {
      const d = getDraft(mm[1], url.searchParams.get("k"));
      if (!d?.img) return send(res, 404, { error: "not_found" });
      return raw(res, 200, d.img.mime, d.img.bytes, { "Cache-Control": "private, max-age=3600" });
    }

    // ---- save: only with explicit confirmation ----
    if (m === "POST" && p === "/api/save") {
      const b = await json(req);
      if (b.confirm !== true) return send(res, 400, { error: "confirm_required" });
      const d = getDraft(b.draftId, b.draftKey);
      if (!d) return send(res, 410, { error: "draft_expired" });
      const pin = String(b.pin ?? "");
      if (!/^\d{4,8}$/.test(pin)) return send(res, 400, { error: "pin_invalid" });
      const letter = String(b.letter ?? d.letter).replace(/\r/g, "").trim().slice(0, 4000);
      const title = String(b.title ?? d.title).trim().slice(0, 60) || d.title;
      if (letter.length < 10) return send(res, 400, { error: "letter_empty" });
      const id = newToken(16);
      const ownerKey = newToken(32);
      const now = new Date();
      const open = new Date(now);
      open.setFullYear(now.getFullYear() + YEARS);
      const pinH = hashPin(pin);
      const useAi = d.choices.picture === "ai" && b.useImage !== false && !!d.img;
      const card: Card = {
        id,
        ownerHashes: [sha256(ownerKey)],
        pinSalt: pinH.salt,
        pinHash: pinH.hash,
        public: false,
        createdAt: now.toISOString(),
        openAt: open.toISOString(),
        name: d.name,
        title,
        letter,
        lang: d.lang,
        ownRatio: Math.round(highlight(letter, d.userText).ownRatio * 100) / 100,
        durationSec: Number.isFinite(b.durationSec) ? Math.max(0, Math.min(3600, Math.round(b.durationSec))) : null,
        image: useAi ? { ext: d.img!.mime.split("/")[1] ?? "png", mime: d.img!.mime, ai: true } : { ext: "svg", mime: "image/svg+xml", ai: false },
      };
      if (d.sample) card.sample = true;
      store.put(card);
      events.log("seal", { lang: d.lang, ref: ref(id), sec: card.durationSec ?? undefined, ai: useAi, tone: d.choices.tone, length: d.choices.length, sample: d.sample || undefined });
      store.putImage(id, card.image!.ext, useAi ? d.img!.bytes : Buffer.from(ILLUSTRATION.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ')));
      forget(d.id); // the conversation and the encrypted draft are gone once the letter is sealed
      setOwnerCookie(req, res, id, ownerKey);
      return send(res, 200, { id, url: `/c/${id}` });
    }

    // ---- the card ----
    mm = p.match(/^\/c\/([A-Za-z0-9_-]{22})(\/(img|unlock|visibility|delete|nfc))?$/);
    if (mm) {
      const [, id, , action] = mm;
      const card = store.get(id);
      // display language: ?lang= (the switch on every page) > the form's lang > the language the letter was written in
      const form = m === "POST" && action === "unlock" ? new URLSearchParams(await body(req)) : null;
      const lang: Lang = pickLang(url.searchParams.get("lang") ?? form?.get("lang"), card?.lang ?? acceptLang(req));
      if (!card) return raw(res, 404, "text/html; charset=utf-8", renderGone(lang, `/c/${id}`), privateHeaders());
      const ownerKey = cookies(req)[`mk_${id}`];
      const owner = checkOwnerKey(card, ownerKey);

      if (m === "GET" && !action) {
        const e = url.searchParams.get("e"); // wrong PIN / locked, passed by the unlock redirect (Post/Redirect/Get)
        const locked = pinLocked(id);
        const sealedOpts = e === "locked" && locked ? { lang, error: "locked" as const, minutes: locked } : e === "pin" ? { lang, error: "pin" as const } : { lang };
        const html = owner || card.public ? renderCard(card, { owner, url: absUrl(req, `/c/${id}`), lang, fresh: url.searchParams.get("new") === "1" }) : renderSealed(card, sealedOpts);
        return raw(res, 200, "text/html; charset=utf-8", html, privateHeaders());
      }
      if (m === "GET" && action === "img") {
        if (!owner && !card.public) return send(res, 403, { error: "private" });
        const bytes = store.image(card);
        if (!bytes) return send(res, 404, { error: "no_image" });
        return raw(res, 200, card.image!.mime, bytes, privateHeaders());
      }
      if (m === "POST" && action === "unlock") {
        const pin = form?.get("pin") ?? "";
        // no await between the lock check, the PIN check and counting the failure: parallel requests can't slip past the lock
        const locked = pinLocked(id);
        // every outcome redirects to a GET, so Back/Forward never hit "confirm form resubmission"
        if (locked) return redirect(res, `/c/${id}?lang=${lang}&e=locked`);
        if (!/^\d{4,8}$/.test(pin) || !checkPin(card, pin)) {
          pinFailed(id);
          const l = pinLocked(id);
          return redirect(res, `/c/${id}?lang=${lang}&e=${l ? "locked" : "pin"}`);
        }
        pinOk(id);
        const key = newToken(32);
        card.ownerHashes = [...card.ownerHashes, sha256(key)].slice(-20);
        store.put(card);
        setOwnerCookie(req, res, id, key);
        return redirect(res, `/c/${id}?lang=${lang}`);
      }
      if (m === "POST" && action === "visibility") {
        if (!owner) return send(res, 403, { error: "owner_only" });
        const b = await json(req);
        if (typeof b.public !== "boolean") return send(res, 400, { error: "public_must_be_boolean" });
        card.public = b.public;
        store.put(card);
        events.log(b.public ? "public" : "private", { ref: ref(id), sample: card.sample || undefined });
        return send(res, 200, { public: card.public });
      }
      if (m === "POST" && action === "nfc") {
        if (!owner) return send(res, 403, { error: "owner_only" });
        events.log("nfc", { ref: ref(id), sample: card.sample || undefined }); // a successful one-tap write on the page
        return send(res, 200, { ok: true });
      }
      if (m === "POST" && action === "delete") {
        if (!owner) return send(res, 403, { error: "owner_only" });
        store.delete(card);
        events.log("delete", { ref: ref(id), sample: card.sample || undefined });
        res.setHeader("Set-Cookie", `mk_${id}=; Path=/c/${id}; Max-Age=0; HttpOnly; SameSite=Lax`);
        return send(res, 200, { deleted: true });
      }
    }
    // pages people can land on get a bilingual 404 page; API callers get JSON
    if (m === "GET" && !p.startsWith("/api/")) return raw(res, 404, "text/html; charset=utf-8", renderGone(pickLang(url.searchParams.get("lang"), acceptLang(req)), p, "page"), privateHeaders());
    return send(res, 404, { error: "not_found" });
  }

  return new Promise<{ close: () => void; port: number }>((ok) => {
    server.listen(opts.port, "0.0.0.0", () => {
      const a = server.address();
      ok({ close: () => server.close(), port: typeof a === "object" && a ? a.port : opts.port });
    });
  });
}

// ---------- helpers ----------

function pickLang(v: string | null | undefined, fallback: Lang): Lang {
  return v === "zh" || v === "en" ? v : fallback;
}
function acceptLang(req: IncomingMessage): Lang {
  const a = String(req.headers["accept-language"] ?? "zh").toLowerCase();
  return a.startsWith("en") ? "en" : "zh";
}

function cleanHistory(h: unknown): Turn[] {
  if (!Array.isArray(h)) return [];
  return h
    .filter((t) => t && (t.role === "user" || t.role === "assistant") && typeof t.content === "string")
    .slice(-12)
    .map((t) => ({ role: t.role, content: String(t.content).slice(0, 1000), ...(t.role === "assistant" && t.nudge === true ? { nudge: true } : {}) }));
}
function cleanName(n: unknown): string {
  return typeof n === "string" ? n.replace(/[<>\n\r]/g, "").trim().slice(0, 24) : "";
}
function body(req: IncomingMessage, limit = 64_000): Promise<string> {
  return new Promise((ok, fail) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        fail(new Error("body too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => ok(Buffer.concat(chunks).toString("utf8")));
    req.on("error", fail);
  });
}
async function json(req: IncomingMessage): Promise<Record<string, any>> {
  try {
    const v = JSON.parse((await body(req)) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
function cookies(req: IncomingMessage): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function isHttps(req: IncomingMessage) {
  return req.headers["x-forwarded-proto"] === "https" || (req.socket as { encrypted?: boolean }).encrypted === true;
}
function absUrl(req: IncomingMessage, path: string) {
  const base = process.env.PUBLIC_BASE_URL ?? `${isHttps(req) ? "https" : "http"}://${req.headers.host ?? "localhost:5733"}`;
  return base.replace(/\/$/, "") + path;
}
function setOwnerCookie(req: IncomingMessage, res: ServerResponse, id: string, key: string) {
  res.setHeader("Set-Cookie", `mk_${id}=${key}; Path=/c/${id}; Max-Age=${OWNER_COOKIE_S}; HttpOnly; SameSite=Lax${isHttps(req) ? "; Secure" : ""}`);
}
function privateHeaders(): Record<string, string> {
  return {
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
  };
}
function send(res: ServerResponse, status: number, obj: unknown) {
  raw(res, status, "application/json; charset=utf-8", JSON.stringify(obj), { "Cache-Control": "no-store" });
}
function raw(res: ServerResponse, status: number, type: string, data: string | Buffer, headers: Record<string, string> = {}) {
  const cc = headers["Cache-Control"];
  res.writeHead(status, { "Content-Type": type, ...headers, "Cache-Control": cc ? `${cc}, no-transform` : "no-transform" });
  res.end(data);
}
function redirect(res: ServerResponse, to: string) {
  res.writeHead(303, { Location: to, "Cache-Control": "no-store, no-transform" });
  res.end();
}
function file(res: ServerResponse, name: string, type: string) {
  raw(res, 200, type, readFileSync(join(PUBLIC, name)), { "Cache-Control": "no-cache" });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 5733);
  const dataDir = process.env.CAPSULE_DATA ?? join(here, "data");
  const s = await start({ port, dataDir, offline: process.env.CAPSULE_OFFLINE === "1", maxImages: process.env.CAPSULE_MAX_IMAGES ? Number(process.env.CAPSULE_MAX_IMAGES) : undefined });
  console.log(`Mark印 time capsule on http://localhost:${s.port}  (data: ${dataDir})`);
}
