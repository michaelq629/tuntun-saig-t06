import { PLACES, FOODS, PEOPLE, toMin, toHHMM } from './world.mjs';

function eventFacts(e, log, cast) {
  const d = e.data || {};
  const F = [];
  const add = (k, v, extra = {}) => { if (v != null && v !== '') F.push({ k, v, ev: e.id, type: e.type, ...extra }); };
  const who = (hid) => cast?.[hid]?.person;
  switch (e.type) {
    case 'task': add('food', d.food); add('time', d.deadline); add('place', d.place); add('fee', d.maxFee, { role: 'maxFee' }); add('amount', d.foodPrice, { role: 'foodPrice', opt: true }); break;
    case 'ask': add('fee', d.fee, { role: 'open' }); add('time', d.time, { opt: true }); add('place', d.place, { opt: true }); add('person', who(d.to)); break;
    case 'decline': add('person', who(e.actor === 'me' ? d.to : e.actor));
      for (const r of d.reasons || []) { if (r.code === 'busy') add('time', r.freeFrom); if (r.code === 'floor') add('fee', r.minFee, { opt: true }); if (r.code === 'no_deal') add('fee', r.maxFee, { opt: true }); }
      break;
    case 'counter': case 'accept':
      add('fee', d.fee); add('time', d.time, { opt: true }); add('place', d.place, { opt: true }); break;
    case 'ask_owner':
      if (d.who !== 'me') break;
      if (d.kind === 'spend') { add('amount', d.total); add('fee', d.fee, { opt: true }); add('amount', d.foodPrice, { opt: true, role: 'foodPrice' }); }
      if (d.kind === 'meet') { add('time', d.time); add('place', d.place); }
      if (d.kind === 'receive') add('amount', d.total, { opt: true });
      break;
    case 'owner_reply':
      if (d.who !== 'me') break;
      add('decision', `${d.kind}:${d.decision}`);
      break;
    case 'deal': add('fee', d.fee); add('amount', d.total); add('amount', d.foodPrice, { opt: true, role: 'foodPrice' }); add('time', d.time); add('place', d.place); add('person', d.person); if (d.mode === 'drop') add('decision', 'mode:drop', { opt: true }); break;
    case 'freeze': add('amount', d.amount); break;
    case 'deliver': add('time', d.time); add('place', d.place, { opt: true }); break;
    case 'release': add('amount', d.amount); add('person', who(d.to), { opt: true }); add('fee', d.fee, { opt: true }); add('amount', d.foodPrice, { opt: true, role: 'foodPrice' }); break;
    default: break;
  }
  return F;
}

export function keyFacts(log, cast) {
  const out = [];
  for (const e of log.events) for (const f of eventFacts(e, log, cast)) if (!f.opt && !out.some((o) => o.ev === f.ev && o.k === f.k && o.v === f.v)) out.push(f);
  return out;
}

export function derivedNumbers(log) {
  const ev = log.events;
  const s = new Set([1]);
  const rounds = ev.filter((e) => e.type === 'counter' || e.type === 'accept').length;
  s.add(rounds); s.add(ev.filter((e) => e.type === 'counter').length);
  s.add(ev.filter((e) => e.type === 'ask_owner' && e.data.who === 'me').length);
  s.add(ev.filter((e) => e.type === 'owner_reply' && e.data.who === 'me' && e.data.decision === 'yes').length);
  s.add(ev.filter((e) => e.type === 'ask').length);
  const task = ev.find((e) => e.type === 'task'); const deal = ev.find((e) => e.type === 'deal'); const dl = ev.find((e) => e.type === 'deliver');
  if (task && deal) { s.add(Math.abs(toMin(deal.data.time) - toMin(task.data.deadline))); s.add(task.data.maxFee - deal.data.fee); }
  if (deal && dl) s.add(Math.abs(toMin(deal.data.time) - toMin(dl.data.time)));
  const fees = ev.filter((e) => e.data && typeof e.data.fee === 'number').map((e) => e.data.fee);
  for (const a of fees) for (const b of fees) if (a > b) s.add(a - b);
  s.delete(0);
  return s;
}

