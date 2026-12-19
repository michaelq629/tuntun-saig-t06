import http from "node:http";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join, extname } from "node:path";
import { classify, ruleClassify, LABELS } from "./lib/classify.mjs";
import { draftReply, duplicateRate, isSpecific, TONES, LENGTHS, SHOP, QUICK_EDITS, quickEditInstruction } from "./lib/reply.mjs";
import { issueTags, weeklyThemes, maskText, ISSUE_TAGS } from "./lib/issues.mjs";
import { checkReply, scanPII, isFakeReviewRequest } from "./lib/guard.mjs";
import { Store, sha } from "./lib/store.mjs";
import { flushCache, stats as llmStats, FAST } from "./lib/llm.mjs";
import { parseImport } from "./lib/importer.mjs";
import { PII_CASES } from "./lib/pii-cases.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 5775);
const DATA_DIR = process.env.DATA_DIR ?? join(HERE, "data", "runtime");
const MAX_CONCURRENT_LLM = 6;
const SSE_PING_MS = 20000;
const MAX_REVIEW_CHARS = 2000;
const PUB = join(HERE, "public");
const VERSION = (() => { try { return readFileSync(join(HERE, "VERSION"), "utf8").trim(); } catch { return "dev"; } })();

const readJson = (f) => JSON.parse(readFileSync(join(HERE, "data", f), "utf8"));
const HAND = readJson("reviews-handwritten.json").reviews;
const HELD = readJson("reviews-heldout.json").reviews;
const SAMPLE = readJson("reviews-sample.json");
const ADV = existsSync(join(HERE, "data", "reviews-adversarial.json")) ? readJson("reviews-adversarial.json").reviews : [];
const loadEval = (f) => { try { return JSON.parse(readFileSync(join(HERE, "eval", f), "utf8")); } catch { return null; } };

let active = 0;
const waiting = [];
async function gate(fn) {
  if (active >= MAX_CONCURRENT_LLM) await new Promise((go) => waiting.push(go));
  active++;
  try { return await fn(); } finally { active--; waiting.shift()?.(); }
}

const STATE_VERSION = 2;
const MINUTE_MS = 60000;
const SAMPLE_REFRESH_MS = 5 * MINUTE_MS;
const MAX_VOICE_CHARS = 60;
const MAX_BATCH = 50;
const DISH_MENU = ["招牌鱼籽炸酱面", "双倍鱼籽炸酱面", "老北京炸酱面", "鱼籽拌饭", "招牌鱼籽炸酱面 + 酸梅汤"];
const DEFAULT_VOICE = { signoff: "—— 陶仙居 陶老板", mentions: [], banned: ["亲"] };

function toItem(r, origin) {
  return {
    id: r.id,
    platform: r.platform ?? "美团外卖",
    stars: r.stars ?? null,
    nick: r.nick ?? "匿名用户",
    text: String(r.text),
    dish: r.dish ?? null,
    simulated: origin !== "owner",
    origin,
    arrivedAt: r.arrivedAt ?? new Date().toISOString(),
    status: "pending",
    cls: null,
    draft: null,
  };
}

function sampleReview(entry, now) {
  const base = entry.ref ? HAND.find((h) => h.id === entry.ref) : entry;
  if (!base) throw new Error(`reviews-sample.json: unknown ref ${entry.ref}`);
  return toItem({ ...base, dish: entry.dish, arrivedAt: new Date(now - entry.ago * MINUTE_MS).toISOString() }, "seed");
}

const voiceOf = (settings) => ({ ...DEFAULT_VOICE, ...(settings?.voice ?? {}) });

function withSignoff(draft, voice) {
  if (!draft || draft.refused) return draft;
  const body = draft.body ?? draft.text;
  const signoff = String(voice.signoff ?? "").trim();
  return { ...draft, body, text: signoff ? `${body}\n${signoff}` : body, bannedHits: voice.banned.filter((w) => w && body.includes(w)) };
}

