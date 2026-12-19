import fs from 'node:fs';
import path from 'node:path';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const r = JSON.parse(fs.readFileSync(path.join(here, 'eval', 'results.json'), 'utf8'));
const pct = (a, b) => `${Math.round((a / b) * 1000) / 10}%`;
const h = r.holdout, t = r.tuning, n = r.negatives;
const G = (f) => r.edge.generated.find((g) => g.file === `${f}.jpg`);
const history = (r.unseenHistory || []).map((u) => `| 新图测试 ${u.test}（${u.images} 张） | ${u.zh} | ${u.cover.found}/${u.cover.pos} | ${u.bundle.found}/${u.bundle.pos} | ${u.negatives.false}/${u.negatives.n}＝${pct(u.negatives.false, u.negatives.n)} |`).join('\n');
const blocks = {
  results: `| 验收标准（分值） | 实现 | 实测 |
|---|---|---|
| 两类情况都能识别（40） | \`lib/detect.mjs\`（找人 → 头部/身体局部图 → fp32 Chinese-CLIP → 判断头，包裹混合零样本），\`lib/cameras.mjs\` + \`public/rules.js\`（人框轨迹：≥3 帧、≥70% 遮面、满 30 秒） | **新图测试 4**（${h.images} 张全新图，训练和选择之后只评一次）：全脸遮挡 ${h.cover.found}/${h.cover.pos}＝${pct(h.cover.found, h.cover.pos)}，超大包裹 ${h.bundle.found}/${h.bundle.pos}＝${pct(h.bundle.found, h.bundle.pos)}；训练池（调参集＋新图测试 1–3，按生成描述分组交叉验证）：${t.cover.found}/${t.cover.pos}、${t.bundle.found}/${t.bundle.pos}；场景序列 ${r.scenes.filter((s) => s.ok).length}/${r.scenes.length} 正确（头套停留场景在第 ${r.scenes.find((s) => s.id === 's1')?.firstAt} 秒提示） |
| 汉服、cosplay、帽子口罩不提示，误报 ≤5%（30） | 判断头只看“脸露没露出来”；每种正常装扮（含面纱等红线类）都在训练负样本里；阈值由固定规则在训练池上选出 | **新图测试 4：${n.holdout.false}/${n.holdout.n}＝${pct(n.holdout.false, n.holdout.n)} ✗**（未达 5%，主要是大件日常物品和脸部彩绘）；历次新图测试见下表；训练池交叉验证＋新图测试 4 合计 ${n.all.false}/${n.all.n}＝${pct(n.all.false, n.all.n)}；**红线类（面纱/罩袍/头巾+口罩）${n.perKind.veil ? `${n.perKind.veil.false}/${n.perKind.veil.n}` : '—'}**（单张图只要识别到就算误报，不等持续时长——最严口径） |
| 开关和时段设置可用（20） | \`public/rules.js\`（\`gate\`、跨午夜、北京时间）、\`lib/store.mjs\`（保存设置）、\`public/settings.js\`（面板） | 默认关闭；多个时段、星期、持续时长、最长间隔；同一张包裹图：开关关 → 不提示，14:00 → “未开启时段，不提示”，23:00 → 提示（单元测试 + 浏览器测试 + 评审演示第 3 步） |
| 说明完整（10） | \`/guide\` 说明页 + 本 README | 模型、许可证、准确率自测、硬件、边界表、代码地图、SOP、红线 |`,
  false: `| 类别 | 图片 | 误报 | 误报率 | 最高“遮面”概率 | 最高“包裹”概率 |
|---|---:|---:|---:|---:|---:|
${Object.values(n.perKind).map((k) => `| ${k.zh} | ${k.n} | ${k.false} | ${pct(k.false, k.n)} | ${Math.round(k.maxCover * 100)}% | ${Math.round(k.maxBundle * 100)}% |`).join('\n')}
| **合计** | **${n.all.n}** | **${n.all.false}** | **${pct(n.all.false, n.all.n)}** | | |

训练池（调参集＋新图测试 1–3）用按生成描述分组的交叉验证分数，新图测试 4 用正常分数（只评一次）。阈值：全脸 ${r.thresholds.cover}，包裹 ${r.thresholds.bundle}。每张误报图在说明页列出。`,
  edge: `| 条件（新图测试 4 合成） | 全脸识别 | 包裹识别 | 误报 | 结论 |
|---|---:|---:|---:|---|
${r.edge.conditions.map((c) => `| ${c.zh} | ${c.cover.found}/${c.cover.pos} | ${c.bundle.found}/${c.bundle.pos} | ${c.negatives.false}/${c.negatives.n} | ${Math.min(c.cover.found / c.cover.pos, c.bundle.found / c.bundle.pos) < 0.8 ? (c.negatives.false ? '**薄弱**：会漏，也有误报' : '**薄弱**：会漏，不会多报') : '可用'} |`).join('\n')}

| 生成的边界情况 | 标注 | 遮面 | 包裹 | 结果 |
|---|---|---:|---:|---|
${r.edge.generated.map((g) => { const got = g.hitCover ? 'cover' : g.hitBundle ? 'bundle' : null; return `| ${g.zh} | ${g.label ? { cover: '全脸遮挡', bundle: '超大包裹' }[g.label] : '不应提示'} | ${Math.round(g.cover * 100)}% | ${Math.round(g.bundle * 100)}% | ${got === g.label ? '✓' : '✗'} |`; }).join('\n')}

如实说明：夜、雨、雾、虚焦、低清、远处小目标都是薄弱点（主要是漏；画面变差后大件日常物品也会被误报，见上表误报列）；无人看管的包裹不在本题范围（只看“携带”）；${G('g_cosmask')?.hitCover ? 'cosplay 全头面具被识别为全脸遮挡，按规则只在停留满时长后提示，由人判断' : 'cosplay 全头面具/全盔没有被当成全脸遮挡（对“cosplay 不提示”有利，但说明非常规的全脸遮挡会漏）'}；${G('g_moving')?.hitBundle ? '搬家抬沙发被识别为超大件（画面里确实是大件，由人判断）' : '搬家抬沙发没有提示'}。`,
  history: `| 新图测试 | 模型 | 全脸遮挡 | 超大包裹 | 误报 |
|---|---|---:|---:|---:|
${history}

每个新图测试都在当轮训练和选择之后只评一次，评完后并入下一轮训练池；所以上线的第四轮模型真正没见过的只有新图测试 4，它只用来在第二轮和第四轮两个模型之间二选一。面纱、汉服、头盔、民族服饰、口罩在所有测试里误报都是 0。`,
  zs: `只用中文描述零样本比对时（同一批新图测试 4），全脸遮挡只识别 ${r.zeroShot.cover.found}/${r.zeroShot.cover.pos}，误报 ${r.zeroShot.negatives.false}/${r.zeroShot.negatives.n}＝${pct(r.zeroShot.negatives.false, r.zeroShot.negatives.n)}（白色全脸面具被当成“露出的脸”，半脸面具和兜帽+口罩被当成“蒙面”）。`,
  timing: `速度（自测 ${r.timing.images} 张，${r.timing.cpu}，${r.timing.threads} 线程，与其他项目共用、测时负载 ${r.timing.load}）：中位 ${(r.timing.p50 / 1000).toFixed(1)} 秒/张，95% 在 ${(r.timing.p95 / 1000).toFixed(1)} 秒内。本题没有速度要求；单独一台 4 核电脑会更快。`,
};
const files = [path.join(here, 'README.md'), path.join(here, 'docs', 'DETAILS.md')];
const texts = files.map((f) => fs.readFileSync(f, 'utf8'));
for (const [k, v] of Object.entries(blocks)) {
  const re = new RegExp(`<!-- ${k}:start -->[\\s\\S]*?<!-- ${k}:end -->`);
  if (!texts.some((md) => re.test(md))) throw new Error(`README 和 docs/DETAILS.md 都缺少标记 ${k}`);
  texts.forEach((md, i) => {
    const body = i === 0 ? v : v.replace(/\]\((?!https?:|#|\.\.\/)([^)]+)\)/g, '](../$1)');
    texts[i] = md.replace(re, k === 'zs' || k === 'timing' ? `<!-- ${k}:start -->${body}<!-- ${k}:end -->` : `<!-- ${k}:start -->\n${body}\n<!-- ${k}:end -->`);
  });
}
files.forEach((f, i) => fs.writeFileSync(f, texts[i]));
console.log('README and docs/DETAILS.md updated from eval/results.json', r.generated);
