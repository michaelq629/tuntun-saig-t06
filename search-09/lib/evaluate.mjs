// Accuracy self-test: run each test description through the same search the UI uses and check whether
// any of the top-5 snapshots contains a person matching the ground truth (lib/groundtruth.mjs).
import { imageMatches } from './groundtruth.mjs';
import { parseQuery } from './query.mjs';

/**
 * @param {import('./library.mjs').Library} lib
 * @param {{id:string,q:string}[]} queries  from eval/queries.json
 * @param {Map<string,object>} truth  image id -> manifest entry (camera, time, persons)
 */
export async function evaluate(lib, queries, truth, { k = 5, rankOpts } = {}) {
  const rows = [];
  for (const q of queries) {
    const t0 = performance.now();
    const p = parseQuery(q.q, lib.cameras);
    const ranked = await lib.search(p.text, { from: p.from, to: p.to, cameras: p.camera ? [p.camera] : [], source: 'builtin' }, rankOpts);
    const ms = performance.now() - t0;
    const top = ranked.slice(0, k).map((r) => ({ id: r.e.id, ok: imageMatches(truth.get(r.e.id), q) }));
    const firstHit = ranked.findIndex((r) => imageMatches(truth.get(r.e.id), q));
    const main = ranked.filter((r) => r.main);
    const mainOk = main.filter((r) => imageMatches(truth.get(r.e.id), q)).length;
    rows.push({ id: q.id, q: q.q, parsed: p, hit: top.some((x) => x.ok), top, firstHitRank: firstHit + 1, mainShown: main.length, mainCorrect: mainOk, relevant: [...truth.values()].filter((im) => imageMatches(im, q)).length, ms: Math.round(ms) });
  }
  const hits = rows.filter((r) => r.hit).length;
  const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
  const top1 = rows.filter((r) => r.firstHitRank === 1).length;
  // precision of the main grid: share of shown results that really contain a matching person
  const shown = rows.reduce((s, r) => s + r.mainShown, 0), correct = rows.reduce((s, r) => s + r.mainCorrect, 0);
  const mainPrecision = shown ? Math.round((correct / shown) * 1000) / 1000 : 0;
  return { k, hits, top1, mainPrecision, mainShown: shown, mainCorrect: correct, total: rows.length, rate: hits / rows.length, medianMs: ms[Math.floor(ms.length / 2)], maxMs: ms[ms.length - 1], rows };
}