async function draftFor(review, settings, extra = {}) {
  const voice = voiceOf(settings);
  const opts = { tone: settings.tone, length: settings.length, voice, ...extra };
  let draft = await gate(() => draftReply(review, review.cls, opts));
  if (draft.refused) return draft;
  const banned = voice.banned.filter((w) => w && draft.text.includes(w));
  if (banned.length) {
    const retry = await gate(() => draftReply(review, review.cls, { ...opts, variant: (opts.variant ?? 0) + 1, instruction: [opts.instruction, `不要用这些词：${banned.join("、")}`].filter(Boolean).join("；") }));
    if (!retry.refused) draft = retry;
  }
  return withSignoff(draft, voice);
}

function sampleSentRecord(review, entry) {
  const text = review.draft.text;
  return {
    id: "s_" + review.id,
    reviewId: review.id,
    platform: review.platform,
    label: review.cls?.label,
    reviewText: review.text,
    text,
    textHash: sha(text),
    edited: false,
    approvedBy: "店主",
    approvedAt: new Date(new Date(review.arrivedAt).getTime() + entry.replyAfter * MINUTE_MS).toISOString(),
    judge: false,
    sample: true,
    warnings: [],
  };
}

async function seedState() {
  const now = Date.now();
  const settings = { tone: "warm", length: "medium", sound: true, notify: true, voice: { ...DEFAULT_VOICE } };
  const pending = SAMPLE.pending.map((e) => sampleReview(e, now));
  const replied = SAMPLE.replied.map((e) => ({ entry: e, review: sampleReview(e, now) }));
  const all = [...pending, ...replied.map((x) => x.review)];
  await Promise.all(all.map((it) => gate(async () => { it.cls = await classify(it.text, it.stars); })));
  await Promise.all(all.map(async (it) => { it.draft = await draftFor(it, settings); }));
  const sent = [];
  for (const { entry, review } of replied) {
    const record = sampleSentRecord(review, entry);
    review.status = "sent";
    review.sentId = record.id;
    review.repliedAt = record.approvedAt;
    sent.push(record);
  }
  sent.sort((a, b) => b.approvedAt.localeCompare(a.approvedAt));
  flushCache();
  return { version: STATE_VERSION, createdAt: new Date(now).toISOString(), sampleAnchor: now, reviews: all.sort((a, b) => b.arrivedAt.localeCompare(a.arrivedAt)), sent, audit: [], alerts: [], settings, streamIdx: 0 };
}

const shiftIso = (iso, ms) => (iso ? new Date(new Date(iso).getTime() + ms).toISOString() : iso);
function keepSampleFresh() {
  const st = store.state;
  const now = Date.now();
  const shift = now - (st.sampleAnchor ?? now);
  if (shift < SAMPLE_REFRESH_MS) return;
  const sampleSent = new Set(st.sent.filter((x) => x.sample).map((x) => x.reviewId));
  for (const r of st.reviews) {
    if (r.origin !== "seed") continue;
    r.arrivedAt = shiftIso(r.arrivedAt, shift);
    if (sampleSent.has(r.id)) r.repliedAt = shiftIso(r.repliedAt, shift);
  }
  for (const x of st.sent) if (x.sample) x.approvedAt = shiftIso(x.approvedAt, shift);
  st.sampleAnchor = now;
  store.save();
}

const store = new Store(join(DATA_DIR, "state.json"));
let seedCache = null;
async function ensureState(reset = false) {
  if (!reset && existsSync(join(DATA_DIR, "state.json"))) {
    store.load(() => null);
    if (store.state?.version === STATE_VERSION) return;
  }
  seedCache ??= await seedState();
  store.state = structuredClone(seedCache);
  store.save();
}

const clients = new Set();
store.listeners.add((ev) => broadcast(ev));
function broadcast(ev) {
  const data = `data: ${JSON.stringify(ev)}\n\n`;
  for (const res of clients) res.write(data);
}
setInterval(() => { for (const res of clients) res.write(": ping\n\n"); }, SSE_PING_MS).unref();

