// Build-time only: AI-generated street videos (xAI Grok Imagine video) cut into frame sequences, 2 frames per second.
// Never called at runtime; no real surveillance footage. Usage: node scripts/gen-sequences.mjs <token-file> [name ...]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const token = fs.readFileSync(process.argv[2], 'utf8').trim();
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'samples');
const RAW = process.env.RAW_DIR || path.join(OUT, '..', 'eval', 'videos');
const style = 'Fixed high-angle CCTV camera on a pole, completely static shot, no camera movement, no zoom. '
  + 'Old red-brick colonial-era pedestrian street in Hankou Wuhan (Li Huangpi Road historic district), plane trees, stone paving, daytime. '
  + 'People small in frame and seen from above, faces not visible, no text, no logos, licence plates not readable.';
export const SEQUENCES = {
  q01_car_enter: 'A small white car drives slowly from the far end of the pedestrian street toward the camera while tourists step aside.',
  q02_scooter_fast: 'An electric scooter rider rides fast straight through a crowd of pedestrians from left to right.',
  q03_ebike_fast: 'A food-delivery rider on an electric bike speeds through a busy crowd of pedestrians toward the camera.',
  q04_bike_slow: 'A cyclist rides very slowly along the edge of the street among a few pedestrians.',
  q05_van_enter: 'A white delivery van turns from the side road into the pedestrian street and stops among pedestrians.',
  q06_walkers: 'Only pedestrians strolling on the walking street, families and couples, no vehicles at all.',
  q07_road_cars: 'Cars and a bus drive along the ordinary road at the right edge of the frame; pedestrians stay on the walking street on the left; no vehicle enters the walking street.',
  q08_moto_enter: 'An electric motorbike enters the pedestrian street from the bottom of the frame and rides away from the camera.',
  q09_crowd: 'A dense holiday crowd walking slowly in both directions, no vehicles at all.',
  q10_taxi_stop: 'A yellow taxi drives up to the entrance of the pedestrian street at the top right and stops; passengers get out.',
};

const api = async (url, body) => {
  const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
  return r.json();
};
fs.mkdirSync(RAW, { recursive: true });
const want = process.argv.slice(3);
await Promise.all(Object.entries(SEQUENCES).filter(([k]) => !want.length || want.includes(k)).map(async ([k, p], n) => {
  await new Promise((r) => setTimeout(r, n * 1500)); // the API allows 2 requests per second
  const dir = path.join(OUT, k), mp4 = path.join(RAW, `${k}.mp4`);
  if (fs.existsSync(path.join(dir, 'f00.jpg'))) return console.log('skip', k);
  if (!fs.existsSync(mp4)) {
    const job = await api('https://api.x.ai/v1/videos/generations', { model: 'grok-imagine-video', prompt: `${p} ${style}`, duration: 8 });
    if (!job.request_id) return console.log('fail', k, JSON.stringify(job).slice(0, 300));
    let v;
    for (let i = 0; i < 120; i++) {
      await new Promise((r) => setTimeout(r, 5000 + n * 700));
      v = await api(`https://api.x.ai/v1/videos/${job.request_id}`);
      if (v.status === 'done' || v.status === 'failed' || v.status === 'expired') break;
    }
    if (!v?.video?.url) return console.log('fail', k, JSON.stringify(v).slice(0, 300));
    fs.writeFileSync(mp4, Buffer.from(await (await fetch(v.video.url)).arrayBuffer()));
  }
  fs.mkdirSync(dir, { recursive: true });
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', mp4, '-vf', 'fps=2', '-q:v', '4', '-start_number', '0', path.join(dir, 'f%02d.jpg')]);
  console.log('ok', k, fs.readdirSync(dir).length, 'frames');
}));
