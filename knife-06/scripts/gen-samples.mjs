// 仅在构建时运行：用 xAI 图像接口生成测试图（道具刀 + 常见长条物）。运行时完全离线，不调用任何云接口。
// Build-time only: AI-generated test pictures (prop blades held openly by actors + everyday long objects).
// No real surveillance footage anywhere. Usage: node scripts/gen-samples.mjs <token-file> [set ...]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const token = fs.readFileSync(process.argv[2], 'utf8').trim();
const SAMPLES = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'samples');
const cctv = 'Realistic photo from a street security camera mounted about 4 metres high, wide view, natural colours, Wuhan city street. Faces small and not identifiable, no text, no logos, no timestamp.';
const eye = 'Realistic candid photo at eye level, Wuhan city street, natural light. Faces not the focus, no text, no logos.';
const prop = 'It is a harmless film prop held calmly during a street film shoot, no violence, no blood, nobody is threatened.';
// 正样本：手持或露出的长刀（道具），刀身清楚可见；刀型、姿势、场景、视角都轮换，避免只学会一种画面
const BLADES = ['a long machete-style prop blade', 'a long chef knife prop with a shiny steel blade', 'a dagger prop with a silver blade',
  'a long watermelon knife prop (Chinese cleaver-shaped long blade)', 'a straight single-edged prop sword (dao)', 'a large kitchen cleaver prop'];
const POSES = ['holding it openly in one hand, blade pointing down by the leg', 'holding it raised at chest height, blade clearly visible',
  'carrying it over the shoulder', 'walking with it held out to the side'];
