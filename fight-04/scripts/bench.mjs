import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const SAMPLES = path.join(ROOT, 'samples');
const seqs = fs.readdirSync(SAMPLES).filter((d) => fs.existsSync(path.join(SAMPLES, d, 'index.json'))).sort().filter((d) => !process.env.BENCH_ONLY || d.startsWith(process.env.BENCH_ONLY))
  .map((d) => ({ name: d, ...JSON.parse(fs.readFileSync(path.join(SAMPLES, d, 'index.json'), 'utf8')) }));
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const r3 = (x) => Math.round(x * 1000) / 1000;
const out = {
  machine: { cpu: os.cpus()[0].model.trim(), cores: os.cpus().length, arch: process.arch, platform: process.platform, os: os.release(), node: process.version, memGB: Math.round(os.totalmem() / 2 ** 30), freeGB: Math.round(os.freemem() / 2 ** 30), loadavg: os.loadavg().map((x) => +x.toFixed(2)) },
  when: new Date().toISOString(), timing: {}, decisions: null,
};

const { spawnSync } = await import('node:child_process');
if (process.env.BENCH_CHILD) {
  const { analyze, load, CFG } = await import('../lib/detect.mjs');
  const t0 = performance.now(); await load(); const loadMs = Math.round(performance.now() - t0);
  const timed = seqs.filter((s) => !s.aug).flatMap((s) => s.frames.filter((_, i) => i % 4 === 1).map((f) => path.join(SAMPLES, s.name, f))).filter((f) => fs.existsSync(f));
  for (const f of timed.slice(0, 5)) await analyze(fs.readFileSync(f));
  const total = [], detect = [], verify = [], crops = [];
  for (const f of timed) { const r = await analyze(fs.readFileSync(f)); total.push(r.ms.total); detect.push(r.ms.detect); verify.push(r.ms.verify); crops.push(r.ms.crops); }
  const res = { threads: Number(process.env.ORT_THREADS), loadModelsMs: loadMs, images: total.length, p50: q(total, 0.5), p90: q(total, 0.9), p95: q(total, 0.95), max: Math.max(...total), under1s: r3(total.filter((v) => v <= 1000).length / total.length), detectP50: q(detect, 0.5), verifyP50: q(verify, 0.5), withGroup: crops.filter((c) => c > 0).length, cfg: CFG };
  if (process.env.BENCH_DECIDE) {
    const { frameScore, runEvents } = await import('../public/rules.js');
    const ref = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'results.json'), 'utf8'));
    const refBy = Object.fromEntries(ref.perSeq.map((s) => [s.name, s]));
    const rows = [];
    for (const s of seqs.filter((x) => x.split === 'holdout2')) {
      const sc = [];
      for (const f of s.frames) sc.push(frameScore(await analyze(fs.readFileSync(path.join(SAMPLES, s.name, f)))));
      const ev = runEvents(sc, { total: sc.length }), e = refBy[s.name];
      rows.push({ name: s.name, label: s.label, fired: ev.length > 0, at: ev[0]?.at ?? null, key: ev[0]?.key ?? null, sameAsServer: !!e && e.fired === ev.length > 0 && (e.at ?? null) === (ev[0]?.at ?? null), maxScoreDiff: e ? r3(Math.abs(Math.max(...sc) - e.max)) : null });
    }
    const F = rows.filter((r) => r.label === 'fight'), N = rows.filter((r) => ['play', 'hug', 'perform'].includes(r.label));
    res.decisions = { sequences: rows.length, sameAsServer: rows.filter((r) => r.sameAsServer).length, recall: `${F.filter((r) => r.fired).length}/${F.length}`, falseAlarmsPlayHugPerform: `${N.filter((r) => r.fired).length}/${N.length}`, maxScoreDiff: Math.max(...rows.map((r) => r.maxScoreDiff ?? 0)), rows };
  }
  process.stdout.write(JSON.stringify(res));
  process.exit(0);
}
for (const th of [2, 4]) {
  const r = spawnSync(process.execPath, [new URL(import.meta.url).pathname], { env: { ...process.env, BENCH_CHILD: '1', ORT_THREADS: String(th), BENCH_DECIDE: th === 4 ? '1' : '' }, encoding: 'utf8', maxBuffer: 64 * 2 ** 20 });
  if (r.status !== 0) { out.timing[`threads${th}`] = { error: (r.stderr || '').slice(-800) }; continue; }
  const j = JSON.parse(r.stdout);
  if (j.decisions) { out.decisions = j.decisions; delete j.decisions; }
  out.timing[`threads${th}`] = j;
}
console.log(JSON.stringify(out, null, 1));
