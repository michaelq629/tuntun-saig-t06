// Build-time only: generates the cross-camera "target" snapshots for #07 with the xAI image API (grok-imagine-image).
// Never called at runtime; tracking is fully offline. No real surveillance footage: every image is AI-generated.
// 8 targets (people / a suitcase / an e-bike) each walk past all 4 simulated cameras in a set order; the
// first sighting shows the target alone (it is the query screenshot), later sightings add other pedestrians.
// 8 look-alike distractors (same outfit, ONE colour changed) test precision.
// Ground truth goes to library/targets.json. Usage: node scripts/gen-targets.mjs <xai-token-file> [--plan-only]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const LIB = path.join(ROOT, 'library');
const IMG = path.join(LIB, 'images');
const DAY = '2026-12-18';

const CAMERAS = {
  C01: 'the open plaza outside a metro station exit in a Chinese city, glass entrance canopy, railings and planters',
  C02: 'a busy commercial pedestrian street with shop fronts and signboards in Wuhan',
  C03: 'a city crosswalk at a road intersection with traffic lights, cars waiting, electric scooters in the bike lane',
  C04: 'a bus stop on a tree-lined city road, a bus shelter and a sidewalk with plane trees',
};

// kind: person | suitcase | ebike.  look: English prompt fragment.  alt: the look-alike (one colour changed).
export const TARGETS = [
  { id: 'T1', kind: 'person', zh: '走失儿童：红色连帽衫、蓝牛仔裤、黄色双肩包', look: 'a young child about 8 years old wearing a bright red hoodie, blue jeans and a yellow backpack', alt: 'a young child about 8 years old wearing a bright green hoodie, blue jeans and a yellow backpack', route: ['C01', 'C02', 'C03', 'C04'], start: '15:05' },
  { id: 'T2', kind: 'suitcase', zh: '粉色拉杆箱（米色长大衣女子拖行）', look: 'a woman in a long beige coat and black trousers pulling a large pink hard-shell rolling suitcase', alt: 'a woman in a long beige coat and black trousers pulling a large blue hard-shell rolling suitcase', route: ['C04', 'C02', 'C01', 'C03'], start: '09:40' },
  { id: 'T3', kind: 'person', zh: '绿夹克、灰裤、黑色棒球帽、黑双肩包男子', look: 'a man wearing a dark green jacket, gray trousers, a black baseball cap and a black backpack', alt: 'a man wearing a dark red jacket, gray trousers, a black baseball cap and a black backpack', route: ['C03', 'C01', 'C02', 'C04'], start: '11:20' },
  { id: 'T4', kind: 'person', zh: '藏青羽绒服、棕裤、灰毛线帽、拄拐杖老人', look: 'an elderly man wearing a navy blue down jacket, brown trousers and a gray knit beanie, walking slowly with a walking cane', alt: 'an elderly man wearing a light gray down jacket, brown trousers and a gray knit beanie, walking slowly with a walking cane', route: ['C02', 'C03', 'C04', 'C01'], start: '08:15' },
  { id: 'T5', kind: 'person', zh: '紫色羽绒服、黑短裙、白色斜挎包女孩', look: 'a teenage girl wearing a purple down jacket, a black skirt with black tights and a white crossbody bag', alt: 'a teenage girl wearing an orange down jacket, a black skirt with black tights and a white crossbody bag', route: ['C04', 'C03', 'C02', 'C01'], start: '13:10' },
  { id: 'T6', kind: 'ebike', zh: '橙色卫衣骑白色电动车男子', look: 'a man in an orange hoodie and blue jeans riding a white electric bike (e-bike) with a black basket at the front', alt: 'a man in a blue hoodie and blue jeans riding a white electric bike (e-bike) with a black basket at the front', route: ['C02', 'C01', 'C04', 'C03'], start: '16:30' },
  { id: 'T7', kind: 'person', zh: '白色长大衣、黑裤、红色手提包女子', look: 'a woman wearing a long white coat, black trousers and carrying a red leather handbag', alt: 'a woman wearing a long black coat, black trousers and carrying a red leather handbag', route: ['C01', 'C04', 'C03', 'C02'], start: '18:40' },
  { id: 'T8', kind: 'suitcase', zh: '银色拉杆箱（黑色皮夹克男子拖行）', look: 'a man in a black leather jacket and light beige trousers pulling a silver rolling suitcase', alt: 'a man in a brown leather jacket and light beige trousers pulling a silver rolling suitcase', route: ['C03', 'C02', 'C04', 'C01'], start: '10:30' },
];

const OTHERS = [
  'a man in a black down jacket and blue jeans', 'a woman in a gray long coat with a black handbag', 'an elderly woman in a brown jacket',
  'a man in a navy jacket and black trousers looking at a phone', 'a woman in a beige sweater and black trousers', 'a teenage boy in a gray hoodie',
];
let seed = 707;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const hm = (s) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
function lighting(m) {
  if (m < 9 * 60) return 'early morning, soft cool light';
  if (m < 11.5 * 60) return 'morning daylight';
  if (m < 14 * 60) return 'midday, bright overcast light';
  if (m < 16.5 * 60) return 'afternoon sun with long shadows';
  if (m < 18 * 60) return 'dusk, sunset glow, street lights just turned on';
  return 'night, lit by street lamps and shop lights';
}
const prompt = (cam, m, fg, alone) => `Fixed security camera view from about 4 meters high, wide angle, looking down at ${CAMERAS[cam]}. Time of day: ${lighting(m)}. In the foreground: ${fg}.${alone ? ' Nobody else near them; only a few tiny pedestrians far in the background.' : ' A few other pedestrians small in the background in dark neutral clothes.'} People seen at a distance, faces small and not clearly visible. Realistic CCTV-like photo, slightly grainy, no text, no timestamp overlay, no logos.`;

export function plan() {
  const images = [];
  for (const t of TARGETS) {
    let m = hm(t.start);
    t.route.forEach((cam, k) => {
      const others = k === 0 ? [] : [OTHERS[Math.floor(rnd() * OTHERS.length)]];
      images.push({ id: `${t.id}-${k + 1}`, camera: cam, time: `${DAY}T${hhmm(m)}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}+08:00`, target: t.id, query: k === 0, prompt: prompt(cam, m, [t.look, ...others].join('; '), k === 0) });
      m += 6 + Math.floor(rnd() * 9);
    });
    const dm = hm(t.start) + 40 + Math.floor(rnd() * 60), dcam = t.route[Math.floor(rnd() * 4)];
    images.push({ id: `D${t.id.slice(1)}`, camera: dcam, time: `${DAY}T${hhmm(dm)}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}+08:00`, lookalikeOf: t.id, prompt: prompt(dcam, dm, `${t.alt}; ${OTHERS[Math.floor(rnd() * OTHERS.length)]}`, false) });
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
  fs.writeFileSync(path.join(LIB, 'targets.json'), JSON.stringify({ source: 'AI-generated with xAI grok-imagine-image at build time (no real surveillance footage)', targets: TARGETS.map(({ id, kind, zh, look, alt, route }) => ({ id, kind, zh, look, alt, route })), images: images.map((im) => ({ ...im, file: `images/${im.id}.jpg` })) }, null, 1));
  console.log(`planned ${images.length} snapshots`);
  if (!process.argv.includes('--plan-only')) {
    const token = fs.readFileSync(process.argv[2], 'utf8').trim();
    const queue = [...images]; let done = 0;
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let im; (im = queue.shift());) { const r = await generate(im, token); done++; console.log(`${done}/${images.length} ${im.id} ${r}`); }
    }));
  }
}
