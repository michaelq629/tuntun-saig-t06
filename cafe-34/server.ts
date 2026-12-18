// Order #34 server: plain node:http, static page plus a small JSON API. Port 5734.
// Run from app/: node --import tsx cafe-34/server.ts
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import * as OpenCC from "opencc-js";
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { buildSchedule, validateSchedule, plannedHours, weekDates, neededMinutesPerDay, robotsFor, rateFor, DAYS, type Cafe, type Staff, type Shift, type Gap, type Day } from "./src/scheduler.ts";
import { resolveIntent, type Call } from "./src/intent.ts";
import { buildWorkbook, PURPOSES, type Purpose } from "./src/xlsx.ts";
import { paySheet, clockIn, clockOut, startTraining, finishTraining, yuan, hoursText, type Entry } from "./src/pay.ts";

const ROOT = new URL(".", import.meta.url).pathname;
const PORT = Number(process.env.PORT ?? 5734);
const STATE_FILE = process.env.CAFE_STATE ?? `${ROOT}.state/state.json`;
const cafe: Cafe = JSON.parse(readFileSync(`${ROOT}data/cafe.json`, "utf8"));
const baseStaff: Staff[] = JSON.parse(readFileSync(`${ROOT}data/staff.json`, "utf8")).staff;

// Language model for commands. The key file is re-read on every call (it is refreshed elsewhere) and never logged.
const XAI_TOKEN_FILE = process.env.XAI_TOKEN_FILE ?? "/home/michael/tuntun-public/data/xai-token";
const INTENT_MODEL = process.env.CAFE_INTENT_MODEL ?? "grok-4.20-0309-non-reasoning";
const callModel: Call = async (messages) => {
  if (process.env.CAFE_LLM === "off") throw new Error("model off");
  const r = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${readFileSync(XAI_TOKEN_FILE, "utf8").trim()}` },
    body: JSON.stringify({ model: INTENT_MODEL, messages, temperature: 0, max_tokens: 150, response_format: { type: "json_object" } }),
    signal: AbortSignal.timeout(4000),
  });
  if (!r.ok) throw new Error(`model ${r.status}`);
  const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
  return j.choices?.[0]?.message?.content ?? "";
};

// Spending guard for the model: per visitor 20 commands a minute, everyone together 300 a minute. Over the limit the
// page simply uses its fixed phrases. Visitors are told apart by the tunnel's client-IP header.
const hits = new Map<string, number[]>();
let globalHits: number[] = [];
function allowModel(req: IncomingMessage) {
  const now = Date.now();
  // Only the tunnel's own header (Cloudflare overwrites it); x-forwarded-for can be set by anyone.
  const who = String(req.headers["cf-connecting-ip"] ?? req.socket.remoteAddress ?? "?").trim();
  const mine = (hits.get(who) ?? []).filter((t) => now - t < 60_000);
  globalHits = globalHits.filter((t) => now - t < 60_000);
  if (mine.length >= 20 || globalHits.length >= 300) return false;
  mine.push(now);
  globalHits.push(now);
  hits.set(who, mine);
  if (hits.size > 5000) hits.delete(hits.keys().next().value!); // drop the oldest visitor, keep the rest
  return true;
}
// Speech to text on this machine: ffmpeg -> 16 kHz mono wav -> local Whisper server (whisper-stt unit).
const WHISPER = process.env.CAFE_WHISPER ?? "http://127.0.0.1:8910/inference";
const toSimplified = OpenCC.Converter({ from: "tw", to: "cn" });
async function transcribe(audio: Buffer): Promise<string> {
  const dir = mkdtempSync(`${tmpdir()}/cafe34-stt-`);
  try {
    writeFileSync(`${dir}/in`, audio);
    await new Promise<void>((ok, bad) => execFile("/usr/bin/ffmpeg", ["-loglevel", "error", "-y", "-i", `${dir}/in`, "-t", "10", "-ar", "16000", "-ac", "1", "-f", "wav", `${dir}/x.wav`], { timeout: 15_000 }, (e) => (e ? bad(e) : ok())));
    const form = new FormData();
    form.append("file", new Blob([readFileSync(`${dir}/x.wav`)], { type: "audio/wav" }), "x.wav");
    form.append("response_format", "json");
    form.append("language", "auto");
    const r = await fetch(WHISPER, { method: "POST", body: form, signal: AbortSignal.timeout(25_000) });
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

// Hours as people say them: 13 小时 34 分 / 13 h 34 min.
const spoken = (min: number, lang: "zh" | "en") => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return lang === "zh" ? `${h} 小时${m ? ` ${m} 分` : ""}` : `${h} h${m ? ` ${m} min` : ""}`;
};
const TAB_IDS = ["shifts", "clock", "training", "schedule", "pay", "assumptions", "sop"];

// The choices a manager makes before building the schedule (rule 13). Defaults are the café's normal rules.
interface Options { peakRobot: boolean; maxDailyHours: number; minShiftHours: number; maxShiftHours: number }
const DEFAULT_OPTIONS: Options = { peakRobot: true, maxDailyHours: 4, minShiftHours: 1, maxShiftHours: 4 };
function effective(o: Options = DEFAULT_OPTIONS): Cafe {
  return {
    ...cafe,
    stations: o.peakRobot ? cafe.stations : cafe.stations.filter((s) => !s.hours),
    maxDailyMinutes: o.maxDailyHours * 60,
    minShiftMinutes: o.minShiftHours * 60,
    maxShiftMinutes: Math.min(o.maxShiftHours, o.maxDailyHours) * 60,
  };
}
interface State { monday: string; entries: Entry[]; trained: Record<string, string[]>; shifts: Shift[]; gaps: Gap[]; builtAt: string; options?: Options }

// ---- dates in the café's time zone ----
function shanghaiDate(d: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: cafe.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
function today(now = new Date()) {
  const date = shanghaiDate(now);
  const dow = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = Monday
  const monday = new Date(Date.parse(`${date}T00:00:00Z`) - dow * 86_400_000).toISOString().slice(0, 10);
  return { date, day: DAYS[dow] as Day, monday };
}

// ---- state ----
// Training finished in the app counts at once, and so does the pay rate that follows from it.
const staffNow = (st: State): Staff[] => baseStaff.map((s) => {
  const t = { ...s, training: [...new Set([...s.training, ...(st.trained[s.id] ?? [])])] };
  return { ...t, hourlyRate: rateFor(t, cafe) };
});

function seed(): State {
  const { monday } = today();
  const st: State = { monday, entries: [], trained: {}, shifts: [], gaps: [], builtAt: new Date().toISOString() };
  Object.assign(st, buildSchedule(staffNow(st), effective(), monday), { options: { ...DEFAULT_OPTIONS } });
  // Sample time records for shifts that already ended this week (small, made-up early/late minutes), plus three
  // realistic problems so the manager dashboard has something to show: one late clock-in (s10, 12 min), one shift
  // with no clock record (s16) and one clock-in that was never clocked out (s07). All sample data.
  const inOff = [-3, 0, 2, -1, 4, 1];
  const outOff = [2, 0, -1, 5, 0, 3];
  const now = Date.now();
  const firstPast = new Set<string>();
  st.shifts.forEach((sh, i) => {
    let start = Date.parse(`${sh.date}T${sh.start}:00+08:00`) + inOff[i % 6] * 60_000;
    const end = Date.parse(`${sh.date}T${sh.end}:00+08:00`) + outOff[i % 6] * 60_000;
    if (!(end < now && sh.day !== today().day)) return;
    const first = !firstPast.has(sh.staffId);
    firstPast.add(sh.staffId);
    if (first && sh.staffId === "s16") return; // no clock record at all
    if (first && sh.staffId === "s10") start = Date.parse(`${sh.date}T${sh.start}:00+08:00`) + 12 * 60_000; // 12 min late
    const entry: Entry = { id: `seed${i}`, staffId: sh.staffId, kind: "shift", start: new Date(start).toISOString(), end: new Date(end).toISOString() };
    if (first && sh.staffId === "s07") delete entry.end; // forgot to clock out
    st.entries.push(entry);
  });
  // One finished online training session (Gao Shihan, safety module) from Monday.
  st.entries.push({ id: "seedT1", staffId: "s15", kind: "training", moduleId: "safety", start: `${monday}T14:00:00+08:00`, end: `${monday}T14:32:00+08:00` });
  return st;
}

function load(): State {
  if (existsSync(STATE_FILE)) return JSON.parse(readFileSync(STATE_FILE, "utf8"));
  const st = seed();
  save(st);
  return st;
}
function save(st: State) {
  mkdirSync(STATE_FILE.replace(/\/[^/]+$/, ""), { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify(st, null, 1));
}
let state = load();

function bootstrap() {
  // A new week started since the schedule was built: build this week's schedule (time records are kept).
  const monday = today().monday;
  if (monday !== state.monday) {
    state.monday = monday;
    Object.assign(state, buildSchedule(staffNow(state), effective(state.options), monday), { builtAt: new Date().toISOString() });
    save(state);
  }
  const eff = effective(state.options);
  const staff = staffNow(state);
  const pay = paySheet(staff, state.entries);
  const plan = plannedHours(staff, state.shifts);
  return {
    cafe: eff,
    options: state.options ?? DEFAULT_OPTIONS,
    staff,
    today: today(),
    week: { monday: state.monday, dates: weekDates(state.monday) },
    schedule: { shifts: state.shifts, gaps: state.gaps, violations: validateSchedule(staff, eff, state.shifts), plan, builtAt: state.builtAt },
    pay,
    entries: state.entries,
    // How each hourly rate was set (from the profile at hire): robots the person could run, mentor or not.
    rateBasis: Object.fromEntries(staff.map((s) => [s.id, { robots: robotsFor(s, cafe), mentor: cafe.payPolicy?.mentors.includes(s.id) ?? false }])),
    neededMinutesPerDay: neededMinutesPerDay(eff),
  };
}

// ---- HTTP ----
const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", json: "application/json", svg: "image/svg+xml", png: "image/png" };
const PUBLIC = new Set(readdirSync(`${ROOT}public`));

function send(res: ServerResponse, code: number, body: unknown, type = "application/json; charset=utf-8") {
  res.writeHead(code, { "content-type": type, "cache-control": "no-store", "cdn-cache-control": "no-store" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
async function readJson(req: IncomingMessage): Promise<Record<string, string>> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 10_000) throw new Error("body too large");
  }
  return raw ? JSON.parse(raw) : {};
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://x");
    const path = url.pathname;
    if (req.method === "GET" && path === "/api/bootstrap") return send(res, 200, bootstrap());

    if (req.method === "GET" && path === "/api/report.xlsx") {
      // Excel for the purpose the manager picked; same numbers as the dashboard.
      const q = url.searchParams;
      const purpose = (PURPOSES as readonly string[]).includes(q.get("purpose") ?? "") ? (q.get("purpose") as Purpose) : "pay";
      const lang = q.get("lang") === "en" ? "en" : "zh";
      const week = weekDates(state.monday);
      const ymd = (v: string | null, d: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : d);
      const from = ymd(q.get("from"), week.mon);
      const to = ymd(q.get("to"), week.sun);
      const eff = effective(state.options);
      const station = eff.stations.some((s) => s.id === q.get("station")) ? q.get("station")! : "all";
      const status = ["all", "missing", "late", "overcap", "training"].includes(q.get("status") ?? "") ? q.get("status")! : "all";
      const { buffer } = await buildWorkbook({ purpose, lang, staff: staffNow(state), cafe: eff, shifts: state.shifts, gaps: state.gaps, entries: state.entries, from, to, station, status });
      res.writeHead(200, {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="cafe-${purpose}-${from}_${to}.xlsx"`,
        "cache-control": "no-store",
        "cdn-cache-control": "no-store",
      });
      return res.end(buffer);
    }

    if (req.method === "GET" && path === "/api/paysheet.csv") {
      const b = bootstrap();
      // Bilingual header: every column says what it is in Chinese and English.
      const lines = [["工号 ID", "中文姓名 Name (zh)", "英文姓名 Name (en)", "时薪（元）Rate (yuan/h)", "本周已排 Scheduled (h:mm)", "上班时间 Shift time (h:mm)", "培训时间 Training (h:mm)", "合计工时 Total (h:mm)", "应发工资（元）Pay (yuan)", "未下班打卡 No clock-out"].join(",")];
      for (const r of b.pay.rows) {
        const s = b.staff.find((x) => x.id === r.staffId)!;
        const p = b.schedule.plan.find((x) => x.staffId === r.staffId)!;
        lines.push([s.id, s.name.zh, s.name.en, yuan(r.hourlyRateFen), hoursText(p.minutes), hoursText(r.shiftMinutes), hoursText(r.trainingMinutes), hoursText(r.totalMinutes), yuan(r.payFen), r.openEntries].join(","));
      }
      lines.push(["合计 Total", "", "", "", "", "", "", hoursText(b.pay.totals.totalMinutes), yuan(b.pay.totals.payFen), b.pay.totals.openEntries].join(","));
      res.writeHead(200, { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=paysheet.csv", "cache-control": "no-store", "cdn-cache-control": "no-store" });
      return res.end("﻿" + lines.join("\n") + "\n");
    }

    if (req.method === "POST" && path.startsWith("/api/")) {
      // Voice clip -> text. Same origin only, at most 2 MB, rate-limited like the model; every failure has a code.
      if (path === "/api/stt") {
        if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return send(res, 403, { ok: false, code: "forbidden" });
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
      // Cheap guards for a login-free demo: JSON only (a plain cross-site form can't send it) and same-origin only.
      if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return send(res, 415, { ok: false, code: "bad_request" });
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return send(res, 403, { ok: false, code: "forbidden" });
      let body: Record<string, string>;
      try { body = await readJson(req); } catch { return send(res, 400, { ok: false, code: "bad_request" }); }
      // Only a plain object with known values gets through; anything else is a bad request, never a 500 or a guess.
      if (!body || typeof body !== "object" || Array.isArray(body)) return send(res, 400, { ok: false, code: "bad_request" });
      const allowed: Record<string, string[]> = { "/api/clock": ["in", "out"], "/api/training": ["start", "finish"] };
      if (allowed[path] && (typeof body.staffId !== "string" || !allowed[path].includes(body.action))) return send(res, 400, { ok: false, code: "bad_request" });
      const staff = staffNow(state);
      const who = staff.find((s) => s.id === body.staffId);
      const now = new Date();
      let result: { ok: boolean; code?: string; entry?: Entry } = { ok: true };

      if (path === "/api/clock") {
        if (!who) return send(res, 400, { ok: false, code: "unknown_staff" });
        result = body.action === "out" ? clockOut(state.entries, who.id, now) : clockIn(state.entries, who.id, now);
      } else if (path === "/api/training") {
        if (!who) return send(res, 400, { ok: false, code: "unknown_staff" });
        if (!cafe.modules.some((m) => m.id === body.moduleId)) return send(res, 400, { ok: false, code: "unknown_module" });
        result = body.action === "finish" ? finishTraining(state.entries, who.id, body.moduleId, now) : startTraining(state.entries, who.id, body.moduleId, now);
        if (result.ok && body.action === "finish") state.trained[who.id] = [...new Set([...(state.trained[who.id] ?? []), body.moduleId])];
      } else if (path === "/api/intent") {
        // Reads the command with the model; on any failure the page uses its fixed phrases instead.
        const text = typeof body.text === "string" ? body.text.trim() : "";
        if (!who || !text || text.length > 300 || !allowModel(req)) return send(res, 200, { ok: false, code: "fallback" });
        const lang = body.lang === "en" ? "en" : "zh";
        const b = bootstrap();
        const row = b.pay.rows.find((r) => r.staffId === who.id)!;
        const plan = b.schedule.plan.find((p) => p.staffId === who.id)!;
        const nowMs = Date.now();
        const mine = b.schedule.shifts.filter((x) => x.staffId === who.id);
        const facts = {
          name: who.name[lang], today: `${b.today.day} ${b.today.date}`, now: new Intl.DateTimeFormat("en-GB", { timeZone: cafe.timezone, hour: "2-digit", minute: "2-digit", hour12: false }).format(nowMs),
          hourlyRateYuan: yuan(row.hourlyRateFen), recordedHoursTotal: spoken(row.totalMinutes, lang), payYuan: yuan(row.payFen),
          scheduledThisWeek: spoken(plan.minutes, lang), expectedPayThisWeekYuan: yuan(plan.payFen), weeklyLimitHours: Math.min(who.maxWeeklyHours, 24),
          shiftsThisWeek: mine.map((x) => `${x.day} ${x.date} ${x.start}-${x.end} ${cafe.stations.find((s) => s.id === x.station)!.name[lang]}`),
          shiftNow: mine.find((x) => Date.parse(`${x.date}T${x.start}:00+08:00`) <= nowMs && nowMs < Date.parse(`${x.date}T${x.end}:00+08:00`)) ?? null,
          nextShift: mine.find((x) => Date.parse(`${x.date}T${x.start}:00+08:00`) > nowMs) ?? null,
          trainingDone: who.training.map((m) => cafe.modules.find((x) => x.id === m)?.name[lang]), trainingLeft: cafe.modules.filter((m) => !who.training.includes(m.id)).map((m) => m.name[lang]),
          clockedIn: b.entries.some((e) => e.staffId === who.id && !e.end && e.kind === "shift"),
        };
        const intent = await resolveIntent(text.slice(0, 300), { lang, tab: TAB_IDS.includes(String(body.tab)) ? String(body.tab) : "shifts", facts }, callModel);
        return send(res, 200, intent ? { ok: true, ...intent } : { ok: false, code: "fallback" });
      } else if (path === "/api/schedule/rebuild") {
        // Rebuild with the manager's choices; time records and training are kept (no starting over).
        const b = body as unknown as Partial<Options>;
        const opts: Options = {
          peakRobot: typeof b.peakRobot === "boolean" ? b.peakRobot : (state.options ?? DEFAULT_OPTIONS).peakRobot,
          maxDailyHours: [2, 3, 4].includes(Number(b.maxDailyHours)) ? Number(b.maxDailyHours) : (state.options ?? DEFAULT_OPTIONS).maxDailyHours,
          minShiftHours: [1, 2].includes(Number(b.minShiftHours)) ? Number(b.minShiftHours) : (state.options ?? DEFAULT_OPTIONS).minShiftHours,
          maxShiftHours: [2, 3, 4].includes(Number(b.maxShiftHours)) ? Number(b.maxShiftHours) : (state.options ?? DEFAULT_OPTIONS).maxShiftHours,
        };
        state.options = opts;
        Object.assign(state, buildSchedule(staff, effective(opts), state.monday), { builtAt: now.toISOString() });
      } else if (path === "/api/reset") {
        // Restores the sample week. Only from this machine (the demo laptop), never over the network.
        // The public tunnel also connects from 127.0.0.1, so any forwarding header means "from the internet".
        const forwarded = ["x-forwarded-for", "cf-connecting-ip", "cf-ray", "forwarded", "x-real-ip"].some((h) => req.headers[h]);
        if (forwarded || !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "")) return send(res, 403, { ok: false, code: "forbidden" });
        state = seed();
      } else return send(res, 404, { ok: false, code: "not_found" });

      save(state);
      return send(res, result.ok ? 200 : 409, { ...result, data: bootstrap() });
    }

    if (req.method === "GET") {
      const name = path === "/" ? "index.html" : path.slice(1);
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
