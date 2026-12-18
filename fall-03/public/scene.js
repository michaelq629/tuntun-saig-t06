// 画面绘制：照片 + 细线骨架 + 细框。只有倒地的人、鼠标悬停的人、或画面 ≤3 人时才写标签，标签互不重叠。
import { L } from '/i18n.js';
import { POSE_ZH, POSE_EN } from '/fall.js';

const BONES = [[5, 7], [7, 9], [6, 8], [8, 10], [5, 6], [5, 11], [6, 12], [11, 12], [11, 13], [13, 15], [12, 14], [14, 16]];
export const ACCENT = '#F2545B';

export function drawScene(cv, img, { people = [], hover = null, holdSec = 10, kpMin = 0.3 } = {}) {
  const W = (cv.width = img.naturalWidth), H = (cv.height = img.naturalHeight);
  const g = cv.getContext('2d'), u = Math.max(1, W / 800);
  g.drawImage(img, 0, 0);
  const labels = [];
  for (const p of people) {
    const down = p.pose === 'lie', alarm = down && p.down >= holdSec;
    const color = down ? ACCENT : 'rgba(255,255,255,.92)';
    const [x, y, w, h] = p.box;
    // 骨架
    g.lineCap = 'round'; g.lineWidth = (down ? 2.6 : 1.8) * u; g.strokeStyle = color;
    g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 3 * u;
    for (const [a, b] of BONES) {
      const A = p.kp[a], B = p.kp[b];
      if (A[2] < kpMin || B[2] < kpMin) continue;
      g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke();
    }
    g.shadowBlur = 0;
    // 框：普通人很淡，倒地者实线强调色，超过阈值加外圈
    g.lineWidth = (down ? 2 : 1) * u; g.strokeStyle = down ? ACCENT : 'rgba(255,255,255,.55)';
    g.setLineDash(down ? [] : [4 * u, 4 * u]); roundRect(g, x, y, w, h, 6 * u); g.stroke(); g.setLineDash([]);
    if (alarm) { g.lineWidth = 1.2 * u; g.strokeStyle = 'rgba(242,84,91,.45)'; roundRect(g, x - 5 * u, y - 5 * u, w + 10 * u, h + 10 * u, 10 * u); g.stroke(); }
    if (down || p === hover || people.length <= 3) {
      const txt = down ? (p.down > 0 ? L(`倒地 ${Math.floor(p.down)} 秒`, `Down ${Math.floor(p.down)} s`) : L('躺地姿态', 'On ground')) : L(POSE_ZH[p.pose], POSE_EN[p.pose]);
      labels.push({ x, y, txt, down, pri: down ? 0 : p === hover ? 1 : 2 });
    }
  }
  // 标签按优先级放置，和已放的重叠就跳过（倒地者的标签永远先放）
  labels.sort((a, b) => a.pri - b.pri);
  const placed = [];
  g.font = `600 ${Math.round(12 * u)}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;
  for (const l of labels) {
    const w = g.measureText(l.txt).width + 14 * u, h = 20 * u;
    const bx = Math.min(W - w - 2, Math.max(2, l.x)), by = l.y - h - 4 * u < 2 ? l.y + 4 * u : l.y - h - 4 * u;
    if (placed.some((q) => bx < q[0] + q[2] && bx + w > q[0] && by < q[1] + q[3] && by + h > q[1])) continue;
    placed.push([bx, by, w, h]);
    g.fillStyle = l.down ? ACCENT : 'rgba(29,29,31,.72)';
    roundRect(g, bx, by, w, h, h / 2); g.fill();
    g.fillStyle = '#fff'; g.fillText(l.txt, bx + 7 * u, by + 14.5 * u);
  }
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }

// 鼠标在画面上的位置 → 命中哪个人（用于悬停显示标签）
export function hitTest(cv, e, people) {
  const r = cv.getBoundingClientRect(), sx = cv.width / r.width, sy = cv.height / r.height;
  const x = (e.clientX - r.left) * sx, y = (e.clientY - r.top) * sy;
  return people.filter((p) => x >= p.box[0] && x <= p.box[0] + p.box[2] && y >= p.box[1] && y <= p.box[1] + p.box[3])
    .sort((a, b) => a.box[2] * a.box[3] - b.box[2] * b.box[3])[0] || null;
}

// 提示用截图：≤200 KB 的 JPEG（看板要求）
export function snapshot(cv, maxW = 640) {
  const sc = Math.min(1, maxW / cv.width), c = document.createElement('canvas');
  c.width = Math.round(cv.width * sc); c.height = Math.round(cv.height * sc);
  c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height);
  for (const q of [0.78, 0.62, 0.45]) { const d = c.toDataURL('image/jpeg', q); if (d.length < 270000) return d; }
  return null;
}
