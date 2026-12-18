// Build-time only: generates the simulated snapshot library with the xAI image API (grok-imagine-image).
// Never called at runtime; the search engine is fully offline.
// 4 simulated cameras x 80 snapshots over one day. Every person in a prompt is recorded as ground truth
// in library/manifest.json. Each test query in eval/queries.json gets matching people injected
// (some outside its time window / camera, so filters are exercised), the rest are random.
// Usage: node scripts/gen-library.mjs <xai-token-file> [--plan-only]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { COLORS, describe, minutes } from '../lib/groundtruth.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const LIB = path.join(ROOT, 'library');
const IMG = path.join(LIB, 'images');
const DAY = '2026-12-18';
const PER_CAMERA = 80;

export const CAMERAS = {
  C01: 'the open plaza outside a metro station exit in a Chinese city, glass entrance canopy, railings and planters',
  C02: 'a busy commercial pedestrian street with shop fronts and signboards in Wuhan',
  C03: 'a city crosswalk at a road intersection with traffic lights, cars waiting, electric scooters in the bike lane',
  C04: 'a bus stop on a tree-lined city road, a bus shelter and a sidewalk with plane trees',
};

// Deterministic pseudo-random numbers so the plan is reproducible.
let seed = 909;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const weighted = (pairs) => { let r = rnd() * pairs.reduce((s, [, w]) => s + w, 0); for (const [v, w] of pairs) if ((r -= w) <= 0) return v; return pairs[0][0]; };
const COMMON = [['black', 6], ['gray', 3], ['white', 2], ['navy', 2], ['beige', 2], ['brown', 1.5], ['blue', 1.5], ['red', 0.6], ['green', 0.5], ['yellow', 0.4], ['pink', 0.5], ['purple', 0.3], ['orange', 0.3]];

function randomPerson() {
  const who = weighted([['man', 4], ['woman', 4], ['elderly man', 1], ['elderly woman', 1], ['boy', 0.6], ['girl', 0.6], ['child', 0.4]]);
  const female = ['woman', 'elderly woman', 'girl'].includes(who);
  const p = {
    who, role: null,
    top: { color: weighted(COMMON), kind: weighted([['down jacket', 3], ['jacket', 3], ['long coat', 2], ['hoodie', 1.5], ['sweater', 1]]) },
    bottom: female && rnd() < 0.2 ? { kind: 'skirt', color: weighted([['black', 3], ['gray', 1], ['brown', 1]]) } : rnd() < 0.45 ? { kind: 'jeans', color: 'blue' } : { kind: 'trousers', color: weighted([['black', 5], ['gray', 2], ['beige', 1], ['white', 0.4]]) },
    bag: null, hat: null, extra: null,
  };
  const b = rnd();
  if (b < 0.3) p.bag = { kind: 'backpack', color: weighted([['black', 5], ['gray', 2], ['blue', 1], ['red', 0.5], ['pink', 0.4]]) };
  else if (b < 0.45) p.bag = { kind: 'handbag', color: weighted([['black', 3], ['brown', 1], ['white', 1], ['red', 0.4]]) };
  else if (b < 0.52) p.bag = { kind: 'suitcase', color: weighted([['silver', 2], ['black', 2], ['blue', 1], ['pink', 0.5]]) };
  else if (b < 0.62) p.bag = { kind: 'crossbody bag', color: weighted([['black', 3], ['brown', 1]]) };
  if (rnd() < 0.15) p.hat = { kind: rnd() < 0.5 ? 'baseball cap' : 'knit beanie', color: weighted([['black', 4], ['white', 1], ['red', 0.4], ['gray', 1]]) };
  if (rnd() < 0.15) p.extra = { kind: 'phone' };
  return p;
}

// A person matching the rule: start random, then force every field of the rule to one accepted value.
function matchingPerson(rule) {
  const p = randomPerson();
  if (rule.role?.[0] === 'delivery') return { who: 'man', role: 'delivery', top: { color: 'yellow', kind: 'jacket' }, bottom: { kind: 'trousers', color: 'black' }, bag: null, hat: null, extra: { kind: 'ebike' } };
  if (rule.role?.[0] === 'student') return { who: rnd() < 0.5 ? 'boy' : 'girl', role: 'student', top: { color: 'blue', kind: 'school uniform' }, bottom: { kind: 'trousers', color: 'blue' }, bag: { kind: 'backpack', color: pick(['black', 'blue', 'gray']) }, hat: null, extra: null };
  const one = (k) => rule[k] && pick(rule[k]);
  if (rule.who) p.who = one('who');
  if (rule.topColor) p.top.color = one('topColor');
  if (rule.topKind) p.top.kind = one('topKind');
  if (rule.bottomKind) p.bottom = { kind: one('bottomKind'), color: rule.bottomColor ? one('bottomColor') : 'blue' };
  else if (rule.bottomColor) p.bottom = { kind: 'trousers', color: one('bottomColor') };
  if (rule.bagKind) p.bag = { kind: one('bagKind'), color: rule.bagColor ? one('bagColor') : pick(['black', 'silver', 'blue']) };
  if (rule.hatColor) p.hat = { kind: pick(['baseball cap', 'knit beanie']), color: one('hatColor') };
  if (rule.extra) p.extra = { kind: one('extra'), ...(rule.extraColor ? { color: one('extraColor') } : rule.extra[0] === 'umbrella' ? { color: pick(['black', 'blue', 'transparent']) } : {}) };
  if (p.extra?.kind === 'cane') p.who = pick(['elderly man', 'elderly woman']);
  if (p.who === 'child' && p.bottom.kind === 'skirt') p.bottom = { kind: 'trousers', color: 'black' };
  return p;
}

