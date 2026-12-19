import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'samples');
const DIRS = { undefined: OUT, dev: path.join(ROOT, 'eval', 'dev'), holdout: path.join(ROOT, 'eval', 'holdout') };
const RAW = process.env.RAW_DIR || path.join(ROOT, 'eval', 'videos');
const cctv = 'Fixed CCTV security camera mounted high on a pole, completely static shot, no camera movement, no zoom, no cuts. '
  + 'Faces not visible or not identifiable, no text, no logos, no watermark.';
const street = 'Old red-brick historic pedestrian street in Hankou Wuhan with plane trees and stone paving, daytime.';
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
  f13_elder_cane: { label: 'fall', cond: 'day', zh: '拄拐老人侧身摔倒', en: 'Elderly man with a cane falls sideways', p: `An elderly man walking with a cane loses balance, falls sideways onto the pavement and lies there, the cane beside him. ${street}` },
  f14_jogger: { label: 'fall', cond: 'day', zh: '江边跑步者突然倒地', en: 'Jogger collapses on a riverside path', p: `A jogger running along a riverside promenade suddenly collapses and lies on his back on the ground, not moving. Riverside park in Wuhan, daytime.` },
  f15_steps: { label: 'fall', cond: 'day', zh: '女子从台阶摔下躺在台阶下', en: 'Woman falls down steps and lies at the bottom', p: `A woman walking down wide stone steps in front of an old building trips, falls and lies at the bottom of the steps on the ground. ${street}` },
  f16_market: { label: 'fall', cond: 'crowd', zh: '热闹街市里有人倒地，行人绕行', en: 'Man collapses in a busy market street', p: `A busy market street with many pedestrians. A man suddenly collapses and lies on the ground while other people keep walking around him. Daytime.` },
  f17_dusk: { label: 'fall', cond: 'night', zh: '黄昏：老太太在路灯旁倒下', en: 'Dusk: elderly woman collapses by a lamp post', p: `At dusk with dim light, an elderly woman walking past a lamp post collapses onto the pavement and lies still. ${street.replace('daytime.', 'dusk.')}` },
  f18_occluded: { label: 'fall', cond: 'occlusion', zh: '遮挡：在矮绿篱后倒地，腿被挡住', en: 'Occlusion: falls behind a low hedge, legs hidden', p: `A man walking behind a low hedge in a park falls down and lies on the ground behind the hedge, so his legs are hidden by the hedge and only his upper body is visible. Daytime.` },
  f19_courier: { label: 'fall', cond: 'day', zh: '外卖员在电动车旁倒地', en: 'Delivery rider collapses beside his e-bike', p: `A food delivery rider standing next to his parked electric scooter collapses onto the sidewalk and lies on his side next to the scooter. City sidewalk, overcast day.` },
  f20_line_of_sight: { label: 'fall', cond: 'los', zh: '沿视线方向倒地（头朝摄像头）', en: 'Falls along the line of sight (head towards camera)', p: `A man walking straight towards the camera falls forward and lies face-down with his head towards the camera and his feet pointing away. ${street}` },
  n13_tai_chi: { label: 'normal', cond: 'day', zh: '老人打太极、低位下蹲', en: 'Elderly people doing tai chi, low stances', p: `A group of elderly people doing slow tai chi in a riverside plaza, some in deep low stances. Morning, daytime.` },
  n14_stretch: { label: 'normal', cond: 'day', zh: '跑步者弯腰拉伸', en: 'Jogger bends forward to stretch', p: `A jogger stops and bends forward to stretch, touching her toes, then stands up and keeps stretching. Riverside path, daytime.` },
  n15_curb_eat: { label: 'normal', cond: 'day', zh: '坐在马路牙子上吃东西', en: 'Sits on the curb eating', p: `A young man sits on the curb at the side of the pedestrian street eating a snack and stays sitting. ${street}` },
  n16_pet_dog: { label: 'normal', cond: 'day', zh: '蹲下摸狗', en: 'Kneels to pet a dog', p: `A woman kneels down on the pavement to pet a small dog and stays kneeling, smiling. ${street}` },
  n17_squat_phone: { label: 'normal', cond: 'day', zh: '靠墙蹲着看手机', en: 'Squats against a wall looking at a phone', p: `A man squats down with his back against a brick wall, looking at his phone, and stays squatting. ${street}` },
  n18_child_ants: { label: 'normal', cond: 'day', zh: '小孩蹲下看蚂蚁', en: 'Child crouches to look at ants', p: `A small child crouches down low on the pavement to look at ants on the ground while a parent stands nearby. Daytime park.` },
  n19_bench_group: { label: 'normal', cond: 'day', zh: '几位老人坐长椅聊天', en: 'Elderly people chatting on benches', p: `Several elderly people sit on park benches chatting, some leaning back. A small city park plaza, daytime.` },
  n20_rain_squat: { label: 'normal', cond: 'rain', zh: '雨天：撑伞蹲下捡东西', en: 'Rain: squats with umbrella to pick something up', p: `Rain. A woman with an umbrella squats down to pick up a dropped bag, then stands and walks on. Wet street, rainy day.` },
  d01_far_plaza: { split: 'dev', label: 'fall', cond: 'far', zh: '远处广场：小小的人影倒地', en: 'Far plaza: a tiny figure falls', p: `Very wide high view of a large city square. Far away, a small elderly figure walking alone collapses and lies on the ground. Daytime.` },
  d02_far_street: { split: 'dev', label: 'fall', cond: 'far', zh: '长街远端有人倒地', en: 'Far end of a long street: someone falls', p: `Long straight pedestrian street seen from a high pole camera. At the far end, a small distant person falls down and stays lying. ${street}` },
  d03_far_river: { split: 'dev', label: 'fall', cond: 'far', zh: '江滩远处有人倒地', en: 'Far riverside: someone collapses', p: `Wide view of a riverside promenade. A distant small figure walking far from the camera collapses and lies on the path. Daytime.` },
  d04_fog_square: { split: 'dev', label: 'fall', cond: 'fog', zh: '雾天广场倒地', en: 'Foggy square: a fall', p: `Thick morning fog over a paved square, low visibility. A man walking falls down and lies flat on the ground. Foggy.` },
  d05_haze_street: { split: 'dev', label: 'fall', cond: 'fog', zh: '雾霾街道倒地', en: 'Hazy street: a fall', p: `Grey smog haze. A woman on the sidewalk collapses and lies on the ground. Hazy low-contrast day.` },
  d06_curl_side: { split: 'dev', label: 'fall', cond: 'curled', zh: '侧身蜷缩倒地', en: 'Falls and curls up on the side', p: `An elderly man clutches his chest, sinks to the ground and lies curled up on his side in a fetal position, not moving. ${street}` },
  d07_curl_knees: { split: 'dev', label: 'fall', cond: 'curled', zh: '跪倒后趴伏不动', en: 'Collapses onto knees and slumps forward', p: `A woman suddenly collapses onto her knees and slumps forward with her head on the ground, staying motionless in that position. ${street}` },
  d08_slump_wall: { split: 'dev', label: 'fall', cond: 'curled', zh: '靠墙滑倒瘫坐后侧倒', en: 'Slides down a wall and slumps sideways', p: `A man leaning on a brick wall slides down, slumps and tips over sideways onto the ground, lying still. ${street}` },
  d09_occl_car: { split: 'dev', label: 'fall', cond: 'occlusion', zh: '车后倒地，下半身被车挡住', en: 'Falls behind a parked car, lower body hidden', p: `A pedestrian walking behind a parked car falls down; he lies on the ground and his legs are hidden behind the car. City street, daytime.` },
  d10_occl_planter: { split: 'dev', label: 'fall', cond: 'occlusion', zh: '花坛后倒地，腿被挡住', en: 'Falls behind a planter, legs hidden', p: `A woman falls beside a large stone flower planter in a plaza; she lies on the ground and the planter hides her legs. Daytime.` },
  d11_occl_bench: { split: 'dev', label: 'fall', cond: 'occlusion', zh: '长椅后倒地，部分被挡', en: 'Falls behind a bench, partly hidden', p: `An elderly man falls on the ground just behind a park bench and lies there; the bench partly hides his body. Small park, daytime.` },
  d12_topdown2: { split: 'dev', label: 'fall', cond: 'topdown', zh: '俯视：小区道路有人倒地', en: 'Top-down: a fall on an estate road', p: `Top-down view from a high camera looking almost straight down on a residential compound path. A person walking falls and lies on the ground. Daytime.` },
  d13_bench_lie2: { split: 'dev', label: 'normal', cond: 'bench', zh: '躺长椅看手机（负样本）', en: 'Lies on a bench with a phone (negative)', p: `A young man lies on his back on a park bench looking at his phone and stays lying on the bench. Small park, daytime.` },
  d14_bench_lie3: { split: 'dev', label: 'normal', cond: 'bench', zh: '老人在长椅上侧躺午睡（负样本）', en: 'Elderly man naps on his side on a bench (negative)', p: `An elderly man naps lying on his side on a long stone bench in a riverside park, staying on the bench. Daytime.` },
  d15_hug_knees: { split: 'dev', label: 'normal', cond: 'day', zh: '抱膝坐在地上', en: 'Sits on the ground hugging knees', p: `A teenager sits on the pavement hugging his knees, resting his head on his arms, and stays sitting. ${street}` },
  d16_squat_fix: { split: 'dev', label: 'normal', cond: 'day', zh: '蹲下修自行车', en: 'Squats to fix a bicycle', p: `A man squats next to a bicycle on the sidewalk fixing the chain and stays squatting. Daytime street.` },
  d17_kneel_photo: { split: 'dev', label: 'normal', cond: 'day', zh: '单膝跪地拍低角度照片', en: 'Kneels on one knee for a low-angle photo', p: `A photographer kneels on one knee and leans low to take a low-angle photo of an old building, staying in position. ${street}` },
  d18_far_walk: { split: 'dev', label: 'normal', cond: 'far', zh: '远处行人正常走动（负样本）', en: 'Distant people walking (negative)', p: `Very wide high view of a large city square with many small distant people walking and standing, nobody falls. Daytime.` },
  d19_fog_walk: { split: 'dev', label: 'normal', cond: 'fog', zh: '雾天行人走过、有人蹲下', en: 'Fog: people walk, one squats', p: `Thick fog in a park. A few people walk slowly; one person squats down to tie a shoe and stands up again. Foggy morning.` },
  d20_crouch_child: { split: 'dev', label: 'normal', cond: 'day', zh: '家长蹲下给孩子擦脸', en: 'Parent crouches to wipe a child’s face', p: `A father crouches down on the sidewalk to wipe his small child's face and stays crouching. ${street}` },
  h01: { split: 'holdout', label: 'fall', cond: 'day', zh: '地铁口老人倒地', en: 'Elderly man falls at a metro exit', p: `Outside a metro station exit on a wide sidewalk, an old man walking out suddenly falls down and lies on the pavement. Busy city, daytime.` },
  h02: { split: 'holdout', label: 'fall', cond: 'day', zh: '医院门口女子晕倒', en: 'Woman faints at a hospital entrance', p: `In front of a hospital entrance plaza, a woman walking slowly faints and collapses on the ground, lying still. Daytime.` },
  h03: { split: 'holdout', label: 'fall', cond: 'day', zh: '小区步道老人跌倒', en: 'Elderly woman falls on an estate path', p: `On a residential compound walkway lined with shrubs, an elderly woman trips and falls, lying on the ground without getting up. Daytime.` },
  h04: { split: 'holdout', label: 'fall', cond: 'day', zh: '江汉路步行街游客摔倒', en: 'Tourist falls on a shopping street', p: `A busy pedestrian shopping street with shop fronts. A tourist slips and falls onto the ground and stays lying while others pass. Daytime.` },
  h05: { split: 'holdout', label: 'fall', cond: 'day', zh: '公园小路男子倒地', en: 'Man collapses on a park path', p: `A middle-aged man walking on a park path between lawns collapses and lies on his back on the path. Daytime.` },
  h06: { split: 'holdout', label: 'fall', cond: 'day', zh: '路口等红灯时晕倒', en: 'Faints while waiting at a crossing', p: `At a street crossing, a man waiting on the sidewalk faints and falls to the ground, lying motionless. Daytime city.` },
  h07: { split: 'holdout', label: 'fall', cond: 'day', zh: '广场舞旁老人倒地', en: 'Elderly man falls near square dancers', p: `In a public square where a group dances in the background, an elderly man standing alone collapses and lies on the ground. Evening daylight.` },
  h08: { split: 'holdout', label: 'fall', cond: 'day', zh: '骑楼下女子摔倒', en: 'Woman falls under an arcade', p: `Under the arcade of an old colonial building, a woman walking falls forward and lies on the stone floor. Daytime.` },
  h09: { split: 'holdout', label: 'fall', cond: 'day', zh: '台阶上方男子倒下', en: 'Man falls at the top of steps', p: `At the top of a short flight of stairs in a plaza, a man collapses and lies flat on the landing. Daytime.` },
  h10: { split: 'holdout', label: 'fall', cond: 'day', zh: '超市门口老人摔倒', en: 'Elderly man falls outside a supermarket', p: `Outside a small supermarket on a sidewalk, an elderly man carrying a bag falls and lies on the ground. Daytime.` },
  h11: { split: 'holdout', label: 'fall', cond: 'day', zh: '斜角度：女子侧摔', en: 'Oblique view: woman falls sideways', p: `Camera at an oblique angle on a corner. A woman walking diagonally across the frame falls sideways and lies on the pavement. Daytime.` },
  h12: { split: 'holdout', label: 'fall', cond: 'day', zh: '公交车站男子倒地', en: 'Man collapses at a bus stop', p: `At a bus shelter on a city road, a man standing waiting collapses and lies on the sidewalk next to the shelter. Daytime.` },
  h13: { split: 'holdout', label: 'fall', cond: 'night', zh: '夜间：夜市边有人倒地', en: 'Night: someone falls by a night market', p: `At night near a lit street food market, a man walking collapses and lies on the ground. Night, mixed artificial light.` },
  h14: { split: 'holdout', label: 'fall', cond: 'night', zh: '夜间：昏暗巷子老人倒地', en: 'Night: elderly man falls in a dim lane', p: `At night in a dim narrow lane lit by one streetlight, an elderly man falls and lies on the ground. Dark night.` },
  h15: { split: 'holdout', label: 'fall', cond: 'rain', zh: '小雨：路人滑倒', en: 'Drizzle: pedestrian slips', p: `Light rain on a shiny sidewalk. A pedestrian slips and falls, lying on the wet ground. Grey rainy day.` },
  h16: { split: 'holdout', label: 'fall', cond: 'fog', zh: '薄雾：江边有人倒地', en: 'Mist: a fall by the river', p: `Light mist over a riverside walkway. A person walking falls and lies on the ground. Misty morning.` },
  h17: { split: 'holdout', label: 'fall', cond: 'far', zh: '远处：广场另一端有人倒地', en: 'Far: someone falls across the square', p: `Wide view across a big square. On the far side, a small figure falls and lies on the ground. Daytime.` },
  h18: { split: 'holdout', label: 'fall', cond: 'crowd', zh: '人群中有人倒地，旁人围上来', en: 'Someone falls in a crowd and people gather', p: `In a crowded plaza a woman collapses; a few bystanders stop and stand around her while she lies on the ground. Daytime.` },
  h19: { split: 'holdout', label: 'fall', cond: 'occlusion', zh: '被垃圾桶挡住一半的倒地者', en: 'A fallen person half hidden by a bin', p: `A man falls next to a large street rubbish bin and lies on the ground; the bin hides half of his body. Daytime.` },
  h20: { split: 'holdout', label: 'fall', cond: 'curled', zh: '老人倒地后蜷缩', en: 'Elderly woman falls and curls up', p: `An elderly woman falls on the sidewalk and lies curled up on her side, not getting up. Daytime.` },
  h21: { split: 'holdout', label: 'normal', cond: 'day', zh: '地铁口坐台阶等人', en: 'Sits on steps at a metro exit', p: `Outside a metro station, a young woman sits on low steps waiting, staying seated. Daytime.` },
  h22: { split: 'holdout', label: 'normal', cond: 'day', zh: '蹲着和小狗玩', en: 'Squats playing with a puppy', p: `A man squats on the sidewalk playing with a puppy and stays squatting. Daytime.` },
  h23: { split: 'holdout', label: 'normal', cond: 'day', zh: '系鞋带', en: 'Ties a shoelace', p: `A jogger stops on a park path, kneels to tie a shoelace, then gets up and continues. Daytime.` },
  h24: { split: 'holdout', label: 'normal', cond: 'day', zh: '蹲下拍地上的花', en: 'Crouches to photograph flowers', p: `A woman crouches low on the ground holding her phone to take a photo of flowers in a flower bed. Daytime park.` },
  h25: { split: 'holdout', label: 'normal', cond: 'day', zh: '老人坐在马扎上下棋', en: 'Elderly men play chess on stools', p: `Two elderly men sit on small folding stools playing Chinese chess on the sidewalk. Daytime.` },
  h26: { split: 'holdout', label: 'normal', cond: 'day', zh: '孩子坐地上玩玩具', en: 'Child sits on the ground with toys', p: `A small child sits on the ground playing with toys while a parent stands nearby. Plaza, daytime.` },
  h27: { split: 'holdout', label: 'normal', cond: 'day', zh: '弯腰捡起掉落的手机', en: 'Bends to pick up a dropped phone', p: `A man drops his phone, bends down, picks it up and keeps walking. Busy street, daytime.` },
  h28: { split: 'holdout', label: 'normal', cond: 'day', zh: '公交站坐长椅', en: 'Sits on a bus-stop bench', p: `People sit on the bench in a bus shelter waiting for the bus. Daytime city.` },
  h29: { split: 'holdout', label: 'normal', cond: 'day', zh: '蹲着整理背包', en: 'Squats to sort a backpack', p: `A tourist squats on the pavement and rummages in a backpack placed on the ground, staying squatting. ${street}` },
  h30: { split: 'holdout', label: 'normal', cond: 'day', zh: '花坛边坐着吃冰淇淋', en: 'Sits on a planter edge eating ice cream', p: `A couple sit on the edge of a flower planter eating ice cream. Plaza, daytime.` },
  h31: { split: 'holdout', label: 'normal', cond: 'day', zh: '做拉伸运动', en: 'Doing stretching exercises', p: `An elderly woman does stretching exercises in a park, bending her knees and leaning forward. Morning.` },
  h32: { split: 'holdout', label: 'normal', cond: 'day', zh: '蹲着喂鸽子', en: 'Squats to feed pigeons', p: `A man squats in a square feeding pigeons and stays squatting. Daytime.` },
  h33: { split: 'holdout', label: 'normal', cond: 'night', zh: '夜间：坐在台阶上聊天', en: 'Night: chatting on steps', p: `At night under streetlights, two friends sit on steps chatting. Night.` },
  h34: { split: 'holdout', label: 'normal', cond: 'rain', zh: '雨天：屋檐下蹲着躲雨', en: 'Rain: squats under eaves', p: `Rain. A man squats under the eaves of a shop sheltering from the rain. Rainy day.` },
  h35: { split: 'holdout', label: 'normal', cond: 'bench', zh: '躺在长椅上晒太阳', en: 'Lies on a bench sunbathing', p: `A man lies on a park bench sunbathing and stays on the bench. Sunny park.` },
  h36: { split: 'holdout', label: 'normal', cond: 'day', zh: '蹲下给孩子系鞋带', en: 'Crouches to tie a child’s shoe', p: `A mother crouches down to tie her child's shoe on the sidewalk. Daytime.` },
  h37: { split: 'holdout', label: 'normal', cond: 'crowd', zh: '人群中有人蹲下捡东西', en: 'Someone squats to pick something up in a crowd', p: `A crowded pedestrian street; one person squats to pick up a dropped item while others walk past. Daytime.` },
  h38: { split: 'holdout', label: 'normal', cond: 'day', zh: '坐在行李箱上休息', en: 'Sits on a suitcase', p: `A traveller sits on her suitcase on the sidewalk outside a station, resting. Daytime.` },
  h39: { split: 'holdout', label: 'normal', cond: 'far', zh: '远处行人坐下、蹲下', en: 'Distant people sit and squat', p: `Wide view of a big plaza; far away small people sit on benches and one squats. Daytime.` },
  h40: { split: 'holdout', label: 'normal', cond: 'day', zh: '弯腰扶着膝盖喘气', en: 'Bends over, hands on knees, catching breath', p: `A runner stops and bends over with hands on knees catching his breath, then stands up. Riverside path, daytime.` },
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
  await new Promise((r) => setTimeout(r, n * 1500));
  const dir = path.join(DIRS[s.split], k), mp4 = path.join(RAW, `${k}.mp4`);
  if (fs.existsSync(path.join(dir, 'f00.jpg'))) return console.log('skip', k);
  if (!fs.existsSync(mp4)) {
    const jobFile = `${mp4}.job`;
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
  execFileSync('nice', ['-n', '19', 'ffmpeg', '-loglevel', 'error', '-y', '-i', mp4, '-vf', 'tpad=stop_mode=clone:stop_duration=14,fps=1,scale=960:-2', '-q:v', '4', '-start_number', '0', path.join(dir, 'f%02d.jpg')]);
  const frames = fs.readdirSync(dir).filter((f) => /^f\d+\.jpg$/.test(f)).sort();
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', path.join(dir, 'f07.jpg'), '-vf', 'scale=240:-2', '-q:v', '6', path.join(dir, 'thumb.jpg')]);
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ title: { zh: s.zh, en: s.en }, label: s.label, cond: s.cond, split: s.split || 'sample', camera: 'C0' + ((n % 9) + 1), thumb: 'thumb.jpg', interval: 1, sequence: true, generatedSeconds: 8, paddedSeconds: 14, source: { zh: 'xAI Grok Imagine 生成的 8 秒视频，每秒取 1 帧，末帧延长 14 秒模拟“一直躺着”，非真实监控。', en: '8-second xAI Grok Imagine video, 1 frame/s, last frame held 14 s to simulate "stays down"; not real surveillance.' }, frames }, null, 1));
  console.log('ok', k, frames.length, 'frames');
}));
