// SAIG order #30 — "open a shop in three sentences" for Lihuangpi Road (黎黄陂路) market stalls.
// Plain node:http + static HTML. Run from app/:  PUBLIC_BASE_URL=https://stall-t06.besafr.app node --import tsx stall-30/server.ts
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join, extname } from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import { generateShop, type Shop } from "./lib/generate.ts";
import { answer, type Lang } from "./lib/agent.ts";
import { getShop, saveShop, samples, logQuestion, questionsOf, ROOT } from "./lib/store.ts";
import { transcribe, SttError, STT_MAX_BYTES } from "./lib/stt.ts";
import { dashboard, exportXlsx, type Filters } from "./lib/admin.ts";
import { readOptions } from "./lib/generate.ts";

// The market organiser's PIN for /admin. Set ADMIN_PIN in the environment. Without it the server runs in demo
// mode with PIN 2026, and only then does the PIN screen show that hint (so judges can get in unaided).
const DEMO_PIN = !process.env.ADMIN_PIN;
const ADMIN_PIN = process.env.ADMIN_PIN ?? "2026";
// Automated checks mark their traffic as test traffic with a secret kept outside the repo; a visitor can't.
const TEST_KEY = (() => { try { return readFileSync(process.env.STALL_TEST_KEY_FILE ?? join(ROOT, "..", "..", "data", "stall-test-key"), "utf8").trim(); } catch { return ""; } })();
const isTestTraffic = (req: IncomingMessage) => {
  const h = req.headers["x-stall-test"];
  if (!TEST_KEY || typeof h !== "string" || h.length !== TEST_KEY.length) return false;
  return timingSafeEqual(Buffer.from(h), Buffer.from(TEST_KEY));
};
const pinFails = new Map<string, number[]>();
function pinOk(req: IncomingMessage, pin: unknown): "ok" | "bad" | "locked" {
  const ip = clientIp(req), now = Date.now();
  const fails = (pinFails.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (fails.length >= 5) return "locked";
  const a = Buffer.from(String(pin ?? "")), b = Buffer.from(ADMIN_PIN);
  if (a.length === b.length && timingSafeEqual(a, b)) return "ok";
  fails.push(now); pinFails.set(ip, fails);
  if (pinFails.size > 5000) pinFails.delete(pinFails.keys().next().value!);
  return "bad";
}
// The sample sentences the guided tour fills in (the same ones as new.html's examples and samples.json).
const SAMPLE_SENTENCES = new Set<string>(JSON.parse(readFileSync(join(ROOT, "samples.json"), "utf8")).map((x: any) => x.sentences.join("\n")));
const readFilters = (b: any): Filters => ({
  from: /^\d{4}-\d{2}-\d{2}$/.test(b.from ?? "") ? b.from : undefined, to: /^\d{4}-\d{2}-\d{2}$/.test(b.to ?? "") ? b.to : undefined,
  category: ["handmade", "snack", "vintage", "print", "artisan", "other"].includes(b.category) ? b.category : undefined,
  status: ["needs-owner", "ok", "quiet"].includes(b.status) ? b.status : undefined, includeTest: b.includeTest === true,
});

// Speech-to-text limits: per visitor IP at most 8 recordings a minute, and at most 2 transcriptions at once.
const sttHits = new Map<string, number[]>();
let sttBusy = 0;
// The visitor's IP: Cloudflare's header is trusted only when the request comes from the local tunnel.
const clientIp = (req: IncomingMessage) => {
  const peer = req.socket.remoteAddress ?? "";
  const local = peer === "127.0.0.1" || peer === "::1" || peer === "::ffff:127.0.0.1";
  const cf = req.headers["cf-connecting-ip"];
  return local && typeof cf === "string" && cf ? cf.trim() : peer;
};
// Reads an upload of at most `max` bytes within 10 s; a slow or stalled upload is cut off so it can't hold a
// transcription slot.
async function rawBody(req: IncomingMessage, max: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0, late = false;
  const deadline = setTimeout(() => { late = true; req.destroy(); }, 10000);
  try {
    for await (const c of req) {
      size += c.length;
      if (size > 4 * max) { req.destroy(); break; }
      if (size <= max) chunks.push(c as Buffer);
    }
  } catch { /* destroyed */ } finally { clearTimeout(deadline); }
  if (late) throw Object.assign(new Error("upload too slow"), { status: 408 });
  if (size > max) throw Object.assign(new Error("too large"), { status: 413 });
  return Buffer.concat(chunks);
}

const PORT = Number(process.env.PORT ?? 5730);
const BASE = (process.env.PUBLIC_BASE_URL ?? `http://localhost:${PORT}`).replace(/\/$/, "");
const PUB = join(ROOT, "public");
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json; charset=utf-8", ".md": "text/markdown; charset=utf-8" };

const send = (res: ServerResponse, code: number, body: string | Buffer, type = "application/json; charset=utf-8") => {
  res.writeHead(code, { "content-type": type, "cache-control": "no-store" });
  res.end(body);
};
const json = (res: ServerResponse, code: number, v: unknown) => send(res, code, JSON.stringify(v));
const err = (res: ServerResponse, code: number, zh: string, en: string) => json(res, code, { error: { zh, en } });

// Reads a JSON body of at most 20 kB. An oversized body is drained (up to 1 MB) before the 413 is sent,
// so the connection stays usable for the next request through the tunnel; beyond 1 MB it is cut.
async function body(req: IncomingMessage): Promise<any> {
  let raw = "", size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 1_000_000) { req.destroy(); break; }
    if (size <= 20000) raw += c;
  }
  if (size > 20000) throw Object.assign(new Error("too large"), { status: 413 });
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    throw Object.assign(new Error("bad json"), { status: 400 });
  }
}

