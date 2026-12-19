import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFileSync, existsSync, readdirSync, mkdirSync, writeFileSync, appendFileSync } from "node:fs";
import { join, extname } from "node:path";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import { ROOT, DATA, getMenu, saveMenu, seedMenu, snapshot, onMenu, allOrders, getOrder, addOrder, saveOrders, cstDay, nextNo, SECRET, addSoldOutHit, allSoldOutHits, removeOrders } from "./lib/store.ts";
import { applyAction, readAction, kitchenFeed, expiredDemoIds, ownerToday } from "./lib/kitchen.ts";
import { toEnglish } from "./lib/translate.ts";
import { priceCart, readLines, parseYuan, yuan, findItem, type CartLine } from "./lib/pricing.ts";
import { check } from "./lib/guard.ts";
import { answer, type ChatIn, type Picks } from "./lib/agent.ts";
import { waiterTurn, LINES, type Stage } from "./lib/waiter.ts";
import { recommendedIds, popularIds, cleanRecommended, topPicks } from "./lib/recommend.ts";
import { sampleHistory } from "./lib/sample.ts";
import { ownerAnalytics } from "./lib/analytics.ts";
import { transcribe, SttError, STT_MAX_BYTES } from "./lib/stt.ts";
import { tts, usage, MODEL } from "./lib/llm.ts";
import { dashboard, exportXlsx, publicOrder, timing, type Filters } from "./lib/stats.ts";
import type { Menu, Order, Item } from "./lib/types.ts";

const PORT = Number(process.env.PORT ?? 5772);
const BASE = (process.env.PUBLIC_BASE_URL ?? `http://localhost:${PORT}`).replace(/\/$/, "");
const PUB = join(ROOT, "public");
const DEMO_PIN = !process.env.ORDER17_PIN;
const PIN = process.env.ORDER17_PIN ?? "2026";
const TEST_KEY_FILE = process.env.ORDER17_TEST_KEY_FILE;
const TEST_KEY = TEST_KEY_FILE && existsSync(TEST_KEY_FILE) ? readFileSync(TEST_KEY_FILE, "utf8").trim() : "";

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".json": "application/json; charset=utf-8", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ico": "image/x-icon", ".mp4": "video/mp4" };
const send = (res: ServerResponse, code: number, body: string | Buffer, type = "application/json; charset=utf-8", cache = "no-store") => {
  res.writeHead(code, { "content-type": type, "cache-control": `${cache}, no-transform`, "x-content-type-options": "nosniff" });
  res.end(body);
};
const json = (res: ServerResponse, code: number, v: unknown) => send(res, code, JSON.stringify(v));
const err = (res: ServerResponse, code: number, zh: string, en: string, extra: object = {}) => json(res, code, { error: { zh, en }, ...extra });
const hmac = (s: string) => createHmac("sha256", SECRET).update(s).digest("base64url").slice(0, 22);
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const clientIp = (req: IncomingMessage) => {
  const peer = req.socket.remoteAddress ?? "";
  const local = peer === "127.0.0.1" || peer === "::1" || peer === "::ffff:127.0.0.1";
  const cf = req.headers["cf-connecting-ip"];
  return local && typeof cf === "string" && cf ? cf.trim() : peer;
};
const isTest = (req: IncomingMessage) => { const h = req.headers["x-order17-test"]; return !!TEST_KEY && typeof h === "string" && same(h, TEST_KEY); };
const hits = new Map<string, number[]>();
function limited(req: IncomingMessage, bucket: string, max: number) {
  if (isTest(req)) return false;
  const k = `${bucket}|${clientIp(req)}`, now = Date.now();
  const h = (hits.get(k) ?? []).filter((t) => now - t < 60_000);
  if (h.length >= max) return true;
  h.push(now); hits.delete(k); hits.set(k, h);
  while (hits.size > 20000) hits.delete(hits.keys().next().value!);
  return false;
}
async function body(req: IncomingMessage, max = 30000): Promise<any> {
  let raw = "", size = 0;
  for await (const c of req) { size += c.length; if (size > 1_000_000) { req.destroy(); break; } if (size <= max) raw += c; }
  if (size > max) throw Object.assign(new Error("too large"), { status: 413 });
  try { return raw ? JSON.parse(raw) : {}; } catch { throw Object.assign(new Error("bad json"), { status: 400 }); }
}
const BODY_DEADLINE_MS = 10000;
const STAFF_TOKEN_TTL_MS = 12 * 3600_000;
const KITCHEN_TICKET_TTL_MS = 30_000;
const RATE_PER_MINUTE = { chat: 20, tts: 20, stt: 10, order: 12, soldOutHit: 30 };
async function rawBody(req: IncomingMessage, max: number): Promise<Buffer> {
  const chunks: Buffer[] = []; let size = 0, late = false;
  const deadline = setTimeout(() => { late = true; req.destroy(); }, BODY_DEADLINE_MS);
  const readChunks = async () => {
    try {
      for await (const c of req) { size += c.length; if (size > 4 * max) { req.destroy(); break; } if (size <= max) chunks.push(c as Buffer); }
      return true;
    } catch { return false; }
  };
  await readChunks();
  clearTimeout(deadline);
  if (late) throw Object.assign(new Error("slow"), { status: 408 });
  if (size > max) throw Object.assign(new Error("too large"), { status: 413 });
  return Buffer.concat(chunks);
}

