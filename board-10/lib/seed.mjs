// Simulated alert days (clearly marked sim:true). Deterministic random so every fresh install looks the same.
// Seeds the previous duty day in full and the current duty day up to "now".
import { CAMERAS, dutyDayOf, dutyWindow } from './common.mjs';

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Footfall weight per hour of day (Beijing). Assumption: tourist block — late-morning, afternoon and evening peaks.
const HOUR_W = [0.15, 0.1, 0.05, 0.05, 0.05, 0.1, 0.2, 0.4, 0.6, 0.9, 1.4, 1.5, 1.2, 1.2, 1.5, 1.6, 1.6, 1.3, 1.3, 1.8, 1.8, 1.4, 0.8, 0.4];

export const OFFICERS = ['王立（值班长）', '陈敏', '李卫东', '赵晴'];

// Per type: alerts per duty day (simulated), false-alarm share, templates.
const T = {
  '01': { n: 10, fa: 0.1, cams: ['C03', 'C04', 'C01', 'C06'], levels: [['yellow', 5], ['blue', 2], ['orange', 2], ['red', 1]],
    titles: [['{cam}区域人数 {count} 人，密度达{lv}级', '{count} people in {camE} area, density level {lvE}']],
    notes: ['已派巡逻组到入口疏导，启用单向通行', '已通知景区安保限流，人群逐步分散'], fan: ['热力图误判（大片阴影）', '画面被遮挡，人数虚高'] },
  '02': { n: 12, fa: 0.3, cams: ['C01', 'C02', 'C06', 'C07'], levels: [['yellow', 6], ['orange', 1.5], ['blue', 4]],
    titles: [['电动车驶入步行区', 'E-scooter entered pedestrian zone'], ['机动车驶入禁行区', 'Car entered no-vehicle zone'], ['非机动车高速穿过人群', 'Bike passing fast through crowd']],
    notes: ['已劝离，引导绕行沿江大道', '已提醒车主下车推行'], fan: ['执勤/保洁车辆', '推行的自行车被误判为骑行'] },
  '03': { n: 3, fa: 0.4, cams: ['C03', 'C05', 'C08'], levels: [['orange', 2], ['red', 1]],
    titles: [['疑似有人倒地超过 10 秒', 'Possible person down for over 10 s']],
    notes: ['已到场，当事人自行起身，无需送医', '已联系 120，陪同等候'], fan: ['系鞋带/蹲下拍照', '坐在台阶上休息'] },
  '04': { n: 2, fa: 0.5, cams: ['C04', 'C06'], levels: [['orange', 1], ['red', 1]],
    titles: [['疑似激烈肢体冲突（附前后各 5 张）', 'Possible violent physical conflict (5 frames before/after)']],
    notes: ['民警到场劝开，双方已离开', '已劝开并登记现场情况'], fan: ['朋友打闹', '街头表演'] },
  '05': { n: 6, fa: 0.3, cams: ['C03', 'C04', 'C05', 'C10'], levels: [['yellow', 4], ['orange', 2]],
    titles: [['人数 3 分钟内突增至 {count} 人', 'Headcount jumped to {count} within 3 min'], ['人群围聚滞留超过 10 分钟', 'Crowd lingering for over 10 min']],
    notes: ['现场为街头表演围观，已提醒保持通道', '为游客围观拍照，已疏导'], fan: ['排队区（应加入白名单）', '活动时段'] },
  '06': { n: 2, fa: 0.5, cams: ['C02', 'C09'], levels: [['red', 1], ['orange', 1]],
    titles: [['疑似长刀类物品露出（置信度 {conf}）', 'Possible long blade visible (confidence {conf})']],
    notes: ['到场核实为道具，已提醒收好', '到场核实，已带离做进一步了解'], fan: ['雨伞', '自拍杆'] },
  '07': { n: 3, fa: 0.0, cams: ['C07', 'C08', 'C06'], levels: [['info', 1]],
    titles: [['轨迹溯源：黄衣儿童在本点位出现', 'Trace: child in yellow jacket seen here'], ['轨迹溯源：无人看管蓝色行李箱', 'Trace: unattended blue suitcase']],
    notes: ['已联系家长，孩子已找到', '行李箱已交失物招领'], fan: ['外观相似的另一人'] },
  '08': { n: 2, fa: 0.5, cams: ['C03', 'C05'], levels: [['blue', 1]],
    titles: [['全脸遮挡停留超过 5 分钟（时段开关已开）', 'Full-face cover lingering 5+ min (window on)'], ['携带超大件不明包裹', 'Oversize unknown bundle']],
    notes: ['已上前询问，为大件快递，放行', '已提醒，对方离开'], fan: ['cosplay 造型（不应提示）', '汉服拍照（不应提示）'] },
  '09': { n: 3, fa: 0.0, cams: ['C02', 'C04', 'C07'], levels: [['info', 1]],
    titles: [['一句话查图命中：穿红外套、背黑色双肩包', 'Search hit: red coat, black backpack']],
    notes: ['已转交查询民警核对', '结果已导出交办案组'], fan: ['外观不符'] },
};

