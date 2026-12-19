import fs from 'node:fs';
import path from 'node:path';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const R = JSON.parse(fs.readFileSync(path.join(here, 'eval', 'results.json'), 'utf8'));
const pct = (x) => (x == null ? '—' : `${Math.round(x * 1000) / 10}%`);
const ok = (b) => (b ? '✅' : '❌');
const H = R.holdout || R, C = R.compare;
const cmp = (g) => (C?.[g] ? `${C[g].before.fallsHit}/${C[g].before.falls} → ${C[g].after.fallsHit}/${C[g].after.falls}` : '—');
const COND = { day: '白天（基准）', night: '夜间 / 黄昏', rain: '雨天', fog: '大雾', crowd: '人群围观 / 拥挤', topdown: '俯视角', far: '远处小目标', bench: '躺长椅（不应提示）', occlusion: '部分遮挡（腿被挡）', los: '沿视线方向倒地', curled: '蜷缩 / 跪倒趴伏' };
const blocks = {
  facts: `| 倒地事件召回（要求 ≥85%） | 正常动作误报（要求 ≤10%） | 倒地→提示（要求 ≤15 秒） | 每帧处理 | 模型 | 运行 |
|---|---|---|---|---|---|
| **留出集 ${H.fallsHit}/${H.falls} = ${pct(H.recall)}** ${ok(H.recall >= 0.85)}<br>开发集 ${R.fallsHit}/${R.falls} = ${pct(R.recall)} | **留出集 ${H.normalsAlerted}/${H.normals} = ${pct(H.fpRate)}** ${ok(H.fpRate <= 0.1)}<br>开发集 ${R.normalsAlerted}/${R.normals} = ${pct(R.fpRate)} | **最长 ${Math.max(H.latencyMax, R.latencyMax)} 秒** ${ok(Math.max(H.latencyMax, R.latencyMax) <= 15)} | 平均 ${R.timing?.dell ? (R.timing.dell.tilesOnDemand.meanMs / 1000).toFixed(2) : '—'} 秒（x86 服务器，按需分块） | RTMO-s（Apache-2.0） | 本机 CPU、离线 |

> 留出集＝${H.falls + H.normals} 段换场景、换说法新生成的序列，规则定稿后只跑一次，从未用来调参。
`,
  results: `**方法：** 全部为 AI 生成街景视频（xAI Grok Imagine，每段 8 秒，仅构建期生成，非真实监控），每秒取 1 帧，末帧延长 14 秒模拟“一直躺着 / 一直坐着”，每段 22 帧；按“该不该提示”人工标注并逐段目检。每段跑完整规则（RTMO-s + 分块补检 → 姿态判定 → 连续 ${R.cfg.confirm} 帧确认 → 持续 ≥${R.cfg.holdSec} 秒）。
- **开发集 ${R.falls + R.normals} 段**（界面示例 40 段 + 针对远处小人、大雾、蜷缩、遮挡、躺长椅补充 ${R.falls + R.normals - 40} 段）：用来调规则。
- **留出集 ${H.falls + H.normals} 段**（换场景：地铁口、医院门口、小区、夜市、骑楼……）：规则定稿后只跑一次，从未用来调参。

| 指标 | 留出集 | 开发集 | 要求 |
|---|---|---|---|
| 倒地事件召回 | ${H.fallsHit}/${H.falls} = **${pct(H.recall)}** | ${R.fallsHit}/${R.falls} = ${pct(R.recall)} | ≥85% ${ok(H.recall >= 0.85)} |
| 正常动作误报 | ${H.normalsAlerted}/${H.normals} = **${pct(H.fpRate)}** | ${R.normalsAlerted}/${R.normals} = ${pct(R.fpRate)} | ≤10% ${ok(H.fpRate <= 0.1)} |
| 倒地→提示 | 最长 **${H.latencyMax} 秒** | 最长 ${R.latencyMax} 秒 | ≤15 秒 ${ok(H.latencyMax <= 15)} |

**第 2 轮改进前后**（同一批缓存检测结果，召回）：界面示例 ${cmp('sample')}；补充开发集 ${cmp('dev')}；留出集 ${cmp('holdout')}。改进来自“分块补检”（远处小人）和“跪倒趴伏、头朝镜头”规则；留出集没有变化，它的两个漏报是极远处的小人和人群中的倒地者。也试过“下落速度”线索区分躺长椅：每秒 1 帧时倒地（0.13–3.4 身高/秒）与躺长椅（0.29）重叠，未采用。


${R.real ? `**真实演员测试（不参与调参）：** ${R.real.dataset}，4 名演员室内摆拍（非监控），${R.real.clips} 段，同一方法同一规则。跌倒召回 **${R.real.falls.alerted}/${R.real.falls.n} = ${pct(R.real.falls.alerted / R.real.falls.n)}**；日常动作被提示 ${R.real.adl.alerted}/${R.real.adl.n}，其中“在床/沙发上躺下睡觉” ${R.real.adlFurniture.alerted}/${R.real.adlFurniture.n}（与躺长椅同一弱点），其他日常动作 ${R.real.adlOther.alerted}/${R.real.adlOther.n}。居家场景与街面不同，仅作参考。\n\n` : ''}**每帧处理时间**（中位 / 平均 / 最慢，秒；每秒 1 帧时平均须 <1 秒）：

| 机器 | 只看整图（1 次推理） | 按需分块（默认） | 每帧都分块（3 次推理） |
|---|---|---|---|
${Object.values(R.timing || {}).map((t) => `| ${t.label} | ${['fullOnly', 'tilesOnDemand', 'alwaysTiles'].map((k) => (t[k] ? `${(t[k].medianMs / 1000).toFixed(2)} / ${(t[k].meanMs / 1000).toFixed(2)} / ${(t[k].maxMs / 1000).toFixed(2)}` : '—')).join(' | ')} |`).join('\n')}

按需分块：整图里没人、或最高的人也不到画面高 15% 时才分块再看（约 15% 的帧）；开发集与留出集上与“每帧都分块”结果完全相同。

<details><summary>开发集逐段结果（${R.rows.length} 段）</summary>

| 序列 | 应否提示 | 结果 | 倒地→提示 |
|---|---|---|---|
${R.rows.map((r) => `| ${r.title.zh} | ${r.label === 'fall' ? '应提示' : '不应提示'} | ${r.alerted ? `提示（第 ${r.alertAt} 秒）` : '无提示'} ${r.ok ? '✅' : '❌'} | ${r.latency != null ? `${r.latency} 秒` : '—'} |`).join('\n')}

</details>

${R.holdout ? `<details><summary>留出集逐段结果（${R.holdout.rows.length} 段）</summary>\n\n| 序列 | 应否提示 | 结果 | 倒地→提示 |\n|---|---|---|---|\n${R.holdout.rows.map((r) => `| ${r.title.zh} | ${r.label === 'fall' ? '应提示' : '不应提示'} | ${r.alerted ? `提示（第 ${r.alertAt} 秒）` : '无提示'} ${r.ok ? '✅' : '❌'} | ${r.latency != null ? `${r.latency} 秒` : '—'} |`).join('\n')}\n\n</details>\n\n` : ''}持续时间设定的影响（开发集）：${R.holdSweep.map((h) => `${h.holdSec} 秒 → 召回 ${pct(h.recall)} / 误报 ${pct(h.fpRate)}`).join('；')}（测试片段只有 22 秒，15 秒时倒地较晚的片段来不及满时长，属片段长度所致）。`,
  edge: (() => {
    const by = {};
    for (const r of [...R.rows, ...(R.holdout?.rows || [])]) (by[r.cond] ||= []).push(r);
    const t1 = Object.entries(by).map(([c, l]) => { const f = l.filter((x) => x.label === 'fall'), n = l.filter((x) => x.label === 'normal'); return `| ${COND[c] || c} | ${f.length ? `${f.filter((x) => x.alerted).length}/${f.length}` : '—'} | ${n.length ? `${n.filter((x) => x.alerted).length}/${n.length}` : '—'} | ${l.filter((x) => !x.ok).map((x) => x.title.zh).join('；') || '全部判对'} |`; }).join('\n');
    const e = R.edge?.conditions || [];
    const t2 = e.length ? `\n\n② 合成退化（界面示例 ${e[0].falls + e[0].normals} 段加处理后重跑，第 1 版规则、不含分块补检，属保守值；scripts/edge-eval.mjs）：\n\n| 处理 | 召回 | 误报 |\n|---|---|---|\n${e.map((c) => `| ${c.zh} | ${c.fallsHit}/${c.falls} = ${pct(c.recall)} ${ok(c.recall >= 0.85)} | ${c.normalsAlerted}/${c.normals} = ${pct(c.fpRate)} ${ok(c.fpRate <= 0.1)} |`).join('\n')}` : '';
    return `① 生成的场景条件（开发集 + 留出集，每种条件单独生成的视频）：\n\n| 条件 | 倒地被提示 | 正常被误报 | 判错的序列 |\n|---|---|---|---|\n${t1}${t2}`;
  })(),
  en: `Measured on AI-generated sequences (xAI Grok Imagine, build time only; no real surveillance). Held-out set (${H.falls + H.normals} new sequences, run once, never tuned on): fall recall **${H.fallsHit}/${H.falls} = ${pct(H.recall)}**, false prompts **${H.normalsAlerted}/${H.normals} = ${pct(H.fpRate)}**, fall-to-prompt **≤ ${H.latencyMax} s**. Dev set (${R.falls + R.normals}): recall ${pct(R.recall)}, false prompts ${pct(R.fpRate)}.`,
};
for (const f of [path.join(here, 'README.md'), path.join(here, 'docs', 'DETAILS.md')]) {
  let s = fs.readFileSync(f, 'utf8');
  for (const [k, v] of Object.entries(blocks)) s = s.replace(new RegExp(`<!-- auto:${k} -->[\\s\\S]*?<!-- /auto -->`), `<!-- auto:${k} -->\n${v}\n<!-- /auto -->`);
  fs.writeFileSync(f, s);
}
console.log('README and docs/DETAILS.md numbers updated');
