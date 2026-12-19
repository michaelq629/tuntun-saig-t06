import { CATEGORIES, defaultFee } from './request.mjs';

export const MOOD_RANGE = [0.7, 1.3];
export const NO_REPLY_SHARE = 0.3;
export const REPLY_WINDOW_MIN = 3;
export const FREE_TIME_FLOOR = 0.35;
export const DISTANCE_PENALTY = 0.5;
export const LOAD_PENALTY = 0.3;
export const CREDIT_WEIGHT = 0.1;
export const LOW_FEE_FLOOR = 0.6;

export function hash32(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function rngFrom(seedText) {
  let state = hash32(seedText) || 1;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const requestKey = (request) => [request.category, request.pickup, request.dropoff, request.timeMin, request.timeKind, request.fee].join('|');

export function acceptProbability(classmate, request, candidate) {
  const rules = classmate.rules;
  const freeFactor = FREE_TIME_FLOOR + (1 - FREE_TIME_FLOOR) * candidate.coverage;
  const distanceFactor = 1 - DISTANCE_PENALTY * Math.min(1, candidate.approachMin / rules.maxWalk);
  const loadFactor = 1 - LOAD_PENALTY * (rules.doneToday / rules.perDay);
  const creditFactor = 1 - CREDIT_WEIGHT + CREDIT_WEIGHT * classmate.credit / 100;
  const fair = defaultFee(request.category, request.pickup, request.dropoff);
  const feeFactor = CATEGORIES[request.category].isErrand ? Math.min(1, LOW_FEE_FLOOR + (1 - LOW_FEE_FLOOR) * request.fee / Math.max(1, fair)) : 1;
  return classmate.willing * freeFactor * distanceFactor * loadFactor * creditFactor * feeFactor;
}

export function simulateResponse({ classmate, request, candidate, seed }) {
  const roll = rngFrom(`${seed}|${requestKey(request)}|${classmate.id}`);
  const mood = MOOD_RANGE[0] + (MOOD_RANGE[1] - MOOD_RANGE[0]) * roll();
  const probability = Math.min(0.97, acceptProbability(classmate, request, candidate) * mood);
  const accepts = roll() < probability;
  const silent = !accepts && roll() < NO_REPLY_SHARE;
  const replyMin = Math.round((0.3 + roll() * (REPLY_WINDOW_MIN - 0.5)) * 10) / 10;
  return { id: classmate.id, probability, mood, outcome: accepts ? 'accept' : silent ? 'silent' : 'decline', replyMin: silent ? REPLY_WINDOW_MIN : replyMin, lineIndex: Math.floor(roll() * 1000) };
}