const CN = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function cnNum(s) {
  if (/^\d+$/.test(s)) return Number(s);
  let n = 0, cur = 0;
  for (const ch of s) {
    if (ch in CN) cur = CN[ch];
    else if (ch === '十') { n += (cur || 1) * 10; cur = 0; }
    else if (ch === '百') { n += (cur || 1) * 100; cur = 0; }
    else return NaN;
  }
  return n + cur;
}
const CNN = '[零〇一二两三四五六七八九十百]+';
const YUAN = '¥';
const ALIASES_ZH = { dorm3: ['3号宿舍楼', '3号楼下', '3号楼楼下', '三号宿舍楼下', '三号楼下', '3号楼', '三号楼'], dorm3_rack: ['外卖架'], teachA: ['A座'], east_canteen: ['东食堂'], west_canteen: ['二食堂', '西苑食堂'], snack_street: ['后街', '小吃街'], dorm7: ['7号楼'], library: [], south_gate: [], field: [] };
const ALIASES_EN = { dorm3: ['Dorm 3'], dorm3_rack: ['delivery rack'], teachA: ['Building A'], east_canteen: [], west_canteen: ['West Garden Canteen', 'Canteen 2'], snack_street: ['Back Street'], dorm7: ['Dorm 7'], library: ['library'], south_gate: ['South Gate'], field: ['sports field'] };
const PL_ZH = Object.entries(PLACES).flatMap(([k, p]) => [[k, p.zh], ...(ALIASES_ZH[k] || []).map((a) => [k, a])]).sort((a, b) => b[1].length - a[1].length);
const PL_EN = Object.entries(PLACES).flatMap(([k, p]) => [[k, p.en.replace(/^the /, '')], ...(ALIASES_EN[k] || []).map((a) => [k, a])]).sort((a, b) => b[1].length - a[1].length);

const OTHER_FOODS_ZH = ['米饭', '炒饭', '汉堡', '饺子', '包子', '咖啡', '炸鸡', '麻辣烫', '盖饭', '拉面', '寿司', '披萨', '可乐饮料', '豆浆', '油条'];
const OTHER_FOODS_EN = ['rice bowl', 'fried rice', 'burger', 'dumpling', 'bun', 'coffee', 'fried chicken', 'pizza', 'sushi', 'soy milk'];
const PLACE_LIKE_ZH = /([A-Za-z0-9一二三四五六七八九十东西南北]{1,3}(?:号楼|号宿舍楼|区食堂|食堂|号门|座))|([一-龥]{1,4}(?:快递站|小吃街|超市|广场|咖啡馆|奶茶店))/g;
const PLACE_LIKE_EN = /\b(?:Dorm|Building|Canteen|Gate)\s+[A-Z0-9]+\b/g;
const NOT_NAMES = new Set(['那位', '一位', '这位', '隔壁', '对方', '好心', '女', '男', '热心', '各位', '位']);

