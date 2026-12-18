// 提示规则（浏览器和服务器共用，纯函数）：候选的“刀具概率”达到阈值才提示；重叠的候选合并为一处，取最高分。
// 阈值在页面上可调，默认值由自测在调参集上选定（见 /guide）。
export const DEFAULT_THRESHOLD = 0.5;
export function overlap(a, b) {
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]), x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return i / Math.min(a[2] * a[3], b[2] * b[3] || 1); // 交集占小框的比例：小框被大框包住也算同一处
}
/** 返回 [{ box, score, alt, altP, src }]，按分数从高到低，最多 3 处（画面干净，复核员一眼看完） */
export function hits(res, threshold = DEFAULT_THRESHOLD) {
  const c = (res?.cands || []).filter((x) => x.blade >= threshold)
    .map((x) => ({ box: x.tight || x.box, score: x.blade, alt: x.alt, altP: x.altP, src: x.src, kind: x.kind }))
    .sort((a, b) => b.score - a.score);
  const out = [];
  for (const h of c) if (!out.some((o) => overlap(o.box, h.box) > 0.4)) out.push(h);
  return out.slice(0, 3);
}
/** 整张图是否提示：至少一处达到阈值 */
export const imageScore = (res) => Math.max(0, ...(res?.cands || []).map((x) => x.blade));