const staffToken = () => { const exp = Date.now() + STAFF_TOKEN_TTL_MS; return `${exp}.${hmac(`staff:${exp}`)}`; };
const staffOk = (k: unknown) => {
  if (typeof k !== "string") return false;
  const [exp, sig] = k.split(".");
  return Number(exp) > Date.now() && !!sig && same(sig, hmac(`staff:${exp}`));
};
const tickets = new Map<string, number>();
function useTicket(t: unknown) {
  const now = Date.now();
  for (const [k, exp] of tickets) if (exp < now) tickets.delete(k);
  if (typeof t !== "string" || !tickets.has(t)) return false;
  tickets.delete(t);
  return true;
}
const PIN_WINDOW_MS = 60_000;
const PIN_MAX_FAILS = 6;
const pinFails = new Map<string, number[]>();
function pinCheck(req: IncomingMessage, pin: unknown): "ok" | "bad" | "locked" {
  const ip = clientIp(req), now = Date.now();
  const f = (pinFails.get(ip) ?? []).filter((t) => now - t < PIN_WINDOW_MS);
  if (f.length >= PIN_MAX_FAILS) return "locked";
  if (same(String(pin ?? ""), PIN)) return "ok";
  f.push(now); pinFails.set(ip, f);
  return "bad";
}

type Sid = { scannedAt: number; table: number; src: "qr" | "link" | "again" };
const makeSid = (s: Sid) => { const p = `${s.scannedAt}.${s.table}.${s.src}`; return `${p}.${hmac(`sid:${p}`)}`; };
function readSid(v: unknown): Sid | null {
  if (typeof v !== "string") return null;
  const parts = v.split(".");
  if (parts.length !== 4) return null;
  const [at, table, src, sig] = parts;
  if (!same(sig, hmac(`sid:${at}.${table}.${src}`))) return null;
  if (!["qr", "link", "again"].includes(src)) return null;
  return { scannedAt: Number(at), table: Number(table), src: src as Sid["src"] };
}

type Client = { res: ServerResponse; kind: "menu" | "kitchen" | "owner" | "order"; orderId?: string };
const clients = new Set<Client>();
function sse(req: IncomingMessage, res: ServerResponse, c: Omit<Client, "res">, first?: [string, unknown]) {
  res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" });
  res.write(`retry: 2000\n: ok\n\n`);
  const client = { res, ...c } as Client;
  clients.add(client);
  if (first) res.write(`event: ${first[0]}\ndata: ${JSON.stringify(first[1])}\n\n`);
  const ping = setInterval(() => res.write(`: ping ${Date.now()}\n\n`), 15000);
  req.on("close", () => { clearInterval(ping); clients.delete(client); });
}
function push(filter: (c: Client) => boolean, event: string, data: unknown) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  let n = 0;
  for (const c of clients) if (filter(c)) { c.res.write(msg); n++; }
  return n;
}
const count = (kind: Client["kind"]) => [...clients].filter((c) => c.kind === kind).length;

const SAMPLE_MENU = seedMenu();
const POPULAR_REFRESH_MS = 60_000;
let popularCache = { at: 0, version: -1, ids: [] as string[] };
function popularNow(m: Menu) {
  const now = Date.now();
  if (now - popularCache.at > POPULAR_REFRESH_MS || popularCache.version !== m.version) popularCache = { at: now, version: m.version, ids: popularIds(m, [...allOrders(), ...sampleHistory(SAMPLE_MENU, now).orders], now) };
  return popularCache.ids;
}
const picksOf = (m: Menu): Picks => ({ recommended: recommendedIds(m), popular: popularNow(m) });
const publicMenu = (m: Menu) => ({ ...m, items: m.items.filter((i) => !i.hidden), recommended: recommendedIds(m), popular: popularNow(m), picks: topPicks(m, popularNow(m)) });
let lastMenuPush = { version: 0, at: 0, phones: 0 };
onMenu((m) => { lastMenuPush = { version: m.version, at: Date.now(), phones: push((c) => c.kind === "menu" || c.kind === "kitchen", "menu", publicMenu(m)) }; push((c) => c.kind === "owner", "menu", m); });

const hashes = new Map<string, string>();
for (const f of readdirSync(PUB)) if (/\.(js|css|svg|png|webp|mp3|wav)$/.test(f)) hashes.set(f, createHash("sha256").update(readFileSync(join(PUB, f))).digest("hex").slice(0, 10));
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
function page(name: string, inject: object = {}) {
  let html = readFileSync(join(PUB, name), "utf8");
  html = html.replace(/(src|href)="\/([\w.-]+\.(?:js|css|svg|png|mp3|wav))"/g, (m, a, f) => (hashes.has(f) ? `${a}="/${f}?v=${hashes.get(f)}"` : m));
  const data = { ...inject, demoPin: DEMO_PIN, base: BASE };
  return html.replace("<!--DATA-->", `<script id="data" type="application/json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`);
}
const html = (res: ServerResponse, name: string, inject?: object) => send(res, 200, page(name, inject), TYPES[".html"]);

const qrUrl = (table: number) => `${BASE}/m?t=${table}&s=qr`;

const NOTE_CHIPS = new Set(["no-spicy", "less-spicy", "more-spicy", "no-scallion", "no-cilantro", "soy-hot", "soy-cold", "less-noodle", "extra-bowl"]);
const orderView = (o: Order) => publicOrder(o);
function notifyOrder(o: Order) {
  const v = orderView(o);
  push((c) => c.kind === "order" && c.orderId === o.id, "order", v);
  push((c) => c.kind === "kitchen" || c.kind === "owner", "update", v);
}
const DEMO_SWEEP_MS = 60_000;
function clearDemoOrders(ids: string[]) {
  const n = removeOrders(ids);
  if (n) push((c) => c.kind === "kitchen" || c.kind === "owner", "cleared", { ids });
  return n;
}
clearDemoOrders(expiredDemoIds(allOrders(), Date.now()));
setInterval(() => clearDemoOrders(expiredDemoIds(allOrders(), Date.now())), DEMO_SWEEP_MS).unref();

const CHATLOG = join(DATA, "chat-log.jsonl");
const recentReplies = new Set<string>();
function logChat(entry: object, reply: string) {
  appendFileSync(CHATLOG, JSON.stringify({ at: new Date().toISOString(), ...entry }) + "\n");
  remember(reply);
}
const readChatLog = () => (existsSync(CHATLOG) ? readFileSync(CHATLOG, "utf8").trim().split("\n").filter(Boolean).slice(-3000).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : []);

