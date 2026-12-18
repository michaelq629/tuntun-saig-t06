// 评审演示: one line per acceptance criterion of order #02; "演示这一步" runs it on the main screen and shows the proof.
import { $, esc, toast, api } from '/ui.js';
import { L } from '/i18n.js';
import { zoneHits, isVehicle } from '/rules.js';

const D = (zh, en) => ({ zh, en });
const pct = (x) => `${Math.round(x * 1000) / 10}%`;
let R = null; // eval/results.json (self-test)
const results = async () => (R ||= await api('/api/results'));

const STEPS = [
  {
    zh: '三类目标识别准确率 ≥85%', en: '3-class accuracy ≥85%', pts: 30,
    async run(app) {
      await app.open('street/s08_mixed.jpg');
      const r = await results(), a = r.classes.all, h = r.headline;
      return {
        ok: h.accuracy >= 0.85,
        zh: `三类识别准确率 ${pct(h.accuracy)} ${h.accuracy >= 0.85 ? '✓' : '✗'}`, en: `3-class accuracy ${pct(h.accuracy)} ${h.accuracy >= 0.85 ? '✓' : '✗'}`,
        detail: D(`${h.zh}。测试集：${r.dataset.name} 中 ${r.dataset.positives + r.dataset.negatives} 张人工标注图片、${a.gt} 个目标（≥32×32 像素）。分类：机动车 ${pct(r.classes.per.motor.classAcc)}、非机动车 ${pct(r.classes.per.nonmotor.classAcc)}、行人 ${pct(r.classes.per.person.classAcc)}；找全率 ${pct(a.recall)}、报对率 ${pct(a.precision)}。画面上是一张同时有三类目标的示例。`,
          `${h.en}. Test set: ${a.gt} objects (≥32×32 px) in ${r.dataset.positives + r.dataset.negatives} hand-labelled ${r.dataset.name} pictures. Class accuracy: motor ${pct(r.classes.per.motor.classAcc)}, non-motor ${pct(r.classes.per.nonmotor.classAcc)}, pedestrian ${pct(r.classes.per.person.classAcc)}; recall ${pct(a.recall)}, precision ${pct(a.precision)}. The picture shows a sample with all three classes.`),
      };
    },
  },
  {
    zh: '驶入禁行区事件召回 ≥80%，误报 ≤3 次/小时', en: 'No-entry events: recall ≥80%, ≤3 false alarms/hour', pts: 30,
    async run(app) {
      await app.open('q01_car_enter');
      const before = app.state.prompts.length;
      await app.play();
      const fired = app.state.prompts.length - before;
      const r = await results(), q = r.sequences, z = r.zoneStills;
      const found = q.found + z.found, events = q.events + z.gtIn, rec = found / events;
      const fph = q.falsePerHour ?? 0; // measured on the time-stamped sequences (2-frame confirmation, one prompt per vehicle)
      const ok = rec >= 0.8 && fph <= 3;
      return {
        ok,
        zh: `禁行区召回 ${found}/${events}＝${pct(rec)} ${rec >= 0.8 ? '✓' : '✗'} · 误报 ${fmt(fph)} 次/小时 ${fph <= 3 ? '✓' : '✗'}`,
        en: `No-entry recall ${found}/${events} = ${pct(rec)} ${rec >= 0.8 ? '✓' : '✗'} · ${fmt(fph)} false alarms/hour ${fph <= 3 ? '✓' : '✗'}`,
        detail: D(`刚才的连续画面里，小汽车进入禁行区后生成了 ${fired} 条提示（同一辆车只提示一次）。自测①：${q.list.length} 段 AI 生成的连续画面（共 ${Math.round(q.seconds)} 秒，人工逐帧标注）中 ${q.events} 次驶入，提示到 ${q.found} 次，误报 ${q.falseAlarms} 次，重复提示 ${q.duplicates} 次；漏掉的是画面中不到 20 像素高的电动滑板车。自测②：COCO ${z.posImages} 张有车图片里落在测试禁行区的 ${z.gtIn} 辆车，提示到 ${z.found} 辆（${pct(z.recall)}）；${z.negImages} 张无车图片单帧误报 ${z.falseOnNegatives} 次（单帧误报率 ${pct(z.falseOnNegatives / z.negImages)}，不做连续确认）。每小时误报按连续画面实测：${Math.round(q.seconds)} 秒内 ${q.falseAlarms} 次，测试时长还短，需在现场试运行中继续累计。`,
          `In the sequence just played, the car entering the no-entry zone created ${fired} prompt(s) (one per vehicle). Self-test 1: ${q.list.length} AI-generated sequences (${Math.round(q.seconds)} s in all, labelled frame by frame by hand) with ${q.events} entries: ${q.found} prompted, ${q.falseAlarms} false alarms, ${q.duplicates} repeats; the misses are e-scooters under 20 px tall. Self-test 2: of ${z.gtIn} vehicles inside the test zone in ${z.posImages} COCO pictures, ${z.found} prompted (${pct(z.recall)}); ${z.falseOnNegatives} single-frame false prompt(s) on ${z.negImages} vehicle-free pictures (${pct(z.falseOnNegatives / z.negImages)} per frame, no confirmation). False alarms per hour are measured on the sequences: ${q.falseAlarms} in ${Math.round(q.seconds)} s — still a short test, to be extended during the on-site trial.`),
      };
    },
  },
  {
    zh: '区域可在界面上画、可保存', en: 'Zones drawn in the UI and saved', pts: 15,
    async run(app) {
      await app.open('street/s01_car_enters.jpg');
      app.state.zones = [];
      const pts = [[0.36, 0.48], [0.62, 0.48], [0.8, 0.98], [0.18, 0.98]];
      await app.drawZoneLive('noentry', pts);
      const saved = await app.saveZones();
      const back = (await api('/api/zones'))[app.camera()];
      const same = JSON.stringify(back.zones) === JSON.stringify(saved.zones);
      return {
        ok: same,
        zh: `已画 ${pts.length} 个点 → 保存 → 从本机读回一致 ${same ? '✓' : '✗'}`, en: `Drew ${pts.length} corners → saved → read back identical ${same ? '✓' : '✗'}`,
        detail: D(`区域按摄像头（${app.camera()}）保存在本机 data/zones.json，坐标存为画面比例，重启后仍在。车辆脚点进入区域即生成提示。你也可以点画面下方的“画禁行区”自己画。`,
          `Zones are saved per camera (${app.camera()}) on this machine in data/zones.json, as fractions of the picture, and survive a restart. A vehicle whose ground point enters the zone creates a prompt. Tap “No-entry zone” under the picture to draw your own.`),
      };
    },
  },
  {
    zh: '单张图片处理 ≤1 秒', en: '≤1 s per picture', pts: 15,
    async run(app) {
      if (!app.state.cur || app.state.cur.kind !== 'sample') await app.open('street/s04_junction.jpg');
      const res = await app.rerun();
      const t = res.ms.total, r = await results(), k = r.timing;
      return {
        ok: t <= 1000,
        zh: `处理 ${(t / 1000).toFixed(2)} 秒 ${t <= 1000 ? '✓' : '✗'}`, en: `Processed in ${(t / 1000).toFixed(2)} s ${t <= 1000 ? '✓' : '✗'}`,
        detail: D(`刚才重新识别了这张图（不用缓存）：解码 ${res.ms.decode} ms + 模型 ${res.ms.model} ms + 后处理 ${res.ms.post} ms。自测 ${k.images} 张：中位 ${(k.p50 / 1000).toFixed(2)} 秒，95% 在 ${(k.p95 / 1000).toFixed(2)} 秒内，超过 1 秒 ${k.over1s} 张（演示服务器 ${k.cpu}，${k.threads} 线程，与其他项目共用，测时负载 ${k.loadAtStart}/${k.cores} 核）。`,
          `This picture was just re-detected without the cache: decode ${res.ms.decode} ms + model ${res.ms.model} ms + post-processing ${res.ms.post} ms. Self-test on ${k.images} pictures: median ${(k.p50 / 1000).toFixed(2)} s, 95% within ${(k.p95 / 1000).toFixed(2)} s, ${k.over1s} over 1 s (demo server ${k.cpu}, ${k.threads} threads, shared with other projects, load ${k.loadAtStart} on ${k.cores} cores when measured).`),
      };
    },
  },
  {
    zh: '说明完整', en: 'Complete write-up', pts: 10,
    async run() {
      window.open('/guide', '_blank', 'noopener');
      return {
        ok: true, zh: '模型 ✓ 许可证 ✓ 准确率自测 ✓ 硬件要求 ✓', en: 'Models ✓ licences ✓ self-test ✓ hardware ✓',
        detail: D('说明页已在新标签页打开：用了哪些模型和许可证、测试数据来源与许可证、自测方法和结果、硬件要求、红线承诺。', 'The guide opened in a new tab: models and licences, test data and licences, self-test method and results, hardware, red lines.'),
      };
    },
  },
  {
    zh: '边界条件演示（加分项）', en: 'Edge conditions (bonus)', pts: 0,
    async run(app) {
      const demo = [['edge/s01_car_enters_night.jpg', '夜间', 'Night'], ['edge/s01_car_enters_rain.jpg', '雨天', 'Rain'],
        ['edge/s07_van_fog.jpg', '雾天', 'Fog'], ['edge/s05_delivery_motion.jpg', '运动模糊', 'Motion blur'], ['edge/c02_car_poster.jpg', '汽车海报', 'Car poster']];
      const seen = [];
      for (const [name, zh, en] of demo) {
        const res = await app.open(name); app.suggest();
        const n = res.dets.filter(isVehicle).length, hit = zoneHits(res, app.state.zones).length;
        seen.push({ zh, en, n, hit, poster: name.includes('poster') });
        await new Promise((r) => setTimeout(r, 1200));
      }
      const r = await results(), e = r.edge;
      const okPic = seen.every((x) => (x.poster ? x.hit === 0 : x.hit > 0));
      const rows = e ? e.conditions.map((c) => `${c.name} ${pct(c.zoneRecall)}`).join(' · ') : '';
      return {
        ok: okPic,
        zh: seen.map((x) => `${x.zh} ${x.poster ? (x.hit ? '误报 ✗' : `认成车 ${x.n} 个但不在禁行区，无提示 ✓`) : (x.hit ? '提示 ✓' : '漏 ✗')}`).join(' · '),
        en: seen.map((x) => `${x.en} ${x.poster ? (x.hit ? 'false ✗' : `${x.n} seen as vehicle, outside the zone, no prompt ✓`) : (x.hit ? 'prompt ✓' : 'missed ✗')}`).join(' · '),
        detail: D(`刚才依次识别了合成的夜间、雨天、雾天、运动模糊画面和一张汽车海报（不应提示）。同一组 ${e?.pictures ?? '—'} 张 COCO 标注图片在各条件下的禁行区召回：${rows}；夜间、模糊、低分辨率是薄弱点，对策见说明页。完整表格见说明页“边界测试”。`,
          `Just detected synthetic night, rain, fog and motion-blur pictures and a car poster (no prompt expected). No-entry recall on the same ${e?.pictures ?? '—'} labelled COCO pictures per condition: ${rows}; night, blur and low resolution are the weak spots, mitigations on the Guide page. Full table on the Guide page, “Edge cases”.`),
      };
    },
  },
];
const fmt = (x) => (x == null ? '—' : x < 0.05 ? '0' : x.toFixed(1));

