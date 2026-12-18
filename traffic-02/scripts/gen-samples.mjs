// Build-time only: generates AI street scenes (黎黄陂路-style pedestrian street) with the xAI image API.
// Never called at runtime; the app itself is fully offline. No real surveillance footage is used anywhere.
// Usage: node scripts/gen-samples.mjs <token-file> [name ...]   (street scenes → samples/street, confusers → samples/edge)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const token = fs.readFileSync(process.argv[2], 'utf8').trim();
const SAMPLES = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'samples');
const style = 'Realistic high-angle wide CCTV-style photo from a pole camera about 6 metres high, daytime, '
  + 'old red-brick colonial-era pedestrian street in Hankou Wuhan (Li Huangpi Road historic district), plane trees, stone paving. '
  + 'People are small in frame and seen from above, faces not visible, no text, no logos, no licence plates readable, no timestamp.';
export const SCENES = {
  s01_car_enters: 'A small white car slowly driving into the pedestrian street among tourists walking on both sides.',
  s02_ebike_crowd: 'An electric scooter rider riding quickly through a dense crowd of pedestrians in the middle of the street.',
  s03_bikes: 'Several bicycles and electric bikes ridden along the pedestrian street, a few pedestrians walking.',
  s04_junction: 'The end of the pedestrian street meets a normal road: cars and a city bus on the road, pedestrians on the walking street.',
  s05_delivery: 'A food-delivery rider on an electric motorbike weaving between pedestrians on the walking street.',
  s06_walkers: 'Only pedestrians strolling on the walking street, families and couples, no vehicles at all.',
  s07_van: 'A delivery van parked half on the pedestrian street next to shops, people walking around it.',
  s08_mixed: 'Busy scene: pedestrians, two parked bicycles, one moving electric scooter and a taxi waiting at the street entrance.',
};
// Confusers for the edge-case test (samples/edge): things that look like vehicles, or vehicles nobody rides.
export const CONFUSERS = {
  c01_parked_bikes: 'A row of parked shared bicycles with nobody riding them along the walking street, pedestrians passing.',
  c02_car_poster: 'A large advertising poster showing a red sports car on a shop wall and a small toy car display in a shop window, pedestrians walking, no real vehicles.',
  c03_boxes: 'Stacked cardboard delivery boxes and a hand trolley on the pavement in front of a shop, pedestrians walking, no vehicles.',
  c04_umbrellas: 'Light rain, many pedestrians walking with open umbrellas, no vehicles.',
  c05_wheelchair: 'A person in a wheelchair and a parent pushing a baby stroller among pedestrians, no bicycles or vehicles.',
};
const SETS = { street: SCENES, edge: CONFUSERS };
const want = process.argv.slice(3);
for (const [k, p, set] of Object.entries(SETS).flatMap(([set, o]) => Object.entries(o).map(([k, p]) => [k, p, set]))) {
  if (want.length && !want.includes(k)) continue;
  fs.mkdirSync(path.join(SAMPLES, set), { recursive: true });
  const out = path.join(SAMPLES, set, `${k}.jpg`);
  if (fs.existsSync(out)) { console.log('skip', k); continue; }
  try {
    const r = await fetch('https://api.x.ai/v1/images/generations', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ model: 'grok-imagine-image', prompt: `${p} ${style}`, n: 1, response_format: 'b64_json' }),
    });
    const j = await r.json();
    const b64 = j.data?.[0]?.b64_json;
    if (!b64) { console.log('fail', k, JSON.stringify(j).slice(0, 300)); continue; }
    const tmp = `${out}.raw`;
    fs.writeFileSync(tmp, Buffer.from(b64, 'base64'));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-vf', "scale='min(960,iw)':-2", '-q:v', '4', out]);
    fs.unlinkSync(tmp);
    console.log('ok', k, fs.statSync(out).size);
  } catch (e) { console.log('err', k, String(e).slice(0, 200)); }
}