const SUBTYPE = { '01': () => '区域密度预警', '05': (t) => (t.includes('突增') ? '人数突增' : '围聚滞留') };
const pickW = (r, pairs) => { const tot = pairs.reduce((s, p) => s + p[1], 0); let x = r() * tot; for (const [v, w] of pairs) if ((x -= w) < 0) return v; return pairs[0][0]; };
const pick = (r, a) => a[Math.floor(r() * a.length)];
const LV_ZH = { red: '红', orange: '橙', yellow: '黄', blue: '蓝', info: '信息' };

function sampleTime(r, start, end) {
  for (let i = 0; i < 200; i++) {
    const t = start + r() * (end - start);
    const h = new Date(t + 8 * 3600e3).getUTCHours();
    if (r() * 1.8 < HOUR_W[h]) return t;
  }
  return start + r() * (end - start);
}

export function seed(store, now = Date.now()) {
  const today = dutyDayOf(now);
  const [curStart] = dutyWindow(today);
  const prevStart = curStart - 24 * 3600e3;
  const r = rng(20261218);
  const plan = [];
  for (const [src, cfg] of Object.entries(T)) {
    for (const [start, end, frac] of [[prevStart, curStart, 1], [curStart, now, Math.min(1, 1.7 * (now - curStart) / 86400e3)]]) {
      let n = Math.round(cfg.n * frac * (0.9 + r() * 0.3));
      if (end === now && end - start > 2 * 3600e3) n = Math.max(n, 1); // every type visible today
      for (let i = 0; i < n; i++) {
        let t = sampleTime(r, start, end);
        if (src === '08') { // #08 is off by default; only fires in the 19:00-22:00 window the duty officer switched on
          const d = new Date(start + 8 * 3600e3); const day0 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 8 * 3600e3;
          t = day0 + (19 + r() * 3) * 3600e3; if (t < start) t += 86400e3; if (t > end) continue;
        }
        plan.push({ src, cfg, t });
      }
    }
  }
  plan.sort((a, b) => a.t - b.t);
  const sid = (i) => String(i).padStart(4, '0');
  let i = 0;
  for (const { src, cfg, t } of plan) {
    i++;
    const camId = pick(r, cfg.cams); const cam = CAMERAS.find((c) => c.id === camId);
    const level = pickW(r, cfg.levels);
    const count = src === '01' ? ({ blue: 120, yellow: 220, orange: 340, red: 460 }[level] + Math.round(r() * 60)) : src === '05' ? 25 + Math.round(r() * 30) : null;
    const conf = +(0.62 + r() * 0.33).toFixed(2);
    const [tz, te] = pick(r, cfg.titles);
    const fill = (s, en) => s.replace('{cam}', cam.zh).replace('{camE}', cam.en).replace('{count}', count).replace('{lv}', LV_ZH[level]).replace('{lvE}', level).replace('{conf}', conf);
    const id = `S${new Date(t + 8 * 3600e3).toISOString().slice(2, 10).replace(/-/g, '')}-${sid(i)}`;
    const jitter = () => (r() - 0.5) * 0.06;
    const alert = {
      id, source: src, type: SUBTYPE[src]?.(tz) || tz.split(/[（(：:]/)[0].trim().slice(0, 16), level, camera: camId,
      time: new Date(t).toISOString(), location: { x: +(cam.x + jitter()).toFixed(3), y: +(cam.y + jitter()).toFixed(3) },
      title: fill(tz), titleEn: fill(te, true), snapshot: `/snaps/${src}-${r() < 0.5 ? 'a' : 'b'}.jpg`, confidence: conf, count, sim: true,
      receivedAt: new Date(t + 2000).toISOString(),
    };
    store.addAlert(alert, { at: alert.receivedAt, sim: true });
    // Human review (simulated officers). Recent alerts in the current duty day are left open for the demo.
    const age = now - t;
    if (t >= curStart && (age < 80 * 60e3 || r() < 0.15)) continue;
    const officer = pick(r, OFFICERS);
    const respMin = level === 'red' ? 0.5 + r() * 2 : level === 'orange' ? 1 + r() * 3 : 1.5 + r() * 7;
    const t1 = t + 2000 + respMin * 60e3;
    const isFa = r() < cfg.fa;
    if (isFa) {
      store.appendEvent({ at: new Date(t1).toISOString(), officer, alertId: id, action: 'false_alarm', from: 'open', to: 'false_alarm', note: `误报：${pick(r, cfg.fan)}`, sim: true });
    } else {
      store.appendEvent({ at: new Date(t1).toISOString(), officer, alertId: id, action: 'confirm', from: 'open', to: 'confirmed', note: '看图核实，需到场', sim: true });
      const t2 = t1 + (6 + r() * 30) * 60e3;
      if (t >= prevStart && t < curStart && r() < 0.06) continue; // a couple of carry-over items stay open into today
      if (t >= curStart && r() < 0.25) continue; // confirmed, still being handled
      if (t2 < now) store.appendEvent({ at: new Date(t2).toISOString(), officer: pick(r, OFFICERS), alertId: id, action: 'handled', from: 'confirmed', to: 'handled', note: pick(r, cfg.notes), sim: true });
    }
  }
  return plan.length;
}
