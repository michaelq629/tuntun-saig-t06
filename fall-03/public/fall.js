// 姿态判定 + 时序规则（浏览器和 Node 共用同一份代码，网页上调阈值与自测脚本结果一致）。
// 只用关键点几何（角度、相对高度、框形状），不看脸、不做身份。
// COCO 17 点：0 鼻 1-2 眼 3-4 耳 5-6 肩 11-12 髋 13-14 膝 15-16 踝

export const DEFAULTS = { holdSec: 10, confirm: 2, kpMin: 0.3, lieTorso: 55, lieLegs: 45, lieAspect: 1.25 };

const P = (kp, i, min) => (kp[i] && kp[i][2] >= min ? kp[i] : null);
const mid = (a, b) => (a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : a || b);
// 向量与竖直方向的夹角：0° = 竖直（站/坐），90° = 水平（躺）
const tilt = (a, b) => (a && b ? Math.atan2(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) * 180 / Math.PI : null);

// 单人单帧：返回 { pose: 'stand'|'sit'|'squat'|'bend'|'lie'|'unknown', lie: 0–1, f: 特征 }
export function classify(person, cfg = DEFAULTS) {
  const { kp, box } = person;
  const m = cfg.kpMin;
  const sh = mid(P(kp, 5, m), P(kp, 6, m)), hip = mid(P(kp, 11, m), P(kp, 12, m));
  const knee = mid(P(kp, 13, m), P(kp, 14, m)), ank = mid(P(kp, 15, m), P(kp, 16, m));
  const head = P(kp, 0, m) || mid(P(kp, 3, m), P(kp, 4, m)) || sh;
  const foot = ank || knee;
  const aspect = box[2] / Math.max(1, box[3]);
  const torso = tilt(sh, hip); // 躯干倾角
  const legs = tilt(hip, foot); // 腿倾角
  const torsoLen = sh && hip ? Math.hypot(sh[0] - hip[0], sh[1] - hip[1]) : box[3] / 3;
  // 头比髋低多少（以躯干长为单位）：弯腰系鞋带时头会低于髋，但腿仍是竖的
  const headDrop = head && hip ? (head[1] - hip[1]) / Math.max(1, torsoLen) : null;
  // 髋到脚的竖直落差：站 > 1.2 躯干长；坐 ~0.4–1.0；蹲 < 0.5；躺 ≈ 0
  const legRise = hip && foot ? (foot[1] - hip[1]) / Math.max(1, torsoLen) : null;
  const f = { torso: torso == null ? null : Math.round(torso), legs: legs == null ? null : Math.round(legs), aspect: Math.round(aspect * 100) / 100, legRise: legRise == null ? null : Math.round(legRise * 100) / 100, headDrop: headDrop == null ? null : Math.round(headDrop * 100) / 100 };

  // 为什么要求"躯干和腿都横着"：弯腰、系鞋带、拍照下蹲时躯干可能接近水平，但腿是竖着撑地的；
  // 只有整个人贴地（躯干横 + 腿横）才算倒地。腿不可见（遮挡/太小）时退回看人框宽高比。
  let lie = 0;
  if (torso != null) {
    const t = clamp((torso - (cfg.lieTorso - 15)) / 30);
    const l = legs != null ? clamp((legs - (cfg.lieLegs - 15)) / 30) : clamp((aspect - (cfg.lieAspect - 0.3)) / 0.6);
    lie = Math.min(t, l);
    // 头和脚高度差很小（人平铺在地上）也加分；俯视角下人竖着躺时靠这个和框形状补救不了 → 写进弱点
    if (legRise != null && Math.abs(legRise) < 0.35 && aspect > 1 && torso > 35) lie = Math.max(lie, 0.6);
  } else {
    lie = clamp((aspect - cfg.lieAspect) / 0.6) * 0.8; // 关键点不可信：只看框形状，可信度打折
  }
  let pose = 'unknown';
  if (lie >= 0.5) pose = 'lie';
  else if (torso != null && torso > 45 && legRise != null && legRise > 0.8) pose = 'bend';
  else if (legRise != null) pose = legRise > 1.25 ? 'stand' : legRise > 0.55 ? 'sit' : 'squat';
  else if (torso != null) pose = aspect > 0.9 ? 'sit' : 'stand';
  return { pose, lie: Math.round(lie * 100) / 100, f };
}
const clamp = (v) => Math.max(0, Math.min(1, v));

// 简单跟踪：按框中心距离（相对框尺寸）贪心匹配，同一人倒下前后框形状变化大，所以不用 IoU
function match(tracks, people) {
  const used = new Set();
  const pairs = [];
  for (const t of tracks) for (let j = 0; j < people.length; j++) {
    const [x, y, w, h] = people[j].box, [tx, ty, tw, th] = t.box;
    const d = Math.hypot(x + w / 2 - tx - tw / 2, y + h / 2 - ty - th / 2) / Math.max(w, h, tw, th);
    if (d < 0.9) pairs.push([d, t, j]);
  }
  pairs.sort((a, b) => a[0] - b[0]);
  const out = new Map();
  for (const [, t, j] of pairs) if (!out.has(t) && !used.has(j)) { out.set(t, j); used.add(j); }
  return { out, used };
}

// 时序规则：同一个人连续 ≥confirm 帧判为"躺"即确认倒地，从第一帧"躺"起计时，持续 ≥holdSec 秒 → 提示。
// frames: [{ t: 秒, people: [...] }]；返回每帧的人物状态和提示事件。坐、蹲、弯腰永远不计时。
export function runSequence(frames, cfg = DEFAULTS) {
  let tracks = [], nextId = 1;
  const events = [], perFrame = [];
  for (const fr of frames) {
    const people = (fr.people || []).map((p) => ({ ...p, ...classify(p, cfg) }));
    const { out, used } = match(tracks, people);
    const next = [];
    for (const t of tracks) {
      const j = out.get(t);
      if (j == null) { if (fr.t - t.seen <= 2.5) next.push(t); continue; } // 漏检 1–2 帧不中断
      Object.assign(t, { box: people[j].box, seen: fr.t }); people[j].id = t.id; next.push(t);
    }
    people.forEach((p, j) => { if (!used.has(j)) { const t = { id: nextId++, box: p.box, seen: fr.t, run: 0, since: null, alerted: false }; p.id = t.id; next.push(t); } });
    tracks = next;
    for (const p of people) {
      const t = tracks.find((x) => x.id === p.id);
      if (p.pose === 'lie') { t.run++; if (t.since == null) t.since = fr.t; } else if (fr.t - (t.lieSeen ?? -1e9) > 1.5 || p.pose !== 'unknown') { t.run = 0; t.since = null; t.alerted = false; }
      if (p.pose === 'lie') t.lieSeen = fr.t;
      p.down = t.run >= cfg.confirm ? fr.t - t.since : 0; // 已确认倒地的秒数
      if (t.run >= cfg.confirm && p.down >= cfg.holdSec && !t.alerted) {
        t.alerted = true;
        p.alert = true;
        events.push({ id: t.id, t: fr.t, since: t.since, latency: Math.round((fr.t - t.since) * 10) / 10, box: p.box, score: p.score, lie: p.lie });
      }
    }
    perFrame.push({ t: fr.t, people });
  }
  return { perFrame, events };
}

export const POSE_ZH = { stand: '站', sit: '坐', squat: '蹲', bend: '弯腰', lie: '躺地', unknown: '?' };
export const POSE_EN = { stand: 'standing', sit: 'sitting', squat: 'squatting', bend: 'bending', lie: 'on ground', unknown: '?' };