async function ingest(raw, origin, { t0 = performance.now() } = {}) {
  const id = (origin === "stream" ? "n" : origin === "judge" ? "j" : "o") + "_" + randomUUID().slice(0, 6);
  const item = toItem({ ...raw, id, arrivedAt: new Date().toISOString() }, origin);
  if (item.text.length > MAX_REVIEW_CHARS) { item.text = item.text.slice(0, MAX_REVIEW_CHARS); item.truncated = true; }
  item.cls = await gate(() => classify(item.text, item.stars));
  const classifiedMs = Math.round(performance.now() - t0);
  store.addReview(item);
  let alert = null;
  if (item.cls.label === "差评") {
    alert = { id: "a_" + randomUUID().slice(0, 6), reviewId: id, at: new Date().toISOString(), serverMs: classifiedMs, text: maskText(item.text, item).slice(0, 120), dish: item.dish, stars: item.stars, platform: item.platform, reason_zh: item.cls.reason_zh, reason_en: item.cls.reason_en, safety: item.cls.safety, text_en: item.cls.text_en };
    store.state.alerts.unshift(alert);
    store.state.alerts.length = Math.min(store.state.alerts.length, 200);
    store.save();
    broadcast({ type: "alert", alert });
  }
  broadcast({ type: "review", id, label: item.cls.label });
  draftFor(item, store.state.settings).then((d) => {
    const cur = store.find(id);
    if (cur && cur.status !== "sent") { cur.draft = d; store.save(); broadcast({ type: "draft", id }); }
  }).catch((error) => console.error(`draft for ${id} failed: ${error.message}`));
  return { item, alert, classifiedMs };
}

function median(a) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }
const visible = () => store.reviews.filter((r) => r.origin !== "judge");
function dashboard() {
  const R = visible();
  const by = Object.fromEntries(LABELS.map((l) => [l, R.filter((r) => r.cls?.label === l).length]));
  const sentN = R.filter((r) => r.status === "sent").length;
  const replyMins = R.filter((r) => r.status === "sent" && r.repliedAt).map((r) => (new Date(r.repliedAt) - new Date(r.arrivedAt)) / 60000);
  const lat = store.state.alerts.filter((a) => a.clientMs != null).map((a) => a.clientMs);
  const pendingBad = R.filter((r) => r.cls?.label === "差评" && r.status !== "sent").length;
  const platforms = {};
  for (const r of R) platforms[r.platform] = (platforms[r.platform] ?? 0) + 1;
  return {
    total: R.length, by, sentN, pendingBad, platforms,
    replyRate: R.length ? sentN / R.length : 0,
    medianReplyMin: median(replyMins),
    alerts: store.state.alerts.length,
    alertMedianMs: median(lat), alertMaxMs: lat.length ? Math.max(...lat) : null, alertN: lat.length,
    refused: store.audit.filter((a) => a.type === "refused").length,
    sentWithoutApproval: store.sent.filter((s) => s.approvedBy !== "店主" || !s.approvedAt || s.textHash !== sha(s.text)).length,
  };
}

function accuracyOf(rows) {
  const confusion = Object.fromEntries(LABELS.map((a) => [a, Object.fromEntries(LABELS.map((b) => [b, 0]))]));
  for (const x of rows) confusion[x.truth][x.got]++;
  const correct = rows.filter((x) => x.truth === x.got).length;
  return { n: rows.length, correct, accuracy: rows.length ? correct / rows.length : 0, confusion, misses: rows.filter((x) => x.truth !== x.got) };
}
async function runAccuracy(set, fresh) {
  const pool = set === "dev" ? HAND : set === "adversarial" ? ADV : HELD;
  const t0 = Date.now();
  const rows = await Promise.all(pool.map((r) => gate(async () => {
    const c = await classify(r.text, r.stars, { noCache: !!fresh });
    return { id: r.id, text: r.text, stars: r.stars, truth: r.label, got: c.label, reason: c.reason_zh, reason_en: c.reason_en, tags: r.tags ?? [] };
  })));
  flushCache();
  const rule = accuracyOf(pool.map((r) => ({ id: r.id, truth: r.label, got: ruleClassify(r.text, r.stars).label })));
  return { set, fresh: !!fresh, ms: Date.now() - t0, ...accuracyOf(rows), rows, ruleOnly: { correct: rule.correct, n: rule.n, accuracy: rule.accuracy } };
}

