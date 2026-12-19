// /guide — how it works, measured accuracy, edge cases, code map, stack (Chinese / English).
let lang = (() => { try { return localStorage.getItem('t07lang') || 'zh'; } catch { return 'zh'; } })();
const L = (zh, en) => (lang === 'en' ? en : zh);
const G = {
  h: ['工作原理与技术说明', 'How it works'], sub: ['#07 人与物图片轨迹溯源（跨摄像头）', '#07 Cross-camera trajectory of people and objects'], back: ['返回演示', 'Back to demo'],
  howT: ['工作原理', 'How it works'], accT: ['实测结果', 'Measured results'], edgeT: ['边界测试', 'Edge cases'], codeT: ['代码地图', 'Code map'], stackT: ['技术栈与许可证', 'Tools, stack and licences'],
  p1: ['4 个摄像头 · 360 张', '4 cameras · 360 shots'], p1b: ['先做亮度/颜色校正', 'light & colour corrected'], p2: ['YOLOX-s 检测', 'YOLOX-s detection'], p2b: ['人 / 行李箱 / 背包 / 电动车', 'person / suitcase / bag / e-bike'],
  p3: ['人框裁剪 → CLIP 向量', 'Box crop → CLIP vector'], p3b: ['整体外观（512 维）× 0.7', 'overall look (512-d) × 0.7'], p4: ['颜色布局 × 0.3', 'Colour layout × 0.3'], p4b: ['从头到脚 3×8 格 Lab 颜色', 'head-to-toe 3×8 Lab cells'],
  p5: ['相对判定', 'Relative decision'], p5b: ['z 分 + 每个摄像头最像一张', 'z-score + best per camera'], p6: ['时间排序 → 轨迹', 'Time order → route'], p6b: ['提示，人工复核', 'hints for human review'],
  howP: ['不检测人脸、不提取人脸特征：只比对整个人（或物品）的外观和衣着颜色的位置。每次检索只是向量比对，模型和图库在启动时载入。', 'No face detection, no face features: only the whole person\'s (or object\'s) appearance and where each clothing colour is. A search is only vector comparisons; models and index load at start-up.'],
  edgeP: ['把每个目标的查询图人为加上一种干扰，再去干净的图库里检索（32 次检索 × 每种情况）。', 'Each target\'s query image is degraded one way, then searched against the clean library (32 searches per condition).'],
  ai: ['在 AI 编码助手（Claude）协助下完成，代码均经测试。自研工具：检索自测器、边界测试器、街区平面图轨迹绘制、评审演示侧栏。', 'Built with AI coding assistance (Claude); all code tested. In-house tools: retrieval self-test, edge-case tester, street-plan route drawing, judge side sheet.'],
};
const $ = (s) => document.querySelector(s);
const pct = (v) => `${(v * 100).toFixed(1)}%`;
const GH = 'https://github.com/michaelq629/tuntun-saig-t06/blob/t01-track/track-07/';
const CODE = [
  ['server.mjs', '本地网页服务：检索、上传查询图', 'Local web server: search, query upload', 'runTrack'],
  ['lib/track.mjs', '检测、亮度校正、颜色布局、相似度', 'Detection, light correction, colour layout, similarity', 'normalizeLight · similarity'],
  ['lib/library.mjs', '载入索引；判定规则（z 分 + 每个摄像头最像一张）', 'Index loading; decision rule (z + best per camera)', 'track'],
  ['lib/evaluate.mjs', '自测：找回率 / 准确率 / 顺序', 'Self-test: recall / precision / order', 'evaluate'],
  ['scripts/edge.mjs', '边界测试：夜间、雨雾、模糊、低分辨率、压缩、遮挡', 'Edge cases: night, rain/fog, blur, low-res, JPEG, occlusion', 'DEGRADE'],
  ['scripts/gen-targets-v2.mjs', '构建时：以第一张为参考生成同一目标在 4 个摄像头的图', 'Build time: same target across 4 cameras from one reference', 'edit'],
  ['scripts/relight.mjs · reindex.mjs', '构建时：亮度校正后重建特征；重新检测目标图', 'Build time: re-feature after light correction; re-detect target images', '—'],
  ['scripts/eval.mjs · crossval.mjs', '自测与阈值曲线；留一交叉验证', 'Self-test and threshold curve; leave-one-target-out', '—'],
  ['public/app.js', '页面：选目标、平面图、时间线、评审演示', 'Page: pick, street plan, timeline, judge sheet', 'drawMap'],
  ['tests/', '单元测试 + 端到端点击测试（Mac / 手机 / 中英文）', 'Unit + end-to-end click tests (Mac / phone / both languages)', '—'],
];
const STACK = [
  ['Chinese-CLIP ViT-B/16 (OFA-Sys)', '裁剪图外观向量', 'appearance vectors of crops', 'Apache-2.0'],
  ['YOLOX-s (Megvii)', '框出行人 / 行李箱 / 背包 / 电动车（只用这几类）', 'boxes for person / suitcase / bag / e-bike only', 'Apache-2.0'],
  ['ONNX Runtime (onnxruntime-node)', '本地 CPU 推理，无 GPU、无联网', 'local CPU inference, no GPU, offline', 'MIT'],
  ['Node.js · jpeg-js · pngjs', '服务与图像解码（纯 JS，Mac / Linux 通用）', 'server and image decoding (pure JS)', 'MIT'],
  ['xAI grok-imagine-image', '仅构建时生成模拟抓拍图；运行时不调用', 'build time only, to generate the simulated snapshots; never at runtime', L('服务条款', 'ToS')],
  ['Playwright (playwright-core)', '端到端点击测试', 'end-to-end click tests', 'Apache-2.0'],
];
const table = (head, rows) => `<thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>`;
async function render() {
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  document.querySelectorAll('[data-g]').forEach((n) => { n.textContent = G[n.dataset.g][lang === 'en' ? 1 : 0]; });
  $('#langBtn').textContent = lang === 'en' ? '中文' : 'EN';
  const [meta, edge] = await Promise.all([fetch('/api/meta').then((r) => r.json()), fetch('/api/edge').then((r) => r.json())]);
  const s = meta.selftest;
  $('#acc').innerHTML = `<table>${table([L('指标', 'Measure'), L('结果', 'Result'), L('怎么算', 'How')], [
    [L('找回率', 'Recall'), `<b class="${s.recall >= 0.8 ? 'good' : 'weak'}">${pct(s.recall)}</b>`, L(`找回的目标图片 / 应找回 = ${s.found}/${s.want}（${s.queries} 次检索）`, `found / expected = ${s.found}/${s.want} (${s.queries} searches)`)],
    [L('准确率', 'Precision'), `<b class="${s.precision >= 0.8 ? 'good' : 'weak'}">${pct(s.precision)}</b>`, L(`命中里真是目标的 / 全部命中 = ${s.found}/${s.hits}`, `right / all hits = ${s.found}/${s.hits}`)],
    [L('轨迹顺序正确', 'Route order'), `${s.orderOk}/${s.queries}`, L('找回的图片按时间排序后，摄像头先后与真实路线一致', 'found images in time order follow the true camera order')],
    ...(meta.crossval ? [[L('留一交叉验证', 'Leave-one-target-out'), `${pct(meta.crossval.recall)} / ${pct(meta.crossval.precision)}`, L('找回率 / 准确率：每次用 7 个目标选权重和门槛，在第 8 个目标上打分，8 轮汇总（避免“自己考自己”）', 'recall / precision: choose weights and cut-off on 7 targets, score the 8th, 8 rounds')]] : []),
    [L('最慢一次检索', 'Slowest search'), `${s.maxMs.toFixed(0)} ms`, L(`服务器端，比对 ${meta.regions} 个区域`, `server side, ${meta.regions} regions`)],
  ])}</table><p class="method">${L('图库：#09 的 320 张抓拍图 + 本题 40 张（8 个目标各 4 个摄像头 + 8 张撞衫干扰图）。全部 AI 生成，不含真实监控。', 'Pool: #09\'s 320 snapshots + 40 new (8 targets × 4 cameras + 8 look-alike decoys). All AI-generated; no real surveillance.')}</p>`;
  $('#edge').innerHTML = edge.rows?.length ? `<table>${table([L('情况', 'Condition'), L('找回率', 'Recall'), L('准确率', 'Precision'), L('说明', 'Note')], edge.rows.map((r) => [L(r.zh, r.en), `<span class="${r.recall >= 0.8 ? 'good' : 'weak'}">${pct(r.recall)}</span>`, pct(r.precision), L(r.noteZh, r.noteEn)]))}</table>` : `<p>${L('尚未运行（node scripts/edge.mjs）', 'Not run yet (node scripts/edge.mjs)')}</p>`;
  $('#code').innerHTML = table([L('文件', 'File'), L('作用', 'Role'), L('关键函数', 'Key function')], CODE.map(([f, zh, en, fn]) => [`<a href="${GH}${f}" target="_blank" rel="noopener"><code>${f}</code></a>`, L(zh, en), `<code>${fn}</code>`]));
  $('#stack').innerHTML = table([L('组件', 'Component'), L('用途', 'Used for'), L('许可证', 'Licence')], STACK.map(([n, zh, en, lic]) => [n, L(zh, en), lic]));
}
$('#langBtn').onclick = () => { lang = lang === 'en' ? 'zh' : 'en'; try { localStorage.setItem('t07lang', lang); } catch {} render(); };
render();