function menuTexts(m: Menu): { where: string; text: string }[] {
  const out: { where: string; text: string }[] = [];
  for (const l of ["zh", "en"] as const) {
    out.push({ where: `shop.name.${l}`, text: m.shop.name[l] }, { where: `shop.tagline.${l}`, text: m.shop.tagline[l] }, { where: `shop.note.${l}`, text: m.shop.note[l] });
    for (const c of m.categories) out.push({ where: `cat.${c.id}.${l}`, text: c.name[l] });
    for (const i of m.items) { out.push({ where: `${i.id}.name.${l}`, text: i.name[l] }, { where: `${i.id}.desc.${l}`, text: i.desc[l] }); for (const s of i.specs) out.push({ where: `${i.id}.${s.id}.${l}`, text: s.name[l] }); }
  }
  return out;
}

async function withEnglish(item: Item | null, p: any) {
  for (const k of ["name", "desc"] as const) {
    const zh = typeof p[k]?.zh === "string" ? p[k].zh.trim() : null;
    if (zh === null) { delete p[k]; continue; }
    p[k] = { zh, en: item && item[k].zh === zh ? item[k].en : await toEnglish(zh) };
  }
  return p;
}
type PatchFail = { ok: false; zh: string; en: string; hits?: unknown; field?: string };
function applyPatch(item: Item, p: any, by: "owner" | "kitchen"): { ok: true; item: Item } | PatchFail {
  const next: Item = structuredClone(item);
  if (p.soldOut !== undefined && !!p.soldOut !== !!item.soldOut) {
    next.soldOut = !!p.soldOut;
    if (next.soldOut) Object.assign(next, { soldOutBy: by, soldOutAt: Date.now() }); else { delete next.soldOutBy; delete next.soldOutAt; }
  }
  if (p.hidden !== undefined) next.hidden = !!p.hidden;
  if (p.prices && typeof p.prices === "object") {
    for (const [sid, v] of Object.entries(p.prices)) {
      const spec = next.specs.find((s) => s.id === sid);
      const fen = parseYuan(v);
      if (!spec) return { ok: false, zh: "没有这个规格", en: "No such size" };
      if (fen === null) return { ok: false, zh: "价格要写成 0.01 到 999 之间的数字，至多两位小数", en: "Price must be a number from 0.01 to 999 with at most two decimals" };
      spec.price = fen;
    }
  }
  for (const k of ["name", "desc"] as const) {
    if (p[k] && typeof p[k] === "object") {
      for (const l of ["zh", "en"] as const) if (typeof p[k][l] === "string") next[k][l] = p[k][l].trim().slice(0, k === "name" ? 30 : 120);
    }
  }
  if (!next.name.zh) return { ok: false, zh: "菜名不能为空", en: "The dish needs a name" };
  if (!next.name.en) next.name.en = next.name.zh;
  if (typeof p.cat === "string" && getMenu().categories.some((c) => c.id === p.cat)) next.cat = p.cat;
  if (p.spicy !== undefined && [0, 1, 2, 3].includes(Number(p.spicy))) next.spicy = Number(p.spicy);
  for (const field of ["name", "desc"] as const) {
    const bad = [...check(next[field].zh), ...check(next[field].en)];
    if (bad.length) {
      const words = [...new Set(bad.map((h) => h.word))];
      return { ok: false, field, hits: bad, zh: `「${words.join("」「")}」不能用，换个说法`, en: `"${words.join('", "')}" can't be used. Please reword it.` };
    }
  }
  return { ok: true, item: next };
}
const menuSaved = (res: ServerResponse, m: Menu, t0: number) => json(res, 200, { ok: true, version: m.version, menu: m, phones: lastMenuPush.phones, savedMs: Date.now() - t0 });

function independentTotal(menuFile: Menu, lines: CartLine[]) {
  let fen = 0;
  for (const l of lines) {
    const it = menuFile.items.find((i) => i.id === l.itemId)!;
    const sp = it.specs.find((s) => s.id === l.specId)!;
    const [y, f = "0"] = yuan(sp.price).split(".");
    fen += (Number(y) * 100 + Number(f.padEnd(2, "0"))) * l.qty;
  }
  return fen;
}
function fuzz(n: number, seed: number) {
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const m = getMenu();
  const disk: Menu = JSON.parse(readFileSync(join(DATA, "menu.json"), "utf8"));
  const avail = m.items.filter((i) => !i.hidden && !i.soldOut).flatMap((i) => i.specs.map((sp) => ({ itemId: i.id, specId: sp.id })));
  let mismatches = 0, maxUnits = 0, maxTotal = 0, checked = 0;
  const samples: unknown[] = [];
  for (let k = 0; k < n; k++) {
    const nl = 1 + Math.floor(rnd() * 8);
    const lines: CartLine[] = Array.from({ length: nl }, () => { const a = avail[Math.floor(rnd() * avail.length)]; return { ...a, qty: 1 + Math.floor(rnd() * 5) }; });
    const p = priceCart(m, lines);
    if (!p.ok) continue;
    checked++;
    const ind = independentTotal(disk, lines);
    if (ind !== p.total) mismatches++;
    maxUnits = Math.max(maxUnits, p.count); maxTotal = Math.max(maxTotal, p.total);
    if (samples.length < 3) samples.push({ lines: p.lines.map((l) => ({ name: l.name, spec: l.spec, unit: l.unitPrice, qty: l.qty, line: l.lineTotal })), total: p.total, independent: ind });
  }
  return { n: checked, mismatches, maxUnits, maxTotal, menuVersion: m.version, samples };
}
function audit() {
  let n = 0, bad = 0, lines = 0;
  const problems: unknown[] = [];
  for (const o of allOrders()) {
    n++;
    const snap = snapshot(o.menuVersion);
    let ok = !!snap && o.total === o.lines.reduce((s, l) => s + l.lineTotal, 0);
    for (const l of o.lines) { lines++; if (!snap || snap.prices[`${l.itemId}|${l.specId}`] !== l.unitPrice || l.unitPrice * l.qty !== l.lineTotal || snap.soldOut.includes(l.itemId)) ok = false; }
    if (!ok) { bad++; if (problems.length < 5) problems.push({ no: o.no, id: o.id }); }
  }
  return { orders: n, lines, bad, problems };
}