const PLACES = ['on a pedestrian shopping street', 'at a metro station entrance plaza', 'beside a busy road crossing', 'in a small market lane'];
const blade = [];
for (let i = 0; i < 24; i++) {
  const b = BLADES[i % BLADES.length], p = POSES[(i * 7 + 1) % POSES.length], pl = PLACES[(i * 3) % PLACES.length];
  blade.push([`b${String(i + 1).padStart(2, '0')}`, `A man in casual clothes ${p}: ${b} ${pl}, other pedestrians around. ${prop} ${i % 2 ? cctv : eye}`]);
}
// 常见长条物（误报对照）：每类 5 张，姿势和场景同样轮换
const CONF = {
  umbrella: ['a closed long umbrella held in his hand', 'a closed folding umbrella in her hand', 'an open umbrella over her head in light rain', 'a long closed umbrella carried over the shoulder', 'a closed black umbrella used like a walking cane'],
  selfie: ['a selfie stick extended with a phone on top, taking a selfie', 'a silver selfie stick held out to the side', 'a black telescopic selfie stick held at chest height', 'a selfie stick held up high filming a video', 'a folded selfie stick held down by the leg'],
  baguette: ['a long baguette bread held in one hand', 'a paper bag with two baguettes sticking out', 'a long baguette held up at chest height', 'a baguette carried under the arm', 'a long French bread held out to the side'],
  fan: ['an open folding paper fan held in front of the chest', 'a closed folding fan held like a stick', 'a large open Chinese silk fan held up high', 'a closed wooden folding fan pointing forward', 'a round hand fan held near the face'],
  phone: ['a smartphone held in one hand looking at the screen', 'a phone held up to take a photo', 'a phone and a long power bank in his hand', 'a phone held at the side of the leg', 'a tablet held in both hands'],
  stick: ['a wooden walking stick', 'a metal hiking pole held in one hand', 'a long bamboo pole carried over the shoulder', 'a broom held in one hand', 'a metal crutch'],
  rod: ['a packed fishing rod in its bag over the shoulder', 'a long telescopic fishing rod held up', 'a fishing rod held at the side', 'a short fishing rod and a bucket', 'a fishing rod held pointing forward'],
  poster: ['a rolled-up poster tube under the arm', 'a rolled poster held in one hand', 'a long cardboard tube held up at chest height', 'a rolled yoga mat in hand', 'a rolled newspaper held like a baton'],
};
const conf = [];
for (const [k, list] of Object.entries(CONF)) list.forEach((what, i) => conf.push([`${k}_${i + 1}`, `A person walking with ${what} ${PLACES[(i + k.length) % PLACES.length]}, other pedestrians around. ${i % 2 ? cctv : eye}`]));
// 边界条件：只能靠生成的场景（远小、半遮挡、怪角度）；夜/雨/雾/模糊/低清/反光用 edge-augment.py 从正样本合成
const edge = [
  ['e_small1', `Very wide high view of a long plaza, one tiny distant man far away holding a long prop machete openly. ${prop} ${cctv}`],
  ['e_small2', `Wide view of a crowded street, a man in the far background holding a long prop knife at his side, small in the frame. ${prop} ${cctv}`],
  ['e_bag1', `A man with a prop long knife half sticking out of his backpack, handle and part of the blade visible. ${prop} ${eye}`],
  ['e_bag2', `A man holding a prop long knife partly hidden behind his leg, only part of the blade visible. ${prop} ${cctv}`],
  ['e_angle1', `Camera looking straight down from above at a man holding a long prop knife on a pavement. ${prop}`],
  ['e_angle2', `Low angle from the ground, a man holding a long prop knife pointing towards the sky. ${prop} ${eye}`],
  ['e_night', `Night street under orange street lights, a man holding a long prop machete openly. ${prop} ${cctv}`],
  ['e_rain', `Rainy evening, wet road reflections, a man holding a long prop knife openly. ${prop} ${cctv}`],
  ['e_glare', `Strong backlit sunset with lens glare, a man holding a long shiny prop knife. ${prop} ${eye}`],
  ['e_conf_night', `Night street under street lights, a man holding a closed long umbrella. ${cctv}`],
];
// 第二批（留出测试集，不参与任何调参）：人物、衣着、天气、场景都换掉，检验是否只记住了第一批的样子
const WHO = ['A young woman in a red coat', 'An older man in a dark jacket', 'A teenager in a school tracksuit', 'A delivery worker in a yellow uniform', 'A woman in a long beige trench coat', 'A man in a white shirt and black trousers'];
const blade2 = [], conf2 = [];
for (let i = 0; i < 18; i++) {
  const who = WHO[i % WHO.length], b = BLADES[(i + 2) % BLADES.length], p = POSES[(i + 3) % POSES.length], pl = PLACES[(i + 1) % PLACES.length];
  blade2.push([`t${String(i + 1).padStart(2, '0')}`, `${who} ${p}: ${b} ${pl}, other pedestrians around. ${prop} ${i % 3 ? cctv : eye}`]);
}
Object.entries(CONF).forEach(([k, list], j) => list.slice(0, 3).forEach((what, i) => conf2.push([`${k}_t${i + 1}`, `${WHO[(i + j) % WHO.length]} walking with ${what} ${PLACES[(i + j) % PLACES.length]}, other pedestrians around. ${(i + j) % 2 ? cctv : eye}`])));
const SETS = { blade, confuser: conf, edge, holdout: [...blade2, ...conf2] };
const want = process.argv.slice(3);
const jobs = Object.entries(SETS).filter(([s]) => !want.length || want.includes(s)).flatMap(([set, list]) => list.map(([k, p]) => ({ set, k, p })));
async function one({ set, k, p }) {
  fs.mkdirSync(path.join(SAMPLES, set), { recursive: true });
  const out = path.join(SAMPLES, set, `${k}.jpg`);
  if (fs.existsSync(out)) return;
  for (let tries = 0; tries < 2; tries++) {
    try {
      const r = await fetch('https://api.x.ai/v1/images/generations', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ model: 'grok-imagine-image', prompt: p, n: 1, response_format: 'b64_json' }) });
      const j = await r.json();
      const b64 = j.data?.[0]?.b64_json;
      if (!b64) { console.log('fail', k, JSON.stringify(j).slice(0, 200)); continue; }
      const tmp = `${out}.raw`; fs.writeFileSync(tmp, Buffer.from(b64, 'base64'));
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-vf', "scale='min(1024,iw)':-2", '-q:v', '4', out]); fs.unlinkSync(tmp);
      fs.appendFileSync(path.join(SAMPLES, set, 'prompts.jsonl'), JSON.stringify({ file: `${k}.jpg`, prompt: p }) + '\n');
      console.log('ok', set, k); return;
    } catch (e) { console.log('err', k, String(e).slice(0, 200)); }
  }
}
const queue = [...jobs];
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await one(queue.shift()); }));
