import { CLASSMATES } from './classmates.mjs';
import { PLACES, walkMin, parseHHMM, hhmm } from './campus.mjs';
import { CATEGORIES, firstStop, taskWindow } from './request.mjs';

export const WEIGHT_PRESETS = {
  balanced: { distance: 0.35, freeTime: 0.30, willingness: 0.20, credit: 0.15 },
  nearby: { distance: 0.50, freeTime: 0.25, willingness: 0.15, credit: 0.10 },
  reliable: { distance: 0.25, freeTime: 0.25, willingness: 0.15, credit: 0.35 },
};
export const PRESET_IDS = Object.keys(WEIGHT_PRESETS);
export const FEATURE_IDS = ['distance', 'freeTime', 'willingness', 'credit'];
export const DISTANCE_ZERO_AT_MIN = 20;
export const KEEN_RATE = 0.7;
export const LUKEWARM_RATE = 0.5;

const slotMinutes = (slot) => slot.map(parseHHMM);

export function freeCoverage(freeSlots, window) {
  if (window.duration <= 0) return 1;
  let covered = 0;
  for (const [from, to] of freeSlots.map(slotMinutes)) covered += Math.max(0, Math.min(to, window.end) - Math.max(from, window.start));
  return Math.min(1, covered / window.duration);
}

export function overlappingSlot(freeSlots, window) {
  return freeSlots.find((slot) => {
    const [from, to] = slotMinutes(slot);
    return Math.min(to, window.end) > Math.max(from, window.start);
  }) || null;
}

export const smoothedAcceptRate = (classmate) => (classmate.accepted30 + 1) / (classmate.asked30 + 2);

export function featuresFor(classmate, request) {
  const approachMin = walkMin(classmate.building, firstStop(request));
  const window = taskWindow(request, approachMin);
  const coverage = freeCoverage(classmate.rules.free, window);
  return {
    approachMin,
    window,
    coverage,
    values: {
      distance: 1 - Math.min(approachMin, DISTANCE_ZERO_AT_MIN) / DISTANCE_ZERO_AT_MIN,
      freeTime: coverage,
      willingness: smoothedAcceptRate(classmate),
      credit: classmate.credit / 100,
    },
  };
}

export function exclusionReason(classmate, request, features, requesterId) {
  const rules = classmate.rules;
  const cat = CATEGORIES[request.category];
  if (classmate.id === requesterId) return { code: 'SELF', zh: '是发求助的人自己', en: 'Is the person asking' };
  if (!classmate.online) return { code: 'OFFLINE', zh: '不在线，问了也看不到', en: 'Offline, would not see it' };
  if (!rules.cats.includes(request.category)) return { code: 'CATEGORY', zh: `主人设了不接“${cat.zh}”`, en: `Owner opted out of "${cat.en}"` };
  if (rules.doneToday >= rules.perDay) return { code: 'DAILY_CAP', zh: `今天已帮满 ${rules.perDay} 单`, en: `Already helped ${rules.perDay} today (own limit)` };
  if (cat.isErrand && request.fee < rules.minFee) return { code: 'FEE', zh: `跑腿费低于主人设的底价 ¥${rules.minFee}`, en: `Fee below the owner's floor of ¥${rules.minFee}` };
  if (features.approachMin > rules.maxWalk) return { code: 'TOO_FAR', zh: `要走 ${features.approachMin} 分钟，超过主人设的 ${rules.maxWalk} 分钟`, en: `${features.approachMin}-min walk, over the owner's ${rules.maxWalk}-min limit` };
  if (features.coverage === 0) return { code: 'BUSY', zh: `${hhmm(features.window.start)}–${hhmm(features.window.end)} 没空`, en: `Busy ${hhmm(features.window.start)}–${hhmm(features.window.end)}` };
  return null;
}

function distancePhrase(classmate, request, approachMin) {
  if (classmate.building === request.dropoff && !request.pickup) return { zh: `就住${PLACES[request.dropoff].zh}`, en: `Lives in ${PLACES[request.dropoff].en}` };
  const stop = PLACES[firstStop(request)];
  return { zh: `去${stop.zh}步行 ${approachMin} 分钟`, en: `${approachMin}-min walk to ${stop.en}` };
}

function freePhrase(classmate, features) {
  const slot = overlappingSlot(classmate.rules.free, features.window);
  const range = slot ? `${slot[0]}–${slot[1]}` : '';
  if (features.coverage >= 1) return { zh: `${range} 有空`, en: `free ${range}` };
  return { zh: `${range} 有空（覆盖${Math.round(features.coverage * 100)}%）`, en: `free ${range} (covers ${Math.round(features.coverage * 100)}%)` };
}

function willingnessPhrase(classmate) {
  const rate = smoothedAcceptRate(classmate);
  const counts = `${classmate.accepted30}/${classmate.asked30}`;
  if (rate >= KEEN_RATE) return { zh: `意愿高（30天接 ${counts}）`, en: `keen lately (took ${counts} in 30 days)` };
  if (rate >= LUKEWARM_RATE) return { zh: `意愿中等（30天接 ${counts}）`, en: `so-so lately (took ${counts} in 30 days)` };
  return { zh: `意愿偏低（30天接 ${counts}）`, en: `rarely says yes (took ${counts} in 30 days)` };
}

export function reasonLine(classmate, request, features) {
  const parts = [distancePhrase(classmate, request, features.approachMin), freePhrase(classmate, features), willingnessPhrase(classmate), { zh: `信用 ${classmate.credit}`, en: `credit ${classmate.credit}` }];
  return { zh: parts.map((p) => p.zh).join(' · '), en: parts.map((p) => p.en).join(' · ') };
}

export function weightedScore(values, weights) {
  const parts = Object.fromEntries(FEATURE_IDS.map((id) => [id, weights[id] * values[id]]));
  return { total: FEATURE_IDS.reduce((sum, id) => sum + parts[id], 0), parts };
}

const byScoreThenDistance = (a, b) => b.score - a.score || a.approachMin - b.approachMin || a.id.localeCompare(b.id);

export function rankCandidates({ request, requesterId, preset = 'balanced' }) {
  const weights = WEIGHT_PRESETS[preset] || WEIGHT_PRESETS.balanced;
  const ranked = [];
  const excluded = [];
  for (const classmate of CLASSMATES) {
    const features = featuresFor(classmate, request);
    const reason = exclusionReason(classmate, request, features, requesterId);
    if (reason) { excluded.push({ id: classmate.id, reason }); continue; }
    const { total, parts } = weightedScore(features.values, weights);
    ranked.push({ id: classmate.id, score: total, parts, values: features.values, approachMin: features.approachMin, window: features.window, coverage: features.coverage, reason: reasonLine(classmate, request, features) });
  }
  ranked.sort(byScoreThenDistance);
  ranked.forEach((entry, index) => { entry.rank = index + 1; });
  return { weights, ranked, excluded };
}