const USAGE_FILE = join(DATA, "ai-usage.json");
type AiUse = { chats: number; calls: number; prompt: number; cached: number; completion: number };
let aiUse: AiUse = (() => { try { return JSON.parse(readFileSync(USAGE_FILE, "utf8")); } catch { return { chats: 0, calls: 0, prompt: 0, cached: 0, completion: 0 }; } })();
function addUsage(prompt: number, cached: number, completion: number, calls: number) {
  aiUse = { chats: aiUse.chats + 1, calls: aiUse.calls + calls, prompt: aiUse.prompt + prompt, cached: aiUse.cached + cached, completion: aiUse.completion + completion };
  writeFileSync(USAGE_FILE, JSON.stringify(aiUse));
}
const PRICE_USD = { in: 1.25, cached: 0.2, out: 2.5 };

const TTS_DIR = join(DATA, "tts");
mkdirSync(TTS_DIR, { recursive: true });
const ttsFile = (text: string, lang: "zh" | "en") => join(TTS_DIR, createHash("sha256").update(`${lang}|${text}`).digest("hex").slice(0, 32) + ".mp3");
async function speech(text: string, lang: "zh" | "en"): Promise<Buffer | null> {
  const f = ttsFile(text, lang);
  if (existsSync(f)) return readFileSync(f);
  try { const audio = await tts(text, lang); writeFileSync(f, audio); return audio; } catch (e) { console.error("tts:", (e as Error).message); return null; }
}
async function warmVoice() {
  const m = getMenu(), picks = picksOf(m);
  for (const lang of ["zh", "en"] as const) {
    const lines = [LINES.hello(m, picks, lang), LINES.askMode[lang], LINES.emptyCart[lang], LINES.changeIt[lang]];
    for (const text of lines) { remember(text); if (!existsSync(ttsFile(text, lang))) await speech(text, lang); }
  }
}
function remember(reply: string) {
  recentReplies.add(createHash("sha256").update(reply).digest("hex"));
  if (recentReplies.size > 2000) recentReplies.delete(recentReplies.values().next().value!);
}

function recordRejectedSoldOut(rejected: { reason: string; asked: string }[], via: "chat" | "voice" | "order", req: IncomingMessage) {
  for (const r of rejected) if (r.reason === "sold_out") addSoldOutHit({ at: Date.now(), itemId: r.asked, via, ...(isTest(req) ? { test: true } : {}) });
}

type OrderResult = { status: number; body: object };
function createOrder(req: IncomingMessage, b: any): OrderResult {
  const fail = (status: number, zh: string, en: string, extra: object = {}): OrderResult => ({ status, body: { error: { zh, en }, ...extra } });
  const now = Date.now();
  const sid = readSid(b.sid);
  const menu = getMenu();
  const lines = readLines(b.lines);
  if (!lines.length) return fail(400, "购物车是空的。", "Your cart is empty.");
  const q = priceCart(menu, lines);
  if (!q.ok) {
    const names = q.errors.map((e) => e.name?.zh).filter(Boolean);
    const soldOut = q.errors.some((e) => e.code === "sold_out");
    if (soldOut) for (const e of q.errors.filter((x) => x.code === "sold_out")) addSoldOutHit({ at: now, itemId: e.itemId, via: "order", ...(isTest(req) ? { test: true } : {}) });
    return fail(422, soldOut ? `${names.join("、")} 刚刚卖完了，已从购物车里拿掉，请再看一下。` : "购物车里有菜单上没有的菜或数量不对，请再看一下。", soldOut ? `${q.errors.map((e) => e.name?.en).filter(Boolean).join(", ")} just sold out and was taken out of your cart — please check again.` : "Something in your cart is not on the menu or the quantity is wrong — please check again.", { errors: q.errors, menu: publicMenu(menu) });
  }
  if (Number(b.expectedTotal) !== q.total) return fail(409, `价格刚更新过，新的合计是 ¥${yuan(q.total)}，请确认后再下单。`, `Prices were just updated — the new total is ¥${yuan(q.total)}. Please confirm and order again.`, { quote: q, menu: publicMenu(menu) });
  const mode = b.mode === "take" ? "take" : "dine";
  const staff = staffOk(b.k);
  const id = randomBytes(6).toString("hex");
  const day = cstDay(now);
  const o: Order = {
    id, no: nextNo(day), day, createdAt: new Date(now).toISOString(), mode, table: mode === "dine" ? (sid?.table || null) : null,
    lines: q.lines, total: q.total, count: q.count, menuVersion: q.menuVersion,
    notes: Array.isArray(b.notes) ? [...new Set(b.notes.map(String).filter((n: string) => NOTE_CHIPS.has(n)))] as string[] : [],
    scannedAt: sid?.scannedAt ?? null, scanSource: sid?.src ?? "link", placedAt: now, pushedAt: null, kitchenAt: null,
    status: "new", cookingAt: null, readyAt: null,
    source: ["tap", "chat", "voice", "mixed"].includes(b.source) ? b.source : "tap", bigMode: !!b.bigMode,
    taps: Number.isInteger(b.taps) && b.taps >= 0 && b.taps < 500 ? b.taps : null, lang: b.lang === "en" ? "en" : "zh",
    secret: randomBytes(9).toString("base64url"), customerRef: null,
    ...(isTest(req) ? { test: true } : {}), ...(staff && b.demo === true ? { demo: true } : {}),
  };
  addOrder(o);
  const n = push((c) => c.kind === "kitchen", "order", orderView(o));
  push((c) => c.kind === "owner", "order", orderView(o));
  if (n) { o.pushedAt = Date.now(); saveOrders(); }
  return { status: 200, body: { order: orderView(o), secret: o.secret, kitchens: n } };
}

