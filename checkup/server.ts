// 企业AI转型快速诊断 服务端。Usage: node --import tsx server.ts  (PORT, default 8731)
import { timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { adminData, leadsWorkbook, logPdfDownload, RANGES, type Range } from "./admin.ts";
import { phraseFollowUp } from "./follow-up.ts";
import { nextStep } from "./interview.ts";
import { toPdf } from "./pdf.ts";
import { QUESTIONS, type Answers } from "./questions.ts";
import { renderReport } from "./render.ts";
import { checkUp, ID_RE, newId, type Report } from "./report.ts";
import { SAMPLES } from "./samples/companies.ts";
import { serveDl } from "./dl.ts";
import { RESPONSE_ALREADY_SENT } from "@hono/node-server/utils/response";

const here = dirname(fileURLToPath(import.meta.url));
const store = resolve(process.env.CHECKUP_DATA ?? resolve(here, "../../data/checkup-reports"));
mkdirSync(store, { recursive: true });
const page = () => readFileSync(resolve(here, "web/index.html"), "utf8");

const MSG = {
  noAnswers: "没有收到任何回答，请至少回答一个问题。",
  tooMany: "这一小时生成的报告太多了，请稍后再试。",
  failed: "报告没有生成成功，请再试一次。",
  notFound: "找不到这份报告。",
  pdfFailed: "PDF没有生成成功，请再试一次。",
};
const notFoundPage = (c: Context) =>
  c.html(
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${MSG.notFound}</title></head>` +
      `<body style="font:16px/1.7 sans-serif;padding:40px 16px;max-width:640px;margin:auto;background:#fff;color:#1d2433"><h1 style="font-size:20px">${MSG.notFound}</h1>` +
      `<p>链接可能输错了，或者报告已经过期。</p><p><a href="/">返回首页</a></p></body></html>`,
    404,
  );

type Job = { state: "writing" | "done" | "error"; started: number; report?: Report };
const jobs = new Map<string, Job>();
const perIp = new Map<string, number[]>();
const LIMIT = Number(process.env.CHECKUP_PER_HOUR ?? 12);
const ADMIN_PIN = process.env.ADMIN_PIN ?? "2026";
const IS_DEMO_PIN = !process.env.ADMIN_PIN;
const PIN_WINDOW_MS = 60_000;
const PIN_MAX_FAILS = 8;
const PIN_MAX_FAILS_ALL = 40;
let allPinFails: number[] = [];
const pinFails = new Map<string, number[]>();
const adminPage = () => readFileSync(resolve(here, "web/admin.html"), "utf8");

const load = (id: string): Report | null => {
  if (!ID_RE.test(id)) return null;
  const done = jobs.get(id)?.report;
  if (done) return done;
  const file = resolve(store, `${id}.json`);
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Report) : null;
};
const save = (r: Report) => writeFileSync(resolve(store, `${r.id}.json`), JSON.stringify(r, null, 2));

function clientIp(c: Context): string {
  try {
    return c.req.header("cf-connecting-ip") ?? getConnInfo(c).remote.address ?? "local";
  } catch {
    return "local";
  }
}

function pinCheck(c: Context, pin: unknown): "ok" | "bad" | "locked" {
  const ip = clientIp(c);
  const fails = (pinFails.get(ip) ?? []).filter((t) => Date.now() - t < PIN_WINDOW_MS);
  allPinFails = allPinFails.filter((t) => Date.now() - t < PIN_WINDOW_MS);
  if (fails.length >= PIN_MAX_FAILS || allPinFails.length >= PIN_MAX_FAILS_ALL) return "locked";
  const given = Buffer.from(String(pin ?? ""));
  const expected = Buffer.from(ADMIN_PIN);
  if (given.length === expected.length && timingSafeEqual(given, expected)) return "ok";
  pinFails.set(ip, [...fails, Date.now()]);
  allPinFails.push(Date.now());
  return "bad";
}

function allowed(c: Context): boolean {
  const ip = clientIp(c);
  const recent = (perIp.get(ip) ?? []).filter((t) => Date.now() - t < 3600_000);
  if (recent.length >= LIMIT) return false;
  perIp.set(ip, [...recent, Date.now()]);
  return true;
}

export const app = new Hono();

app.use("*", async (c, next) => {
  await next();
  const cc = c.res.headers.get("cache-control");
  c.res.headers.set("cache-control", cc ? `${cc}, no-transform` : "no-transform");
});

app.get("/", (c) => c.html(page()));
app.get("/api/questions", (c) => c.json({ questions: QUESTIONS, samples: SAMPLES.map((s) => ({ slug: s.slug, name: s.name })) }));

const CHECKS_PER_HOUR = 300;
const checksPerIp = new Map<string, number[]>();

app.post("/api/check", bodyLimit({ maxSize: 32 * 1024 }), async (c) => {
  const body = (await c.req.json().catch(() => null)) as { questionId?: unknown; answer?: unknown; answers?: Record<string, unknown>; followUps?: unknown } | null;
  const question = QUESTIONS.find((q) => q.id === body?.questionId);
  if (!question) return c.json({ error: "没有这道题。" }, 400);
  const answers: Answers = {};
  for (const q of QUESTIONS) answers[q.id] = String(body?.answers?.[q.id] ?? "").slice(0, 1000);
  const answer = String(body?.answer ?? "").slice(0, 1000);
  const followUps = Math.min(5, Math.max(0, Math.floor(Number(body?.followUps) || 0)));
  const step = nextStep(question.id, answer, answers, followUps);
  if (step.ok) return c.json({ ok: true });
  if (step.giveUp) return c.json({ ok: false, giveUp: true, reason: step.reason, ask: step.ask });
  const ip = clientIp(c);
  const recent = (checksPerIp.get(ip) ?? []).filter((t) => Date.now() - t < 3600_000);
  checksPerIp.set(ip, [...recent, Date.now()]);
  const ask = recent.length < CHECKS_PER_HOUR ? await phraseFollowUp(question.text, answer, step.ask) : step.ask;
  return c.json({ ok: false, reason: step.reason, ask, chips: step.chips });
});

app.post("/api/report", bodyLimit({ maxSize: 32 * 1024 }), async (c) => {
  const body = (await c.req.json().catch(() => null)) as { answers?: Record<string, unknown>; startedAt?: string } | null;
  const answers: Answers = {};
  for (const q of QUESTIONS) answers[q.id] = String(body?.answers?.[q.id] ?? "").slice(0, 1000);
  if (!Object.values(answers).some((a) => a.trim())) return c.json({ error: MSG.noAnswers }, 400);
  const startedAt = body?.startedAt && !Number.isNaN(Date.parse(body.startedAt)) && Date.now() - Date.parse(body.startedAt) < 3 * 3600_000 ? body.startedAt : null;
  if (!allowed(c)) return c.json({ error: MSG.tooMany }, 429);

  const id = newId();
  const job: Job = { state: "writing", started: Date.now() };
  jobs.set(id, job);
  checkUp(answers, startedAt)
    .then((report) => {
      report.id = id;
      save(report);
      Object.assign(job, { state: "done", report });
      console.log(`[checkup] ${id} ${report.company}: ${report.meta.model} ${(report.meta.ms / 1000).toFixed(0)}s, red-line drops ${report.meta.dropped.length}`);
    })
    .catch((err: Error) => {
      job.state = "error";
      console.error(`[checkup] ${id} failed:`, err.message);
    });
  return c.json({ id });
});

app.get("/api/report/:id", (c) => {
  const id = c.req.param("id");
  const job = ID_RE.test(id) ? jobs.get(id) : undefined;
  if (job) {
    const seconds = Math.round((Date.now() - job.started) / 1000);
    if (job.state === "error") return c.json({ state: "error", seconds, error: MSG.failed });
    return c.json({ state: job.state, seconds });
  }
  return load(id) ? c.json({ state: "done" }) : c.json({ error: MSG.notFound }, 404);
});

app.get("/r/:id", (c) => {
  const report = load(c.req.param("id"));
  if (!report) return notFoundPage(c);
  return c.html(renderReport(report));
});

app.get("/r/:id/pdf", async (c) => {
  const report = load(c.req.param("id"));
  if (!report) return notFoundPage(c);
  logPdfDownload(store, report.id);
  let pdf: Buffer;
  try {
    pdf = await toPdf(renderReport(report));
  } catch (err) {
    console.error("[checkup] pdf failed:", (err as Error).message);
    return c.text(MSG.pdfFailed, 500);
  }
  const name = `AI转型诊断报告-${report.company.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 40) || report.id}.pdf`;
  return c.body(new Uint8Array(pdf), 200, {
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="report.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`,
  });
});

