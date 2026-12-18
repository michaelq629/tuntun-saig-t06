// Build-time only: generates AI snapshot images for the simulated alert day.
// Never called at runtime. Usage: node scripts/gen-snaps.mjs <token-file>
import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const token = fs.readFileSync(process.argv[2], 'utf8').trim();
const style = 'High-angle wide security-camera style photo, slightly grainy, timestamp-free, people small in frame and seen from above or behind, no faces visible or faces too small to see, no text, no logos. Old European-style colonial brick street in Wuhan Hankou (Li Huangpi Road historic district), winter afternoon.';
const shots = {
  '01-a': 'Very dense crowd filling a pedestrian street near a red-brick historic mansion during a holiday, people shoulder to shoulder.',
  '01-b': 'Crowded street entrance gate with many tourists flowing in, evening lights.',
  '02-a': 'An electric scooter rider riding fast through pedestrians on a walking street.',
  '02-b': 'A small car slowly entering a pedestrian-only street among tourists.',
  '03-a': 'A person lying on the ground on a sidewalk, two passersby looking at them from a distance.',
  '03-b': 'An elderly person fallen on the stone pavement next to a bench, a bag dropped nearby.',
  '04-a': 'Two men in a heated physical scuffle, pushing each other, onlookers stepping back, seen from far above.',
  '04-b': 'A group of three people in a pushing altercation near a cafe terrace, blurry motion.',
  '05-a': 'A tight circle of people gathered around something on a street corner, crowd forming quickly.',
  '05-b': 'People lingering and clustering for a long time in front of a building doorway.',
  '06-a': 'A person seen from behind holding a long prop machete-like blade at their side on a street, others walking by unaware.',
  '06-b': 'A long knife-shaped object sticking out of a backpack of a person walking, seen from above.',
  '07-a': 'A child in a bright yellow jacket with a red backpack walking alone among adults, seen from behind.',
  '07-b': 'An unattended blue suitcase standing alone next to a lamp post on a pedestrian street.',
  '08-a': 'A person wearing a full-head rubber mask standing still for a long time near a wall, seen from distance.',
  '08-b': 'A person dragging an extremely large wrapped bundle on a cart along the street.',
  '09-a': 'A person in a red coat with a black backpack walking across the street, seen from behind.',
  '09-b': 'A person in a white jacket pushing a stroller past shops, seen from above.',
};
const want = process.argv.slice(3);
for (const [k, p] of Object.entries(shots)) {
  if (want.length && !want.includes(k)) continue;
  const out = `public/snaps/${k}.jpg`;
  if (fs.existsSync(out)) { console.log('skip', k); continue; }
  try {
    const r = await fetch('https://api.x.ai/v1/images/generations', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ model: 'grok-imagine-image', prompt: `${p} ${style}`, n: 1, response_format: 'b64_json' }) });
    const j = await r.json();
    const b64 = j.data?.[0]?.b64_json;
    if (!b64) { console.log('fail', k, JSON.stringify(j).slice(0, 300)); continue; }
    const tmp = `public/snaps/${k}.raw`; fs.writeFileSync(tmp, Buffer.from(b64, 'base64'));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-vf', 'scale=640:-2', '-q:v', '5', out]);
    fs.unlinkSync(tmp); console.log('ok', k, fs.statSync(out).size);
  } catch (e) { console.log('err', k, String(e).slice(0, 200)); }
}
