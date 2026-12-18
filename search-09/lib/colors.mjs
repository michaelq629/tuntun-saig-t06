// Clothing-colour check. CLIP ranks well but confuses close colours (yellow vs green vs brown, especially at
// night). So when a description names a garment colour, the torso (上衣/外套) or legs (裤子) of each person
// is measured directly:
//  1. grey-world white balance over the whole frame (removes the orange cast of street lamps at night),
//  2. every sampled pixel is named by HSV hue with saturation / brightness gates
//     (low saturation -> black / gray / white; dull or dark orange-yellow -> brown / khaki, never yellow;
//      dark yellow-green -> olive = green; bright yellow-green -> "uncertain", counted for neither),
//  3. the share of each colour in the region is stored with the person at index time.

export const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'brown', 'black', 'white', 'gray'];
export const ZH = { red: '红', orange: '橙', yellow: '黄', green: '绿', blue: '蓝', purple: '紫', pink: '粉', brown: '棕', black: '黑', white: '白', gray: '灰' };

/** Grey-world gains for R, G, B from a sparse sample of the frame (clamped so a uniform scene is not distorted). */
// 为什么做白平衡：夜间钠灯把整幅画面染成橙黄，不校正的话深色衣服会被量成黄色 / 棕色。
export function frameGains(img) {
  const sum = [0, 0, 0]; let n = 0;
  const step = Math.max(1, Math.floor(Math.sqrt((img.w * img.h) / 6000)));
  for (let y = 0; y < img.h; y += step) for (let x = 0; x < img.w; x += step) {
    const i = (y * img.w + x) * 4, r = img.rgba[i], g = img.rgba[i + 1], b = img.rgba[i + 2];
    const m = Math.max(r, g, b);
    if (m < 25 || m > 245) continue; // ignore black shadows and blown highlights
    sum[0] += r; sum[1] += g; sum[2] += b; n++;
  }
  if (!n) return [1, 1, 1];
  const grey = (sum[0] + sum[1] + sum[2]) / 3;
  return sum.map((s) => Math.max(0.7, Math.min(1.5, grey / s)));
}

/** Colour name of one white-balanced pixel, or -1 when it is genuinely ambiguous. */
// 为什么先按饱和度 / 亮度把关再看色相：暗的、发灰的橙黄色在衣服上通常是棕色 / 卡其色，不能算“黄”；
// 亮黄绿（荧光色）人和模型都容易争议，记为“不确定”，两边都不算，宁可不判也不判错。
export function classify(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min;
  const v = max / 255, s = max ? c / max : 0;
  if (v < 0.2 || (v < 0.32 && s < 0.35)) return 8; // black
  if (s < 0.16 || c < 20) return v > 0.8 ? 9 : v < 0.36 ? 8 : 10; // white / black / gray
  let h = max === r ? (60 * (g - b)) / c : max === g ? 60 * ((b - r) / c + 2) : 60 * ((r - g) / c + 4);
  if (h < 0) h += 360;
  if (h >= 12 && h < 64 && (v < 0.55 || s < 0.42)) return 7; // brown / khaki / beige: dull or dark orange-yellow
  if (h < 12 || h >= 345) return s < 0.45 && v > 0.7 ? 6 : 0; // light red = pink, else red
  if (h < 41) return 1; // orange
  if (h < 64) return 2; // yellow (bright and saturated only, see the brown gate above)
  if (h < 76) return v < 0.55 ? 3 : -1; // olive -> green; bright yellow-green is ambiguous
  if (h < 170) return 3; // green
  if (h < 255) return 4; // blue (incl. cyan / navy)
  if (h < 290) return 5; // purple
  return 6; // magenta / pink
}

// x0, x1, y0, y1 as fractions of the person box. The torso band is wide (shoulders and arms) because from behind
// a backpack covers its centre.
const PARTS = { upper: [0.15, 0.85, 0.2, 0.5], lower: [0.32, 0.68, 0.58, 0.86] };

/** Share of each colour (COLORS order, 2 decimals) in one body region of a person box. */
export function regionHistogram(img, [bx, by, bw, bh], part, gains) {
  const [fx0, fx1, fy0, fy1] = PARTS[part];
  const hist = new Array(COLORS.length).fill(0);
  let n = 0;
  for (let j = 0; j < 20; j++) for (let i = 0; i < 14; i++) {
    const x = Math.round(bx + bw * (fx0 + ((i + 0.5) / 14) * (fx1 - fx0))), y = Math.round(by + bh * (fy0 + ((j + 0.5) / 20) * (fy1 - fy0)));
    if (x < 0 || y < 0 || x >= img.w || y >= img.h) continue;
    const k = (y * img.w + x) * 4;
    const cls = classify(Math.min(255, img.rgba[k] * gains[0]), Math.min(255, img.rgba[k + 1] * gains[1]), Math.min(255, img.rgba[k + 2] * gains[2]));
    n++;
    if (cls >= 0) hist[cls]++;
  }
  return hist.map((v) => (n ? Math.round((v / n) * 100) / 100 : 0));
}

