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
R = await api('/api/results').catch(() => null);
render();
document.addEventListener('langchange', render);