const STAGES = new Set(["order", "mode", "confirm"]);
async function waiter(req: IncomingMessage, b: any) {
  const lang = b.lang === "en" ? "en" : "zh";
  const menu = getMenu();
  const picks = picksOf(menu);
  const sid = readSid(b.sid);
  const table = sid?.table ?? 0;
  const lines = readLines(b.lines).filter((l) => { const it = findItem(menu, l.itemId); return Number.isInteger(l.qty) && l.qty > 0 && l.qty <= 20 && it && !it.soldOut && it.specs.some((s) => s.id === l.specId); });
  const mode = b.mode === "take" ? "take" : "dine";
  if (b.hello === true) {
    const say = LINES.hello(menu, picks, lang);
    remember(say);
    return { say, lines, mode, modeSet: false, stage: "order", place: false, actions: [], rejected: [], suggest: [], quote: priceCart(menu, lines), expectedTotal: null, intent: "hello", via: "script" };
  }
  const q = String(b.q ?? "").trim().slice(0, 300);
  if (!q) { const say = lang === "zh" ? "没听清，您再说一遍？" : "Sorry, I didn't catch that. Could you say it again?"; remember(say); return { say, lines, mode, modeSet: !!b.modeSet, stage: STAGES.has(b.stage) ? b.stage : "order", place: false, actions: [], rejected: [], suggest: [], quote: priceCart(menu, lines), expectedTotal: null, intent: "ask", via: "script" }; }
  const history = Array.isArray(b.history) ? b.history.slice(-6).map((h: any) => ({ role: h?.role === "user" ? "user" : "bot", text: String(h?.text ?? "").slice(0, 400) })) : [];
  const turn = await waiterTurn(menu, { q, lang, lines, mode, modeSet: !!b.modeSet, stage: STAGES.has(b.stage) ? (b.stage as Stage) : "order", expectedTotal: Number.isInteger(b.expectedTotal) ? b.expectedTotal : null, table, history }, picks, (c) => answer(menu, c));
  let order: unknown = null, secret = "";
  if (turn.place) {
    const r = createOrder(req, { sid: b.sid, mode: turn.mode, lines: turn.lines, expectedTotal: turn.expectedTotal, notes: b.notes, source: b.voice ? "voice" : "chat", bigMode: b.bigMode, taps: b.taps, lang });
    if (r.status === 200) {
      const placed = r.body as { order: Order; secret: string };
      order = placed.order; secret = placed.secret;
      turn.say = lang === "zh"
        ? `好的，已经下单了！取餐号${placed.order.no}。${placed.order.mode === "take" ? "做好了请到前台取，" : "做好了给您端过来，"}在前台付款就行。`
        : `Done — your order is in! Your number is ${placed.order.no}. ${placed.order.mode === "take" ? "Collect it at the counter when it's ready," : "We'll bring it to your table,"} and you pay at the counter.`;
    } else {
      turn.say = (r.body as any).error?.[lang] ?? LINES.changeIt[lang];
      turn.stage = "order"; turn.place = false;
    }
  }
  recordRejectedSoldOut(turn.rejected, b.voice ? "voice" : "chat", req);
  logChat({ q, reply: turn.say, via: turn.via, persona: "waiter", intent: turn.intent, actions: turn.actions.map((a) => `${a.op}:${a.itemId}:${a.specId}x${a.qty}`), rejected: turn.rejected, placed: !!order, test: isTest(req) || undefined }, turn.say);
  return { ...turn, order, secret };
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  const p = url.pathname;
  try {
    if (req.method === "GET" || req.method === "HEAD") {
      if (p === "/") return html(res, "index.html", { qr: qrUrl(1), tables: getMenu().shop.tables });
      if (p === "/m") {
        const t = Math.max(0, Math.min(getMenu().shop.tables, Math.floor(Number(url.searchParams.get("t") ?? 0)) || 0));
        const src = url.searchParams.get("s") === "qr" ? "qr" : "link";
        const scannedAt = Date.now();
        return html(res, "m.html", { sid: makeSid({ scannedAt, table: t, src }), table: t, src, scannedAt, menu: publicMenu(getMenu()) });
      }
      if (p === "/kitchen") return html(res, "kitchen.html");
      if (p === "/flow") return html(res, "flow.html");
      if (p === "/admin") return html(res, "admin.html", { tables: getMenu().shop.tables });
      if (p === "/judge") return html(res, "judge.html", { qr: qrUrl(8) });
      if (p === "/guide") return html(res, "guide.html", { shots: existsSync(join(ROOT, "shots")) ? readdirSync(join(ROOT, "shots")).filter((f) => /^\d.*\.png$/.test(f)).sort() : [], model: MODEL });
      if (p === "/healthz") return json(res, 200, { ok: true, base: BASE, menuVersion: getMenu().version, phones: count("menu"), kitchens: count("kitchen") });
      if (p === "/api/menu") return json(res, 200, publicMenu(getMenu()));
      if (p === "/api/events/menu") return sse(req, res, { kind: "menu" }, ["menu", publicMenu(getMenu())]);
      let m = p.match(/^\/qr\/(t(\d+)|take)\.(svg|png)$/);
      if (m) {
        const table = m[1] === "take" ? 0 : Number(m[2]);
        if (table > getMenu().shop.tables) return err(res, 404, "没有这张桌", "No such table");
        const u = qrUrl(table);
        if (m[3] === "svg") return send(res, 200, await QRCode.toString(u, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#1d1a16", light: "#ffffff" } }), TYPES[".svg"], "public, max-age=300");
        return send(res, 200, await QRCode.toBuffer(u, { width: 720, margin: 2, errorCorrectionLevel: "M" }), TYPES[".png"], "public, max-age=300");
      }
      m = p.match(/^\/api\/orders\/([a-z0-9]+)$/);
      if (m) {
        const o = getOrder(m[1]);
        if (!o || !same(String(url.searchParams.get("t") ?? ""), o.secret)) return err(res, 404, "没有这张订单", "No such order");
        return json(res, 200, orderView(o));
      }
      m = p.match(/^\/api\/events\/order\/([a-z0-9]+)$/);
      if (m) {
        const o = getOrder(m[1]);
        if (!o || !same(String(url.searchParams.get("t") ?? ""), o.secret)) return err(res, 404, "没有这张订单", "No such order");
        return sse(req, res, { kind: "order", orderId: o.id }, ["order", orderView(o)]);
      }
      if (p.startsWith("/api/kitchen/") || p.startsWith("/api/admin/") || p === "/api/events/kitchen" || p === "/api/events/owner") {
        const isStream = p === "/api/events/kitchen" || p === "/api/events/owner";
        const ok = staffOk(req.headers["x-staff-key"]) || (isStream && useTicket(url.searchParams.get("t")));
        if (!ok) return err(res, 401, "请先输入店员 PIN", "Please enter the staff PIN first");
        if (p === "/api/events/kitchen") return sse(req, res, { kind: "kitchen" }, ["hello", { at: Date.now() }]);
        if (p === "/api/events/owner") return sse(req, res, { kind: "owner" }, ["hello", { at: Date.now() }]);
        if (p === "/api/kitchen/orders") {
          return json(res, 200, { now: Date.now(), orders: kitchenFeed(allOrders(), { now: Date.now(), includeTest: isTest(req) }).map(orderView), menu: publicMenu(getMenu()) });
        }
        if (p === "/api/admin/analytics") {
          const now = Date.now();
          const withSample = url.searchParams.get("sample") !== "0";
          const sample = withSample ? sampleHistory(SAMPLE_MENU, now) : { orders: [], hits: [] };
          const real = allOrders();
          return json(res, 200, { ...ownerAnalytics({ menu: getMenu(), orders: [...sample.orders, ...real], hits: [...sample.hits, ...allSoldOutHits()], timingOrders: real, now }), withSample, recommended: recommendedIds(getMenu()), popular: popularNow(getMenu()) });
        }
        if (p === "/api/admin/live") {
          const list = ownerToday(allOrders(), { day: cstDay(), includeDemo: url.searchParams.get("demo") === "1" });
          return json(res, 200, { now: Date.now(), orders: list.slice(-200).map(orderView), menu: getMenu(), phones: count("menu") + count("kitchen") });
        }
        if (p === "/api/admin/stats" || p === "/api/admin/export.xlsx") {
          const d = (k: string) => { const v = url.searchParams.get(k) ?? ""; return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined; };
          const mode = url.searchParams.get("mode"), status = url.searchParams.get("status");
          const f: Filters = { from: d("from"), to: d("to"), mode: mode === "dine" || mode === "take" ? mode : undefined, status: ["new", "cooking", "ready", "done", "cancelled"].includes(status ?? "") ? (status as Order["status"]) : undefined, includeTest: url.searchParams.get("test") === "1" };
          if (p === "/api/admin/stats") {
            const log = readChatLog();
            return json(res, 200, { ...dashboard(allOrders(), f), menu: getMenu(), phones: count("menu"), kitchens: count("kitchen"), ai: { chats: log.length, blocked: log.filter((x: any) => x.changed || x.priceBlocked).length, rejected: log.filter((x: any) => x.rejected?.length).length } });
          }
          const lang = url.searchParams.get("lang") === "en" ? "en" : "zh";
          res.writeHead(200, { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="orders-${cstDay()}.xlsx"`, "cache-control": "no-store" });
          return res.end(await exportXlsx(allOrders(), f, lang));
        }
      }
      if (p === "/api/judge/audit") return json(res, 200, audit());
      if (p === "/api/judge/cost") {
        const n = Math.max(1, aiUse.chats);
        const usd = ((aiUse.prompt - aiUse.cached) * PRICE_USD.in + aiUse.cached * PRICE_USD.cached + aiUse.completion * PRICE_USD.out) / 1e6 / n;
        return json(res, 200, { ...aiUse, model: MODEL, price: PRICE_USD, avgPrompt: Math.round(aiUse.prompt / n), avgCached: Math.round(aiUse.cached / n), avgCompletion: Math.round(aiUse.completion / n), usdPerChat: usd });
      }
      if (p === "/api/judge/timing") {
        const all = allOrders();
        const real = all.filter((o) => !o.test && !o.demo), demo = all.filter((o) => o.demo), test = all.filter((o) => o.test);
        const latest = [...all].reverse().find((o) => o.kitchenAt && o.scannedAt && o.scanSource !== "link");
        return json(res, 200, { real: timing(real), demo: timing(demo), test: timing(test), latest: latest ? orderView(latest) : null, kitchens: count("kitchen"), today: real.filter((o) => o.day === cstDay() && o.status !== "cancelled").length });
      }
      if (p === "/api/judge/redline") {
        const texts = menuTexts(getMenu());
        const menuHits = texts.map((t) => ({ ...t, hits: check(t.text) })).filter((t) => t.hits.length);
        const log = readChatLog();
        const replyHits = log.filter((x: any) => check(x.reply ?? "").length);
        return json(res, 200, { menuTexts: texts.length, menuHits, replies: log.length, replyHits: replyHits.length, caught: log.filter((x: any) => x.changed).length, priceBlocked: log.filter((x: any) => x.priceBlocked).length, recentCaught: log.filter((x: any) => x.changed).slice(-5).map((x: any) => ({ q: x.q, words: x.hits, reply: x.reply })) });
      }
      const file = p.startsWith("/shots/") ? join(ROOT, p) : join(PUB, p);
      if (!file.startsWith(ROOT) || p.includes("..") || !existsSync(file) || !extname(file) || (extname(file) === ".html" && !p.startsWith("/dl/"))) return send(res, 404, page("404.html"), TYPES[".html"]);
      const versioned = url.searchParams.has("v");
      return send(res, 200, readFileSync(file), TYPES[extname(file)] ?? "application/octet-stream", versioned ? "public, max-age=31536000, immutable" : p.startsWith("/dl/") ? "public, max-age=3600" : "no-cache");
    }

    if (req.method === "POST") {
      if (p === "/api/quote") {
        const b = await body(req);
        const q = priceCart(getMenu(), readLines(b.lines));
        return json(res, 200, q);
      }
      if (p === "/api/session") {
        const b = await body(req);
        const t = Math.max(0, Math.min(getMenu().shop.tables, Math.floor(Number(b.table)) || 0));
        return json(res, 200, { sid: makeSid({ scannedAt: Date.now(), table: t, src: "again" }) });
      }
      if (p === "/api/chat") {
        if (limited(req, "chat", RATE_PER_MINUTE.chat)) return err(res, 429, "问得太快了，请稍等一会儿。", "Too many questions — please wait a moment.");
        const b = await body(req);
        const q = String(b.q ?? "").trim().slice(0, 300);
        const lang = b.lang === "en" ? "en" : "zh";
        if (!q) return err(res, 400, "请先说点什么，或点下面的问题。", "Say something first, or tap a question below.");
        const lines = readLines(b.lines).filter((l) => Number.isInteger(l.qty) && l.qty > 0);
        const priced = priceCart(getMenu(), lines);
        const valid = priced.ok ? lines : lines.filter((l) => { const it = findItem(getMenu(), l.itemId); return it && !it.soldOut && it.specs.some((s) => s.id === l.specId); });
        const history = Array.isArray(b.history) ? b.history.slice(-6).map((h: any) => ({ role: h?.role === "user" ? "user" : "bot", text: String(h?.text ?? "").slice(0, 400) })) : [];
        const inp: ChatIn = { q, lang, lines: valid, mode: b.mode === "take" ? "take" : "dine", history, picks: picksOf(getMenu()) };
        const u0 = { ...usage };
        const out = await answer(getMenu(), inp, { noCache: b.noCache === true && isTest(req) });
        if (out.via === "ai") addUsage(usage.prompt - u0.prompt, usage.cached - u0.cached, usage.completion - u0.completion, usage.calls - u0.calls);
        recordRejectedSoldOut(out.rejected, "chat", req);
        logChat({ q, reply: out.reply, via: out.via, ms: out.ms, hits: out.guard.hits.map((h) => h.word), changed: out.guard.changed, priceBlocked: out.guard.priceBlocked, actions: out.actions.map((a) => `${a.op}:${a.itemId}:${a.specId}x${a.qty}`), rejected: out.rejected, test: isTest(req) || undefined }, out.reply);
        return json(res, 200, { ...out, quote: priceCart(getMenu(), out.lines) });
      }
      if (p === "/api/guard") {
        const b = await body(req);
        return json(res, 200, { hits: check(String(b.text ?? "").slice(0, 2000)) });
      }
      if (p === "/api/tts") {
        if (limited(req, "tts", RATE_PER_MINUTE.tts)) return err(res, 429, "太频繁了，请稍等。", "Too many requests — please wait.");
        const b = await body(req);
        const text = String(b.text ?? "").slice(0, 300), lang = b.lang === "en" ? "en" : "zh";
        if (!recentReplies.has(createHash("sha256").update(text).digest("hex"))) return err(res, 403, "只能朗读点单小二的回答", "Only the assistant's replies can be read aloud");
        const audio = await speech(text, lang);
        if (!audio) return err(res, 503, "声音暂时放不出来，请看屏幕上的字。", "Voice is unavailable right now — please read the text on screen.");
        return send(res, 200, audio, TYPES[".mp3"], "private, max-age=3600");
      }
      if (p === "/api/stt") {
        if (limited(req, "stt", RATE_PER_MINUTE.stt)) { await rawBody(req, STT_MAX_BYTES).catch(() => null); return err(res, 429, "说得太频繁了，请稍等一会儿。", "Too many recordings — please wait a moment."); }
        let audio: Buffer;
        try { audio = await rawBody(req, STT_MAX_BYTES); } catch { return err(res, 413, "录音太长了（不超过 10 秒），请分两次说。", "That recording is too long (10 s max) — say it in two parts."); }
        if (audio.length < 200) return err(res, 422, "没录到声音，请再试一次。", "No sound recorded — please try again.");
        const t0 = Date.now();
        try {
          const text = (await transcribe(audio, url.searchParams.get("lang") === "en" ? "en" : "zh")).replace(/鱼子/g, "鱼籽");
          return json(res, 200, { text, ms: Date.now() - t0 });
        } catch (e) {
          if (e instanceof SttError) return err(res, e.status, e.zh, e.en);
          throw e;
        }
      }
      if (p === "/api/orders") {
        if (limited(req, "order", RATE_PER_MINUTE.order)) return err(res, 429, "下单太频繁了，请稍等一会儿。", "Too many orders — please wait a moment.");
        const r = createOrder(req, await body(req));
        return json(res, r.status, r.body);
      }
      if (p === "/api/soldout-hit") {
        if (limited(req, "soldOutHit", RATE_PER_MINUTE.soldOutHit)) return json(res, 429, { ok: false });
        const b = await body(req);
        const it = getMenu().items.find((i) => i.id === String(b.itemId ?? ""));
        if (!it?.soldOut) return json(res, 200, { ok: false });
        addSoldOutHit({ at: Date.now(), itemId: it.id, via: "tap", ...(isTest(req) ? { test: true } : {}) });
        return json(res, 200, { ok: true });
      }
      if (p === "/api/waiter") {
        if (limited(req, "chat", RATE_PER_MINUTE.chat)) return err(res, 429, "说得太快了，请稍等一会儿。", "Too fast — please wait a moment.");
        return json(res, 200, await waiter(req, await body(req)));
      }
      if (p === "/api/staff/login") {
        const b = await body(req);
        const r = pinCheck(req, b.pin);
        if (r === "locked") return err(res, 429, "PIN 错太多次了，请一分钟后再试。", "Too many wrong PINs — try again in a minute.");
        if (r === "bad") return err(res, 403, "PIN 不对。", "Wrong PIN.");
        return json(res, 200, { k: staffToken() });
      }
      if (p.startsWith("/api/kitchen/") || p.startsWith("/api/admin/")) {
        const b = await body(req);
        if (!staffOk(b.k)) return err(res, 401, "请先输入店员 PIN", "Please enter the staff PIN first");
        if (p === "/api/kitchen/ticket") {
          if (tickets.size > 1000) return err(res, 429, "太频繁了", "Too many requests");
          const t = randomBytes(18).toString("base64url");
          tickets.set(t, Date.now() + KITCHEN_TICKET_TTL_MS);
          return json(res, 200, { ticket: t });
        }
        if (p === "/api/kitchen/ack") {
          const o = getOrder(String(b.id ?? ""));
          if (!o) return err(res, 404, "没有这张订单", "No such order");
          if (!o.kitchenAt) { o.kitchenAt = Date.now(); if (!o.pushedAt) o.pushedAt = o.kitchenAt; saveOrders(); notifyOrder(o); }
          return json(res, 200, orderView(o));
        }
        if (p === "/api/kitchen/status") {
          const o = getOrder(String(b.id ?? ""));
          if (!o) return err(res, 404, "没有这张订单", "No such order");
          if (!["new", "cooking", "ready", "done", "cancelled"].includes(b.status)) return err(res, 400, "状态不对", "Bad status");
          o.status = b.status;
          if (b.status === "cooking" && !o.cookingAt) o.cookingAt = Date.now();
          if (b.status === "ready" && !o.readyAt) o.readyAt = Date.now();
          if (b.status === "new" || b.status === "cooking") o.readyAt = null;
          if (!o.kitchenAt) o.kitchenAt = Date.now();
          saveOrders(); notifyOrder(o);
          return json(res, 200, orderView(o));
        }
        if (p === "/api/kitchen/act") {
          const o = getOrder(String(b.id ?? ""));
          if (!o) return err(res, 404, "没有这张订单", "No such order");
          const action = readAction(b);
          if (!action) return err(res, 400, "操作不对", "Bad action");
          const problem = applyAction(o, action, Date.now());
          if (problem) return err(res, 409, "这张单现在不能这样改，屏幕已刷新", "This order can't do that right now. The screen has been refreshed.", { order: orderView(o) });
          saveOrders(); notifyOrder(o);
          return json(res, 200, orderView(o));
        }
        if (p === "/api/kitchen/soldout" || p === "/api/admin/item") {
          const t0 = Date.now();
          const menu = getMenu();
          const idx = menu.items.findIndex((i) => i.id === b.id);
          if (idx < 0) return err(res, 404, "没有这道菜", "No such dish");
          const isKitchen = p === "/api/kitchen/soldout";
          const patchIn = isKitchen ? { soldOut: b.soldOut !== false } : await withEnglish(menu.items[idx], { ...(b.patch ?? {}) });
          const r = applyPatch(menu.items[idx], patchIn, isKitchen ? "kitchen" : "owner");
          if (!r.ok) return err(res, 422, r.zh, r.en, { hits: r.hits, field: r.field });
          const items = [...getMenu().items]; items[items.findIndex((i) => i.id === b.id)] = r.item;
          return menuSaved(res, saveMenu({ ...getMenu(), items }), t0);
        }
        if (p === "/api/kitchen/clear-demo") {
          return json(res, 200, { cleared: clearDemoOrders(allOrders().filter((o) => o.demo).map((o) => o.id)) });
        }
        if (p === "/api/admin/item/new") {
          const t0 = Date.now();
          const menu = getMenu();
          if (menu.items.length >= 80) return err(res, 400, "菜品太多了（上限 80 道）", "Too many dishes (80 max)");
          const price = parseYuan(b.price);
          if (price === null) return err(res, 422, "价格要写成 0.01 到 999 之间的数字", "Price must be a number from 0.01 to 999");
          const base: Item = { id: `d-${randomBytes(3).toString("hex")}`, cat: "noodle", tags: [], name: { zh: "", en: "" }, desc: { zh: "", en: "" }, specs: [{ id: "std", name: { zh: "一份", en: "One" }, price }], spicy: 0 };
          const r = applyPatch(base, await withEnglish(null, { ...b }), "owner");
          if (!r.ok) return err(res, 422, r.zh, r.en, { hits: r.hits, field: r.field });
          return menuSaved(res, saveMenu({ ...getMenu(), items: [...getMenu().items, r.item] }), t0);
        }
        if (p === "/api/admin/recommend") {
          const t0 = Date.now();
          const menu = getMenu();
          const r = cleanRecommended(menu, b.ids);
          if (!r.ok) return err(res, 422, r.zh, r.en);
          return menuSaved(res, saveMenu({ ...menu, recommended: r.ids }), t0);
        }
        if (p === "/api/admin/reset") {
          const t0 = Date.now();
          return menuSaved(res, saveMenu(seedMenu()), t0);
        }
      }
      if (p === "/api/judge/fuzz") {
        const b = await body(req);
        const n = Math.max(1, Math.min(5000, Math.floor(Number(b.n)) || 1000));
        const t0 = Date.now();
        return json(res, 200, { ...fuzz(n, Number(b.seed) || Date.now()), ms: Date.now() - t0 });
      }
    }
    return err(res, 404, "页面不存在", "Not found");
  } catch (e: any) {
    if (e?.status === 413) return err(res, 413, "内容太长了，请缩短后再试。", "That's too long — please shorten it and try again.");
    if (e?.status === 400) return err(res, 400, "请求格式不对。", "Malformed request.");
    console.error(p, e);
    if (!res.headersSent) return err(res, 500, "出错了，请再试一次。", "Something went wrong — please try again.");
  }
});

server.listen(PORT, () => {
  console.log(`order-17 on :${PORT}, public ${BASE}, model ${MODEL}, demo PIN ${DEMO_PIN}`);
  warmVoice().catch((e) => console.error("warm voice:", (e as Error).message));
});
export { usage };
