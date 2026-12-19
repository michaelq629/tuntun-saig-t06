// The snapshot library for #07: index.json (images + regions) with vectors.bin (regions x 512) and
// colours.bin (regions x CDIM), loaded once into memory. A track query is one dot product per region.
import fs from 'node:fs';
import path from 'node:path';
import { CDIM, LDIM, family, similarity } from './track.mjs';

export function loadLibrary(dir, { vectorsFile = 'vectors.bin' } = {}) {
  const { images, builtAt, ms, vectors: kind } = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  const vb = fs.readFileSync(path.join(dir, vectorsFile)), cb = fs.readFileSync(path.join(dir, 'colours.bin'));
  const lb = fs.readFileSync(path.join(dir, 'layouts.bin'));
  const V = new Float32Array(vb.buffer, vb.byteOffset, vb.byteLength / 4), C = new Float32Array(cb.buffer, cb.byteOffset, cb.byteLength / 4), LY = new Float32Array(lb.buffer, lb.byteOffset, lb.byteLength / 4);
  let r = 0;
  for (const e of images) {
    const n = e.regions.length;
    e.vectors = V.subarray(r * 512, (r + n) * 512); e.colours = C.subarray(r * CDIM, (r + n) * CDIM); e.layouts = LY.subarray(r * LDIM, (r + n) * LDIM); r += n;
    e.url = `/library/${e.file}`;
  }
  const cameras = JSON.parse(fs.readFileSync(path.join(dir, 'cameras.json'), 'utf8')).cameras;
  return { images, cameras, builtAt, buildMs: ms, tight: kind === 'tight' && vectorsFile === 'vectors.bin', byId: new Map(images.map((e) => [e.id, e])) };
}

/**
 * Decision rule, set on the self-test. Raw similarity shifts a lot between targets (a dark coat resembles many
 * people, a red hoodie few), so each query is judged against its own pool: z = how many standard deviations a
 * snapshot's best region scores above the average snapshot. Confident = z >= z and the best match in its camera
 * (a person passes one camera at a time); "possibly related" = the next ones with z >= zPossible, for review.
 */
export const TH = { z: 2.4, zPossible: 1.5, minHeight: 0.15 };

/** Track a query region across all cameras. Returns { hits (time order), possible (best first), compared, ms }. */
export function track(lib, q, { exclude, th = TH } = {}) {
  const t0 = performance.now();
  const fam = family(q.kind);
  const rows = []; let compared = 0;
  for (const e of lib.images) {
    if (e.id === exclude) continue;
    let best = null;
    e.regions.forEach((reg, i) => {
      if (family(reg.kind) !== fam || (reg.kind === 'person' && reg.box[3] < (th.minHeight ?? TH.minHeight) * e.h)) return;
      compared++;
      const s = similarity(e, i, q);
      if (!best || s.score > best.score) best = { ...s, region: i };
    });
    if (best) rows.push({ e, ...best });
  }
  const m = rows.reduce((a, r) => a + r.score, 0) / (rows.length || 1);
  const sd = Math.sqrt(rows.reduce((a, r) => a + (r.score - m) ** 2, 0) / (rows.length || 1)) || 1;
  for (const r of rows) r.z = (r.score - m) / sd;
  const camBest = {};
  for (const r of rows) if (!camBest[r.e.camera] || r.z > camBest[r.e.camera].z) camBest[r.e.camera] = r;
  const hits = Object.values(camBest).filter((r) => r.z >= th.z).sort((a, b) => a.e.time.localeCompare(b.e.time));
  const possible = rows.filter((r) => !hits.includes(r) && r.z >= (th.zPossible ?? TH.zPossible)).sort((a, b) => b.z - a.z).slice(0, 12);
  return { hits, possible, compared, ms: performance.now() - t0 };
}
