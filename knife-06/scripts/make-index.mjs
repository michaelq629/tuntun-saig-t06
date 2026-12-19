import fs from 'node:fs';
import path from 'node:path';

const S = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'samples');
export const KINDS = {
  blade: ['道具刀', 'Prop blade'], umbrella: ['雨伞', 'Umbrella'], selfie: ['自拍杆', 'Selfie stick'], baguette: ['长面包', 'Baguette'], fan: ['扇子', 'Fan'],
  phone: ['手机/平板', 'Phone/tablet'], stick: ['拐杖/棍/扫帚', 'Cane/pole/broom'], rod: ['钓鱼竿', 'Fishing rod'], poster: ['卷起的海报/纸筒', 'Rolled poster/tube'],
};
const COND = { night: ['夜间', 'Night'], rain: ['雨天', 'Rain'], fog: ['雾天', 'Fog'], motion: ['运动模糊', 'Motion blur'], lowres: ['低清 JPEG', 'Low-res JPEG'], glare: ['逆光反光', 'Glare'],
  small: ['远处小目标', 'Small / distant'], bag: ['半遮挡', 'Partly hidden'], angle: ['特殊角度', 'Unusual angle'], conf: ['夜间雨伞', 'Umbrella at night'] };
const CASES = [['袖口露出刀柄', 'Handle out of sleeve'], ['袖口露出刀尖', 'Blade tip below cuff'], ['后裤袋露出刀柄', 'Handle in back pocket'], ['腰间别着刀', 'Tucked in waistband'],
  ['背包侧袋露出刀柄', 'Handle out of backpack'], ['购物袋露出刀', 'Knife out of shopping bag'], ['贴腿握刀', 'Held low by the thigh'], ['藏在背后', 'Held behind the back'],
  ['手掌遮住大半', 'Mostly hidden by the hand'], ['被行人挡住一部分', 'Partly blocked by a passer-by'], ['远处小目标', 'Small, far away'], ['报纸包着露刀尖', 'Wrapped in newspaper']];
const DECOYS = [['pen', '口袋里的笔', 'Pen in pocket'], ['phone', '后裤袋的手机', 'Phone in back pocket'], ['umbrella', '背包露出伞柄', 'Umbrella handle out of bag'], ['scallion', '购物袋里的大葱', 'Scallions in bag'],
  ['baguette', '纸袋里的长面包', 'Baguette in bag'], ['keys', '手里的钥匙', 'Keys in hand'], ['comb', '后裤袋的梳子', 'Comb in pocket'], ['tool', '工具包露出锤柄', 'Hammer handle out of tool bag'],
  ['fan', '腰间的折扇', 'Fan in waistband'], ['bottle', '背包侧袋的水瓶', 'Bottle in backpack'], ['magazine', '后裤袋的杂志', 'Magazine in pocket'], ['flashlight', '手里的手电筒', 'Flashlight in hand'],
  ['ruler', '袋子露出金属尺', 'Metal ruler out of bag'], ['chopsticks', '外卖袋里的筷子', 'Chopsticks in takeaway bag'], ['selfie', '腋下的自拍杆', 'Selfie stick under arm']];
const SLIGHT = { conceal: ['k02.jpg', 'k05.jpg', 'k07.jpg'], conceal2: ['k02.jpg', 'k06.jpg'] };
const kindOf = (f) => (/^(b|t)\d/.test(f) ? 'blade' : f.split('_')[0]);
const TITLES = { conceal: ['隐蔽携带（调整用）', 'Concealed / partial (tuning)'], conceal2: ['新图·隐蔽携带（第二批，从未用于调整）', 'Unseen · concealed (batch 2, never used for tuning)'], blade: ['道具刀（第一批）', 'Prop blades (batch 1)'], confuser: ['常见长条物', 'Everyday long objects'], edge: ['边界条件', 'Edge conditions'], holdout: ['新图测试（第二批，从未用于调整）', 'Unseen test (batch 2, never used for tuning)'] };
for (const set of Object.keys(TITLES)) {
  const dir = path.join(S, set);
  if (!fs.existsSync(dir)) continue;
  const items = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort().map((file) => {
    if (set === 'edge') {
      const m = file.match(/^x_([a-z]+)_(.+)\.jpg$/);
      if (m) { const k = kindOf(m[2]); return { file, kind: k, blade: k === 'blade', cond: m[1], zh: `${COND[m[1]][0]}·${KINDS[k][0]}`, en: `${COND[m[1]][1]} · ${KINDS[k][1]}` }; }
      const c = file.replace(/^e_/, '').replace(/\d*\.jpg$/, '').replace('_night', '');
      const conf = c === 'conf';
      return { file, kind: conf ? 'umbrella' : 'blade', blade: !conf, cond: c, zh: `${COND[c][0]}${conf ? '' : '·道具刀'}`, en: `${COND[c][1]}${conf ? '' : ' · prop blade'}` };
    }
    if (set.startsWith('conceal')) {
      const n = Number(file.slice(1, 3)) - 1, c = Math.floor(n / 2);
      if (file[0] === 'k') return { file, kind: 'blade', blade: true, partial: true, slight: SLIGHT[set].includes(file), case: c, zh: `隐蔽·${CASES[c][0]}`, en: `Concealed · ${CASES[c][1]}` };
      const d = DECOYS[c]; return { file, kind: d[0], blade: false, partial: true, zh: d[1], en: d[2] };
    }
    const k = kindOf(file);
    return { file, kind: k, blade: k === 'blade', zh: KINDS[k][0], en: KINDS[k][1] };
  });
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ title: { zh: TITLES[set][0], en: TITLES[set][1] }, source: { zh: 'AI 生成（xAI Grok 图像接口，构建时生成），不是真实监控', en: 'AI-generated (xAI Grok image API, at build time), not real surveillance' }, items }, null, 1));
  console.log(set, items.length, items.filter((i) => i.blade).length, 'blade');
}