// Look-alike distractor: same rule with one coloured field swapped, so naive colour matching is not enough.
function distractor(rule) {
  const r = { ...rule };
  const swap = ['topColor', 'bagColor', 'extraColor', 'hatColor'].find((k) => r[k]);
  if (!swap) return null;
  r[swap] = [pick(COLORS.filter((c) => !rule[swap].includes(c) && !['white', 'beige'].includes(c)))];
  return matchingPerson(r);
}

function lighting(t) {
  const m = minutes(t);
  if (m < 9 * 60) return 'early morning, soft cool light';
  if (m < 11.5 * 60) return 'morning daylight';
  if (m < 14 * 60) return 'midday, bright overcast light';
  if (m < 16.5 * 60) return 'afternoon sun with long shadows';
  if (m < 18 * 60) return 'dusk, sunset glow, street lights just turned on';
  return 'night, lit by street lamps and shop lights';
}

const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
const inWindow = (t, w) => !w || (minutes(t) >= minutes(w[0]) && minutes(t) <= minutes(w[1]));

export function plan() {
  const { queries } = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval/queries.json'), 'utf8'));
  const images = [];
  for (const cam of Object.keys(CAMERAS)) {
    const times = Array.from({ length: PER_CAMERA }, () => 6.5 * 60 + rnd() * 16 * 60).sort((a, b) => a - b);
    times.forEach((m, i) => images.push({ id: `${cam}-${String(i + 1).padStart(3, '0')}`, camera: cam, time: `${DAY}T${hhmm(m)}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}+08:00`, persons: [] }));
  }
  const free = (cond) => images.filter((im) => im.persons.length < 2 && cond(im));
  const place = (person, cond) => { const c = free(cond); if (!c.length) return; pick(c).persons.push(person); };
  for (const q of queries) {
    const fits = (im) => inWindow(im.time, q.time) && (!q.camera || im.camera === q.camera) && (q.match.role?.[0] !== 'delivery' || im.camera !== 'C01');
    for (let k = 0; k < 5; k++) place(matchingPerson(q.match), fits);
    // Same person outside the named time / camera: only the filter tells them apart.
    if (q.time || q.camera) for (let k = 0; k < 2; k++) place(matchingPerson(q.match), (im) => !fits(im));
    for (let k = 0; k < 2; k++) { const d = distractor(q.match); if (d) place(d, () => true); }
  }
  for (const im of images) {
    const want = im.persons.length ? im.persons.length + (rnd() < 0.35 ? 1 : 0) : weighted([[1, 3], [2, 4], [3, 2]]);
    while (im.persons.length < want) im.persons.push(randomPerson());
    im.rain = im.persons.some((p) => p.extra?.kind === 'umbrella');
    im.prompt = `Fixed security camera view from about 4 meters high, wide angle, looking down at ${CAMERAS[im.camera]}. Time of day: ${lighting(im.time.slice(11, 16))}${im.rain ? ', light drizzle, wet pavement' : ''}. In the foreground: ${im.persons.map(describe).join('; ')}. A few other pedestrians small in the background in dark neutral clothes. People seen at a distance, faces small and not clearly visible. Realistic CCTV-like photo, slightly grainy, no text, no timestamp overlay, no logos.`;
  }
  return images;
}

async function generate(im, token) {
  const out = path.join(IMG, `${im.id}.jpg`);
  if (fs.existsSync(out)) return 'skip';
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch('https://api.x.ai/v1/images/generations', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ model: 'grok-imagine-image', prompt: im.prompt, n: 1, response_format: 'b64_json', aspect_ratio: '16:9' }) });
      const j = await r.json();
      const b64 = j.data?.[0]?.b64_json;
      if (!b64) throw new Error(JSON.stringify(j).slice(0, 200));
      const raw = `${out}.raw`; fs.writeFileSync(raw, Buffer.from(b64, 'base64'));
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-vf', 'scale=1280:-2', '-q:v', '4', out]);
      fs.unlinkSync(raw);
      return 'ok';
    } catch (e) { if (attempt === 3) return `fail ${String(e).slice(0, 160)}`; await new Promise((res) => setTimeout(res, 3000 * attempt)); }
  }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const images = plan();
  fs.mkdirSync(IMG, { recursive: true });
  fs.writeFileSync(path.join(LIB, 'manifest.json'), JSON.stringify({ source: 'AI-generated with xAI grok-imagine-image at build time (no real surveillance footage)', day: DAY, cameras: CAMERAS, images: images.map(({ prompt, ...rest }) => ({ ...rest, file: `images/${rest.id}.jpg`, prompt })) }, null, 1));
  console.log(`planned ${images.length} snapshots, ${images.reduce((s, im) => s + im.persons.length, 0)} described people`);
  if (!process.argv.includes('--plan-only')) {
    const token = fs.readFileSync(process.argv[2], 'utf8').trim();
    const queue = [...images]; let done = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let im; (im = queue.shift());) { const r = await generate(im, token); done++; if (r !== 'skip') console.log(`${done}/${images.length} ${im.id} ${r}`); }
    }));
  }
}
