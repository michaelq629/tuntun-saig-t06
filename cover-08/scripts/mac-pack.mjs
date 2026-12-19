import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const rd = (f) => fs.readFileSync(path.join(here, f), 'utf8');
const r = JSON.parse(rd('eval/results.json')), cv = JSON.parse(rd('eval/cv.json'));
const files = { 'lib/heads.json': rd('lib/heads.json'), 'eval/cv.json': rd('eval/cv.json'), 'eval/results.json': JSON.stringify(r) };
const payload = zlib.gzipSync(Buffer.from(JSON.stringify(files)), { level: 9 }).toString('base64');
const test = (() => { try { const t = rd('test.log'); return `${t.match(/(?:#|ℹ) pass (\d+)/)?.[1]} pass / ${t.match(/(?:#|ℹ) fail (\d+)/)?.[1]} fail`; } catch { return null; } })();
console.log(JSON.stringify({ machine: `${os.cpus()[0].model} ×${os.cpus().length}, node ${process.version}`, unitTests: test,
  chosen: { alpha: cv.alpha, thresholds: cv.thresholds }, cvTable: cv.table,
  holdout: r.holdout, disjoint: r.disjoint, veilHoldout: r.veilHoldout, negatives: { all: r.negatives.all, perKind: Object.fromEntries(Object.entries(r.negatives.perKind).map(([k, v]) => [k, `${v.false}/${v.n}`])) },
  zeroShot: r.zeroShot, scenes: r.scenes.map((s) => `${s.id} ${s.ok ? 'ok' : 'FAIL'} got=${s.got} at=${s.firstAt}`), edge: r.edge.conditions.map((c) => `${c.c} ${c.found}/${c.pos} fp ${c.negatives.false}/${c.negatives.n}`),
  bagDiag: { bundles: `${r.bagDiag.bundles.withBag}/${r.bagDiag.bundles.n} have a bag box, ${r.bagDiag.bundles.tall} ≥0.6× height`, normal: `${r.bagDiag.normal.withBag}/${r.bagDiag.normal.n}, ${r.bagDiag.normal.tall} ≥0.6×` },
  timing: r.timing, payloadBytes: payload.length, payload }, null, 1));