/** Upper (torso) and lower (legs) colour histograms for every detected person. */
export function personColors(img, persons) {
  const gains = frameGains(img);
  return persons.map((p) => ({ upper: regionHistogram(img, p.box, 'upper', gains), lower: regionHistogram(img, p.box, 'lower', gains) }));
}

// Colours that are easily the same garment under real light (shade turns white grey, etc.): half credit.
const NEAR = { white: ['gray'], gray: ['white', 'black'], black: ['gray'], red: ['pink', 'orange'], pink: ['red', 'purple'], orange: ['red', 'yellow'], yellow: ['orange'], brown: ['orange', 'black'], blue: ['purple'], purple: ['blue', 'pink'], green: [] };
export const MATCH_MIN = 0.25; // a person passes when at least this share of the region has the colour asked for

/** How well one region histogram fits a colour name, 0..1. */
export function colorMatch(hist, color) {
  const k = COLORS.indexOf(color);
  return hist[k] + 0.5 * NEAR[color].reduce((s, c) => s + hist[COLORS.indexOf(c)], 0);
}

const ACHROMATIC = new Set(['black', 'white', 'gray']);
const LIGHT = new Set(['yellow', 'white', 'pink', 'orange']);

/**
 * Does this person fit a garment colour? Combines Chinese-CLIP's own colour judgement of the person crop
 * (`clipRank`: rank of the asked colour among the 11 colour sentences, 0 = best) with the measured
 * region histogram, which vetoes only when the garment is clearly another colour:
 *  - CLIP must rank the colour first, or second with the measurement confirming it (share ≥ MATCH_MIN);
 *  - a chromatic colour is vetoed when the coloured pixels are mostly another hue (yellow vs green / brown);
 *  - a light colour is vetoed when the region is mostly black with almost none of that colour
 *    (a dark jacket under yellow street light; a yellow top behind a black backpack still shows yellow);
 *  - black / white / gray are vetoed when the region is mostly a clear colour.
 */
// 为什么“CLIP 排名 + 实测否决”而不是只用实测：实测单独判颜色只有约三分之一正确（背包、阴影、藏青都会量成黑），
// 但它很擅长发现“明显是别的颜色”。所以由 CLIP 提名，实测只负责否决明显不符的人（黄↔绿、黄↔棕误收降为 0）。
export function accepts(hist, color, clipRank) {
  if (clipRank > 1 || (clipRank === 1 && colorMatch(hist, color) < MATCH_MIN)) return false;
  const share = (c) => hist[COLORS.indexOf(c)];
  const chroma = COLORS.filter((c) => !ACHROMATIC.has(c)).reduce((s, c) => s + share(c), 0);
  if (ACHROMATIC.has(color)) return chroma < 0.5;
  if (LIGHT.has(color) && share('black') >= 0.6 && colorMatch(hist, color) < 0.08) return false;
  return chroma < 0.2 || colorMatch(hist, color) >= 0.35 * chroma;
}

/** Dominant colour of a region, or null when no colour clearly dominates (never show a confident wrong tag). */
export function dominant(hist) {
  const order = hist.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]);
  return order[0][0] >= 0.4 && order[0][0] >= 1.6 * order[1][0] ? COLORS[order[0][1]] : null;
}

const COLOR_WORDS = { 红: 'red', 橙: 'orange', 桔: 'orange', 橘: 'orange', 黄: 'yellow', 绿: 'green', 蓝: 'blue', 紫: 'purple', 粉: 'pink', 棕: 'brown', 褐: 'brown', 咖啡: 'brown', 卡其: 'brown', 驼: 'brown', 黑: 'black', 白: 'white', 灰: 'gray' };
const UPPER = '上衣|外套|衣服|羽绒服|棉服|棉袄|卫衣|长大衣|大衣|夹克|毛衣|衬衫|T恤|t恤|风衣|冲锋衣|马甲|短袖|长袖|衣';
const LOWER = '牛仔裤|裤子|长裤|短裤|裤|裙子|裙';
const TERM = new RegExp(`(${Object.keys(COLOR_WORDS).join('|')})色?的?(${UPPER}|${LOWER})`, 'g');

/** Garment colours named in a description: "穿红外套、黑色裤子" -> [{part:'upper',color:'red'},{part:'lower',color:'black'}]. */
export function colorTerms(text) {
  const out = [];
  for (const m of text.matchAll(TERM)) {
    if (/[蓝白红黑]$/.test(text.slice(0, m.index))) continue; // two-colour items ("蓝白校服") are not one colour
    out.push({ part: new RegExp(`^(${LOWER})$`).test(m[2]) ? 'lower' : 'upper', color: COLOR_WORDS[m[1]] });
  }
  return out;
}
