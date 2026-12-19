import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { serveDl } from "./dl.ts";
import * as OpenCC from "opencc-js";
import { buildSchedule, validateSchedule, plannedHours, weekDates, toMin, toHHMM, rateFor, DAYS, type Cafe, type Staff, type Shift, type Day } from "./src/scheduler.ts";
import { buildWorkbook, buildViewWorkbook, PURPOSES, type Purpose } from "./src/xlsx.ts";
import { validateSpec, ruleSpec, runView, viewPrompt, isExample } from "./public/views.js";
import { DICT } from "./public/i18n.js";
import { paySheet, clockIn, clockOut, type Entry } from "./src/pay.ts";
import { staffForWeek, gapsFrom, candidatesFor, fillGaps, problemsFor, shiftKey, mondayOf, inWeek, sortShifts, type Availability, type Block, type StaffRequest, type Window } from "./src/roster.ts";
import { understand, checkModelAnswer, addDays, type Understood } from "./src/assist.ts";
import { callGrok, callGrokView } from "./src/model.ts";
import { commandByRules, checkCommand, commandPrompt, inPart, ACTION_EXAMPLES, type Cmd } from "./src/command.ts";

const ROOT = new URL(".", import.meta.url).pathname;
const PORT = Number(process.env.PORT ?? 5734);
const STATE_FILE = process.env.CAFE_STATE ?? `${ROOT}.state/state.json`;
const ADMIN_PIN = process.env.CAFE_ADMIN_PIN ?? "2026";
const WHISPER = process.env.CAFE_WHISPER ?? "http://127.0.0.1:8910/inference";
const cafe: Cafe & { weeklyBudget: number } = JSON.parse(readFileSync(`${ROOT}data/cafe.json`, "utf8"));
const baseStaff: Staff[] = JSON.parse(readFileSync(`${ROOT}data/staff.json`, "utf8")).staff;

const hits = new Map<string, number[]>();
let globalHits: number[] = [];
function allowModel(req: IncomingMessage) {
  const now = Date.now();
  const who = String(req.headers["cf-connecting-ip"] ?? req.socket.remoteAddress ?? "?").trim();
  const mine = (hits.get(who) ?? []).filter((t) => now - t < 60_000);
  globalHits = globalHits.filter((t) => now - t < 60_000);
  if (mine.length >= 20 || globalHits.length >= 300) return false;
  mine.push(now);
  globalHits.push(now);
  hits.set(who, mine);
  if (hits.size > 5000) hits.delete(hits.keys().next().value!);
  return true;
}