app.get("/admin", (c) => c.html(adminPage()));
app.get("/api/admin/config", (c) => c.json({ demoPin: IS_DEMO_PIN ? ADMIN_PIN : null }));

type AdminBody = { pin?: unknown; range?: unknown; lang?: unknown };
const readAdmin = async (c: Context) => {
  const body = ((await c.req.json().catch(() => null)) ?? {}) as AdminBody;
  const range: Range = typeof body.range === "string" && body.range in RANGES ? (body.range as Range) : "all";
  return { body, range, verdict: pinCheck(c, body.pin) };
};
const pinError = (c: Context, verdict: "bad" | "locked") =>
  verdict === "locked" ? c.json({ error: "PIN输错次数太多，请1分钟后再试。", errorEn: "Too many wrong PINs. Try again in a minute." }, 429) : c.json({ error: "PIN不对，请再输一次。", errorEn: "Wrong PIN. Please try again." }, 401);

app.post("/api/admin", bodyLimit({ maxSize: 4 * 1024 }), async (c) => {
  const { range, verdict } = await readAdmin(c);
  if (verdict !== "ok") return pinError(c, verdict);
  return c.json(adminData(store, range));
});

app.post("/api/admin/export", bodyLimit({ maxSize: 4 * 1024 }), async (c) => {
  const { body, range, verdict } = await readAdmin(c);
  if (verdict !== "ok") return pinError(c, verdict);
  const origin = new URL(c.req.url).origin.replace(/^http:\/\/(?!localhost|127\.)/, "https://");
  const xlsx = leadsWorkbook(adminData(store, range), origin, body.lang === "en" ? "en" : "zh");
  return c.body(new Uint8Array(xlsx), 200, {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="checkup-leads-${new Date().toISOString().slice(0, 10)}.xlsx"`,
  });
});

app.get("/samples/:file", (c) => {
  const file = c.req.param("file");
  const path = resolve(here, "samples", file);
  if (!/^[a-z-]+\.(pdf|html)$/.test(file) || !existsSync(path)) return notFoundPage(c);
  const pdf = file.endsWith(".pdf");
  return c.body(new Uint8Array(readFileSync(path)), 200, { "Content-Type": pdf ? "application/pdf" : "text/html; charset=utf-8" });
});

// 演示视频：/dl/demo-31.html 与 mp4（文件放在 checkup/dl/，不进仓库）
app.on(["GET", "HEAD"], "/dl/:file", (c) => {
  const { incoming, outgoing } = c.env as { incoming: import("node:http").IncomingMessage; outgoing: import("node:http").ServerResponse };
  if (!incoming || !serveDl(incoming, outgoing, resolve(here, "dl"), c.req.param("file"))) return notFoundPage(c);
  return RESPONSE_ALREADY_SENT;
});

app.notFound((c) => notFoundPage(c));

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 8731);
  serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? "127.0.0.1" });
  console.log(`[checkup] http://localhost:${port}`);
}
