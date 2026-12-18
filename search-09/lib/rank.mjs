// Ranking: how a parsed description is scored against the regions (whole frame + each person) of a snapshot.
// CLIP scores a whole sentence well but mixes up which colour belongs to which item ("red coat, black bag"
// vs "black coat, red bag"). So the sentence is also split into its parts, each part is scored on the same
// person crop, and a person only ranks high when it matches every part. Measured in eval/REPORT.md.

const SUBJECT = /(的)?(人|男子|男人|男性|男士|女子|女人|女性|女士|老人|老年人|小孩|孩子|儿童|学生|中学生|小学生|外卖员|骑手|行人)$/;

/** "穿红外套、背黑色双肩包的人" -> ["穿红外套的人", "背黑色双肩包的人"]; one-part sentences give []. */
export function splitParts(text) {
  const m = SUBJECT.exec(text);
  const subject = m ? `的${m[2]}` : '的人';
  const body = m ? text.slice(0, m.index) : text;
  const parts = body.split(/[、，,；;]|并且|而且|同时|还/).map((x) => x.trim()).filter((x) => x.length >= 2);
  return parts.length > 1 ? parts.map((x) => x + subject) : [];
}

export const dot = (a, b, off = 0) => { let s = 0; for (let k = 0; k < 512; k++) s += a[k] * b[off + k]; return s; };

// partWeight: share of the score from the split parts; framePenalty: handicap of the whole frame against a
// single person; frameOnly: ignore person crops (the plain whole-image CLIP baseline, for the report).
export const DEFAULTS = { partWeight: 0.5, framePenalty: 0.03, frameOnly: false };

/**
 * Score one snapshot. `vectors` holds its regions (region 0 = whole frame, then one per person), 512 floats each.
 * Returns { score, region } where region is the index of the best region.
 */
// 为什么整句 + 拆分句一起打分：CLIP 对“红外套、黑书包”这类多条件描述容易张冠李戴，拆开后要求同一个人
// 同时符合每一部分。为什么整图要减分：整图里人多，总能“大概像”，应优先具体的某个人。
export function scoreImage(vectors, nRegions, full, parts, opts = DEFAULTS, colorCheck = null) {
  let best = -1, region = 0, bestOk = -Infinity, regionOk = -1;
  for (let r = 0; r < (opts.frameOnly ? 1 : nRegions); r++) {
    const off = r * 512;
    let s = dot(full, vectors, off);
    if (parts.length) { let m = 0; for (const p of parts) m += dot(p, vectors, off); s = (1 - opts.partWeight) * s + opts.partWeight * (m / parts.length); }
    if (r === 0 && nRegions > 1 && !opts.frameOnly) s -= opts.framePenalty; // a whole busy frame matches loosely; prefer one person
    if (s > best) { best = s; region = r; }
    // colour named in the description: only a person whose measured garment colour fits can be a main result
    const c = colorCheck && r > 0 ? colorCheck(r - 1) : null;
    if (c?.ok && s + c.bonus > bestOk) { bestOk = s + c.bonus; regionOk = r; }
  }
  if (!colorCheck) return { score: best, region, colorOk: true };
  return regionOk >= 0 ? { score: bestOk, region: regionOk, colorOk: true } : { score: best, region, colorOk: false };
}