const toSimplified = OpenCC.Converter({ from: "tw", to: "cn" });
// 只接受浏览器录音的几种容器，并把格式写死给 ffmpeg：
// 不让 ffmpeg 自动识别格式，否则上传一个播放列表文件就能让它去读本机文件或访问网址。
function audioFormat(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b.readUInt32BE(0) === 0x1a45dfa3) return "matroska"; // webm / mkv (Chrome, Firefox)
  if (b.toString("latin1", 0, 4) === "OggS") return "ogg";
  if (b.toString("latin1", 4, 8) === "ftyp") return "mov"; // mp4 / m4a (Safari)
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WAVE") return "wav";
  return null;
}
async function transcribe(audio: Buffer): Promise<string> {
  const fmt = audioFormat(audio);
  if (!fmt) throw new Error("unsupported audio format");
  const dir = mkdtempSync(`${tmpdir()}/cafe34-stt-`);
  try {
    writeFileSync(`${dir}/in`, audio);
    await new Promise<void>((ok, bad) => execFile("/usr/bin/ffmpeg", ["-loglevel", "error", "-y", "-protocol_whitelist", "file", "-f", fmt, "-i", `${dir}/in`, "-t", "15", "-ar", "16000", "-ac", "1", "-f", "wav", `${dir}/x.wav`], { timeout: 10_000 }, (e) => (e ? bad(e) : ok())));
    const form = new FormData();
    form.append("file", new Blob([readFileSync(`${dir}/x.wav`)], { type: "audio/wav" }), "x.wav");
    form.append("response_format", "json");
    form.append("language", "auto");
    const r = await fetch(WHISPER, { method: "POST", body: form, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(`whisper ${r.status}`);
    const text = String(((await r.json()) as { text?: string }).text ?? "").replace(/\[[^\]]*\]|\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
    return toSimplified(text);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
async function readRaw(req: IncomingMessage, max: number): Promise<Buffer | null> {
  const parts: Buffer[] = [];
  let n = 0;
  for await (const chunk of req) {
    n += chunk.length;
    if (n > max) return null;
    parts.push(chunk as Buffer);
  }
  return Buffer.concat(parts);
}

interface State {
  monday: string; entries: Entry[]; trained: Record<string, string[]>; shifts: Shift[]; builtAt: string;
  requests: StaffRequest[]; blocks: Block[]; availability: Record<string, Availability>; seq: number;
}

function shanghaiNow(now = new Date()) {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: cafe.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: cafe.timezone, hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
  return { date, time, day: DAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7] as Day, monday: mondayOf(date) };
}

const staffNow = (st: State): Staff[] => baseStaff.map((s) => {
  const t = { ...s, training: [...new Set([...s.training, ...(st.trained[s.id] ?? [])])], availability: st.availability[s.id] ?? s.availability };
  return { ...t, hourlyRate: rateFor(t, cafe) };
});
const weekStaff = (st: State, monday: string) => staffForWeek(staffNow(st), {}, st.blocks, monday);
const weekShifts = (st: State, monday: string) => st.shifts.filter(inWeek(monday));
const mondays = (st: State) => [st.monday, addDays(st.monday, 7)];
const started = (sh: Shift, now = shanghaiNow()) => sh.date < now.date || (sh.date === now.date && sh.start <= now.time);

function seedEntries(st: State) {
  const inOff = [-3, 0, 2, -1, 4, 1];
  const outOff = [2, 0, -1, 5, 0, 3];
  const now = Date.now();
  const firstPast = new Set<string>();
  st.shifts.filter(inWeek(st.monday)).forEach((sh, i) => {
    let start = Date.parse(`${sh.date}T${sh.start}:00+08:00`) + inOff[i % 6] * 60_000;
    const end = Date.parse(`${sh.date}T${sh.end}:00+08:00`) + outOff[i % 6] * 60_000;
    if (!(end < now && sh.date !== shanghaiNow().date)) return;
    const first = !firstPast.has(sh.staffId);
    firstPast.add(sh.staffId);
    if (first && sh.staffId === "s16") return;
    if (first && sh.staffId === "s10") start = Date.parse(`${sh.date}T${sh.start}:00+08:00`) + 12 * 60_000;
    const entry: Entry = { id: `seed${i}`, staffId: sh.staffId, kind: "shift", start: new Date(start).toISOString(), end: new Date(end).toISOString() };
    if (first && sh.staffId === "s07") delete entry.end;
    st.entries.push(entry);
  });
  st.entries.push({ id: "seedT1", staffId: "s15", kind: "training", moduleId: "safety", start: `${st.monday}T14:00:00+08:00`, end: `${st.monday}T14:32:00+08:00` });
}

function seedHistory(st: State) {
  const firstOfMonth = `${shanghaiNow().date.slice(0, 8)}01`;
  const inOff = [-4, -2, 0, 1, -3, 2, -1];
  const outOff = [1, 3, 0, 4, 2, -1, 6];
  let i = 0;
  for (let m = mondayOf(firstOfMonth); m < st.monday; m = addDays(m, 7)) {
    for (const sh of buildSchedule(weekStaff(st, m), cafe, m).shifts) {
      if (sh.date < firstOfMonth) continue;
      const start = Date.parse(`${sh.date}T${sh.start}:00+08:00`) + inOff[i % 7] * 60_000;
      const end = Date.parse(`${sh.date}T${sh.end}:00+08:00`) + outOff[i % 7] * 60_000;
      st.entries.push({ id: `hist${i++}`, staffId: sh.staffId, kind: "shift", start: new Date(start).toISOString(), end: new Date(end).toISOString() });
    }
  }
}

function seedRequests(st: State) {
  const next = addDays(st.monday, 7);
  const nextShifts = weekShifts(st, next);
  const at = (d: number) => addDays(next, d);
  const ask = (staffId: string, u: Understood, note: string, hoursAgo: number) => {
    const p = resolve(st, staffId, u, shanghaiNow(new Date(Date.now() - hoursAgo * 3_600_000)));
    if (!p.ok) return null;
    return createRequest(st, staffId, p.proposal, note, new Date(Date.now() - hoursAgo * 3_600_000));
  };
  const taken: string[] = [];
  const pickWith = (d: number, after: string, u: (sh: Shift) => Understood, note: string, hoursAgo: number) => {
    for (const sh of nextShifts.filter((x) => x.date === at(d) && x.start >= after && !taken.includes(x.staffId))) {
      const r = ask(sh.staffId, u(sh), note, hoursAgo);
      if (!r) continue;
      if (suggestionsFor(st, r).length) { taken.push(sh.staffId); return r; }
      st.requests.splice(st.requests.indexOf(r), 1);
    }
    return null;
  };
  const ZH_DAY = "一二三四五六日";
  for (const d of [2, 3, 1, 4]) if (pickWith(d, "12:00", (sh) => ({ intent: "drop", date: sh.date, part: "afternoon" }), `我下周${ZH_DAY[d]}下午有课，帮我换个班`, 5)) break;
  pickWith(0, "13:00", (sh) => ({ intent: "early", date: sh.date, minutes: 60 }), "下周一我得提前一小时走，家里有点事", 3);
  const used = (id: string) => nextShifts.filter((x) => x.staffId === id).reduce((n, x) => n + x.minutes, 0);
  const light = staffNow(st).filter((s) => !taken.includes(s.id)).sort((a, b) => used(a.id) - used(b.id));
  for (const s of light) if (ask(s.id, { intent: "more", count: 2, period: "nextWeek" }, "我下周想多排两个班", 1)) break;
  const fri = pickWith(4, "07:30", (sh) => ({ intent: "leave", date: sh.date }), "下周五请一天假", 20);
  if (fri) decide(st, fri.id, true, undefined, new Date(Date.now() - 18 * 3_600_000));
}

function seed(): State {
  const { monday } = shanghaiNow();
  const st: State = { monday, entries: [], trained: {}, shifts: [], builtAt: new Date().toISOString(), requests: [], blocks: [], availability: {}, seq: 1 };
  for (const m of mondays(st)) st.shifts.push(...buildSchedule(weekStaff(st, m), cafe, m).shifts);
  sortShifts(st.shifts);
  seedHistory(st);
  seedEntries(st);
  seedRequests(st);
  return st;
}

function load(): State {
  if (existsSync(STATE_FILE)) {
    const st = JSON.parse(readFileSync(STATE_FILE, "utf8")) as State;
    if (Array.isArray(st.requests)) return st;
  }
  const st = seed();
  save(st);
  return st;
}
function save(st: State) {
  mkdirSync(STATE_FILE.replace(/\/[^/]+$/, ""), { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify(st, null, 1));
}
function rollWeek() {
  const monday = shanghaiNow().monday;
  if (monday === state.monday) return;
  state.monday = monday;
  state.shifts = state.shifts.filter((x) => x.date >= monday);
  const next = addDays(monday, 7);
  if (!state.shifts.some(inWeek(next))) state.shifts.push(...buildSchedule(weekStaff(state, next), cafe, next).shifts);
  sortShifts(state.shifts);
  save(state);
}

type Offer = Shift & { fromStaffId?: string };
type Proposal = { kind: StaffRequest["kind"]; date: string; shiftKeys: string[]; newEnd?: string; count?: number; offers?: Offer[]; weekMinutes?: number; capMinutes?: number };
type Resolved = { ok: true; proposal: Proposal } | { ok: false; code: string; date?: string; part?: string };
const PARTS: Record<string, [string, string]> = { morning: ["07:00", "12:00"], noon: ["11:00", "14:00"], afternoon: ["12:00", "18:00"], evening: ["17:00", "23:00"] };
const SLOT = 30;

function resolve(st: State, staffId: string, u: Understood, now = shanghaiNow()): Resolved {
  const mine = st.shifts.filter((x) => x.staffId === staffId);
  const onDate = (d: string) => mine.filter((x) => x.date === d);
  const lastDay = addDays(st.monday, 13);
  if (u.intent === "drop" || u.intent === "leave") {
    if (!u.date) return { ok: false, code: "need_date" };
    if (u.date < now.date || u.date > lastDay) return { ok: false, code: "date_out_of_range", date: u.date };
    let list = onDate(u.date);
    if (!list.length) return { ok: false, code: "no_shift_that_day", date: u.date };
    if (u.intent === "drop" && u.part) {
      const [a, b] = PARTS[u.part];
      list = list.filter((x) => x.start < b && a < x.end);
      if (!list.length) return { ok: false, code: "no_shift_in_part", date: u.date, part: u.part };
    }
    list = list.filter((x) => !started(x, now));
    if (!list.length) return { ok: false, code: "shift_started", date: u.date };
    return { ok: true, proposal: { kind: u.intent, date: u.date, shiftKeys: list.map(shiftKey) } };
  }
  if (u.intent === "early") {
    const date = u.date ?? now.date;
    const list = onDate(date).filter((x) => !(x.date === now.date && x.end <= now.time));
    if (!list.length) return { ok: false, code: "no_shift_that_day", date };
    const sh = list.find((x) => x.date === now.date && x.start <= now.time) ?? list.at(-1)!;
    const want = u.leaveAt ? toMin(u.leaveAt) : toMin(sh.end) - (u.minutes ?? 60);
    const newEnd = Math.floor(want / SLOT) * SLOT;
    if (newEnd >= toMin(sh.end)) return { ok: false, code: "not_earlier", date };
    if (newEnd - toMin(sh.start) < cafe.minShiftMinutes) {
      if (started(sh, now)) return { ok: false, code: "too_short_after", date };
      return { ok: true, proposal: { kind: "drop", date, shiftKeys: [shiftKey(sh)] } };
    }
    return { ok: true, proposal: { kind: "early", date, shiftKeys: [shiftKey(sh)], newEnd: toHHMM(newEnd) } };
  }
  if (u.intent === "more") {
    const monday = u.period === "nextWeek" ? addDays(st.monday, 7) : u.date ? mondayOf(u.date) : st.monday;
    if (!mondays(st).includes(monday)) return { ok: false, code: "date_out_of_range" };
    const shifts = weekShifts(st, monday);
    const ws = weekStaff(st, monday);
    const want = u.count ?? 1;
    const offers: Offer[] = fillGaps(ws, cafe, monday, shifts, { onlyStaffId: staffId, fromDate: addDays(now.date, 1), limit: want });
    let trial = [...shifts, ...offers];
    const load = (id: string) => trial.filter((x) => x.staffId === id).reduce((n, x) => n + x.minutes, 0);
    const holders = shifts.filter((x) => x.staffId !== staffId && x.date > now.date).sort((a, b) => load(b.staffId) - load(a.staffId) || a.date.localeCompare(b.date));
    for (const sh of holders) {
      if (offers.length >= want) break;
      if (offers.some((o) => o.date === sh.date) || load(sh.staffId) <= load(staffId) + sh.minutes) continue;
      const moved = trial.map((x) => (x === sh ? { ...sh, staffId } : x));
      if (problemsFor(ws, cafe, moved, staffId).length) continue;
      trial = moved;
      offers.push({ ...sh, staffId, fromStaffId: sh.staffId });
    }
    const me = ws.find((s) => s.id === staffId)!;
    const weekMinutes = shifts.filter((x) => x.staffId === staffId).reduce((n, x) => n + x.minutes, 0);
    const capMinutes = Math.min(me.maxWeeklyHours * 60, cafe.legalWeeklyMaxMinutes);
    if (!offers.length) return { ok: false, code: weekMinutes >= capMinutes ? "at_weekly_cap" : "no_open_slots" };
    return { ok: true, proposal: { kind: "more", date: monday, shiftKeys: [], count: u.count ?? 1, offers, weekMinutes, capMinutes } };
  }
  return { ok: false, code: "not_a_request" };
}

function createRequest(st: State, staffId: string, p: Proposal, note: string, at = new Date()): StaffRequest {
  const r: StaffRequest = { id: `r${st.seq++}`, staffId, kind: p.kind, date: p.date, status: "pending", shiftKeys: p.shiftKeys, note: note.slice(0, 120), createdAt: at.toISOString() };
  if (p.newEnd) r.newEnd = p.newEnd;
  if (p.offers) { r.offers = p.offers; r.count = p.count; }
  st.requests.unshift(r);
  return r;
}

function suggestionsFor(st: State, r: StaffRequest) {
  if (r.kind === "more") return [];
  const sh = st.shifts.find((x) => shiftKey(x) === r.shiftKeys[0] && x.staffId === r.staffId);
  if (!sh) return [];
  const monday = mondayOf(sh.date);
  const blocks = [...st.blocks, { staffId: r.staffId, date: sh.date, start: r.newEnd ?? sh.start, end: sh.end }];
  const ws = staffForWeek(staffNow(st), {}, blocks, monday);
  const slot = r.newEnd ? { ...sh, start: r.newEnd, minutes: toMin(sh.end) - toMin(r.newEnd), staffId: "" } : sh;
  const others = weekShifts(st, monday).filter((x) => shiftKey(x) !== shiftKey(sh));
  const base = r.newEnd ? [...others, { ...sh, end: r.newEnd, minutes: toMin(r.newEnd) - toMin(sh.start) }] : others;
  return candidatesFor(ws, cafe, base, slot, [r.staffId]).slice(0, 3).map((c) => c.staffId);
}

function decide(st: State, id: string, approve: boolean, replacementId?: string | null, at = new Date()): { ok: boolean; code?: string } {
  const r = st.requests.find((x) => x.id === id);
  if (!r) return { ok: false, code: "unknown_request" };
  if (r.status !== "pending") return { ok: false, code: "already_decided" };
  r.decidedAt = at.toISOString();
  if (!approve) { r.status = "rejected"; return { ok: true }; }
  if (r.kind === "more") {
    const monday = r.date;
    for (const offer of r.offers ?? []) {
      const shifts = weekShifts(st, monday);
      if (offer.fromStaffId) {
        const held = shifts.find((x) => shiftKey(x) === shiftKey(offer) && x.staffId === offer.fromStaffId);
        if (held && !problemsFor(weekStaff(st, monday), cafe, shifts.map((x) => (x === held ? { ...held, staffId: r.staffId } : x)), r.staffId).length) held.staffId = r.staffId;
        continue;
      }
      const covered = shifts.some((x) => x.date === offer.date && x.station === offer.station && x.start < offer.end && offer.start < x.end);
      if (covered || problemsFor(weekStaff(st, monday), cafe, [...shifts, offer], offer.staffId).length) continue;
      const { fromStaffId, ...plain } = offer;
      st.shifts.push(plain);
    }
    sortShifts(st.shifts);
    r.status = "approved";
    return { ok: true };
  }
  const chosen = r.shiftKeys.length === 1 ? replacementId : undefined;
  const pick = chosen === undefined ? suggestionsFor(st, r)[0] ?? null : chosen;
  for (const key of r.shiftKeys) {
    const sh = st.shifts.find((x) => shiftKey(x) === key && x.staffId === r.staffId);
    if (!sh) continue;
    const from = r.newEnd ?? sh.start;
    st.blocks.push({ staffId: r.staffId, date: sh.date, start: from, end: sh.end });
    const monday = mondayOf(sh.date);
    let replacement = r.shiftKeys.length === 1 ? pick : suggestionsFor(st, { ...r, shiftKeys: [key] })[0] ?? null;
    const freed: Shift = { ...sh, start: from, minutes: toMin(sh.end) - toMin(from) };
    if (r.newEnd) { sh.end = r.newEnd; sh.minutes = toMin(r.newEnd) - toMin(sh.start); } else st.shifts.splice(st.shifts.indexOf(sh), 1);
    if (replacement) {
      const trial = { ...freed, staffId: replacement };
      if (problemsFor(weekStaff(st, monday), cafe, [...weekShifts(st, monday), trial], replacement).length) replacement = null;
      else st.shifts.push(trial);
    }
    r.replacementId = replacement;
  }
  if (r.kind === "leave") st.blocks.push({ staffId: r.staffId, date: r.date, start: cafe.open, end: cafe.close });
  sortShifts(st.shifts);
  r.status = "approved";
  return { ok: true };
}

function setAvailability(st: State, staffId: string, raw: unknown) {
  if (!raw || typeof raw !== "object") return null;
  const out: Availability = {};
  for (const d of DAYS) {
    const list = (raw as Record<string, unknown>)[d];
    if (!Array.isArray(list)) continue;
    const ok = list.filter((w): w is Window => Array.isArray(w) && w.length === 2 && w.every((x) => typeof x === "string" && /^\d{2}:\d{2}$/.test(x)) && toMin(w[0]) < toMin(w[1]) && toMin(w[0]) >= toMin(cafe.open) && toMin(w[1]) <= toMin(cafe.close));
    if (ok.length) out[d] = ok.slice(0, 3);
  }
  st.availability[staffId] = out;
  const now = shanghaiNow();
  const conflicts: string[] = [];
  for (const m of mondays(st)) {
    const ws = weekStaff(st, m);
    for (const v of validateSchedule(ws, cafe, weekShifts(st, m))) {
      if (v.staffId !== staffId || v.rule !== "outside-availability") continue;
      const sh = st.shifts.find((x) => x.staffId === staffId && x.day === v.day && x.start === v.start && mondayOf(x.date) === m);
      if (!sh || started(sh, now) || st.requests.some((r) => r.status === "pending" && r.shiftKeys.includes(shiftKey(sh)))) continue;
      createRequest(st, staffId, { kind: "drop", date: sh.date, shiftKeys: [shiftKey(sh)] }, "可用时间已更改，这个班需要换人");
      conflicts.push(shiftKey(sh));
    }
  }
  return conflicts;
}

function bootstrap() {
  rollWeek();
  const staff = staffNow(state);
  const now = shanghaiNow();
  const weeks = mondays(state).map((m) => {
    const ws = weekStaff(state, m);
    const shifts = weekShifts(state, m);
    const plan = plannedHours(staff, shifts);
    return {
      monday: m, dates: weekDates(m), gaps: gapsFrom(cafe, m, shifts), violations: validateSchedule(ws, cafe, shifts), plan,
      plannedFen: plan.reduce((n, p) => n + p.payFen, 0), budgetFen: cafe.weeklyBudget * 100,
    };
  });
  return {
    cafe, staff, now, weeks, shifts: state.shifts, entries: state.entries, pay: paySheet(staff, state.entries),
    requests: state.requests.map((r) => ({ ...r, suggest: r.status === "pending" ? suggestionsFor(state, r) : [] })),
  };
}

const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", json: "application/json", svg: "image/svg+xml", png: "image/png" };
const PUBLIC = new Set(readdirSync(`${ROOT}public`));
const GUIDES: Record<string, string> = { "/guide/员工": "guide-staff.html", "/guide/店长": "guide-admin.html", "/guide/staff": "guide-staff.html", "/guide/admin": "guide-admin.html" };

function send(res: ServerResponse, code: number, body: unknown, type = "application/json; charset=utf-8") {
  res.writeHead(code, { "content-type": type, "cache-control": "no-store, no-transform", "cdn-cache-control": "no-store" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 20_000) throw new Error("body too large");
  }
  return raw ? JSON.parse(raw) : {};
}
const isAdmin = (req: IncomingMessage) => req.headers["x-admin-pin"] === ADMIN_PIN;
const sameOrigin = (req: IncomingMessage) => !req.headers.origin || new URL(req.headers.origin).host === req.headers.host;

async function specFor(question: string, useModel: boolean) {
  const staff = staffNow(state);
  if (useModel && question.trim() && !isExample(question)) {
    try {
      const v = validateSpec(await callGrokView(viewPrompt(question, staff, shanghaiNow().date)));
      if (v.ok) return { spec: v.spec, by: "model" };
    } catch (e) {
      console.error("view model", String(e).slice(0, 120));
    }
  }
  const r = ruleSpec(question, staff);
  return r ? { spec: validateSpec(r).spec, by: "rules" } : { spec: null, by: "none" };
}

function cmdDates() {
  const today = shanghaiNow().date;
  return mondays(state).flatMap((m) => Object.values(weekDates(m)) as string[]).filter((d) => d >= today);
}

function resolveCommand(c: Cmd) {
  if (c.action === "export") return { ok: true, action: { kind: "export", monday: state.monday } };
  if (c.action === "autofill") {
    const monday = mondays(state)[1] ?? state.monday;
    return { ok: true, action: { kind: "autofill", monday, gaps: gapsFrom(cafe, monday, weekShifts(state, monday)).length } };
  }
  if (c.action === "decide") {
    const r = state.requests.find((x) => x.status === "pending" && x.staffId === c.staffId && (!c.kind || x.kind === c.kind));
    return r ? { ok: true, action: { kind: "decide", id: r.id, approve: c.approve, staffId: r.staffId, reqKind: r.kind, date: r.date } } : { ok: false, code: "cmd_no_request" };
  }
  if (c.action === "unavailable") {
    const n = state.shifts.filter((x) => x.staffId === c.staffId && x.date === c.date).length;
    return { ok: true, action: { kind: "unavailable", staffId: c.staffId, date: c.date, n } };
  }
  const sh = state.shifts.find((x) => x.staffId === c.fromId && x.date === c.date && inPart(x.start, c.part));
  return sh ? { ok: true, action: { kind: "reassign", key: shiftKey(sh), fromId: c.fromId, toId: c.toId, date: sh.date, start: sh.start, end: sh.end, station: sh.station } } : { ok: false, code: "cmd_no_shift" };
}

async function commandFor(text: string, useModel: boolean) {
  const staff = staffNow(state);
  const today = shanghaiNow().date;
  const dates = cmdDates();
  const example = ACTION_EXAMPLES.includes(text.trim()) || isExample(text);
  if (useModel && text.trim() && !example) {
    try {
      const viewSys = viewPrompt(text, staff, today)[0].content;
      const raw = JSON.parse(await callGrokView(commandPrompt(text, staff, today, dates, viewSys)));
      if (raw?.type === "action") {
        const c = checkCommand(raw, staff, dates);
        if (c) return resolveCommand(c);
      } else if (raw?.type === "view") {
        const { type, ...spec } = raw;
        const v = validateSpec(spec);
        if (v.ok) return { ok: true, view: v.spec, by: "model" };
      }
    } catch (e) {
      console.error("command model", String(e).slice(0, 120));
    }
  }
  const c = commandByRules(text, staff, today);
  if (c && (c.action === "reassign" || c.action === "unavailable") && !dates.includes(c.date)) return { ok: false, code: "cmd_bad_date" };
  if (c) return resolveCommand(c);
  const r = ruleSpec(text, staff);
  return r ? { ok: true, view: validateSpec(r).spec, by: "rules" } : { ok: true, view: null };
}

async function handlePost(req: IncomingMessage, path: string, body: Record<string, unknown>) {
  const staff = staffNow(state);
  const who = typeof body.staffId === "string" ? staff.find((s) => s.id === body.staffId) : undefined;
  if (path === "/api/admin/login") return isAdmin(req) ? { ok: true } : { ok: false, code: "wrong_pin" };
  if (path === "/api/clock") {
    if (!who || !["in", "out"].includes(String(body.action))) return { ok: false, code: "bad_request" };
    return body.action === "out" ? clockOut(state.entries, who.id, new Date()) : clockIn(state.entries, who.id, new Date());
  }
  if (path === "/api/assist" || path === "/api/requests") {
    const text = typeof body.text === "string" ? body.text.trim().slice(0, 300) : "";
    if (!who || !text) return { ok: false, code: "bad_request" };
    const now = shanghaiNow();
    const myShifts = state.shifts.filter((x) => x.staffId === who.id && x.date >= now.date).map(({ date, start, end }) => ({ date, start, end }));
    const u = path === "/api/requests" ? checkModelAnswer(JSON.stringify(body.understood ?? null), now.date) : await understand(text, { today: now.date, myShifts }, allowModel(req) ? callGrok : null);
    if (!u) return { ok: false, code: "bad_request" };
    if (["pay", "next", "week", "clockIn", "clockOut", "none"].includes(u.intent)) return path === "/api/assist" ? { ok: true, understood: u } : { ok: false, code: "not_a_request" };
    const r = resolve(state, who.id, u, now);
    if (!r.ok) return { ...r, understood: u };
    if (path === "/api/assist") return { ok: true, understood: u, proposal: r.proposal };
    return { ok: true, request: createRequest(state, who.id, r.proposal, text) };
  }
  if (path === "/api/requests/cancel") {
    const r = state.requests.find((x) => x.id === body.id && x.staffId === who?.id && x.status === "pending");
    if (!r) return { ok: false, code: "unknown_request" };
    state.requests.splice(state.requests.indexOf(r), 1);
    return { ok: true };
  }
  if (path === "/api/availability") {
    if (!who) return { ok: false, code: "bad_request" };
    const conflicts = setAvailability(state, who.id, body.availability);
    return conflicts ? { ok: true, conflicts } : { ok: false, code: "bad_request" };
  }
  if (!isAdmin(req)) return { ok: false, code: "wrong_pin" };
  if (path === "/api/admin/command") return commandFor(String(body.text ?? "").slice(0, 200), allowModel(req));
  if (path === "/api/admin/unavailable") {
    const to = staff.find((s) => s.id === body.staffId);
    const date = typeof body.date === "string" && cmdDates().includes(body.date) ? body.date : null;
    if (!to || !date) return { ok: false, code: "bad_request" };
    const monday = mondayOf(date);
    state.blocks.push({ staffId: to.id, date, start: cafe.open, end: cafe.close });
    const removed = state.shifts.filter((x) => x.staffId === to.id && x.date === date);
    state.shifts = state.shifts.filter((x) => !removed.includes(x));
    let refilled = 0;
    for (const sh of removed) {
      const gap = gapsFrom(cafe, monday, weekShifts(state, monday)).find((g) => g.date === sh.date && g.station === sh.station && g.start <= sh.start && g.end >= sh.end);
      if (!gap) continue;
      const added = fillGaps(weekStaff(state, monday), cafe, monday, weekShifts(state, monday), { gap });
      state.shifts.push(...added);
      if (added.length) refilled++;
    }
    sortShifts(state.shifts);
    return { ok: true, removed: removed.length, refilled };
  }
  if (path === "/api/admin/view") return { ok: true, ...(await specFor(String(body.question ?? "").slice(0, 200), allowModel(req))) };
  if (path === "/api/admin/decide") return decide(state, String(body.id), body.approve === true, typeof body.replacementId === "string" ? body.replacementId : body.replacementId === null ? null : undefined);
  if (path === "/api/admin/assign") {
    const sh = state.shifts.find((x) => shiftKey(x) === body.key);
    const to = body.staffId === null ? null : staff.find((s) => s.id === body.staffId);
    if (!sh || to === undefined) return { ok: false, code: "bad_request" };
    const monday = mondayOf(sh.date);
    if (to === null) { state.shifts.splice(state.shifts.indexOf(sh), 1); return { ok: true }; }
    const problems = problemsFor(weekStaff(state, monday), cafe, [...weekShifts(state, monday).filter((x) => x !== sh), { ...sh, staffId: to.id }], to.id);
    if (problems.length) return { ok: false, code: "rule_broken", rules: [...new Set(problems.map((p) => p.rule))] };
    sh.staffId = to.id;
    return { ok: true };
  }
  if (path === "/api/admin/fill-gap") {
    const g = body.gap as { date?: string; station?: string; start?: string; end?: string } | undefined;
    const to = staff.find((s) => s.id === body.staffId);
    if (!g || !to || typeof g.date !== "string" || !mondays(state).includes(mondayOf(g.date))) return { ok: false, code: "bad_request" };
    const monday = mondayOf(g.date);
    const gap = gapsFrom(cafe, monday, weekShifts(state, monday)).find((x) => x.date === g.date && x.station === g.station && x.start === g.start);
    if (!gap) return { ok: false, code: "bad_request" };
    const added = fillGaps(weekStaff(state, monday), cafe, monday, weekShifts(state, monday), { onlyStaffId: to.id, gap });
    if (!added.length) return { ok: false, code: "no_fit" };
    state.shifts.push(...added);
    sortShifts(state.shifts);
    return { ok: true, added: added.length };
  }
  if (path === "/api/admin/autofill") {
    const monday = typeof body.monday === "string" && mondays(state).includes(body.monday) ? body.monday : state.monday;
    const now = shanghaiNow();
    const added = fillGaps(weekStaff(state, monday), cafe, monday, weekShifts(state, monday), { fromDate: monday === state.monday ? addDays(now.date, 1) : monday });
    if (body.dryRun === true) {
      const left = gapsFrom(cafe, monday, [...weekShifts(state, monday), ...added]).length;
      return { ok: true, preview: added, left };
    }
    state.shifts.push(...added);
    sortShifts(state.shifts);
    return { ok: true, added: added.length };
  }
  if (path === "/api/reset") {
    const forwarded = ["x-forwarded-for", "cf-connecting-ip", "cf-ray", "forwarded", "x-real-ip"].some((h) => req.headers[h]);
    if (forwarded || !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "")) return { ok: false, code: "forbidden" };
    state = seed();
    return { ok: true };
  }
  return { ok: false, code: "not_found" };
}

function candidatesQuery(q: URLSearchParams) {
  const key = q.get("key");
  const sh = key ? state.shifts.find((x) => shiftKey(x) === key) : undefined;
  const date = sh?.date ?? q.get("date") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !mondays(state).includes(mondayOf(date))) return [];
  const monday = mondayOf(date);
  const ws = weekStaff(state, monday);
  const shifts = weekShifts(state, monday);
  if (sh) return candidatesFor(ws, cafe, shifts, sh).map((c) => c.staffId);
  const gap = gapsFrom(cafe, monday, shifts).find((g) => g.date === date && g.station === q.get("station") && g.start === q.get("start"));
  if (!gap) return [];
  return ws.filter((s) => fillGaps(ws, cafe, monday, shifts, { onlyStaffId: s.id, gap, limit: 1 }).length).map((s) => s.id);
}

let state = load();

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://x");
    const path = decodeURIComponent(url.pathname);
    // 演示视频：/dl/demo-34.html 与 mp4（cafe-34/dl/，不进仓库，支持 Range）
    if ((req.method === "GET" || req.method === "HEAD") && path.startsWith("/dl/") && serveDl(req, res, ROOT + "dl", path.slice(4))) return;
    if (req.method === "GET" && path === "/api/bootstrap") return send(res, 200, bootstrap());
    if (req.method === "GET" && path === "/api/candidates") return send(res, 200, { ok: true, staffIds: candidatesQuery(url.searchParams) });
    if (req.method === "GET" && path === "/api/report.xlsx") {
      const q = url.searchParams;
      const purpose = (PURPOSES as readonly string[]).includes(q.get("purpose") ?? "") ? (q.get("purpose") as Purpose) : "pay";
      const lang = q.get("lang") === "en" ? "en" : "zh";
      const monday = mondays(state).includes(q.get("monday") ?? "") ? q.get("monday")! : state.monday;
      const week = weekDates(monday);
      const { buffer } = await buildWorkbook({ purpose, lang, staff: staffNow(state), cafe, shifts: state.shifts, gaps: gapsFrom(cafe, monday, weekShifts(state, monday)), entries: state.entries, from: week.mon, to: week.sun, station: "all", status: "all" });
      res.writeHead(200, {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="cafe-${purpose}-${week.mon}_${week.sun}.xlsx"`,
        "cache-control": "no-store, no-transform",
      });
      return res.end(buffer);
    }
    if (req.method === "GET" && path === "/api/view.xlsx") {
      const v = validateSpec(url.searchParams.get("spec") ?? "");
      if (!v.ok) return send(res, 400, { ok: false, code: "bad_request" });
      const lang = url.searchParams.get("lang") === "en" ? "en" : "zh";
      const dict = (DICT as Record<string, Record<string, string>>)[lang];
      const view = runView(v.spec, bootstrap(), { lang, label: (k: string) => dict[k] ?? k });
      res.writeHead(200, {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="cafe-view.xlsx"; filename*=UTF-8''${encodeURIComponent(view.title)}.xlsx`,
        "cache-control": "no-store, no-transform",
      });
      return res.end(await buildViewWorkbook(view));
    }
    if (req.method === "POST" && path === "/api/stt") {
      if (!sameOrigin(req)) return send(res, 403, { ok: false, code: "forbidden" });
      if (!allowModel(req)) return send(res, 200, { ok: false, code: "busy" });
      const audio = await readRaw(req, 2 * 1024 * 1024);
      if (!audio) return send(res, 200, { ok: false, code: "too_big" });
      if (!audio.length) return send(res, 200, { ok: true, text: "" });
      try {
        return send(res, 200, { ok: true, text: await transcribe(audio) });
      } catch (e) {
        console.error("stt", String(e).slice(0, 200));
        return send(res, 200, { ok: false, code: "stt_failed" });
      }
    }
    if (req.method === "POST" && path.startsWith("/api/")) {
      if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return send(res, 415, { ok: false, code: "bad_request" });
      if (!sameOrigin(req)) return send(res, 403, { ok: false, code: "forbidden" });
      let body: Record<string, unknown>;
      try { body = await readJson(req); } catch { return send(res, 400, { ok: false, code: "bad_request" }); }
      if (!body || typeof body !== "object" || Array.isArray(body)) return send(res, 400, { ok: false, code: "bad_request" });
      const result = (await handlePost(req, path, body)) as { ok: boolean; code?: string };
      if (result.ok) save(state);
      const status = result.ok ? 200 : result.code === "wrong_pin" ? 401 : result.code === "not_found" ? 404 : 409;
      return send(res, status, { ...result, data: bootstrap() });
    }
    if (req.method === "GET") {
      const name = GUIDES[path] ?? (path === "/" ? "index.html" : path.slice(1));
      if (!PUBLIC.has(name)) return send(res, 404, "未找到这个页面。Page not found.", "text/plain; charset=utf-8");
      return send(res, 200, readFileSync(`${ROOT}public/${name}`), TYPES[name.split(".").pop()!] ?? "application/octet-stream");
    }
    send(res, 405, { ok: false, code: "method" });
  } catch (err) {
    console.error(err);
    send(res, 500, { ok: false, code: "server_error" });
  }
});

server.listen(PORT, () => console.log(`Order #34 café scheduler on http://localhost:${PORT}  (state: ${STATE_FILE})`));
