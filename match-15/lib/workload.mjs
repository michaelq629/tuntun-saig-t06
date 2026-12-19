import { CLASSMATES } from './classmates.mjs';
import { CATEGORIES, defaultFee } from './request.mjs';
import { rngFrom } from './simulate.mjs';
import { dispatch, dispatchBaselines, MAX_PER_ROUND, BROADCAST_SIZE } from './dispatch.mjs';

export const BATCH_SIZE = 240;
export const BATCH_SEED = 'saig-15';

export const CAMPUS_DAY_SHAPE = [
  { from: 10 * 60, to: 11 * 60, weight: 1, label: { zh: '上午课间', en: 'Morning break' } },
  { from: 11 * 60, to: 13 * 60 + 30, weight: 4, label: { zh: '午饭高峰', en: 'Lunch rush' } },
  { from: 13 * 60 + 30, to: 16 * 60 + 30, weight: 2, label: { zh: '下午', en: 'Afternoon' } },
  { from: 16 * 60 + 30, to: 19 * 60 + 30, weight: 4, label: { zh: '晚饭高峰', en: 'Dinner rush' } },
  { from: 19 * 60 + 30, to: 22 * 60 + 30, weight: 2, label: { zh: '晚自习后', en: 'Evening' } },
];

const CATEGORY_MIX = [['food', 5], ['drink', 2], ['parcel', 3], ['shop', 2], ['borrow', 1], ['carry', 1], ['study', 1], ['other', 1]];
const PICKUP_CHOICES = { food: ['canE', 'canW', 'snack'], drink: ['tea'], parcel: ['parcel'], shop: ['mart'], carry: [null, 'parcel'], borrow: [null], study: [null], other: [null] };
const MEET_SPOTS = { study: ['lib', 'teachA'], borrow: [null, 'teachA', 'lib'] };

const pick = (roll, list) => list[Math.floor(roll() * list.length)];
function pickWeighted(roll, pairs) {
  const total = pairs.reduce((s, [, w]) => s + w, 0);
  let x = roll() * total;
  for (const [value, weight] of pairs) { x -= weight; if (x < 0) return value; }
  return pairs[pairs.length - 1][0];
}

export function generateRequest(roll) {
  const requester = pick(roll, CLASSMATES.filter((c) => c.online));
  const category = pickWeighted(roll, CATEGORY_MIX);
  const band = pickWeighted(roll, CAMPUS_DAY_SHAPE.map((b) => [b, b.weight]));
  const timeMin = band.from + Math.floor(roll() * (band.to - band.from) / 5) * 5;
  const pickup = pick(roll, PICKUP_CHOICES[category]);
  const dropoff = pick(roll, MEET_SPOTS[category] || [null]) || requester.building;
  const timeKind = roll() < 0.5 ? 'by' : 'at';
  const fair = defaultFee(category, pickup, dropoff);
  const fee = CATEGORIES[category].isErrand ? Math.max(1, fair + Math.round((roll() - 0.3) * 4)) : fair;
  return { requesterId: requester.id, request: { category, item: '', pickup, dropoff, timeMin, timeKind, fee } };
}

export function generateWorkload(size = BATCH_SIZE, seed = BATCH_SEED) {
  const roll = rngFrom(`workload|${seed}`);
  return Array.from({ length: size }, (_, i) => ({ id: `sim-${String(i + 1).padStart(3, '0')}`, ...generateRequest(roll) }));
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const round2 = (x) => Math.round(x * 100) / 100;

export function measure(items) {
  const results = items.map((item) => {
    const seed = item.seed || item.id;
    const ranked = dispatch({ request: item.request, requesterId: item.requesterId, seed });
    const baselines = dispatchBaselines({ request: item.request, requesterId: item.requesterId, seed });
    return { ...item, seed, result: ranked, baselines };
  });
  const matched = results.filter((r) => r.result.matched);
  const roundsHistogram = {};
  for (const r of matched) roundsHistogram[r.result.roundsUsed] = (roundsHistogram[r.result.roundsUsed] || 0) + 1;
  const naiveMatched = results.filter((r) => r.baselines.naive.matched);
  const totalSent = results.reduce((s, r) => s + r.result.messagesSent, 0);
  return {
    results,
    summary: {
      requests: results.length,
      matched: matched.length,
      unmatched: results.length - matched.length,
      noCandidates: results.filter((r) => r.result.ranked.length === 0).length,
      avgRounds: round2(mean(matched.map((r) => r.result.roundsUsed))),
      avgRoundsCountingFailuresAsLastRound: round2(mean(results.map((r) => r.result.roundsUsed || 1))),
      withinThreeRounds: matched.filter((r) => r.result.roundsUsed <= 3).length,
      maxAskedInARound: Math.max(0, ...results.map((r) => r.result.maxAskedInARound)),
      roundCap: MAX_PER_ROUND,
      roundsHistogram,
      avgMessagesSent: round2(totalSent / Math.max(1, results.length)),
      broadcastPerRequest: BROADCAST_SIZE,
      broadcastMessagesTotal: BROADCAST_SIZE * results.length,
      messagesSentTotal: totalSent,
      avgMinutesToAnswer: round2(mean(matched.map((r) => r.result.minutesToAnswer))),
      withSuggestion: results.filter((r) => !r.result.matched && r.result.suggestion).length,
      naiveRandomThree: { matched: naiveMatched.length, avgRounds: round2(mean(naiveMatched.map((r) => r.baselines.naive.roundsUsed))), withinThreeRounds: naiveMatched.filter((r) => r.baselines.naive.roundsUsed <= 3).length, avgMessagesSent: round2(mean(results.map((r) => r.baselines.naive.messagesSent))) },
    },
  };
}
