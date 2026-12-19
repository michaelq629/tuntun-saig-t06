import { zoneCount, inZone } from '../public/geometry.js';
import { DEFAULT_RULES, evaluate, stillness } from '../public/gather-rules.js';

export const DEFAULT_INTERVAL_SEC = 90;

export function unpackDensity(result) {
  const bytes = Buffer.from(result.density.b64, 'base64');
  const step = result.density.scale / 255;
  return { ...result, density: { ...result.density, data: Float32Array.from(bytes, (b) => b * step) } };
}

export function evaluateSequence(results, zones, { intervalSec = DEFAULT_INTERVAL_SEC, startSec = 0, periods = [], rules = DEFAULT_RULES } = {}) {
  const whitelistAreas = zones.filter((z) => z.wl !== 'none').map((z) => z.pts);
  const excludedFor = (zone) => (zone.wl === 'none' ? whitelistAreas : []);
  const frames = [];
  results.forEach((raw, k) => {
    const res = raw.density.data ? raw : unpackDensity(raw);
    const previous = frames[k - 1];
    frames.push({
      res,
      t: startSec + k * intervalSec,
      zc: zones.map((z) => zoneCount(res, z.pts, excludedFor(z))),
      still: zones.map((z) => (previous ? stillness(previous.res, res, z.pts, inZone, excludedFor(z)) : null)),
    });
  });
  return { frames, events: evaluate(frames, zones, periods, rules) };
}
