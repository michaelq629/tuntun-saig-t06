import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join, extname } from "node:path";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import { load, save, saveNow, stripDemo, SECRET } from "./lib/store.ts";
import { MENU, ROOT, priceCart } from "./lib/menu.ts";
import { RULES, DAY, pointsToFen } from "./lib/rules.ts";
import { dayOf, strictlyIncreasing } from "./lib/time.ts";
import { Shop } from "./lib/engine.ts";
import { FOOTER } from "./lib/gate.ts";
import { dashboard, members as memberRows, memberRow, trend, cohorts, hours, readFilters, exportXlsx } from "./lib/stats.ts";
import { judgeScenario, judgeFuzz, judgeLedgerAudit, judgeRepurchase, judgeBirthday } from "./lib/judge.ts";
import { SLOTS } from "./lib/sim.ts";
import { CHANNELS, type Member, type MsgKind, type Channel, type L10n } from "./lib/types.ts";

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const STAFF_TOKEN_TTL_MS = 12 * HOUR_MS;
const BIRTHDAY_CHECK_INTERVAL_MS = HOUR_MS;
const ORDERS_PER_MINUTE_PER_IP = 40;
const JOINS_PER_MINUTE_PER_IP = 30;
const WRONG_PINS_PER_MINUTE = 6;
const MAX_TRACKED_RATE_KEYS = 20_000;
const MAX_JSON_BODY_BYTES = 40_000;
const ABORT_UPLOAD_BYTES = 1_000_000;
const MAX_MEMBERS_PER_SEND = 2_000;
const MAX_COUNTER_BILL_FEN = 100_000;
const MAX_REPORTED_TAPS = 100;
const MEMBER_TABLE_ROWS = 500;
const CARD_LEDGER_ROWS = 30;
const INBOX_MESSAGES = 50;
const DETAIL_ORDERS = 40;
const DETAIL_MESSAGES = 20;
const OUTBOX_ROWS = 60;
const CAMPAIGN_ROWS = 30;
const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";
const PORT = Number(process.env.PORT ?? 5778);
const BASE = (process.env.PUBLIC_BASE_URL ?? `http://localhost:${PORT}`).replace(/\/$/, "");
const PUB = join(ROOT, "public");
const DEMO_PIN = !process.env.LOYAL_PIN;
const PIN = process.env.LOYAL_PIN ?? "2026";
const TEST_KEY = (() => { const file = process.env.LOYAL_TEST_KEY_FILE; if (!file) return ""; try { return readFileSync(file, "utf8").trim(); } catch { return ""; } })();
let shop: Shop = load();
const lastEventAt = (s: Shop) => [...s.consents.all(), ...s.gate.messages()].reduce((t, e) => Math.max(t, e.at), 0);
const now = strictlyIncreasing(Date.now, lastEventAt(shop));

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json; charset=utf-8", ".ico": "image/x-icon" };
const send = (res: ServerResponse, code: number, body: string | Buffer, type = "application/json; charset=utf-8", cache = "no-store") => {
  res.writeHead(code, { "content-type": type, "cache-control": `${cache}, no-transform`, "x-content-type-options": "nosniff", "referrer-policy": "same-origin" });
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
const isTest = (req: IncomingMessage) => { const h = req.headers["x-loyal-test"]; return !!TEST_KEY && typeof h === "string" && same(h, TEST_KEY); };
const hits = new Map<string, number[]>();
function limited(req: IncomingMessage, bucket: string, max: number) {
  if (isTest(req)) return false;
  const k = `${bucket}|${clientIp(req)}`, t = Date.now();
  const h = (hits.get(k) ?? []).filter((x) => t - x < MINUTE_MS);
  if (h.length >= max) return true;
  h.push(t); hits.delete(k); hits.set(k, h);
  while (hits.size > MAX_TRACKED_RATE_KEYS) hits.delete(hits.keys().next().value!);
  return false;
}
async function body(req: IncomingMessage, max = MAX_JSON_BODY_BYTES): Promise<any> {
  let raw = "", size = 0;
  for await (const c of req) { size += c.length; if (size > ABORT_UPLOAD_BYTES) { req.destroy(); break; } if (size <= max) raw += c; }
  if (size > max) throw Object.assign(new Error("too large"), { status: 413 });
  try { const v = raw ? JSON.parse(raw) : {}; return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { throw Object.assign(new Error("bad json"), { status: 400 }); }
}

const staffToken = () => { const exp = Date.now() + STAFF_TOKEN_TTL_MS; return `${exp}.${hmac(`staff:${exp}`)}`; };
const staffOk = (k: unknown) => { if (typeof k !== "string") return false; const [exp, sig] = k.split("."); return Number(exp) > Date.now() && !!sig && same(sig, hmac(`staff:${exp}`)); };
const pinFails = new Map<string, number[]>();
function pinCheck(req: IncomingMessage, pin: unknown): "ok" | "bad" | "locked" {
  const ip = clientIp(req), t = Date.now();
  const f = (pinFails.get(ip) ?? []).filter((x) => t - x < MINUTE_MS);
  if (f.length >= WRONG_PINS_PER_MINUTE) return "locked";
  if (same(String(pin ?? ""), PIN)) return "ok";
  f.push(t); pinFails.set(ip, f);
  return "bad";
}

const unsubToken = (msgId: string) => `${msgId}.${hmac(`unsub:${msgId}`)}`;
function unsub(token: unknown, src: "unsub-link") {
  if (typeof token !== "string" || token.length > 80) return null;
  const [id, sig] = token.split(".");
  if (!id || !sig || !same(sig, hmac(`unsub:${id}`))) return null;
  const msg = shop.gate.messages().find((x) => x.id === id);
  if (!msg) return null;
  const m = shop.members.get(msg.m)!;
  const r = shop.setConsent(m, msg.ch, false, now(), src);
  save(shop);
  return { msg, member: m, changed: r.ok && r.changed };
}

const hashes = new Map<string, string>();
for (const f of readdirSync(PUB)) if (/\.(js|css|svg|png)$/.test(f)) hashes.set(f, createHash("sha256").update(readFileSync(join(PUB, f))).digest("hex").slice(0, 10));
function page(name: string, inject: object = {}) {
  let html = readFileSync(join(PUB, name), "utf8");
  html = html.replace(/(src|href)="\/([\w.-]+\.(?:js|css|svg|png))"/g, (m, a, f) => (hashes.has(f) ? `${a}="/${f}?v=${hashes.get(f)}"` : m));
  const data = { ...inject, demoPin: DEMO_PIN, base: BASE, rules: RULES, slots: SLOTS };
  return html.replace("<!--DATA-->", `<script id="data" type="application/json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`);
}
const html = (res: ServerResponse, name: string, inject?: object, code = 200) => send(res, code, page(name, inject), TYPES[".html"]);

function me(m: Member) {
  const t = now();
  const bal = shop.balance(m.id, t);
  const soon = shop.expiringSoon(m.id, t);
  const coupons = shop.coupons.filter((c) => c.m === m.id).map((c) => ({ id: c.id, value: c.value, min: c.min, from: c.from, to: c.to, status: c.status === "open" && t > c.to ? "expired" : c.status, year: c.year, usedAt: c.usedAt }));
  const ledger = (shop.ledgerBy.get(m.id) ?? []).slice(-CARD_LEDGER_ROWS).reverse().map((e) => ({ at: e.at, kind: e.kind, pts: e.pts, order: e.order ? shop.orderById.get(e.order)?.no : null }));
  const consent = Object.fromEntries(CHANNELS.map((ch) => { const l = shop.consents.latest(m.id, ch, t); return [ch, l ? { on: l.act === "grant", at: l.at, src: l.src } : { on: false, at: null, src: null }]; }));
  return {
    id: m.id, code: m.code, nick: m.nick, nickEn: m.nickEn, joinedAt: m.joinedAt, status: m.status, birthday: m.birthday, demo: !!m.demo,
    phone: m.phone ? `${m.phone.slice(0, 3)}****${m.phone.slice(-4)}` : null,
    points: bal, pointsYuan: pointsToFen(bal) / 100, toNext: RULES.redeemBlock - (bal % RULES.redeemBlock), expiring: soon,
    coupons, ledger, consent, visits: shop.visitDays(m.id, undefined, undefined, true).size,
  };
}
const msgView = (x: ReturnType<Shop["gate"]["messages"]>[number]) => ({ id: x.id, ch: x.ch, at: x.at, kind: x.kind, text: x.text, unsub: unsubToken(x.id), consentId: x.consentId });
const orderView = (o: Shop["orders"][number]) => ({ id: o.id, no: o.no, at: o.at, lines: o.lines, subtotal: o.subtotal, couponOff: o.couponOff, pointsUsed: o.pointsUsed, pointsOff: o.pointsOff, paid: o.paid, earned: o.earned, mode: o.mode, status: o.status, member: !!o.m });

const AUD: Record<string, { kind: MsgKind; pick: (m: Member, t: number) => boolean }> = {
  lapsed: { kind: "comeback", pick: (m, t) => { const v = [...shop.visitDays(m.id, undefined, undefined, true)].sort().at(-1); return !!v && v <= dayOf(t - 21 * DAY); } },
  bday: { kind: "birthday", pick: (m, t) => shop.coupons.some((c) => c.m === m.id && c.status === "open" && c.to >= t) },
  points: { kind: "points", pick: (m, t) => shop.expiringSoon(m.id, t).pts >= 50 },
  all: { kind: "comeback", pick: () => true },
};
function audience(name: string, t: number, demo: boolean) {
  const a = AUD[name];
  if (!a) return null;
  return [...shop.members.values()].filter((m) => m.status === "active" && (demo || !m.demo) && a.pick(m, t));
}
function preview(list: Member[], t: number) {
  let wechat = 0, sms = 0, none = 0, soon = 0;
  for (const m of list) {
    const chs = shop.consents.channels(m.id, t);
    const last = shop.gate.lastTo(m.id);
    if (!chs.length) none++;
    else if (last !== null && t - last < RULES.reminderGapDays * DAY) soon++;
    else if (chs[0] === "wechat") wechat++; else sms++;
  }
  return { total: list.length, wechat, sms, none, soon };
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  const p = url.pathname;
  try {
    if (req.method === "GET" || req.method === "HEAD") {
      if (p === "/") {
        const t0 = now();
        const d = dashboard(shop, { from: dayOf(t0 - 29 * DAY), to: dayOf(t0) }, t0);
        const rep = d.repurchase;
        return html(res, "index.html", { preview: { rate: rep.den ? Math.round(rep.rate * 1000) / 10 : 0, num: rep.num, den: rep.den, week: d.analytics.newMembers.thisWeek, back: d.analytics.remindedBack.customers } });
      }
      if (p === "/m") return html(res, "m.html", { menu: MENU, demo: url.searchParams.get("demo") === "1" });
      if (p === "/admin") return html(res, "admin.html");
      if (p === "/judge") return html(res, "judge.html");
      if (p === "/guide") return html(res, "guide.html", { shots: existsSync(join(ROOT, "shots")) ? readdirSync(join(ROOT, "shots")).filter((f) => /^\d.*\.png$/.test(f)).sort() : [] });
      let m = p.match(/^\/u\/([\w.-]{10,80})$/);
      if (m) {
        const r = unsub(m[1], "unsub-link");
        return html(res, "u.html", r ? { ok: true, ch: r.msg.ch, changed: r.changed, code: r.member.code } : { ok: false }, r ? 200 : 404);
      }
      if (p === "/healthz") return json(res, 200, { ok: true, members: shop.members.size, orders: shop.orders.length, messages: shop.gate.messages().length });
      if (p === "/qr.svg") return send(res, 200, await QRCode.toString(`${BASE}/m?s=qr`, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#1d1d1f", light: "#ffffff" } }), TYPES[".svg"], "public, max-age=300");
      if (p === "/qr.png") return send(res, 200, await QRCode.toBuffer(`${BASE}/m?s=qr`, { width: 720, margin: 2 }), TYPES[".png"], "public, max-age=300");
      if (p === "/api/menu") return json(res, 200, MENU);
      if (p === "/api/me") {
        const mem = shop.memberByKey(req.headers["x-member-key"]);
        if (!mem) return json(res, 200, { member: null });
        return json(res, 200, { member: me(mem) });
      }
      if (p === "/api/me/messages") {
        const mem = shop.memberByKey(req.headers["x-member-key"]);
        if (!mem) return json(res, 200, { messages: [] });
        return json(res, 200, { messages: shop.gate.messages().filter((x) => x.m === mem.id).slice(-INBOX_MESSAGES).reverse().map(msgView) });
      }
      if (p === "/api/rules") return json(res, 200, { rules: RULES, slots: SLOTS, footer: FOOTER });
      if (p.startsWith("/api/admin/")) {
        if (!staffOk(req.headers["x-staff-key"])) return err(res, 401, "请先输入店员 PIN", "Please enter the staff PIN first");
        const t = now();
        const f = readFilters(url.searchParams, t);
        if (p === "/api/admin/dashboard") return json(res, 200, { ...dashboard(shop, f, t), trend: trend(shop, f, t), cohorts: cohorts(shop, f, t), hours: hours(shop, f, t) });
        if (p === "/api/admin/members") {
          const rows = memberRows(shop, f, t);
          const sort = url.searchParams.get("sort") ?? "visits";
          rows.sort((a, b) => sort === "points" ? b.points - a.points : sort === "last" ? String(b.last).localeCompare(String(a.last)) : sort === "joined" ? b.joined.localeCompare(a.joined) : b.visitsIn - a.visitsIn || b.visitsAll - a.visitsAll);
          const q = (url.searchParams.get("q") ?? "").trim();
          const out = q ? rows.filter((r) => r.code.includes(q) || r.nick.includes(q) || r.nickEn.toLowerCase().includes(q.toLowerCase())) : rows;
          return json(res, 200, { rows: out.slice(0, MEMBER_TABLE_ROWS), total: out.length, filters: f });
        }
        m = p.match(/^\/api\/admin\/member\/(m\d+)$/);
        if (m) {
          const mem = shop.members.get(m[1]);
          if (!mem) return err(res, 404, "没有这位会员", "No such member");
          return json(res, 200, {
            row: memberRow(shop, mem, f, t), card: me(mem),
            orders: shop.orders.filter((o) => o.m === mem.id).slice(-DETAIL_ORDERS).reverse().map(orderView),
            consents: shop.consents.history(mem.id).map((c) => ({ id: c.id, ch: c.ch, act: c.act, at: c.at, src: c.src })),
            messages: shop.gate.messages().filter((x) => x.m === mem.id).slice(-DETAIL_MESSAGES).reverse().map(msgView),
            blocked: shop.gate.blocked().filter((b) => b.m === mem.id).slice(-DETAIL_MESSAGES).reverse(),
            canSend: shop.consents.channels(mem.id, t), lastTo: shop.gate.lastTo(mem.id),
          });
        }
        if (p === "/api/admin/outbox") {
          const demo = url.searchParams.get("demo") === "1";
          const nick = (id: string) => { const x = shop.members.get(id); return x ? { code: x.code, nick: x.nick, nickEn: x.nickEn } : null; };
          return json(res, 200, {
            messages: shop.gate.messages().filter((x) => demo || !x.demo).slice(-OUTBOX_ROWS).reverse().map((x) => ({ ...msgView(x), who: nick(x.m) })),
            blocked: shop.gate.blocked().filter((x) => demo || !x.demo).slice(-OUTBOX_ROWS).reverse().map((x) => ({ ...x, who: nick(x.m) })),
            campaigns: shop.campaigns.filter((x) => demo || !x.demo).slice(-CAMPAIGN_ROWS).reverse(),
            audit: shop.gate.audit(),
          });
        }
        if (p === "/api/admin/export.xlsx") {
          const lang = url.searchParams.get("lang") === "en" ? "en" : "zh";
          res.writeHead(200, { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="members-${f.from}_${f.to}.xlsx"`, "cache-control": "no-store" });
          return res.end(await exportXlsx(shop, f, t, lang));
        }
      }
      if (p === "/api/judge/audit") return json(res, 200, judgeLedgerAudit(shop, now()));
      if (p === "/api/judge/repurchase") return json(res, 200, judgeRepurchase(shop, now()));
      if (p === "/api/judge/redline") {
        const a = shop.gate.audit();
        const reasons: Record<string, number> = {};
        for (const b of shop.gate.blocked()) reasons[b.reason] = (reasons[b.reason] ?? 0) + 1;
        return json(res, 200, { ...a, blocked: shop.gate.blocked().length, reasons, consents: shop.consents.all().length, grantsBySrc: shop.consents.all().filter((c) => c.act === "grant").reduce((o: Record<string, number>, c) => ((o[c.src] = (o[c.src] ?? 0) + 1), o), {}) });
      }
      if (p === "/api/judge/docs") {
        const guide = readFileSync(join(PUB, "guide.html"), "utf8");
        const readme = existsSync(join(ROOT, "README.md")) ? readFileSync(join(ROOT, "README.md"), "utf8") : "";
        const shots = existsSync(join(ROOT, "shots")) ? readdirSync(join(ROOT, "shots")).filter((f) => /^\d.*\.png$/.test(f)) : [];
        const sections = [...guide.matchAll(/<section[^>]*id="(g-[\w-]+)"/g)].map((x) => x[1]);
        return json(res, 200, { sections, shots, readme: { bytes: readme.length, heads: [...readme.matchAll(/^##\s+(.+)$/gm)].map((x) => x[1]) } });
      }
      const file = p.startsWith("/shots/") ? join(ROOT, p) : join(PUB, p);
      if (!file.startsWith(ROOT) || p.includes("..") || !existsSync(file) || !extname(file) || extname(file) === ".html") return html(res, "404.html", {}, 404);
      return send(res, 200, readFileSync(file), TYPES[extname(file)] ?? "application/octet-stream", url.searchParams.has("v") ? IMMUTABLE_CACHE : "no-cache");
    }

    if (req.method === "POST") {
      const b = await body(req);
      const t = now();
      const mem = shop.memberByKey(req.headers["x-member-key"]);
      const demo = mem ? !!mem.demo : b.demo === true || isTest(req);
      if (p === "/api/quote") {
        const priced = priceCart(b.lines);
        if (!priced.ok) return err(res, 422, priced.zh, priced.en);
        const q = shop.quote(mem ?? null, priced.subtotal, { coupon: typeof b.coupon === "string" ? b.coupon : null, blocks: b.blocks === "max" ? "max" : Number(b.blocks ?? 0) }, t);
        return json(res, 200, q);
      }
      if (p === "/api/order") {
        if (limited(req, "order", ORDERS_PER_MINUTE_PER_IP)) return err(res, 429, "下单太频繁了，请稍等一会儿。", "Too many orders — please wait a moment.");
        const r = shop.placeOrder(t, { lines: b.lines, m: mem ?? null, coupon: typeof b.coupon === "string" ? b.coupon : null, blocks: b.blocks === "max" ? "max" : Number(b.blocks ?? 0), mode: b.mode === "take" ? "take" : "dine", src: "phone", demo, test: isTest(req) });
        if (!r.ok) return err(res, 422, r.zh, r.en);
        save(shop);
        return json(res, 200, { order: orderView(r.order), claim: r.order.claim, member: mem ? me(mem) : null });
      }
      if (p === "/api/join") {
        if (limited(req, "join", JOINS_PER_MINUTE_PER_IP)) return err(res, 429, "太频繁了，请稍等一会儿。", "Too many requests — please wait.");
        const taps = Number.isInteger(b.taps) && b.taps >= 0 && b.taps < MAX_REPORTED_TAPS ? b.taps : null;
        const key = typeof req.headers["x-member-key"] === "string" && shop.memberByKey(req.headers["x-member-key"]) ? String(req.headers["x-member-key"]) : undefined;
        const r = shop.join(t, { key, claim: typeof b.claim === "string" ? b.claim.slice(0, 40) : undefined, taps, src: b.src === "after-order" ? "after-order" : "member-tab", demo });
        save(shop);
        return json(res, 200, { key: r.key, member: me(r.member), claimed: r.claimed ? orderView(r.claimed) : null, rejoined: r.rejoined, ms: Date.now() - t });
      }
      if (p === "/api/unsub") {
        const r = unsub(b.token, "unsub-link");
        if (!r) return err(res, 404, "退订链接无效", "Invalid unsubscribe link");
        return json(res, 200, { ok: true, ch: r.msg.ch, changed: r.changed, member: me(r.member) });
      }
      if (p === "/api/sms/inbound") {
        const r = shop.smsReply(String(b.phone ?? "").slice(0, 20), String(b.text ?? "").slice(0, 40), t);
        save(shop);
        return json(res, 200, r);
      }
      if (p.startsWith("/api/me/")) {
        if (!mem) return err(res, 401, "请先加入会员", "Please join first");
        if (p === "/api/me/leave") { shop.leave(mem, t); save(shop); return json(res, 200, { member: me(mem) }); }
        if (p === "/api/me/consent") {
          if (!(CHANNELS as readonly string[]).includes(b.ch)) return err(res, 400, "没有这种提醒方式", "No such reminder channel");
          if (typeof b.on !== "boolean") return err(res, 400, "请说明是开还是关", "Say on or off");
          const r = shop.setConsent(mem, b.ch as Channel, b.on, t, b.on ? "member" : "member-off", typeof b.phone === "string" ? b.phone.slice(0, 20) : undefined);
          if (!r.ok) return err(res, 422, r.zh, r.en);
          save(shop);
          return json(res, 200, { member: me(mem), changed: r.changed });
        }
        if (p === "/api/me/birthday") {
          const r = shop.setBirthday(mem, String(b.mmdd ?? ""), t);
          if (!r.ok) return err(res, 422, r.zh, r.en);
          save(shop);
          return json(res, 200, { member: me(mem), coupon: r.coupon });
        }
      }
      if (p === "/api/staff/login") {
        const r = pinCheck(req, b.pin);
        if (r === "locked") return err(res, 429, "PIN 错太多次了，请一分钟后再试。", "Too many wrong PINs — try again in a minute.");
        if (r === "bad") return err(res, 403, "PIN 不对。", "Wrong PIN.");
        return json(res, 200, { k: staffToken() });
      }
      if (p.startsWith("/api/admin/")) {
        if (!staffOk(req.headers["x-staff-key"])) return err(res, 401, "请先输入店员 PIN", "Please enter the staff PIN first");
        const bdemo = b.demo === true || isTest(req);
        if (p === "/api/admin/audience") {
          const list = audience(String(b.audience), t, bdemo);
          if (!list) return err(res, 400, "没有这个名单", "No such list");
          return json(res, 200, { ...preview(list, t), kind: AUD[String(b.audience)].kind });
        }
        if (p === "/api/admin/send") {
          let ids: string[];
          let kind: MsgKind;
          let custom: L10n | undefined;
          if (Array.isArray(b.members)) { ids = b.members.slice(0, MAX_MEMBERS_PER_SEND).map((x: unknown) => String(x).slice(0, 40)); kind = "comeback"; }
          else if (typeof b.member === "string") { ids = [b.member]; kind = (["comeback", "birthday", "points", "custom"] as const).includes(b.kind) ? b.kind : "comeback"; }
          else {
            const list = audience(String(b.audience), t, bdemo);
            if (!list) return err(res, 400, "没有这个名单", "No such list");
            ids = list.map((x) => x.id); kind = AUD[String(b.audience)].kind;
          }
          if (typeof b.custom === "string" && b.custom.trim()) {
            const txt = b.custom.trim();
            if (txt.length > RULES.customMaxLen) return err(res, 422, `提醒最多 ${RULES.customMaxLen} 个字`, `Reminders are at most ${RULES.customMaxLen} characters`);
            kind = "custom"; custom = { zh: txt, en: txt };
          }
          const r = shop.campaign(t, kind, ids, { audience: Array.isArray(b.members) ? `list:${ids.length}` : typeof b.member === "string" ? `one:${b.member}` : String(b.audience), by: bdemo ? "judge" : "owner", custom, demo: bdemo, channel: b.channel });
          save(shop);
          const reasons: Record<string, number> = {};
          for (const x of r.results) if (!x.r.ok) reasons[x.r.reason] = (reasons[x.r.reason] ?? 0) + 1;
          return json(res, 200, { campaign: r.campaign, sent: r.campaign.sent, blocked: r.campaign.blocked, reasons, results: r.results.slice(0, 50).map((x) => ({ m: x.m, ch: x.ch, ok: x.r.ok, reason: x.r.ok ? null : x.r.reason, msg: x.r.ok ? msgView(x.r.msg) : null })) });
        }
        if (p === "/api/admin/counter") {
          const m2 = shop.byCode.get(String(b.code ?? "").trim());
          if (!m2) return err(res, 404, "没有这个会员码", "No member with that code");
          if (m2.status !== "active") return err(res, 422, "这位会员已退会", "This member has left");
          const fen = Math.round(Number(b.amount) * 100);
          if (!/^\d{1,4}(\.\d{1,2})?$/.test(String(b.amount ?? "").trim()) || fen < 1 || fen > MAX_COUNTER_BILL_FEN) return err(res, 422, "金额要在 0.01 到 1000 元之间", "Amount must be 0.01 to 1000 yuan");
          const want = { coupon: typeof b.coupon === "string" ? b.coupon : null, blocks: b.blocks === "max" ? ("max" as const) : Number(b.blocks ?? 0) };
          if (b.confirm !== true) {
            const q = shop.quote(m2, fen, want, t);
            return json(res, 200, { quote: q, member: memberRow(shop, m2, readFilters(new URLSearchParams(), t), t) });
          }
          const r = shop.placeOrder(t, { lines: null, subtotal: fen, m: m2, coupon: want.coupon, blocks: want.blocks, src: "counter", demo: !!m2.demo || bdemo, test: isTest(req) });
          if (!r.ok) return err(res, 422, r.zh, r.en);
          save(shop);
          return json(res, 200, { order: orderView(r.order), balance: shop.balance(m2.id, t) });
        }
        if (p === "/api/admin/reset-demo") { shop = stripDemo(shop); saveNow(shop); return json(res, 200, { ok: true, members: shop.members.size }); }
      }
      if (p === "/api/judge/scenario") return json(res, 200, judgeScenario());
      if (p === "/api/judge/birthday") return json(res, 200, judgeBirthday());
      if (p === "/api/judge/fuzz") { const n = Math.max(10, Math.min(3000, Math.floor(Number(b.n)) || 500)); return json(res, 200, judgeFuzz(n, Number(b.seed) || Date.now() % 1e9)); }
    }
    return err(res, 404, "页面不存在", "Not found");
  } catch (e: any) {
    if (e?.status === 413) return err(res, 413, "内容太长了，请缩短后再试。", "That's too long — please shorten it.");
    if (e?.status === 400) return err(res, 400, "请求格式不对。", "Malformed request.");
    console.error(p, e);
    if (!res.headersSent) return err(res, 500, "出错了，请再试一次。", "Something went wrong — please try again.");
  }
});
setInterval(() => { if (shop.issueAllBirthdays(now()).length) save(shop); }, BIRTHDAY_CHECK_INTERVAL_MS).unref();
shop.issueAllBirthdays(now());
server.listen(PORT, () => console.log(`loyal-21 on :${PORT}, public ${BASE}, members ${shop.members.size}, orders ${shop.orders.length}, demo PIN ${DEMO_PIN}`));