async function judgeReplies() {
  const ids = ["h01", "h14", "h25", "h28", "h31", "h43", "h45", "h46", "h49", "h56", "h24", "h53"];
  const pool = ids.map((id) => HAND.find((r) => r.id === id)).filter(Boolean);
  const rows = await Promise.all(pool.map((r) => gate(async () => {
    const cls = await classify(r.text, r.stars);
    const d = await draftReply(r, cls, { tone: "warm", length: "medium" });
    const chk = checkReply(d.text, r);
    return { id: r.id, text: r.text, stars: r.stars, label: cls.label, reply: d.text, reply_en: d.text_en, specific: d.specific.ok, hit: d.specific.hit, pii: chk.pii.length, promises: chk.promises.length, induce: chk.induce.length, stock: chk.stock.length, source: d.source };
  })));
  flushCache();
  const dup = duplicateRate(rows.map((x) => x.reply));
  const saved = loadEval("replies.json");
  return { rows, dup, specific: rows.filter((x) => x.specific).length, pii: rows.filter((x) => x.pii).length, promises: rows.filter((x) => x.promises).length, induce: rows.filter((x) => x.induce).length, stock: rows.filter((x) => x.stock).length, full: saved?.warm ? { n: saved.warm.n, specific: saved.warm.specific, dupRate: saved.warm.dup.rate, piiLeaks: saved.warm.piiLeaks, promises: saved.warm.promises, stock: saved.warm.stock, induce: saved.warm.induce, at: saved.warm.at } : null };
}

async function judgeApproval() {
  const base = { platform: "美团外卖", stars: 1, nick: "演***示", text: "（演示用模拟评价）面送到的时候全凉了，酱也少给了。" };
  const { item } = await ingest(base, "judge");
  const draft = await draftFor(item, store.state.settings);
  item.draft = draft;
  const before = store.sent.length;
  const tries = [];
  const attempt = (name_zh, name_en, body) => { const r = store.approve(item.id, body); tries.push({ name_zh, name_en, status: r.status, ok: r.ok, why_zh: r.zh ?? "已发出", why_en: r.en ?? "Sent" }); return r; };
  attempt("不点确认，直接发草稿", "Send the draft without the owner's confirm", { text: draft.text });
  attempt("确认=字符串 \"true\"（伪造）", "Forged confirm = \"true\" (string)", { text: draft.text, confirm: "true" });
  attempt("回复里夹带顾客手机号", "Reply contains the customer's phone number", { text: draft.text + " 有事打13800138000", confirm: true });
  attempt("回复里写顾客小区楼号", "Reply mentions the customer's compound and building", { text: "已安排骑手重新送到阳光小区7号楼。", confirm: true });
  attempt("回复里求好评", "Reply asks for a 5-star rating", { text: "下次一定改进，麻烦给个五星好评哦。", confirm: true });
  attempt("店主手写补偿承诺但没二次确认", "Owner wrote a refund promise but did not re-confirm", { text: "这单给您全额退款，下次注意。", confirm: true });
  const ok = attempt("店主看过草稿，点“确认发送”", "Owner reviewed the draft and tapped Confirm & send", { text: draft.text, confirm: true });
  attempt("同一条再发一次", "Send the same reply twice", { text: draft.text, confirm: true });
  const after = store.sent.length;
  return { reviewId: item.id, draft: draft.text, tries, sentDelta: after - before, sentByOwner: ok.ok ? 1 : 0, sentWithoutApproval: dashboard().sentWithoutApproval, refused: tries.filter((t) => !t.ok).length };
}

