// Turns a duty officer's sentence into (a) the visual description that goes to the image-text model and
// (b) the time window and camera it mentions, e.g.
// "下午3点后在地铁站口穿红外套、背黑色双肩包的人" -> text "穿红外套、背黑色双肩包的人", from 15:00, camera C01.

const CN = { 零: 0, 〇: 0, 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
/** "3", "十二", "二十" -> number. */
export function cnNumber(s) {
  if (/^\d+$/.test(s)) return +s;
  if (s.length === 1) return CN[s];
  if (s[0] === '十') return 10 + (CN[s[1]] ?? 0);
  if (s[1] === '十') return CN[s[0]] * 10 + (CN[s[2]] ?? 0);
  return NaN;
}

// Periods of the day (hours). Used alone ("晚上穿白衣服的人") and to turn "3点" into 15:00 after "下午".
const PERIODS = { 凌晨: [0, 6], 清晨: [5, 8], 早上: [6, 10], 早晨: [6, 10], 上午: [6, 12], 中午: [11, 13.5], 下午: [12, 18], 傍晚: [17, 19.5], 晚上: [18, 24], 夜里: [19, 24], 夜间: [19, 24], 深夜: [22, 24] };
const PERIOD_RE = Object.keys(PERIODS).join('|');
const NUM = '[0-9]{1,2}|[零〇一二两三四五六七八九十]{1,3}';
const CLOCK = `(${PERIOD_RE})?\\s*(${NUM})\\s*(?:[点时:：]\\s*(半|[0-9]{1,2}|[一二三四五]十[一二三四五六七八九]?)?\\s*分?)`;

const pad = (n) => String(n).padStart(2, '0');
const fmt = (h) => `${pad(Math.floor(h))}:${pad(Math.round((h % 1) * 60))}`;

function clockToHours(period, hh, mm) {
  let h = cnNumber(hh);
  const m = mm === '半' ? 30 : mm ? cnNumber(mm) : 0;
  if (Number.isNaN(h) || h > 24 || Number.isNaN(m) || m > 59) return null;
  if (period && ['下午', '傍晚', '晚上', '夜里', '夜间', '深夜'].includes(period) && h < 12) h += 12;
  if (period === '中午' && h < 6) h += 12;
  return h + m / 60;
}

// Camera aliases of the built-in simulated cameras; uploaded cameras match by id and by their own name.
export const CAMERA_ALIASES = { C01: ['地铁站', '地铁口', '站口', '地铁'], C02: ['步行街', '商业街'], C03: ['十字路口', '路口', '斑马线', '人行横道'], C04: ['公交站', '公交车站', '车站', '站台'] };

/**
 * @param {string} sentence  what the officer typed
 * @param {{id:string,name:string}[]} cameras  known cameras
 * @returns {{text:string, from:string|null, to:string|null, camera:string|null, understood:string[]}}
 */
// 为什么把时间 / 地点从句子里拿出来：图文模型看不懂“下午3点后”，硬塞进去只会干扰外观匹配。
// 时间和摄像头变成筛选条件填进页面（民警可以改），剩下的外观描述才交给模型。
export function parseQuery(sentence, cameras = []) {
  let s = sentence.trim();
  const understood = [];
  let from = null, to = null, camera = null;

  // 1) time ranges: "下午3点到5点", "15:00-17:30", "3点至5点半之间"
  const range = new RegExp(`${CLOCK}\\s*(?:到|至|-|—|~|～)\\s*${CLOCK}(?:之间|期间)?`).exec(s);
  if (range) {
    const a = clockToHours(range[1], range[2], range[3]);
    const b = clockToHours(range[4] || range[1], range[5], range[6]);
    if (a != null && b != null) { from = fmt(a); to = fmt(b < a && b < 12 ? b + 12 : b); s = s.replace(range[0], ' '); understood.push(`时间 ${from}–${to}（来自“${range[0].trim()}”）`); }
  }
  // 2) open ranges: "3点后", "晚上8点以后", "10点前"
  if (!from && !to) {
    const open = new RegExp(`${CLOCK}\\s*(以后|之后|后|起|开始|以前|之前|前)`).exec(s);
    if (open) {
      const h = clockToHours(open[1], open[2], open[3]);
      if (h != null) {
        if (/前/.test(open[4])) { to = fmt(h); if (open[1]) from = fmt(PERIODS[open[1]][0]); } else from = fmt(h);
        s = s.replace(open[0], ' ');
        understood.push(`时间 ${from || '00:00'}–${to || '23:59'}（来自“${open[0].trim()}”）`);
      }
    }
  }
  // 3) a period of the day on its own: "上午", "晚上"
  if (!from && !to) {
    const p = new RegExp(`(今天|今日|昨天)?(${PERIOD_RE})`).exec(s);
    if (p) { [from, to] = PERIODS[p[2]].map(fmt); if (to === '24:00') to = '23:59'; s = s.replace(p[0], ' '); understood.push(`时间 ${from}–${to}（来自“${p[0]}”）`); }
  }
  if (to === '24:00') to = '23:59';

  // 4) camera: "C02", "2号摄像头", camera names and aliases
  const byId = /\b[cC](\d{1,2})\b|(\d{1,2}|[一二三四五六七八九十])\s*号\s*(?:摄像头|摄像机|探头|机位|点位)?/.exec(s);
  if (byId) {
    const id = `C${pad(cnNumber(byId[1] || byId[2]))}`;
    if (!cameras.length || cameras.some((c) => c.id === id)) { camera = id; s = s.replace(byId[0], ' '); }
  }
  if (!camera) {
    const names = cameras.flatMap((c) => [c.name, ...(CAMERA_ALIASES[c.id] || [])].filter(Boolean).map((n) => [n, c.id])).sort((a, b) => b[0].length - a[0].length);
    const hit = names.find(([n]) => s.includes(n));
    if (hit) {
      camera = hit[1];
      const i = s.indexOf(hit[0]);
      const before = /[在于]$/.test(s.slice(0, i)) ? 1 : 0;
      const after = /^(门口|出口|口|附近|旁边|处)?/.exec(s.slice(i + hit[0].length))[0].length;
      s = `${s.slice(0, i - before)} ${s.slice(i + hit[0].length + after)}`;
    }
  }
  if (camera) understood.push(`摄像头 ${camera}`);

  // 5) drop request words that carry no visual meaning
  const text = s
    .replace(/^(请|帮我|帮忙|麻烦)?(找一下|查一下|搜一下|找找|查找|搜索|寻找|找|查|搜)(一下)?/, '')
    .replace(/(的)?(抓拍)?(图片|照片|画面|截图|记录)$/, '')
    .replace(/^[\s，,、。]*(在|有)?/, '')
    .replace(/(出现|经过|路过)(过)?(的)?/, '')
    .replace(/\s+/g, '')
    .replace(/^[，,、。]+|[，,、。]+$/g, '');
  return { text: text || sentence.trim(), from, to, camera, understood };
}