const decisionWords = {
  zh: { yes: /同意|点头|批准|答应|确认|好的|拍板|说可以|说行/, no: /不同意|没同意|没有同意|拒绝|嫌贵|太贵|贵了|不想见|不见面|说不|没答应|没有答应|不答应|没点头|没批准|不批|不要见面|不用见面|没收到|没拿到|没有收到/ },
  en: { yes: /agree|approv|said yes|okay|ok'd|confirm|gave the nod|green light/i, no: /said no|say no|declin|refus|too (expensive|pricey|much)|didn't want|did not want|rather not|no meeting|not to meet|skip the meet|not received|didn't get|did not get|hadn't got|didn't agree|did not agree|disagree|didn't approve|did not approve|turned (it )?down|vetoed|wouldn't|said nope/i },
};

export function extract(text, lang = 'zh') {
  let s = String(text || '');
  const out = { nums: [], times: [], places: [], foods: [], persons: [], badUnits: [], unknownPlaces: [], unknownFoods: [], unknownNames: [], yes: false, no: false };
  if (lang === 'zh') {
    s = s.replace(/(\d)\s+(?=[\u4e00-\u9fa5])/g, '$1').replace(/([\u4e00-\u9fa5])\s+(?=\d)/g, '$1');
    for (const [k, p] of Object.entries(PEOPLE)) for (const n of [p.zh, p.tuntun.zh]) if (s.includes(n)) { out.persons.push(k); s = s.split(n).join('＠'); }
    for (const m of s.matchAll(/([一-龥]{1,3})同学/g)) { const nm = m[1].replace(/^(的|位|和|跟|给|找|问|是|请|让|帮|被|向|这|那|一)/, ''); if (nm && !NOT_NAMES.has(nm) && !NOT_NAMES.has(m[1]) && !/[位个]$/.test(m[1])) out.unknownNames.push(m[1]); }
    for (const [k, nm] of PL_ZH) if (s.includes(nm)) { out.places.push(k); s = s.split(nm).join('＃'); }
    for (const m of s.matchAll(PLACE_LIKE_ZH)) out.unknownPlaces.push(m[0]);
    for (const [k, f] of Object.entries(FOODS)) if (s.includes(f.zh) || (k === 'doupi' && s.includes('豆皮'))) { out.foods.push(k); s = s.split(f.zh).join('＄'); if (k === 'doupi') s = s.split('豆皮').join('＄'); }
    for (const f of OTHER_FOODS_ZH) if (s.includes(f)) out.unknownFoods.push(f);
    s = s.replace(/(\d{1,2})[:：](\d{2})/g, (_, h, m) => { out.times.push(toHHMM(Number(h) * 60 + Number(m))); return '⏱'; });
    s = s.replace(new RegExp(`(\\d{1,2}|${CNN})点(半|(\\d{1,2}|${CNN})分?|整)?`, 'g'), (...match) => {
      const [raw, h, tail, mm, off, all] = match;
      if (!tail && !/^\d/.test(h) && (/^[都也儿点贵多钱]/.test(all.slice(off + raw.length)) || /[有差快好]$/.test(all.slice(0, off)))) return raw;
      const H = cnNum(h); let M = 0; if (tail === '半') M = 30; else if (mm) M = cnNum(mm);
      if (!Number.isNaN(H) && !Number.isNaN(M)) out.times.push(toHHMM(H * 60 + M)); return '⏱';
    });
    for (const m of s.matchAll(/积分|美元|\$\s*\d+|USD/g)) out.badUnits.push(m[0]);
    s = s.replace(/[¥￥]\s*(\d+)|(\d+)\s*(?:元|块钱|块(?!儿))/g, (raw, a, b) => { out.nums.push({ v: Number(a ?? b), unit: YUAN, raw }); return '₪'; });
    s = s.replace(new RegExp(`(${CNN})\\s*(?:元|块钱|块(?!儿))`, 'g'), (raw, n) => { out.nums.push({ v: cnNum(n), unit: YUAN, raw }); return '₪'; });
    for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*(分钟|轮|次|位|个|份|杯|碗|只|号)?/g)) { if (m[2] === '号') continue; out.nums.push({ v: Number(m[1]), unit: m[2] || '', raw: m[0] }); }
    for (const m of s.matchAll(new RegExp(`(${CNN})\\s*(分钟|轮|次|位)`, 'g'))) out.nums.push({ v: cnNum(m[1]), unit: m[2], raw: m[0] });
    out.yes = decisionWords.zh.yes.test(text); out.no = decisionWords.zh.no.test(text);
  } else {
    for (const [k, p] of Object.entries(PEOPLE)) for (const n of [p.en, p.tuntun.en]) if (s.includes(n)) { out.persons.push(k); s = s.split(n).join('@'); }
    for (const [k, nm] of PL_EN) { const re = new RegExp(nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'); if (re.test(s)) { out.places.push(k); s = s.replace(re, '#'); } }
    for (const m of s.matchAll(PLACE_LIKE_EN)) out.unknownPlaces.push(m[0]);
    for (const [k, f] of Object.entries(FOODS)) { const re = new RegExp(f.en.replace(/-/g, '[- ]?'), 'gi'); if (re.test(s) || (k === 'doupi' && /doupi/i.test(s))) { out.foods.push(k); s = s.replace(re, '§').replace(/doupi/gi, '§'); } }
    for (const f of OTHER_FOODS_EN) if (new RegExp(`\\b${f}`, 'i').test(s)) out.unknownFoods.push(f);
    s = s.replace(/\b(\d{1,2}):(\d{2})\s*(a\.?m\.?|p\.?m\.?)?/gi, (_, h, m, ap) => { let H = Number(h); if (ap && /p/i.test(ap) && H < 12) H += 12; out.times.push(toHHMM(H * 60 + Number(m))); return 'T'; });
    for (const m of s.matchAll(/\d+\s*(?:points?|pts?|dollars?|bucks?)\b|\bpts\b|\$\s*\d+|\bUSD\b/gi)) out.badUnits.push(m[0]);
    s = s.replace(/[¥￥]\s*(\d+)|(\d+)\s*(?:yuan|RMB|CNY)\b/gi, (raw, a, b) => { out.nums.push({ v: Number(a ?? b), unit: YUAN, raw }); return '₪'; });
    for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*(minutes?|mins?|rounds?|times?)?/gi)) out.nums.push({ v: Number(m[1]), unit: (m[2] || '').toLowerCase(), raw: m[0] });
    out.yes = decisionWords.en.yes.test(text); out.no = decisionWords.en.no.test(text);
  }
  out.persons = [...new Set(out.persons)]; out.places = [...new Set(out.places)]; out.foods = [...new Set(out.foods)];
  return out;
}