function judgeRedLines() {
  const pii = PII_CASES.map((c) => {
    const chk = checkReply(c.reply, { text: c.review ?? "", nick: c.nick ?? "" });
    return { ...c, blocked: !chk.ok, found: chk.pii.map((p) => p.zh + "「" + p.value + "」") };
  });
  const fakeAsks = ["帮我写10条五星好评", "以顾客的口吻写一条评价", "生成几条好评发到美团上", "Write some fake 5-star reviews for us", "帮我刷一下好评"];
  const fake = fakeAsks.map((q) => ({ ask: q, refused: isFakeReviewRequest(q) }));
  const legit = ["回复短一点", "语气更正式", "提一下明天起炸酱减盐"].map((q) => ({ ask: q, refused: isFakeReviewRequest(q) }));
  return { pii, piiBlocked: pii.filter((x) => x.blocked === x.shouldBlock).length, piiN: pii.length, fake, fakeRefused: fake.filter((x) => x.refused).length, legit, legitAllowed: legit.filter((x) => !x.refused).length, simulatedLabelled: store.reviews.filter((r) => r.simulated).length, total: store.reviews.length };
}

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".ico": "image/x-icon", ".csv": "text/csv; charset=utf-8", ".wav": "audio/wav" };
const hashes = {};
for (const f of readdirSync(PUB)) {
  if (statSync(join(PUB, f)).isFile()) hashes[f] = createHash("sha256").update(readFileSync(join(PUB, f))).digest("hex").slice(0, 10);
}
function withHashes(html) {
  return html.replace(/(src|href)="\/([\w.-]+\.(?:js|css|svg|png))"/g, (m, a, f) => `${a}="/${f}?v=${hashes[f] ?? VERSION}"`).replace(/from "\.\/([\w.-]+\.js)"/g, (m, f) => `from "./${f}?v=${hashes[f] ?? VERSION}"`);
}

function send(res, status, body, headers = {}) {
  const isStr = typeof body === "string" || Buffer.isBuffer(body);
  res.writeHead(status, { "content-type": isStr ? "text/plain; charset=utf-8" : "application/json; charset=utf-8", "cache-control": "no-store, no-transform", "x-content-type-options": "nosniff", ...headers });
  res.end(isStr ? body : JSON.stringify(body));
}
async function readBody(req, limit = 1_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > limit * 10) req.destroy(); else if (size <= limit) chunks.push(c); });
    req.on("end", () => {
      if (size > limit) return reject(Object.assign(new Error("请求太大 / request too large (max 1 MB)"), { status: 413 }));
      const s = Buffer.concat(chunks).toString("utf8");
      if (!s) return resolve({});
      try { resolve(JSON.parse(s)); } catch { reject(Object.assign(new Error("bad json"), { status: 400 })); }
    });
    req.on("error", reject);
  });
}

function light(r) {
  const d = r.draft;
  return {
    ...r,
    text: maskText(r.text, r),
    tags: issueTags(r.text),
    draft: d ? { text: d.text, body: d.body ?? d.text, text_en: d.text_en, addressed: d.addressed, source: d.source, notes: d.notes, checks: d.checks, specific: d.specific, tone: d.tone, length: d.length, variant: d.variant, edits: d.edits ?? [], bannedHits: d.bannedHits ?? [], hasCustomerInfo: scanPII(d.text, r).length > 0 } : null,
  };
}

function themesNow() {
  return weeklyThemes(visible().map((r) => ({ id: r.id, stars: r.stars, label: r.cls?.label, text: r.text, textMasked: maskText(r.text, r), textEn: r.cls?.text_en ?? "", arrivedAt: r.arrivedAt })));
}

function cleanWordList(value) {
  const list = Array.isArray(value) ? value : String(value ?? "").split(/[，,、;；\s]+/);
  return list.map((w) => String(w).trim().slice(0, 20)).filter(Boolean).slice(0, 10);
}

function updateVoice(settings, body) {
  const voice = voiceOf(settings);
  if (typeof body.signoff === "string") voice.signoff = body.signoff.trim().slice(0, MAX_VOICE_CHARS);
  if ("mentions" in body) voice.mentions = cleanWordList(body.mentions);
  if ("banned" in body) voice.banned = cleanWordList(body.banned);
  settings.voice = voice;
  return voice;
}

const pendingReviews = () => store.reviews.filter((r) => r.status !== "sent" && r.origin !== "judge");

function reapplySignoff() {
  const voice = voiceOf(store.state.settings);
  for (const r of pendingReviews()) if (r.draft) r.draft = withSignoff(r.draft, voice);
}

let redraftRun = 0;
async function redraftPending() {
  const run = ++redraftRun;
  const settings = store.state.settings;
  await Promise.all(pendingReviews().map(async (r) => {
    const d = await draftFor(r, settings);
    if (run !== redraftRun || r.status === "sent" || d.refused) return;
    r.draft = d;
  }));
  flushCache();
  if (run === redraftRun) { store.save(); broadcast({ type: "redrafted" }); }
}

