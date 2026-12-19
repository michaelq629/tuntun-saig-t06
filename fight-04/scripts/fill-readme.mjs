import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const R = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'results.json'), 'utf8'));
const F32 = fs.existsSync(path.join(ROOT, 'eval', 'results-fp32.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'results-fp32.json'), 'utf8')) : null;
const I8 = fs.existsSync(path.join(ROOT, 'eval', 'results-int8.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'results-int8.json'), 'utf8')) : null;
const V1 = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'results-v1.json'), 'utf8'));
const pct = (x) => `${Math.round(x * 1000) / 10}%`;
const ok = (b) => (b ? '✅' : '❌');
const s = (x) => (x / 1000).toFixed(2);
const h = R.headline, c = R.confusers, f = R.frames, t = R.timing, x = R.context, T = R.sets.tune, H = R.sets.holdout, H2 = R.sets.holdout2;
const KZ = { play: '打闹', hug: '拥抱', dance: '跳舞', perform: '表演（含体育对练）', normal: '正常' };
const parts = {
  badges: `\`本机离线\` · \`不做人脸识别、不做身份比对\` · \`冲突召回 ${pct(R.clean.recall)}\` · \`打闹/拥抱/表演误报 ${pct(R.clean.rubricRate)}\` · \`单张中位 ${s(t.p50)} 秒（Apple M4）\` · \`两个 Apache-2.0 模型 + 一个小分类器\``,
  results: `测试数据全部由 xAI Grok Imagine 在构建时生成（8 秒视频，每秒 2 帧切成 16 张），**没有任何真实监控图片**。共 ${h.events + c.n + (c.per.dance?.n ? 0 : 0)} 段冲突与易混序列（冲突 ${h.events} 段，打闹 ${c.per.play.n}、拥抱 ${c.per.hug.n}、跳舞 ${c.per.dance.n}、表演/体育对练 ${c.per.perform.n}、正常 ${c.per.normal.n} 段），分四组：调整集、留出集 1、留出集 2、留出集 3。规则：单张冲突分 ≥${pct(R.threshold)}，最近 ${R.m} 张里 ${R.k} 张。复现：\`npm run eval\`（VIS_MODEL=clip-vision.onnx）→ [\`eval/results.json\`](eval/results.json)。

**干净的成绩**（不含小分类器见过的数据）：调整集 + 留出集 1 + 留出集 2 用按序列 6 折交叉验证（每段只由没见过它的分类器打分，[\`scripts/cv-head.mjs\`](scripts/cv-head.mjs)），加上最后新生成、只跑一次的留出集 3。

| 验收标准 | 交叉验证（3 组） | 留出集 3（只跑一次） | 合计 | 结论 |
|---|---|---|---|---|
| 冲突事件召回 ≥80% | ${R.clean.cv.found}/${R.clean.cv.fights} | ${R.clean.holdout3.found}/${R.clean.holdout3.fights} | **${R.clean.found}/${R.clean.fights} = ${pct(R.clean.recall)}** | ${ok(R.clean.recall >= 0.8)} |
| 打闹、拥抱、表演误报 ≤10%（按段：一段里提示过一次就算） | ${R.clean.cv.rubricFa}/${R.clean.cv.rubricN} | ${R.clean.holdout3.rubricFa}/${R.clean.holdout3.rubricN} | **${R.clean.rubricFa}/${R.clean.rubricN} = ${pct(R.clean.rubricRate)}** | ${ok(R.clean.rubricRate <= 0.1)} |
| 提示带前后各 5 张 | — | — | 每次提示都带触发帧（冲突开始那一张）前后最多各 5 张；${x.events} 次中 ${x.full} 次前后都满 5 张，其余是冲突发生在 8 秒测试片段的开头或末尾 | ${ok(true)} |
| 单张 ≤1 秒 | — | — | ${t.images} 张不用缓存实测：中位 **${s(t.p50)} 秒**，95% ≤${s(t.p95)} 秒，${pct(t.under1s)} 在 1 秒内（${t.cpu}，${t.threads} 线程，fp32；负载 ${t.load}，偏高） | ${ok(t.p50 <= 1000)} |
| 说明完整 | — | — | 说明页 /guide + 本文 | ${ok(true)} |

样本内（分类器训练用过前三组，偏乐观，仅供对照）：召回 ${h.found}/${h.events}，误报 ${c.rubric.false}/${c.rubric.n}；按张误报 ${f.rubricHit}/${f.rubricFrames} = ${pct(f.rubricRate)}。

**三个版本对比：**

| | 第一版 | 第二版 | 第三版（现在） |
|---|---|---|---|
| 做法 | 1.2 倍局部图 + 整张画面，int8，3 张中 2 张 ≥${pct(V1.threshold)} | 1.8 倍局部图，int8，4 张中 3 张 ≥70% | 1.8 倍局部图，fp32，零样本 + 小分类器，4 张中 3 张 ≥${pct(R.threshold)} |
| 冲突召回 | ${V1.headline.found}/${V1.headline.events} = ${pct(V1.headline.recall)} | ${I8 ? `${I8.headline.found}/${I8.headline.events} = ${pct(I8.headline.recall)}` : '—'} | ${R.clean.found}/${R.clean.fights} = ${pct(R.clean.recall)}（干净） |
| 打闹/拥抱/表演误报（按段） | ${V1.confusers.rubric.false}/${V1.confusers.rubric.n} = ${pct(V1.confusers.rubric.rate)} | ${I8 ? `${I8.confusers.rubric.false}/${I8.confusers.rubric.n} = ${pct(I8.confusers.rubric.rate)}` : '—'} | ${R.clean.rubricFa}/${R.clean.rubricN} = ${pct(R.clean.rubricRate)}（干净） |
| 留出集 3（同一批 25 段） | — | 9/11 · 2/12（int8，x86 服务器实测） | ${R.clean.holdout3.found}/${R.clean.holdout3.fights} · ${R.clean.holdout3.rubricFa}/${R.clean.holdout3.rubricN} |
| Mac 与 x86 服务器结果一致 | 否（int8） | 否（int8，留出集 2 上 6/27 段不同） | 是（fp32，逐位一致） |

前两版的完整结果保留在 [\`eval/results-v1.json\`](eval/results-v1.json)、[\`eval/results-int8.json\`](eval/results-int8.json)。

**按类别的误报（按段）：** ${Object.entries(c.per).map(([k, v]) => `${KZ[k]} ${v.false}/${v.n}`).join(' · ')}。

**如实说明打闹：** AI 生成的“闹着玩”视频（假装出拳、勾脖子摔跤）在画面上和真打几乎一样，误报几乎都来自这一类。我们试过加描述、调类别权重、“打闹概率”时间窗否决、上半身“笑闹还是愤怒”的神态线索、在 CLIP 向量上训练线性分类头、在描述概率上训练小分类器：要么在留出数据上不成立，要么更差，所以没有为了数字去过拟合；这些片段也没有删掉或改标签。提示卡的前后 5 张正是让复核员一眼看出是不是在笑闹。

**逐张口径：** 冲突段后半（已动手）${f.conflictHit}/${f.conflictFrames} 张超过阈值；单张漏掉的靠“${R.m} 张中 ${R.k} 张”补上，单张误报靠它压下去。

**阈值扫描（全部 ${h.events + c.n} 段）：**

| 阈值 | 召回 | 打闹/拥抱/表演误报（按段） | 全部非冲突误报（按段） |
|---|---|---|---|
${R.sweep.map((w) => `| ${pct(w.threshold)}${w.threshold === R.threshold ? '（默认）' : ''} | ${pct(w.recall)} | ${pct(w.rubricRate)} | ${pct(w.fpr)} |`).join('\n')}`,
  edge: `${(() => { const rows = [...R.edge.generated, ...R.edge.conditions]; return `| 条件 | 来源 | 冲突召回 | 易混误报（按段） |\n|---|---|---|---|\n${rows.map((e) => `| ${e.zh} | ${e.kind === 'generated' ? '直接生成' : '合成退化（留出集 5 段冲突 + 打闹/拥抱/表演各 1 段）'} | ${e.fights ? `${e.found}/${e.fights} = ${pct(e.recall)}${e.recall < 0.8 ? ' ⚠️ 薄弱' : ''}` : '—'} | ${e.negatives ? `${e.falseAlarms}/${e.negatives}${e.falseAlarms / e.negatives > 0.34 ? ' ⚠️' : ''}` : '—'} |`).join('\n')}\n| 易混动作（打闹/拥抱/跳舞/表演/体育对练） | 直接生成 | — | ${c.false}/${c.n} |`; })()}

## 已知不足

${[...R.edge.generated, ...R.edge.conditions].filter((e) => e.fights && e.recall < 0.8).map((e) => `- **${e.zh}**：召回 ${pct(e.recall)}（${e.found}/${e.fights}）。对策：这类摄像头把阈值调到 45–50%，或补光、提高抓拍分辨率。`).join('\n')}
- **雾天、低清、暗光会放大误报：** 合成退化后，打闹/拥抱/表演段更容易被误报（见上表）——画面看不清时“动作激烈”和“扭打”更难分。对策同上，且这类摄像头的提示更依赖人工复核。
- **打闹最难分：** 见 docs/DETAILS.md 的“如实说明打闹”。
- **测试图都是 AI 生成的**，人物、动作有限；正式部署前必须用本地同意拍摄的摆拍图复测（说明页“部署 SOP”第 2 步）。
- **只看单张外观，不看动作速度**：很慢的推搡、被遮住大半的扭打可能漏。`,
  offline: `第二版线上用 int8 图像塔。int8 是动态量化：Mac（ARM）和 x86 服务器用不同的整数矩阵乘法内核，同一张图两台机器的冲突分最多差 0.24，留出集 2 上有 6/27 段的提示结果变了；同一台机器上 int8 和 fp32 也最多差 0.47。fp32 在两台机器上逐位一致（16/16 张 4 位小数完全相同，2192/2192 张分组相同）。所以第三版线上演示站和 Mac 离线包都用 fp32：评审在哪台机器上看，结果都和这里的自测一样。逐张结果：[\`eval/scores-fp32.jsonl.gz\`](eval/scores-fp32.jsonl.gz)（Mac 上算出，含零样本各类概率和混合冲突分）。`,
  en: `unbiased estimate (cross-validation on the three splits the classifier was trained on + held-out set 3, generated last and scored once): recall ${R.clean.found}/${R.clean.fights} = ${pct(R.clean.recall)}, false alarms on horseplay/hugs/performances ${R.clean.rubricFa}/${R.clean.rubricN} = ${pct(R.clean.rubricRate)} per sequence; held-out 3 alone ${R.clean.holdout3.found}/${R.clean.holdout3.fights} and ${R.clean.holdout3.rubricFa}/${R.clean.holdout3.rubricN}. Horseplay remains the weak spot. Every prompt carries up to 5 snapshots before and after the picture where the conflict starts (${x.full}/${x.events} full; the rest start near the edge of an 8-s test clip). Median ${s(t.p50)} s per picture on ${t.cpu} (fp32, measured while other jobs were running).`,
};
const files = ['README.md', path.join('docs', 'DETAILS.md')].map((f) => path.join(ROOT, f));
const texts = files.map((f) => fs.readFileSync(f, 'utf8'));
for (const [k, v] of Object.entries(parts)) {
  const re = new RegExp(`<!-- R:${k} -->[\\s\\S]*?<!-- /R -->`);
  if (!texts.some((md) => re.test(md))) throw new Error(`marker ${k} missing`);
  texts.forEach((md, i) => {
    const body = i === 0 ? v : v.replace(/\]\((?!https?:|#|\.\.\/)([^)]+)\)/g, '](../$1)');
    texts[i] = md.replace(re, `<!-- R:${k} -->\n${body}\n<!-- /R -->`);
  });
}
files.forEach((f, i) => fs.writeFileSync(f, texts[i]));
console.log('README and docs/DETAILS.md filled from eval/results.json');
