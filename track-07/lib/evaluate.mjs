// Self-test on ground truth (library/targets.json). Each of the 8 targets walks past all 4 cameras (4 images).
// Every one of the 4 sightings is used once as the query (32 queries); the other 3 sightings must come back.
// Query region: in the first sighting (target alone) the largest region of the target's family; in later
// sightings the region of that family most similar to the first one (this only picks the box, like a user's click).
// recall = target images found / 3; precision = target images among the confident hits; look-alikes count as wrong.
import { family, similarity, CDIM, LDIM } from './track.mjs';
import { track, TH } from './library.mjs';

const FAM = { person: 'person', suitcase: 'bag', ebike: 'vehicle' };
const area = (r) => r.box[2] * r.box[3];
export const queryOf = (e, i) => ({ kind: e.regions[i].kind, vec: e.vectors.subarray(i * 512, (i + 1) * 512), col: e.colours.subarray(i * CDIM, (i + 1) * CDIM), lay: e.layouts.subarray(i * LDIM, (i + 1) * LDIM) });

/** Region index of the target in each sighting. */
export function targetRegions(lib, truth, t) {
  const fam = FAM[t.kind];
  const imgs = truth.images.filter((im) => im.target === t.id).map((im) => lib.byId.get(im.id));
  const pick = (e) => e.regions.map((r, i) => [r, i]).filter(([r]) => family(r.kind) === fam);
  const first = imgs[0], cands = pick(first);
  if (!cands.length) return null;
  const q0 = cands.sort((a, b) => area(b[0]) - area(a[0]))[0][1];
  const ref = queryOf(first, q0);
  return imgs.map((e, k) => {
    if (k === 0) return { e, i: q0 };
    const c = pick(e).map(([, i]) => [i, similarity(e, i, ref).score]).sort((a, b) => b[1] - a[1]);
    return c.length ? { e, i: c[0][0] } : null;
  });
}

export function evaluate(lib, truth, th = TH) {
  const rows = [];
  for (const t of truth.targets) {
    const regs = targetRegions(lib, truth, t);
    if (!regs) continue;
    const pos = new Set(regs.filter(Boolean).map((r) => r.e.id));
    const allPos = truth.images.filter((im) => im.target === t.id).map((im) => im.id);
    regs.forEach((r, k) => {
      if (!r) { rows.push({ target: t.id, zh: t.zh, query: allPos[k], found: 0, want: 3, hits: 0, wrong: [], order: false }); return; }
      const res = track(lib, queryOf(r.e, r.i), { exclude: r.e.id, th });
      const want = allPos.filter((id) => id !== r.e.id);
      const good = res.hits.filter((h) => want.includes(h.e.id));
      const wrong = res.hits.filter((h) => !want.includes(h.e.id)).map((h) => h.e.id);
      // time order: the full route (query + found sightings) in time order must follow the true route order
      const seq = [r.e, ...good.map((h) => h.e)].sort((a, b) => a.time.localeCompare(b.time)).map((e) => e.camera);
      const trueSeq = t.route.filter((c, i) => seq.includes(c) && (allPos[i] === r.e.id || good.some((h) => h.e.id === allPos[i])));
      rows.push({ target: t.id, zh: t.zh, query: r.e.id, found: good.length, want: want.length, hits: res.hits.length, wrong, order: seq.join() === trueSeq.join(), ms: res.ms, possible: res.possible.filter((h) => want.includes(h.e.id)).length });
    });
  }
  const found = rows.reduce((s, r) => s + r.found, 0), want = rows.reduce((s, r) => s + r.want, 0), hits = rows.reduce((s, r) => s + r.hits, 0);
  return { queries: rows.length, targets: truth.targets.length, recall: found / want, precision: hits ? found / hits : 1, found, want, hits, orderOk: rows.filter((r) => r.order).length, maxMs: Math.max(...rows.map((r) => r.ms || 0)), th, rows };
}
