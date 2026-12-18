// 仅构建期使用：用 xAI Grok Imagine 生成 8 秒街景视频，再切成带时间戳的图片序列（每秒 1 帧）。
// 运行时从不联网；全部为 AI 生成，非真实监控。用法：node scripts/gen-sequences.mjs <token-file> [name ...]
// 倒地后"持续躺着"的部分：视频只有 8 秒，用 ffmpeg tpad 把最后一帧延长 14 秒（如实写在 README）。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'samples');
const RAW = process.env.RAW_DIR || path.join(ROOT, 'eval', 'videos');
const cctv = 'Fixed CCTV security camera mounted high on a pole, completely static shot, no camera movement, no zoom, no cuts. '
  + 'Faces not visible or not identifiable, no text, no logos, no watermark.';
const street = 'Old red-brick historic pedestrian street in Hankou Wuhan with plane trees and stone paving, daytime.';
// label: fall = 倒地事件（应提示）；normal = 正常动作（不应提示）。cond = 边界条件
export const SEQUENCES = {
  f01_elder_faint: { label: 'fall', cond: 'day', zh: '老人走路时晕倒，躺在地上不动', en: 'Elderly man faints while walking and lies still', p: `An elderly man walking alone suddenly faints, collapses onto the stone pavement and lies flat on the ground without moving for the rest of the video. ${street}` },
  f02_trip_forward: { label: 'fall', cond: 'day', zh: '老太太绊倒向前扑倒，未起身', en: 'Elderly woman trips forward and stays down', p: `An elderly woman trips on the paving, falls forward and stays lying face-down on the ground, not getting up. ${street}` },
  f03_slip_side: { label: 'fall', cond: 'day', zh: '背包游客侧身滑倒，躺地不起', en: 'Backpacker slips sideways and stays down', p: `A tourist with a backpack slips and falls sideways onto the ground and remains lying on his side on the pavement. ${street}` },
  f04_bench_collapse: { label: 'fall', cond: 'day', zh: '男子在长椅旁倒地', en: 'Man collapses beside a bench', p: `A middle-aged man standing next to a park bench collapses onto the ground beside the bench and lies there motionless. A small city park plaza, daytime.` },
  f05_busstop: { label: 'fall', cond: 'day', zh: '女子在公交站晕倒', en: 'Woman faints at a bus stop', p: `A woman waiting at a bus stop faints and falls onto the sidewalk, lying flat on her back, not moving. Busy city sidewalk, daytime.` },
  f06_plaza_elder: { label: 'fall', cond: 'day', zh: '提购物袋的老人在广场倒下', en: 'Elderly woman with shopping bag falls in a plaza', p: `An elderly woman carrying a shopping bag loses balance in an open riverside plaza, falls to the ground and stays lying down. Riverside park plaza in Wuhan, daytime.` },
  f07_night: { label: 'fall', cond: 'night', zh: '夜间：路灯下老人倒地', en: 'Night: elderly man collapses under a streetlight', p: `At night under orange streetlights an elderly man walking slowly collapses onto the pavement and lies still on the ground. Dark night scene, low light. ${street.replace('daytime.', 'night.')}` },
  f08_rain: { label: 'fall', cond: 'rain', zh: '雨天：行人在湿滑路面滑倒', en: 'Rain: pedestrian slips on wet pavement', p: `Heavy rain. A pedestrian holding an umbrella slips on the wet shiny pavement, falls and lies on the ground, the umbrella beside him. Rainy grey day street.` },
  f09_crowd_around: { label: 'fall', cond: 'crowd', zh: '人群围观倒地者', en: 'Crowd gathers around a fallen person', p: `A man falls and lies on the ground in a pedestrian street; several passers-by gather around him in a circle looking down. ${street}` },
  f10_topdown: { label: 'fall', cond: 'topdown', zh: '俯视角：行人倒地', en: 'Top-down view: pedestrian falls', p: `Top-down bird's-eye view looking straight down from a very high camera onto a paved square. One person walking falls and lies flat on the ground. Daytime.` },
  f11_far_small: { label: 'fall', cond: 'far', zh: '远处小目标：远处行人倒地', en: 'Far away: a distant pedestrian falls', p: `Wide view of a long pedestrian street. Far away in the distance, a small figure of a person falls down and lies on the ground. ${street}` },
  f12_fog: { label: 'fall', cond: 'fog', zh: '大雾：老人倒地', en: 'Fog: elderly person falls', p: `Thick fog, low visibility. An elderly person walking in a misty park path falls down and lies on the ground without getting up. Foggy morning.` },
  n01_sit_bench: { label: 'normal', cond: 'day', zh: '坐到长椅上休息', en: 'Sits down on a bench', p: `A person walks to a park bench, sits down and stays seated, relaxing. A small city park plaza, daytime.` },
  n02_sit_steps: { label: 'normal', cond: 'day', zh: '坐在台阶上', en: 'Sits on stone steps', p: `Two young tourists sit down on wide stone steps in front of an old building and stay sitting, chatting. ${street}` },
  n03_squat: { label: 'normal', cond: 'day', zh: '蹲下看东西', en: 'Squats to look at something', p: `A man squats down on the pavement to look at something on the ground and stays squatting. ${street}` },
  n04_shoelace: { label: 'normal', cond: 'day', zh: '蹲下系鞋带', en: 'Kneels to tie shoelaces', p: `A woman stops walking, bends down on one knee and ties her shoelaces, then stands up and continues walking. ${street}` },
  n05_photo_crouch: { label: 'normal', cond: 'day', zh: '游客蹲低拍照', en: 'Tourist crouches low to take a photo', p: `A tourist crouches low on the ground holding a camera to take a photo of a friend posing in front of an old building. ${street}` },
  n06_bench_lie: { label: 'normal', cond: 'bench', zh: '躺在长椅上休息（边界）', en: 'Lies on a bench resting (edge)', p: `A man lies down on a park bench to take a nap and stays lying on the bench. A small city park, daytime.` },
  n07_kids: { label: 'normal', cond: 'day', zh: '孩子在地上玩耍', en: 'Kids playing on the ground', p: `Several children play in a plaza, one child sits on the ground playing with chalk while others run around. Daytime.` },
  n08_pick_up: { label: 'normal', cond: 'day', zh: '弯腰捡东西', en: 'Bends to pick something up', p: `A man drops his keys, bends down to pick them up and continues walking. ${street}` },
  n09_squat_child: { label: 'normal', cond: 'day', zh: '蹲下和小孩说话', en: 'Squats to talk to a child', p: `A mother squats down to talk to her small child on the sidewalk and stays squatting. ${street}` },
  n10_ground_sit: { label: 'normal', cond: 'day', zh: '盘腿坐在草地/地上', en: 'Sits cross-legged on the ground', p: `A young woman sits cross-legged on the ground in a riverside plaza reading a book. Daytime.` },
  n11_night_sit: { label: 'normal', cond: 'night', zh: '夜间：坐在路边', en: 'Night: sitting at the roadside', p: `At night under streetlights, a man sits on the curb at the side of the pedestrian street and stays sitting. ${street.replace('daytime.', 'night.')}` },
  n12_walkers: { label: 'normal', cond: 'day', zh: '正常行走的人群', en: 'People walking normally', p: `People walk normally along the pedestrian street, nobody falls. ${street}` },
};