// Owner-only actions: fail closed unless the shop has a key and the request carries the same key.
const ownerOk = (s: Shop | undefined, k: unknown): s is Shop => {
  if (!s || typeof s.ownerKey !== "string" || !s.ownerKey || typeof k !== "string") return false;
  const a = Buffer.from(k), b = Buffer.from(s.ownerKey);
  return a.length === b.length && timingSafeEqual(a, b);
};
// What pages and the API may show: no owner key, no model id (that stays in the server log).
const publicShop = (s: Shop) => { const { ownerKey, model, ...rest } = s; return rest; };
const shopUrl = (id: string) => `${BASE}/s/${id}`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function page(name: string, inject?: object, title?: string) {
  let html = readFileSync(join(PUB, name), "utf8");
  if (inject) html = html.replace("<!--DATA-->", `<script id="data" type="application/json">${JSON.stringify(inject).replace(/</g, "\\u003c")}</script>`);
  if (title) html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
  return html;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  const p = url.pathname;
  try {
    if (req.method === "GET") {
      if (p === "/") return send(res, 200, page("index.html", { samples: samples().map((s) => ({ id: s.id, name: s.name, tagline: s.tagline, emoji: s.emoji, liveMs: s.liveMs, genMs: s.genMs, products: s.products.length })) }), TYPES[".html"]);
      if (p === "/admin") return send(res, 200, page("admin.html", { demoPin: DEMO_PIN }), TYPES[".html"]);
      if (p === "/new") return send(res, 200, page("new.html", { base: BASE }), TYPES[".html"]);
      if (p === "/sop") {
        const f = join(ROOT, "eval", "results.json");
        return send(res, 200, page("sop.html", { tokens: existsSync(f) ? JSON.parse(readFileSync(f, "utf8")).tokens : null }), TYPES[".html"]);
      }
      if (p === "/eval") {
        const f = join(ROOT, "eval", "results.json");
        const r = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : { none: true };
        delete r.model;
        return send(res, 200, page("eval.html", r), TYPES[".html"]);
      }
      let m = p.match(/^\/s\/([a-z0-9-]+)$/);
      if (m) {
        const s = getShop(m[1]);
        if (!s) return send(res, 404, page("404.html"), TYPES[".html"]);
        const owner = url.searchParams.get("owner");
        const isOwner = ownerOk(s, owner);
        return send(res, 200, page("shop.html", { shop: publicShop(s), url: shopUrl(s.id), owner: isOwner ? owner : null }, `${s.name.zh} · ${s.name.en}`), TYPES[".html"]);
      }
      m = p.match(/^\/qr\/([a-z0-9-]+)\.(png|svg)$/);
      if (m) {
        const s = getShop(m[1]);
        if (!s) return err(res, 404, "没有这家店", "No such shop");
        if (m[2] === "svg") return send(res, 200, await QRCode.toString(shopUrl(s.id), { type: "svg", margin: 2, errorCorrectionLevel: "M" }), TYPES[".svg"]);
        return send(res, 200, await QRCode.toBuffer(shopUrl(s.id), { width: 600, margin: 2, errorCorrectionLevel: "M" }), TYPES[".png"]);
      }
      m = p.match(/^\/api\/shops\/([a-z0-9-]+)$/);
      if (m) {
        const s = getShop(m[1]);
        return s ? json(res, 200, { shop: publicShop(s), url: shopUrl(s.id) }) : err(res, 404, "没有这家店", "No such shop");
      }
      m = p.match(/^\/api\/shops\/([a-z0-9-]+)\/unanswered$/);
      if (m) {
        const s = getShop(m[1]);
        if (!ownerOk(s, url.searchParams.get("k"))) return err(res, 403, "只有摊主能看", "Owner only");
        const done = new Set(s.extraFacts.map((f) => f.q));
        const rows = questionsOf(s.id).filter((r) => !r.known && !done.has(r.q));
        return json(res, 200, { questions: [...new Map(rows.map((r) => [r.q, r])).values()].slice(-30) });
      }
      if (p === "/healthz") return json(res, 200, { ok: true, base: BASE });
      // Static files from public/ (and screenshots).
      const file = p.startsWith("/shots/") ? join(ROOT, p) : join(PUB, p);
      if (!file.startsWith(ROOT) || !existsSync(file) || !extname(file)) return send(res, 404, page("404.html"), TYPES[".html"]);
      return send(res, 200, readFileSync(file), TYPES[extname(file)] ?? "application/octet-stream");
    }

    if (req.method === "POST") {
      if (p === "/api/shops") {
        const b = await body(req);
        const sentences: string[] = Array.isArray(b.sentences) ? b.sentences.map((x: unknown) => String(x ?? "").trim().slice(0, 400)) : [];
        if (sentences.length !== 3 || sentences.some((x) => x.length < 2)) return err(res, 400, "请把三句话都说完（每句至少两个字）。", "Please fill in all three sentences (at least two characters each).");
        const g = await generateShop(sentences);
        if (!g.products.length) return err(res, 422, "没听到具体商品，请在第二句说出卖什么、多少钱。", "No products heard — please say what you sell and the prices in sentence 2.");
        const id = randomBytes(4).toString("hex");
        const test = isTestTraffic(req);
        // A shop built during the guided tour is marked "tour" (grouped with the test stalls, never deleted) — only
        // when it really is the built-in sample, so a visitor can't use the flag to hide a real shop.
        const shop: Shop = { ...g, id, extraFacts: [], createdAt: new Date().toISOString(), liveMs: null, ownerKey: randomBytes(8).toString("hex"), options: readOptions(b.options), ...(test ? { test: true } : {}), ...(b.tour === true && SAMPLE_SENTENCES.has(sentences.join("\n")) ? { tour: true } : {}) };
        saveShop(shop);
        console.log(`shop ${id} live, model ${shop.model}, ${shop.genMs} ms`);
        return json(res, 200, { id, url: shopUrl(id), path: `/s/${id}`, ownerKey: shop.ownerKey, name: shop.name, genMs: shop.genMs, check: shop.check, options: shop.options });
      }
      if (p === "/api/stt") {
        const ip = clientIp(req), now = Date.now();
        const hits = (sttHits.get(ip) ?? []).filter((t) => now - t < 60000);
        if (hits.length >= 8 || sttBusy >= 2) {
          await rawBody(req, STT_MAX_BYTES).catch(() => {});
          return err(res, 429, "录音太频繁了，请稍等一会儿再试，或者直接打字。", "Too many recordings — wait a moment and try again, or type.");
        }
        hits.push(now);
        sttHits.delete(ip); sttHits.set(ip, hits); // re-insert so the map stays oldest-first
        while (sttHits.size > 5000) sttHits.delete(sttHits.keys().next().value!);
        sttBusy++; // the slot is held from here, through reading the body, until the reply
        try {
          let audio: Buffer;
          try { audio = await rawBody(req, STT_MAX_BYTES); }
          catch { return err(res, 413, "录音太长了（最长 10 秒），请分两次说。", "That recording is too long (10 s max) — say it in two parts."); }
          if (audio.length < 200) return err(res, 422, "没录到声音，请再试一次，或者直接打字。", "No sound recorded — try again, or type.");
          const text = await transcribe(audio, url.searchParams.get("lang") === "en" ? "en" : "zh");
          return json(res, 200, { text });
        } catch (e) {
          if (e instanceof SttError) return err(res, e.status, e.zh, e.en);
          throw e;
        } finally { sttBusy--; }
      }
      // Change a choice and rebuild from the same three sentences: same link, same QR code, owner key required.
      let m = p.match(/^\/api\/shops\/([a-z0-9-]+)\/regenerate$/);
      if (m) {
        const s = getShop(m[1]);
        const b = await body(req);
        if (!ownerOk(s, b.k)) return err(res, 403, "只有摊主能重新生成", "Owner only");
        const g = await generateShop(s.sentences);
        if (!g.products.length) return err(res, 422, "没听到具体商品，请重新说第二句。", "No products heard — please redo sentence 2.");
        const next: Shop = { ...s, ...g, options: readOptions(b.options), extraFacts: s.extraFacts, id: s.id, ownerKey: s.ownerKey, createdAt: s.createdAt, liveMs: s.liveMs };
        saveShop(next);
        console.log(`shop ${s.id} rebuilt, model ${next.model}, ${next.genMs} ms`);
        return json(res, 200, { id: s.id, url: shopUrl(s.id), path: `/s/${s.id}`, ownerKey: s.ownerKey, name: next.name, genMs: next.genMs, check: next.check, options: next.options, liveMs: s.liveMs });
      }
      if (p === "/api/admin/stats" || p === "/api/admin/export") {
        const b = await body(req);
        const ok = pinOk(req, b.pin);
        if (ok === "locked") return err(res, 429, "PIN 错误次数太多，请一分钟后再试。", "Too many wrong PINs — try again in a minute.");
        if (ok === "bad") return err(res, 403, "PIN 不对。", "Wrong PIN.");
        const f = readFilters(b);
        if (p === "/api/admin/stats") return json(res, 200, dashboard(f));
        res.writeHead(200, { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="stalls-${new Date().toISOString().slice(0, 10)}.xlsx"`, "cache-control": "no-store" });
        return res.end(await exportXlsx(f));
      }
      m = p.match(/^\/api\/shops\/([a-z0-9-]+)\/live$/);
      if (m) {
        const s = getShop(m[1]);
        const b = await body(req);
        if (!ownerOk(s, b.k)) return err(res, 403, "只有摊主能提交", "Owner only");
        const ms = Number(b.liveMs);
        if (!(ms > 0 && ms < 3600_000)) return err(res, 400, "计时无效", "Invalid time");
        s.liveMs = Math.round(ms);
        saveShop(s);
        return json(res, 200, { ok: true, liveMs: s.liveMs });
      }
      m = p.match(/^\/api\/shops\/([a-z0-9-]+)\/ask$/);
      if (m) {
        const s = getShop(m[1]);
        if (!s) return err(res, 404, "没有这家店", "No such shop");
        const b = await body(req);
        const q = String(b.q ?? "").trim().slice(0, 500);
        if (!q) return err(res, 400, "请先输入问题。", "Please type a question first.");
        const r = await answer(s, q, b.lang === "en" ? "en" : ("zh" as Lang));
        logQuestion(s.id, { q, ...r, ...(isTestTraffic(req) ? { test: true } : {}) });
        return json(res, 200, r);
      }
      m = p.match(/^\/api\/shops\/([a-z0-9-]+)\/facts$/);
      if (m) {
        const s = getShop(m[1]);
        const b = await body(req);
        if (!ownerOk(s, b.k)) return err(res, 403, "只有摊主能补充", "Owner only");
        const q = String(b.q ?? "").trim().slice(0, 300), a = String(b.a ?? "").trim().slice(0, 300);
        if (!q || !a) return err(res, 400, "请写下回答。", "Please write an answer.");
        s.extraFacts.push({ q, a, at: new Date().toISOString() });
        saveShop(s);
        return json(res, 200, { ok: true, count: s.extraFacts.length });
      }
    }
    return err(res, 404, "页面不存在", "Not found");
  } catch (e: any) {
    if (e?.status === 413) return err(res, 413, "内容太长了，请缩短后再试。", "That's too long — please shorten it and try again.");
    if (e?.status === 400) return err(res, 400, "请求格式不对。", "Malformed request.");
    console.error(p, e);
    return err(res, 500, "出错了，请再试一次。", "Something went wrong — please try again.");
  }
});

server.listen(PORT, () => console.log(`stall-30 on :${PORT}, public base ${BASE}`));