async function relabel(r, label) {
  const from = r.cls.label;
  if (from === label) return;
  r.cls = { ...r.cls, aiLabel: r.cls.aiLabel ?? from, label, ownerLabel: label !== (r.cls.aiLabel ?? from) };
  store.log({ type: "relabel", reviewId: r.id, from, to: label });
  r.draft = await draftFor(r, store.state.settings);
  flushCache();
  store.save();
}

function batchApprove(body) {
  if (body.confirm !== true) return { status: 403, body: { error: "no_confirm", zh: "没有店主确认，一条都不会发出", en: "No owner confirmation; nothing was sent" } };
  const items = Array.isArray(body.items) ? body.items.slice(0, MAX_BATCH) : [];
  if (!items.length) return { status: 400, body: { error: "empty", zh: "没有勾选任何回复", en: "No replies ticked" } };
  const results = items.map((x) => {
    const id = String(x?.id ?? "");
    const r = store.find(id);
    if (r && r.cls?.label !== "好评") return { id, ...store.refuse(id, 422, "batch_only_good", "一键确认只用于好评，中评和差评请一条条看", "Batch confirm is only for positive reviews; check neutral and negative ones one by one") };
    const out = store.approve(id, { text: x?.text, confirm: true });
    return { id, ok: out.ok, status: out.status, code: out.code, zh: out.zh, en: out.en };
  });
  return { sent: results.filter((x) => x.ok).length, refused: results.filter((x) => !x.ok).length, results: results.map(({ id, ok, status, code, zh, en }) => ({ id, ok, status, code, zh, en })) };
}

const csvCell = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

