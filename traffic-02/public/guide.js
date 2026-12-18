// 说明 page: fills the self-test section from eval/results.json (written by scripts/eval.mjs).
import { $, api } from '/ui.js';
import { L, initLang } from '/i18n.js';

initLang();
const pct = (x) => `${Math.round(x * 1000) / 10}%`;
const NAME = { motor: ['机动车', 'Motor vehicle'], nonmotor: ['非机动车', 'Non-motor vehicle'], person: ['行人', 'Pedestrian'] };
let R = null;
function render() {
  if (!R || R.error) { $('#results').innerHTML = `<p class="hint">${L('还没有自测结果（运行 npm run eval）', 'No self-test yet (run npm run eval)')}</p>`; return; }
  const c = R.classes, z = R.zoneStills, q = R.sequences, t = R.timing;
  const row = (k, v) => `<tr><td>${L(...NAME[k])}</td><td>${v.gt}</td><td>${pct(v.classAcc)}</td><td>${pct(v.recall)}</td><td>${pct(v.precision)}</td></tr>`;
  $('#results').innerHTML = `
  <p>${L(`<b>三类识别准确率 ${pct(R.headline.accuracy)}</b>（要求 ≥85%）。${R.headline.zh}。测试集：${R.dataset.name}（${R.dataset.licence}）中按编号顺序取的 ${R.dataset.positives} 张有车图片和 ${R.dataset.negatives} 张无车有人图片，只计 ≥32×32 像素的人工标注目标。“找全率”＝标注目标中被检出且类别正确的比例；“报对率”＝系统报出的目标中正确的比例。`,
    `<b>3-class accuracy ${pct(R.headline.accuracy)}</b> (required ≥85%). ${R.headline.en}. Test set: the first ${R.dataset.positives} pictures with vehicles and ${R.dataset.negatives} vehicle-free pictures with people, by id, from ${R.dataset.name} (${R.dataset.licence}); hand-labelled objects ≥32×32 px. “Recall” = labelled objects found with the right class; “precision” = reported objects that are right.`)}</p>
  <table><tr><th>${L('类别', 'Class')}</th><th>${L('标注目标', 'Objects')}</th><th>${L('类别准确率', 'Class accuracy')}</th><th>${L('找全率', 'Recall')}</th><th>${L('报对率', 'Precision')}</th></tr>
  ${['motor', 'nonmotor', 'person'].map((k) => row(k, c.per[k])).join('')}${row.call(null, 'motor', c.all).replace(L('机动车', 'Motor vehicle'), L('合计', 'All'))}</table>
  <p>${L(`<b>驶入禁行区：</b>①连续画面：${q.list.length} 段 AI 生成视频（每秒 2 帧，共 ${Math.round(q.seconds)} 秒，逐帧人工标注车辆何时在禁行区内）中 ${q.events} 次驶入，提示到 ${q.found} 次（召回 ${q.recall == null ? '—' : pct(q.recall)}），误报 ${q.falseAlarms} 次，同一车辆重复提示 ${q.duplicates} 次。同一辆车连续 2 帧在区域内才提示，且只提示一次。②静态图片：在每张 COCO 图片下部中间画同一个测试禁行区，${z.gtIn} 辆标注车辆落在区内，提示到 ${z.found} 辆（召回 ${pct(z.recall)}）；${z.negImages} 张无车图片单帧误报 ${z.falseOnNegatives} 次（单帧误报率 ${pct(z.falseOnNegatives / z.negImages)}，不做连续确认）。每小时误报以连续画面实测为准（${Math.round(q.seconds)} 秒内 ${q.falseAlarms} 次），测试时长还短，现场试运行中继续累计。`,
    `<b>No-entry zone:</b> (1) Sequences: ${q.list.length} AI-generated videos (2 frames per second, ${Math.round(q.seconds)} s in all, hand-labelled frame by frame) with ${q.events} entries: ${q.found} prompted (recall ${q.recall == null ? '—' : pct(q.recall)}), ${q.falseAlarms} false alarms, ${q.duplicates} repeated prompts. A vehicle must be inside for 2 frames in a row and is prompted once. (2) Stills: the same test zone in the lower middle of every COCO picture; ${z.gtIn} labelled vehicles inside, ${z.found} prompted (recall ${pct(z.recall)}); ${z.falseOnNegatives} single-frame false prompt(s) on ${z.negImages} vehicle-free pictures (${pct(z.falseOnNegatives / z.negImages)} per frame, no confirmation). False alarms per hour come from the sequences (${q.falseAlarms} in ${Math.round(q.seconds)} s), a short test to be extended in the on-site trial.`)}</p>
  <table><tr><th>${L('连续画面', 'Sequence')}</th><th>${L('驶入', 'Entries')}</th><th>${L('提示到', 'Prompted')}</th><th>${L('误报', 'False')}</th></tr>
  ${q.list.map((s) => `<tr><td>${s.name}</td><td>${s.events}</td><td>${s.found}</td><td>${s.falseAlarms}</td></tr>`).join('')}</table>
  <p>${L(`<b>处理时间：</b>${t.images} 张图片，中位 ${(t.p50 / 1000).toFixed(2)} 秒，95% 在 ${(t.p95 / 1000).toFixed(2)} 秒内，最慢 ${(t.max / 1000).toFixed(2)} 秒，超过 1 秒 ${t.over1s} 张（${t.cpu}，${t.threads} 线程，与其他项目共用，测时负载 ${t.loadAtStart}/${t.cores} 核；本机空闲时约 0.45 秒）。`,
    `<b>Processing time:</b> ${t.images} pictures, median ${(t.p50 / 1000).toFixed(2)} s, 95% within ${(t.p95 / 1000).toFixed(2)} s, slowest ${(t.max / 1000).toFixed(2)} s, ${t.over1s} over 1 s (${t.cpu}, ${t.threads} threads, shared with other projects, load ${t.loadAtStart} on ${t.cores} cores; about 0.45 s when idle).`)}</p>
  <p class="hint">${L(`自测日期 ${R.date.slice(0, 10)}，模型 ${R.model}，置信度阈值 ${R.conf}。复现：npm run eval。`, `Run on ${R.date.slice(0, 10)}, model ${R.model}, confidence threshold ${R.conf}. Reproduce: npm run eval.`)}</p>`;
}
const COND = {
  clean: ['原图', 'Original'], night: ['夜间（变暗＋噪点）', 'Night (dark + noise)'], rain: ['雨天（雨丝＋变暗）', 'Rain (streaks + darker)'],
  fog: ['雾霾（向灰白混合＋模糊）', 'Fog / haze (grey blend + blur)'], overcast: ['阴天低对比度', 'Overcast, low contrast'],
  glare: ['逆光眩光', 'Backlight glare'], blur: ['失焦模糊', 'Out of focus'], motion: ['运动模糊', 'Motion blur'], lowres: ['低分辨率（1/4）＋JPEG 质量 10', 'Quarter resolution + JPEG quality 10'],
};
function renderEdge() {
  const e = R?.edge;
  if (!e) { $('#edge').innerHTML = `<p class="hint">${L('边界测试尚未运行（npm run eval）', 'Edge test not run yet (npm run eval)')}</p>`; return; }
  const c0 = e.conditions[0];
  const rows = e.conditions.map((c) => `<tr class="${c.recall < 0.7 ? 'weak' : ''}"><td>${L(...(COND[c.name] || [c.name, c.name]))}</td><td>${pct(c.classAcc)}</td><td>${pct(c.recall)}</td><td>${pct(c.precision)}</td><td>${pct(c.zoneRecall)}</td><td>${c.falseOnNegatives}/${c.negatives}</td></tr>`).join('');
  const sb = e.subsets;
  const conf = e.confusers.map((x) => `<tr><td>${L(x.zh, x.en)}</td><td>${x.motor}</td><td>${x.nonmotor}</td><td>${x.expectVehicles === 'bikes' ? L('应检出为非机动车', 'should be non-motor') : L('应为 0', 'should be 0')}</td></tr>`).join('');
  $('#edge').innerHTML = `
  <p>${L(`方法：把同一组 ${e.pictures} 张 COCO 人工标注图片（${c0.objects} 个目标）用程序合成 8 种恶劣条件（scripts/edge-augment.py，固定随机种子），框的位置不变，所以原标注仍然有效；每种条件下重新识别并按同一口径打分。图片数少（服务器与其他项目共用），数字仅作趋势参考。`,
    `Method: the same ${e.pictures} hand-labelled COCO pictures (${c0.objects} objects) are rendered under 8 synthetic conditions (scripts/edge-augment.py, fixed seed); boxes do not move, so the labels stay valid. Each condition is detected again and scored the same way. A small set (shared server), so read the numbers as trends.`)}</p>
  <table><tr><th>${L('条件', 'Condition')}</th><th>${L('类别准确率', 'Class acc.')}</th><th>${L('找全率', 'Recall')}</th><th>${L('报对率', 'Precision')}</th><th>${L('禁行区召回', 'Zone recall')}</th><th>${L('无车图误报', 'False on empty')}</th></tr>${rows}</table>
  <p>${L(`难例子集（原图 ${R.dataset.positives + R.dataset.negatives} 张）：远处小目标（32–64 像素）${sb.small.objects} 个，找全率 ${pct(sb.small.recall)}；互相遮挡/拥挤目标 ${sb.overlapping.objects} 个，找全率 ${pct(sb.overlapping.recall)}；大目标 ${sb.large.objects} 个，找全率 ${pct(sb.large.recall)}。`,
    `Hard subsets of the clean set (${R.dataset.positives + R.dataset.negatives} pictures): small distant objects (32–64 px) ${sb.small.objects}, recall ${pct(sb.small.recall)}; overlapping / crowded ${sb.overlapping.objects}, recall ${pct(sb.overlapping.recall)}; large ${sb.large.objects}, recall ${pct(sb.large.recall)}.`)}</p>
  <table><tr><th>${L('易混画面（AI 生成）', 'Confuser (AI-generated)')}</th><th>${L('报为机动车', 'As motor')}</th><th>${L('报为非机动车', 'As non-motor')}</th><th>${L('期望', 'Expected')}</th></tr>${conf}</table>
  <p><b>${L('薄弱点与对策', 'Weak spots and mitigations')}</b></p>
  <ul>
    <li>${L('类别判断在所有条件下都稳定，下降的是“找全”：夜间、失焦、运动模糊时禁行区召回约降到一半，低分辨率＋强压缩时几乎失效。对策：现场补光或用低照度摄像机、保证码流分辨率；禁行区提示要求连续 2 帧，单帧漏检会在下一帧补上。', 'Class decisions stay stable in every condition; what drops is recall: at night, out of focus or with motion blur no-entry recall falls to about half, and with low resolution plus heavy compression it nearly fails. Mitigation: lighting or low-light cameras, enough stream resolution; prompts need 2 frames in a row, so a single missed frame is caught on the next one.')}</li>
    <li>${L('汽车广告海报会被认成机动车，轮椅、婴儿车会被认成非机动车：禁行区只画在路面上（墙上的海报脚点不在区内，不会提示），其余由人工复核排除。', 'A car poster is detected as a motor vehicle and wheelchairs or strollers as non-motor vehicles: draw no-entry zones on the road surface only (a poster on a wall has its ground point outside, so no prompt); the rest is dismissed at human review.')}</li>
    <li>${L('不到 20 像素高的电动滑板车很难检出：禁行区应画在离摄像头较近的路段，或调整摄像头角度让目标更大。', 'E-scooters under 20 px tall are hard to detect: draw no-entry zones on the stretch nearer the camera, or aim the camera so targets are larger.')}</li>
    <li>${L('无人骑的停放自行车本身就是非机动车，会被提示：值班民警复核时可快速排除；后续可加“静止不动不提示”的规则。', 'Parked bicycles with no rider are non-motor vehicles and will be prompted: officers dismiss them at review; a “do not prompt if stationary” rule can follow.')}</li>
    <li>${L('所有结果只是提示，由人工复核；误报不会造成任何自动处置。', 'Every result is only a prompt for human review; a false prompt never triggers any action.')}</li>
  </ul>`;
}
R = await api('/api/results').catch(() => null);
render(); renderEdge();
document.addEventListener('langchange', () => { render(); renderEdge(); });
