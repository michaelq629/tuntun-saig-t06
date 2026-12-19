import { decide, gate, hits, updateTracks, persistence } from '../public/rules.js';

export function createCameras() {
  const cams = new Map();
  let n = 0;
  const cam = (id) => { if (!cams.has(id)) cams.set(id, { tracks: [], prompted: new Set(), lastBundle: null, lastT: null }); return cams.get(id); };
  const clear = (c) => { c.tracks = []; c.prompted = new Set(); c.lastBundle = null; c.lastT = null; };
  return {
    reset: (id) => cams.delete(id),
    step({ camera, at, res, settings }) {
      const c = cam(camera), when = new Date(at), g = gate(settings, when);
      if (!g.active) { clear(c); return { decision: decide({ settings, when, res }), gate: g, hits: null }; }
      const h = hits(res, settings);
      if (c.lastT != null && at <= c.lastT) clear(c);
      c.lastT = at;
      const people = (res.persons || []).filter((p) => p.head).map((p) => ({ box: p.box, cover: p.head.cover >= settings.coverThr }));
      const u = updateTracks(c.tracks, people, at, settings, () => `T${++n}`);
      c.tracks = u.tracks;
      const per = persistence(c.tracks, u.ids, settings);
      const recentBundle = c.lastBundle != null && at - c.lastBundle <= settings.maxGapSec * 1000;
      const d = decide({ settings, when, res, per, recentBundle, alreadyPrompted: per.id != null && c.prompted.has(per.id) });
      for (const t of d.prompts) { if (t === 'cover') c.prompted.add(per.id); else c.lastBundle = at; }
      return { decision: d, gate: g, hits: h, track: per };
    },
  };
}
