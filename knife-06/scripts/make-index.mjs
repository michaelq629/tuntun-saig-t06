// 给每个样例目录写 index.json：每张图的标注（是否露出刀具、属于哪类长条物）和中英文名。标注来自生成时的提示词，并逐张目视核对过。
import fs from 'node:fs';
import path from 'node:path';

const S = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'samples');
export const KINDS = {
  blade: ['道具刀', 'Prop blade'], umbrella: ['雨伞', 'Umbrella'], selfie: ['自拍杆', 'Selfie stick'], baguette: ['长面包', 'Baguette'], fan: ['扇子', 'Fan'],
  phone: ['手机/平板', 'Phone/tablet'], stick: ['拐杖/棍/扫帚', 'Cane/pole/broom'], rod: ['钓鱼竿', 'Fishing rod'], poster: ['卷起的海报/纸筒', 'Rolled poster/tube'],
};
const COND = { night: ['夜间', 'Night'], rain: ['雨天', 'Rain'], fog: ['雾天', 'Fog'], motion: ['运动模糊', 'Motion blur'], lowres: ['低清 JPEG', 'Low-res JPEG'], glare: ['逆光反光', 'Glare'],
  small: ['远处小目标', 'Small / distant'], bag: ['半遮挡', 'Partly hidden'], angle: ['特殊角度', 'Unusual angle'], conf: ['夜间雨伞', 'Umbrella at night'] };
const kindOf = (f) => (/^(b|t)\d/.test(f) ? 'blade' : f.split('_')[0]);
const TITLES = { blade: ['道具刀（第一批）', 'Prop blades (batch 1)'], confuser: ['常见长条物', 'Everyday long objects'], edge: ['边界条件', 'Edge conditions'], holdout: ['留出测试集（第二批）', 'Held-out test (batch 2)'] };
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
    const k = kindOf(file);
    return { file, kind: k, blade: k === 'blade', zh: KINDS[k][0], en: KINDS[k][1] };
  });
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ title: { zh: TITLES[set][0], en: TITLES[set][1] }, source: { zh: 'AI 生成（xAI Grok 图像接口，构建时生成），不是真实监控', en: 'AI-generated (xAI Grok image API, at build time), not real surveillance' }, items }, null, 1));
  console.log(set, items.length, items.filter((i) => i.blade).length, 'blade');
}
