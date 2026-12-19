// Build-time only (never at runtime): regenerate each target's sightings 2-4 and its look-alike decoy as EDITS of
// the target's first sighting (xAI grok-imagine-image, /v1/images/edits), so the same person / suitcase / e-bike
// keeps one consistent look across all 4 cameras and only the scene, light and passers-by change.
// The decoy is the same reference with ONE colour changed (the hardest kind of look-alike).
// Old images are kept in library/images-v1/. Usage: node scripts/gen-targets-v2.mjs <xai-token-file> [ids...]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { TARGETS } from './gen-targets.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const LIB = path.join(ROOT, 'library'), IMG = path.join(LIB, 'images'), OLD = path.join(LIB, 'images-v1');
const SCENES = {
  C01: 'the open plaza outside a metro station exit in a Chinese city, glass entrance canopy, railings and planters',
  C02: 'a busy commercial pedestrian street with shop fronts and signboards in Wuhan',
  C03: 'a city crosswalk at a road intersection with traffic lights, cars waiting, electric scooters in the bike lane',
  C04: 'a bus stop on a tree-lined city road, a bus shelter and a sidewalk with plane trees',
};
const light = (hm) => { const m = +hm.slice(0, 2) * 60 + +hm.slice(3, 5); return m < 540 ? 'early morning, soft cool light' : m < 690 ? 'morning daylight' : m < 840 ? 'midday, bright overcast light' : m < 990 ? 'afternoon sun with long shadows' : m < 1080 ? 'dusk, sunset glow, street lights just turned on' : 'night, lit by street lamps and shop lights'; };
const subject = { person: 'person', suitcase: 'person and their rolling suitcase', ebike: 'rider and the e-bike' };
const NOTEXT = 'No text overlay, no timestamp, no watermark, no logos added. Realistic CCTV-like photo, slightly grainy, faces small and not clearly visible.';

const truth = JSON.parse(fs.readFileSync(path.join(LIB, 'targets.json'), 'utf8'));
const jobs = truth.images.filter((im) => !im.query).filter((im) => process.argv.length < 4 || process.argv.slice(3).includes(im.id)).map((im) => {
  const t = TARGETS.find((x) => x.id === (im.target || im.lookalikeOf));
  const ref = path.join(fs.existsSync(path.join(OLD, `${t.id}-1.jpg`)) ? OLD : IMG, `${t.id}-1.jpg`);
  const scene = `Show this exact same ${subject[t.kind]} (identical clothing, colours, bag, build and hair) seen from a fixed security camera about 4 meters high, wide angle, looking down at ${SCENES[im.camera]}. Time of day: ${light(im.time.slice(11, 16))}. They are in the foreground, walking; several other ordinary pedestrians in dark neutral clothes nearby and in the background. ${NOTEXT}`;
  // the first D6 run kept the orange hoodie: state the colour change twice and forbid the old colour
  const prompt = im.lookalikeOf ? `${scene} IMPORTANT colour change: ${t.alt}. The garment colour must clearly differ from the reference image (do NOT keep the original colour); everything else identical.` : scene;
  return { im, ref, prompt };
});

async function edit({ im, ref, prompt }, token) {
  const out = path.join(IMG, `${im.id}.jpg`);
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const body = JSON.stringify({ model: 'grok-imagine-image', prompt, image: { url: `data:image/jpeg;base64,${fs.readFileSync(ref).toString('base64')}` }, n: 1, response_format: 'b64_json' });
      const r = await fetch('https://api.x.ai/v1/images/edits', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body });
      const j = await r.json(); const b64 = j.data?.[0]?.b64_json;
      if (!b64) throw new Error(JSON.stringify(j).slice(0, 200));
      const raw = `${out}.raw`; fs.writeFileSync(raw, Buffer.from(b64, 'base64'));
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-vf', 'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720', '-q:v', '4', out]);
      fs.unlinkSync(raw); im.prompt = prompt; im.editOf = path.basename(ref);
      return 'ok';
    } catch (e) { if (attempt === 3) return `fail ${String(e).slice(0, 160)}`; await new Promise((res) => setTimeout(res, 3000 * attempt)); }
  }
}

const token = fs.readFileSync(process.argv[2], 'utf8').trim();
fs.mkdirSync(OLD, { recursive: true });
for (const { im } of jobs) { const f = path.join(IMG, `${im.id}.jpg`), o = path.join(OLD, `${im.id}.jpg`); if (fs.existsSync(f) && !fs.existsSync(o)) fs.copyFileSync(f, o); }
for (const t of TARGETS) { const f = path.join(IMG, `${t.id}-1.jpg`), o = path.join(OLD, `${t.id}-1.jpg`); if (!fs.existsSync(o)) fs.copyFileSync(f, o); }
const queue = [...jobs]; let done = 0;
await Promise.all(Array.from({ length: 6 }, async () => { for (let j; (j = queue.shift());) { const r = await edit(j, token); console.log(`${++done}/${jobs.length} ${j.im.id} ${r}`); } }));
truth.version = 2; truth.note = 'Sightings 2-4 and decoys are edits of each target\'s first sighting (consistent identity across cameras).';
fs.writeFileSync(path.join(LIB, 'targets.json'), JSON.stringify(truth, null, 1));