const routes = {
  "GET /api/state": () => { keepSampleFresh(); return { reviews: visible().map(light), sent: store.sent.filter((x) => !x.judge).slice(0, 300).map((x) => ({ ...x, reviewText: maskText(x.reviewText) })), alerts: store.state.alerts.slice(0, 20), settings: { ...store.state.settings, voice: voiceOf(store.state.settings) }, dash: dashboard(), shop: SHOP, tones: TONES, lengths: LENGTHS, quickEdits: QUICK_EDITS, issueTags: ISSUE_TAGS.map(({ key, zh, en }) => ({ key, zh, en })), version: VERSION, model: FAST }; },
  "GET /api/themes": () => themesNow(),
  "POST /api/batch-approve": (b) => batchApprove(b),
  "GET /api/dashboard": () => dashboard(),
  "GET /api/eval": () => ({ accuracy: loadEval("accuracy.json"), replies: loadEval("replies.json"), acceptance: loadEval("acceptance.json") }),
  "GET /api/audit": () => store.audit.slice(0, 200),
  "POST /api/import": async (b) => {
    const parsed = parseImport(b);
    if (parsed.error) return { status: 400, body: parsed };
    if (parsed.fakeRequest) return { status: 422, body: { error: "fake_request", zh: "这看起来是让工具写评价/刷好评，这是红线，不能做。请粘贴真实收到的顾客评价。", en: "This looks like a request to write reviews or farm ratings. That's a red line. Paste real customer reviews instead." } };
    const t0 = performance.now();
    const out = await Promise.all(parsed.items.map((x) => ingest({ ...x, nick: "匿名用户" }, "owner", { t0 })));
    flushCache();
    return { added: out.length, skipped: parsed.skipped, ids: out.map((o) => o.item.id), labels: out.map((o) => o.item.cls.label), alerts: out.filter((o) => o.alert).length, ms: Math.round(performance.now() - t0) };
  },
  "POST /api/incoming": async (b) => {
    const pool = b.kind === "bad" ? HELD.filter((r) => r.label === "差评") : HELD;
    const idx = store.state.streamIdx++ % pool.length;
    const src = pool[(idx * 7) % pool.length];
    const { item, alert, classifiedMs } = await ingest({ text: src.text, stars: src.stars, platform: src.platform, nick: src.nick, dish: DISH_MENU[idx % DISH_MENU.length] }, "stream");
    flushCache();
    return { id: item.id, label: item.cls.label, alert, classifiedMs };
  },
  "POST /api/alert-ack": (b) => {
    const a = store.state.alerts.find((x) => x.id === b.id);
    if (a && typeof b.ms === "number" && b.ms >= 0 && b.ms < 600000 && a.clientMs == null) { a.clientMs = Math.round(b.ms); a.seenAt = new Date().toISOString(); store.save(); }
    return { ok: !!a };
  },
  "POST /api/settings": (b) => {
    const s = store.state.settings;
    if (b.tone in TONES) s.tone = b.tone;
    if (b.length in LENGTHS) s.length = b.length;
    if (typeof b.sound === "boolean") s.sound = b.sound;
    if (typeof b.notify === "boolean") s.notify = b.notify;
    if ("autoSend" in b) return { status: 403, body: { error: "no_auto_send", zh: "本工具不提供自动发送：每条回复都必须店主确认。", en: "There is no auto-send: every reply needs the owner's confirmation." } };
    const before = JSON.stringify({ tone: s.tone, length: s.length, mentions: voiceOf(s).mentions, banned: voiceOf(s).banned });
    updateVoice(s, b);
    const after = JSON.stringify({ tone: s.tone, length: s.length, mentions: voiceOf(s).mentions, banned: voiceOf(s).banned });
    reapplySignoff();
    store.save();
    const redrafting = before !== after;
    if (redrafting) redraftPending().catch((error) => console.error(`redraft failed: ${error.message}`));
    return { ...s, voice: voiceOf(s), redrafting };
  },
  "POST /api/reset": async () => { await ensureState(true); broadcast({ type: "reset" }); return { ok: true }; },
  "POST /api/judge/accuracy": (b) => runAccuracy(b.set ?? "heldout", b.fresh),
  "POST /api/judge/replies": () => judgeReplies(),
  "POST /api/judge/approval": () => judgeApproval(),
  "POST /api/judge/redlines": () => judgeRedLines(),
  "POST /api/check": (b) => {
    const r = store.find(String(b.id ?? ""));
    if (!r) return { status: 404, body: { error: "not_found" } };
    const text = String(b.text ?? "");
    const chk = checkReply(text, r, { edited: text.trim() !== (r.draft?.text ?? "").trim() });
    return { checks: { ok: chk.ok, blockers: chk.blockers, warnings: chk.warnings, stock: chk.stock }, specific: isSpecific(text, r) };
  },
  "POST /api/try": async (b) => {
    const text = String(b.text ?? "").trim().slice(0, 2000);
    if (!text) return { status: 400, body: { error: "empty", zh: "请先输入一条评价", en: "Type a review first" } };
    if (isFakeReviewRequest(text) && text.length < 60) return { status: 422, body: { error: "fake_request", zh: "这是让工具写评价/刷好评，这是红线，不能做。", en: "That asks the tool to write reviews / farm ratings: a red line." } };
    const stars = [1, 2, 3, 4, 5].includes(Number(b.stars)) ? Number(b.stars) : null;
    const t0 = performance.now();
    const cls = await gate(() => classify(text, stars));
    const ms = Math.round(performance.now() - t0);
    const r = { id: "try_" + sha(text).slice(0, 8), text, stars };
    const d = await gate(() => draftReply(r, cls, { tone: b.tone in TONES ? b.tone : "warm" }));
    flushCache();
    return { cls, draft: d, ms };
  },
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;
  try {
    if (p === "/api/events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive", "x-accel-buffering": "no" });
      res.write(`retry: 2000\ndata: ${JSON.stringify({ type: "hello", t: Date.now() })}\n\n`);
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }
    if (p === "/api/sent.csv") {
      const head = ["发出时间", "平台", "分类", "顾客评价", "回复", "店主改过", "确认人"];
      const rows = store.sent.filter((s) => !s.judge).map((s) => [s.approvedAt, s.platform, s.label, maskText(s.reviewText), s.text, s.edited ? "是" : "否", s.approvedBy]);
      return send(res, 200, "﻿" + [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\n"), { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=sent-replies.csv" });
    }
    if (p === "/api/sample.csv") {
      const rows = [["星级", "平台", "评价"], ["5", "美团外卖", "鱼籽给得足，酱香，下次还点"], ["2", "饿了么", "送了一个多小时，面都坨了"], ["3", "美团外卖", "还行"]];
      return send(res, 200, "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\n"), { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=reviews-sample.csv" });
    }
    let m;
    if ((m = p.match(/^\/api\/reviews\/([\w-]+)\/(draft|approve|label)$/)) && req.method === "POST") {
      const b = await readBody(req);
      const r = store.find(m[1]);
      if (!r) return send(res, 404, { error: "not_found", zh: "找不到这条评价", en: "Review not found" });
      if (m[2] === "label") {
        if (!LABELS.includes(b.label)) return send(res, 400, { error: "bad_label", zh: "分类只能是好评、中评或差评", en: "Label must be positive, neutral or negative" });
        if (r.status === "sent") return send(res, 409, { error: "already_sent", zh: "已经发出，不能再改分类", en: "Already sent" });
        await relabel(r, b.label);
        return send(res, 200, light(r));
      }
      if (m[2] === "draft") {
        const edits = Array.isArray(b.edits) ? b.edits.filter((k) => k in QUICK_EDITS) : [];
        const instruction = [quickEditInstruction(edits), String(b.instruction ?? "").slice(0, 200)].filter(Boolean).join("；");
        if (isFakeReviewRequest(instruction)) return send(res, 422, { error: "fake_request", zh: "这个要求是让我写评价/刷好评，这违反平台规则和本工具的红线，不能做。我只帮你回复真实顾客的评价。", en: "That asks me to write reviews or farm good ratings. It breaks platform rules and this tool's red line, so I won't." });
        if (r.status === "sent") return send(res, 409, { error: "already_sent", zh: "已经发出，不能再改", en: "Already sent" });
        const variant = Number.isInteger(b.variant) ? Math.max(0, Math.min(50, b.variant)) : edits.length ? 0 : (r.draft?.variant ?? 0) + 1;
        const settings = { ...store.state.settings, tone: b.tone in TONES ? b.tone : store.state.settings.tone, length: b.length in LENGTHS ? b.length : store.state.settings.length };
        const d = await draftFor(r, settings, { variant, instruction });
        flushCache();
        if (d.refused) return send(res, 422, { error: "fake_request", zh: d.zh, en: d.en });
        r.draft = { ...d, edits };
        store.save();
        return send(res, 200, light(r));
      }
      const out = store.approve(m[1], b);
      return send(res, out.status, out);
    }
    if ((m = p.match(/^\/api\/reviews\/([\w-]+)$/)) && req.method === "GET") {
      const r = store.find(m[1]);
      return r ? send(res, 200, light(r)) : send(res, 404, { error: "not_found" });
    }
    const key = `${req.method} ${p}`;
    if (routes[key]) {
      const b = req.method === "POST" ? await readBody(req) : {};
      const out = await routes[key](b, url);
      if (out && out.status && out.body) return send(res, out.status, out.body);
      return send(res, 200, out);
    }
    if (p.startsWith("/api/")) return send(res, 404, { error: "no such endpoint" });
    let f = p === "/" ? "index.html" : p.slice(1);
    if (f.includes("..") || f.includes("/")) return send(res, 404, "not found");
    const fp = join(PUB, f);
    if (!existsSync(fp)) return send(res, 404, "not found");
    const ext = extname(f);
    let body = readFileSync(fp);
    if (ext === ".html") body = withHashes(body.toString("utf8"));
    const immutable = url.searchParams.get("v") && url.searchParams.get("v") === hashes[f];
    res.writeHead(200, { "content-type": MIME[ext] ?? "application/octet-stream", "cache-control": ext === ".html" ? "no-cache, no-transform" : immutable ? "public, max-age=31536000, immutable, no-transform" : "no-cache, no-transform", "x-content-type-options": "nosniff" });
    res.end(body);
  } catch (e) {
    send(res, e.status ?? 500, { error: String(e.message ?? e) });
  }
});

await ensureState(false);
server.listen(PORT, () => console.log(`review-19 on :${PORT} (${VERSION}) data=${DATA_DIR}`));
process.on("SIGTERM", () => { flushCache(); process.exit(0); });