const token = fs.readFileSync(process.argv[2], 'utf8').trim();
const api = async (url, body) => {
  for (let a = 1; ; a++) {
    try {
      const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
      return await r.json();
    } catch (e) { if (a >= 5) return { error: String(e) }; await new Promise((r) => setTimeout(r, 3000 * a)); }
  }
};
fs.mkdirSync(RAW, { recursive: true });
const want = process.argv.slice(3);
await Promise.all(Object.entries(SEQUENCES).filter(([k]) => !want.length || want.includes(k)).map(async ([k, s], n) => {
  await new Promise((r) => setTimeout(r, n * 1500)); // API 限速约 2 次/秒
  const dir = path.join(OUT, k), mp4 = path.join(RAW, `${k}.mp4`);
  if (fs.existsSync(path.join(dir, 'f00.jpg'))) return console.log('skip', k);
  if (!fs.existsSync(mp4)) {
    const jobFile = `${mp4}.job`; // 记下任务号：脚本中断后重跑不重复生成
    const job = fs.existsSync(jobFile) ? JSON.parse(fs.readFileSync(jobFile, 'utf8')) : await api('https://api.x.ai/v1/videos/generations', { model: 'grok-imagine-video', prompt: `${s.p} ${cctv}`, duration: 8 });
    if (!job.request_id) return console.log('fail', k, JSON.stringify(job).slice(0, 300));
    fs.writeFileSync(jobFile, JSON.stringify(job));
    let v;
    for (let i = 0; i < 160; i++) {
      await new Promise((r) => setTimeout(r, 5000 + n * 300));
      v = await api(`https://api.x.ai/v1/videos/${job.request_id}`);
      if (v.status === 'done' || v.status === 'failed' || v.status === 'expired') break;
    }
    if (!v?.video?.url) return console.log('fail', k, JSON.stringify(v).slice(0, 300));
    for (let a = 1; a <= 4; a++) { try { fs.writeFileSync(mp4, Buffer.from(await (await fetch(v.video.url)).arrayBuffer())); break; } catch (e) { if (a === 4) return console.log('fail download', k); await new Promise((r) => setTimeout(r, 4000)); } }
  }
  fs.mkdirSync(dir, { recursive: true });
  // 每秒 1 帧；末帧延长 14 秒 → 约 22 帧，覆盖"倒地 ≥10 秒"的判定窗口
  execFileSync('nice', ['-n', '19', 'ffmpeg', '-loglevel', 'error', '-y', '-i', mp4, '-vf', 'tpad=stop_mode=clone:stop_duration=14,fps=1,scale=960:-2', '-q:v', '4', '-start_number', '0', path.join(dir, 'f%02d.jpg')]);
  const frames = fs.readdirSync(dir).filter((f) => /^f\d+\.jpg$/.test(f)).sort();
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', path.join(dir, 'f07.jpg'), '-vf', 'scale=240:-2', '-q:v', '6', path.join(dir, 'thumb.jpg')]); // 示例条缩略图
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ title: { zh: s.zh, en: s.en }, label: s.label, cond: s.cond, camera: 'C0' + ((n % 9) + 1), thumb: 'thumb.jpg', interval: 1, sequence: true, generatedSeconds: 8, paddedSeconds: 14, source: { zh: 'xAI Grok Imagine 生成的 8 秒视频，每秒取 1 帧，末帧延长 14 秒模拟"一直躺着"（scripts/gen-sequences.mjs），非真实监控。', en: '8-second xAI Grok Imagine video, 1 frame/s, last frame held 14 s to simulate "stays down" (scripts/gen-sequences.mjs); not real surveillance.' }, frames }, null, 1));
  console.log('ok', k, frames.length, 'frames');
}));