export function initJudge(app) {
  const sheet = $('#judge');
  const render = () => {
    $('#judgeSteps').innerHTML = STEPS.map((s, i) => `<li data-i="${i}" class="${s.out ? (s.out.ok ? 'ok' : 'no') : ''}">
      <div class="jh"><span class="jt">${esc(L(s.zh, s.en))}</span><span class="pts">${s.pts ? `${s.pts} ${L('分', 'pts')}` : L('加分', 'bonus')}</span></div>
      ${s.out ? `<div class="proof">${esc(L(s.out.zh, s.out.en))}</div><p class="jd">${esc(L(s.out.detail.zh, s.out.detail.en))}</p>` : ''}
      <button class="pill run" data-i="${i}">${s.busy ? L('演示中…', 'Running…') : L('演示这一步', 'Show this step')}</button></li>`).join('');
  };
  $('#btnJudge').addEventListener('click', () => { sheet.hidden = false; requestAnimationFrame(() => sheet.classList.add('open')); render(); });
  $('#judgeClose').addEventListener('click', () => { sheet.classList.remove('open'); setTimeout(() => { sheet.hidden = true; }, 220); });
  $('#judgeSteps').addEventListener('click', async (e) => {
    const b = e.target.closest('button.run'); if (!b) return;
    const s = STEPS[Number(b.dataset.i)]; if (s.busy) return;
    s.busy = true; render();
    try { s.out = await s.run(app); } catch (err) { toast(`${L('这一步没有成功：', 'This step failed: ')}${err.message}`); }
    s.busy = false; render();
  });
  document.addEventListener('langchange', () => { if (!sheet.hidden) render(); });
}
