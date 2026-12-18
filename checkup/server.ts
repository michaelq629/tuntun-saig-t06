// 企业AI转型快速诊断 服务端。Usage: node --import tsx checkup/server.ts  (PORT, default 8731)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { toPdf } from "./pdf.ts";
import { QUESTIONS, type Answers } from "./questions.ts";
import { renderReport } from "./render.ts";
import { checkUp, ID_RE, newId, type Report } from "./report.ts";
import { SAMPLES } from "./samples/companies.ts";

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

const load = (id: string): Report | null => {
  if (!ID_RE.test(id)) return null;
  const done = jobs.get(id)?.report;
  if (done) return done;
  const file = resolve(store, `${id}.json`);
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Report) : null;
};
const save = (r: Report) => writeFileSync(resolve(store, `${r.id}.json`), JSON.stringify(r, null, 2));

function allowed(c: Context): boolean {
  let ip = "local";
  try {
    ip = c.req.header("cf-connecting-ip") ?? getConnInfo(c).remote.address ?? "local";
  } catch {}
  const recent = (perIp.get(ip) ?? []).filter((t) => Date.now() - t < 3600_000);
  if (recent.length >= LIMIT) return false;
  perIp.set(ip, [...recent, Date.now()]);
  return true;
}

export const app = new Hono();

app.get("/", (c) => c.html(page()));
app.get("/api/questions", (c) => c.json({ questions: QUESTIONS, samples: SAMPLES.map((s) => ({ slug: s.slug, name: s.name })) }));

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

app.get("/samples/:file", (c) => {
  const file = c.req.param("file");
  const path = resolve(here, "samples", file);
  if (!/^[a-z-]+\.(pdf|html)$/.test(file) || !existsSync(path)) return notFoundPage(c);
  const pdf = file.endsWith(".pdf");
  return c.body(new Uint8Array(readFileSync(path)), 200, { "Content-Type": pdf ? "application/pdf" : "text/html; charset=utf-8" });
});

app.notFound((c) => notFoundPage(c));

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 8731);
  serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? "127.0.0.1" });
  console.log(`[checkup] http://localhost:${port}`);
}