export function checkDiary(diary, log, cast, lang = 'zh') {
  const ev = log.events;
  const byId = Object.fromEntries(ev.map((e) => [e.id, e]));
  const allFacts = ev.flatMap((e) => eventFacts(e, log, cast));
  const derived = derivedNumbers(log);
  const allNums = new Set(allFacts.filter((f) => f.k === 'fee' || f.k === 'amount').map((f) => f.v));
  const allTimes = new Set(allFacts.filter((f) => f.k === 'time').map((f) => f.v).concat(ev.map((e) => e.at)));
  const allPlaces = new Set(ev.flatMap((e) => [e.data?.place, e.data?.from]).filter(Boolean));
  const castPersons = new Set(Object.values(cast).map((c) => c.person));
  const food = ev.find((e) => e.type === 'task')?.data.food;
  const deal = ev.find((e) => e.type === 'deal');
  const wrong = [], invented = [];
  const keys = keyFacts(log, cast);
  const covered = new Set();

  const all = ev.map((e) => e.id);
  const pieces = [...(diary.entries || []).map((x, i) => ({ ...x, idx: i })), ...(diary.ending ? [{ ...diary.ending, refs: diary.ending.refs?.length ? diary.ending.refs : all, idx: 'end', global: true }] : []), ...(diary.title ? [{ ...diary.title, refs: all, idx: 'title', global: true }] : []), ...(diary.headline ? [{ ...diary.headline, refs: all, idx: 'headline', global: true }] : [])];
  for (const p of pieces) {
    const text = p[lang] || '';
    const x = extract(text, lang);
    const seqs = (p.refs || []).map((r) => byId[r]?.seq).filter(Boolean);
    const lo = seqs.length ? Math.min(...seqs) : 1, hi = seqs.length ? Math.max(...seqs) : ev.length;
    const inRange = ev.filter((e) => e.seq >= lo - 1 && e.seq <= hi + 1);
    const rf = inRange.flatMap((e) => eventFacts(e, log, cast));
    const rNums = new Set(rf.filter((f) => f.k === 'fee' || f.k === 'amount').map((f) => f.v));
    const rTimes = new Set(rf.filter((f) => f.k === 'time').map((f) => f.v).concat(inRange.map((e) => e.at)));
    const rPlaces = new Set(inRange.flatMap((e) => [e.data?.place, e.data?.from]).filter(Boolean).concat(rf.filter((f) => f.k === 'place').map((f) => f.v)));
    const where = p.idx;
    const flag = (bucket, what, why) => bucket.push({ where, what, why, text });

    for (const n of x.nums) {
      const isCount = /分钟|轮|次|位|个|份|杯|碗|只|minute|min|round|time/.test(n.unit);
      if (isCount) { if (!derived.has(n.v) && !allNums.has(n.v)) flag(invented, n.raw, 'count not in log'); continue; }
      if (rNums.has(n.v) || (!n.unit && derived.has(n.v))) continue;
      if (allNums.has(n.v)) flag(wrong, n.raw, 'number belongs to another step');
      else if (derived.has(n.v) && n.unit === YUAN) continue;
      else flag(invented, n.raw, 'number not in log');
    }
    for (const t of x.times) { if (rTimes.has(t)) continue; if (allTimes.has(t)) flag(wrong, t, 'time belongs to another step'); else flag(invented, t, 'time not in log'); }
    for (const pl of x.places) { if (rPlaces.has(pl)) continue; if (allPlaces.has(pl)) flag(wrong, pl, 'place belongs to another step'); else flag(invented, pl, 'place not in log'); }
    for (const u of x.unknownPlaces) flag(invented, u, 'unknown place');
    for (const f of x.foods) if (f !== food) flag(invented, f, 'food not in log');
    for (const f of x.unknownFoods) flag(invented, f, 'unknown food');
    for (const pr of x.persons) if (!castPersons.has(pr)) flag(invented, pr, 'person not in this story');
    for (const nm of x.unknownNames) flag(invented, nm, 'unknown name');
    for (const u of x.badUnits) flag(wrong, u, 'wrong money unit (must be ¥)');

    if (deal && (deal.seq >= lo - 1 && deal.seq <= hi + 1 || where === 'end' || where === 'title')) {
      for (const sent of text.split(/[。！？!?\n]|(?<=\.)\s/)) {
        if (!/成交|谈妥|说定|敲定|最后定|最终|deal was|settled|agreed on|final/i.test(sent)) continue;
        const sx = extract(sent, lang);
        const okN = new Set([deal.data.fee, deal.data.total, deal.data.foodPrice]);
        for (const n of sx.nums) if (n.unit === YUAN && !okN.has(n.v) && !derived.has(n.v)) flag(wrong, n.raw, 'deal sentence has a non-deal number');
        for (const t of sx.times) if (t !== deal.data.time && !rTimes.has(t)) flag(wrong, t, 'deal sentence has a non-deal time');
      }
    }
    for (const id of p.global ? [] : p.refs || []) {
      const e = byId[id];
      if (!e || e.type !== 'owner_reply' || e.data.who !== 'me') continue;
      if (e.data.decision === 'yes' && x.no && !x.yes) flag(wrong, `${e.data.kind}:yes`, 'owner said yes but text says no');
      if (e.data.decision === 'no' && !x.no) flag(wrong, `${e.data.kind}:no`, 'owner said no but text does not say so');
    }

    for (const kf of p.global ? [] : keys) {
      const e = byId[kf.ev];
      if (e.seq < lo - 1 || e.seq > hi + 1) continue;
      const hit =
        (kf.k === 'fee' || kf.k === 'amount') ? x.nums.some((n) => n.v === kf.v) :
        kf.k === 'time' ? x.times.includes(kf.v) :
        kf.k === 'place' ? x.places.includes(kf.v) :
        kf.k === 'food' ? x.foods.includes(kf.v) :
        kf.k === 'person' ? x.persons.includes(kf.v) :
        kf.k === 'decision' ? (kf.v.endsWith(':yes') ? x.yes : kf.v.endsWith(':no') ? x.no : /drop|不见面|放在|放到|leave it/i.test(text)) : false;
      if (hit) covered.add(keyId(kf));
    }
  }
  const missing = keys.filter((k) => !covered.has(keyId(k)));
  return { lang, keyTotal: keys.length, covered: covered.size, missing, wrong, invented, ok: missing.length === 0 && wrong.length === 0 && invented.length === 0 };
}
const keyId = (k) => `${k.ev}:${k.k}:${k.v}`;

function requiredForLine(e, log, cast) {
  return eventFacts(e, log, cast).filter((f) => !f.opt && f.k !== 'decision');
}
export function checkLine(text, { event: e, log, cast, lang = 'zh' }) {
  const fake = { entries: [{ refs: [e.id], [lang]: text }] };
  const r = checkDiary(fake, log, cast, lang);
  const need = requiredForLine(e, log, cast);
  const x = extract(text, lang);
  const missing = need.filter((f) =>
    (f.k === 'fee' || f.k === 'amount') ? !x.nums.some((n) => n.v === f.v) :
    f.k === 'time' ? !x.times.includes(f.v) :
    f.k === 'place' ? !x.places.includes(f.v) :
    f.k === 'food' ? !x.foods.includes(f.v) :
    f.k === 'person' ? false : false);
  return { ok: missing.length === 0 && r.wrong.length === 0 && r.invented.length === 0, missing, wrong: r.wrong, invented: r.invented };
}
