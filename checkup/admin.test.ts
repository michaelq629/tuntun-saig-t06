import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { inflateRawSync } from "node:zlib";
import type { Report } from "./report.ts";

const store = mkdtempSync(join(tmpdir(), "checkup-admin-"));
process.env.CHECKUP_DATA = store;
delete process.env.ADMIN_PIN;
const { app } = await import("./server.ts");
const { agentKind, countPdfDownloads, logPdfDownload } = await import("./admin.ts");

const sample = (slug: string) => JSON.parse(readFileSync(new URL(`./samples/${slug}.json`, import.meta.url), "utf8")) as Report;
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const fixtures: Report[] = [
  { ...sample("chuguang-parts"), id: "aaaaaaaaaaaaaaaaaaaaa1", startedAt: minutesAgo(70), createdAt: minutesAgo(60) },
  { ...sample("mingxin-accounting"), id: "aaaaaaaaaaaaaaaaaaaaa2", startedAt: minutesAgo(10 * 1440 + 6), createdAt: minutesAgo(10 * 1440) },
  { ...sample("qinghe-crossborder"), id: "aaaaaaaaaaaaaaaaaaaaa3", startedAt: minutesAgo(3 * 1440 + 13), createdAt: minutesAgo(3 * 1440) },
  { ...sample("qinghe-crossborder"), id: "aaaaaaaaaaaaaaaaaaaaa4", startedAt: minutesAgo(30.2), createdAt: minutesAgo(30) },
];
for (const r of fixtures) writeFileSync(join(store, `${r.id}.json`), JSON.stringify(r));
const realLeads = fixtures.slice(0, 3);

const admin = (body: Record<string, unknown>, path = "/api/admin") =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

test("the admin page loads and the intro page links to it", async () => {
  assert.equal((await app.request("/admin")).status, 200);
  assert.match(readFileSync(new URL("./web/index.html", import.meta.url), "utf8"), /href="\/admin"/);
});

test("admin data and export need the PIN", async () => {
  assert.equal((await admin({})).status, 401);
  assert.equal((await admin({ pin: "0000" })).status, 401);
  assert.equal((await admin({ pin: "0000" }, "/api/admin/export")).status, 401);
  assert.equal((await admin({ pin: "2026" })).status, 200);
  assert.deepEqual(await (await app.request("/api/admin/config")).json(), { demoPin: "2026" });
});

test("stats add up from the raw report files, automated test runs left out", async () => {
  logPdfDownload(store, "aaaaaaaaaaaaaaaaaaaaa1");
  logPdfDownload(store, "aaaaaaaaaaaaaaaaaaaaa3");
  const data = (await (await admin({ pin: "2026" })).json()) as {
    stats: { total: number; medianMinutes: number; pdfDownloads: number; topKind: { kind: string; count: number; of: number } };
    leads: { id: string; build: [number, number]; agents: string[] }[];
    testRuns: number;
  };
  assert.equal(data.stats.total, 3);
  assert.equal(data.testRuns, 1);
  assert.equal(data.stats.medianMinutes, 10);
  assert.equal(data.stats.pdfDownloads, countPdfDownloads(store));
  assert.equal(data.stats.pdfDownloads, 2);
  for (const r of realLeads) {
    const lead = data.leads.find((l) => l.id === r.id)!;
    const low = r.agents.reduce((sum, a) => sum + a.estimate.build[0], 0);
    const high = r.agents.reduce((sum, a) => sum + a.estimate.build[1], 0);
    assert.deepEqual(lead.build, [low, high], r.company);
    assert.deepEqual(lead.agents, r.agents.map((a) => a.name));
  }
  const kinds = realLeads.flatMap((r) => r.agents.map((a) => agentKind(a.name).kind));
  assert.equal(data.stats.topKind.of, kinds.length);
  assert.equal(data.stats.topKind.count, kinds.filter((k) => k === data.stats.topKind.kind).length);
  assert.ok(kinds.every((k) => k === "其他" || kinds.filter((x) => x === k).length <= data.stats.topKind.count));
});

test("the date range filter keeps only reports inside it", async () => {
  const week = (await (await admin({ pin: "2026", range: "week" })).json()) as { leads: { id: string }[] };
  assert.deepEqual(week.leads.map((l) => l.id).sort(), ["aaaaaaaaaaaaaaaaaaaaa1", "aaaaaaaaaaaaaaaaaaaaa3"]);
});

function unzip(buf: Buffer): Map<string, string> {
  const files = new Map<string, string>();
  let at = 0;
  while (buf.readUInt32LE(at) === 0x04034b50) {
    const size = buf.readUInt32LE(at + 18);
    const nameLength = buf.readUInt16LE(at + 26);
    const extra = buf.readUInt16LE(at + 28);
    const name = buf.subarray(at + 30, at + 30 + nameLength).toString("utf8");
    const start = at + 30 + nameLength + extra;
    files.set(name, inflateRawSync(buf.subarray(start, start + size)).toString("utf8"));
    at = start + size;
  }
  return files;
}

test("the Excel export opens: summary first, one row per lead, values only", async () => {
  const res = await admin({ pin: "2026" }, "/api/admin/export");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /spreadsheetml/);
  const files = unzip(Buffer.from(await res.arrayBuffer()));
  assert.ok(files.has("[Content_Types].xml") && files.has("xl/workbook.xml"));
  assert.match(files.get("xl/workbook.xml")!, /<sheet name="汇总"[^>]*\/><sheet name="线索"/);
  const leads = files.get("xl/worksheets/sheet2.xml")!;
  for (const r of realLeads) assert.ok(leads.includes(r.company), r.company);
  assert.ok(leads.includes("/r/aaaaaaaaaaaaaaaaaaaaa1"));
  for (const xml of files.values()) assert.doesNotMatch(xml, /<f>|<f /);
  const en = unzip(Buffer.from(await (await admin({ pin: "2026", lang: "en" }, "/api/admin/export")).arrayBuffer()));
  assert.match(en.get("xl/workbook.xml")!, /<sheet name="Summary"/);
});
