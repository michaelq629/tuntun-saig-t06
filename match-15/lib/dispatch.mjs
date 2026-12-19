import { CLASSMATES, byId } from './classmates.mjs';
import { rankCandidates, featuresFor } from './scoring.mjs';
import { FEE_CAP } from './request.mjs';
import { hhmm } from './campus.mjs';
import { simulateResponse, rngFrom, REPLY_WINDOW_MIN } from './simulate.mjs';
import { voiceLine } from './voices.mjs';

export const MAX_PER_ROUND = 3;
export const RINGS_MIN = [6, 10, 15, Infinity];
export const BROADCAST_SIZE = CLASSMATES.length - 1;

export const clampPerRound = (perRound) => Math.max(1, Math.min(MAX_PER_ROUND, Math.floor(Number(perRound) || MAX_PER_ROUND)));

export function assertRoundSize(round) {
  if (round.asked.length > MAX_PER_ROUND) throw new Error(`round ${round.number} asked ${round.asked.length} > ${MAX_PER_ROUND}`);
  return round;
}

function widenRing(remaining, ringIndex, size) {
  let ring = ringIndex;
  const inRing = (r) => remaining.filter((c) => c.approachMin <= RINGS_MIN[r]).length;
  while (ring < RINGS_MIN.length - 1 && inRing(ring) < size) ring++;
  return ring;
}

function randomOrder(ranked, seed) {
  const roll = rngFrom(`order|${seed}`);
  return ranked.map((c) => ({ c, k: roll() })).sort((a, b) => a.k - b.k).map(({ c }) => c);
}

function respond(candidate, request, seed) {
  if (candidate.ruleOutcome) return { id: candidate.id, probability: 0, mood: 1, outcome: candidate.ruleOutcome, replyMin: candidate.ruleOutcome === 'silent' ? REPLY_WINDOW_MIN : 0.2, lineIndex: 0 };
  return simulateResponse({ classmate: byId[candidate.id], request, candidate, seed });
}

export function runRounds({ ordered, request, seed, perRound = MAX_PER_ROUND, useRings = true }) {
  const size = clampPerRound(perRound);
  const remaining = [...ordered];
  const rounds = [];
  let ringIndex = 0;
  let winner = null;
  while (remaining.length && !winner) {
    const previousRing = ringIndex;
    ringIndex = useRings ? widenRing(remaining, ringIndex, size) : RINGS_MIN.length - 1;
    const pool = remaining.filter((c) => c.approachMin <= RINGS_MIN[ringIndex]);
    const asked = pool.slice(0, size);
    for (const c of asked) remaining.splice(remaining.indexOf(c), 1);
    const responses = asked.map((candidate) => respond(candidate, request, seed));
    const accepters = responses.filter((r) => r.outcome === 'accept').sort((a, b) => a.replyMin - b.replyMin);
    winner = accepters[0] || null;
    rounds.push(assertRoundSize({ number: rounds.length + 1, ringMin: RINGS_MIN[ringIndex], widened: rounds.length > 0 && ringIndex > previousRing, asked, responses, winnerId: winner?.id || null }));
  }
  return { rounds, winner };
}

function withVoices(rounds, request) {
  for (const round of rounds) {
    for (const response of round.responses) {
      const kind = response.id === round.winnerId ? 'accept' : response.outcome === 'accept' ? 'late' : response.outcome;
      response.line = voiceLine(byId[response.id].persona, kind, response.lineIndex, request);
    }
  }
  return rounds;
}

export function summarizeOutcome(rounds, winner) {
  const messagesSent = rounds.reduce((sum, r) => sum + r.asked.length, 0);
  const minutesToAnswer = winner ? (rounds.length - 1) * REPLY_WINDOW_MIN + winner.replyMin : null;
  return { matched: Boolean(winner), roundsUsed: rounds.length, messagesSent, maxAskedInARound: Math.max(0, ...rounds.map((r) => r.asked.length)), minutesToAnswer, broadcastMessages: BROADCAST_SIZE, messagesSaved: BROADCAST_SIZE - messagesSent };
}

export function dispatch({ request, requesterId, preset = 'balanced', perRound = MAX_PER_ROUND, seed = 'demo' }) {
  const { weights, ranked, excluded } = rankCandidates({ request, requesterId, preset });
  const { rounds, winner } = runRounds({ ordered: ranked, request, seed, perRound });
  const suggestion = winner ? null : suggestFix({ request, requesterId });
  return { request, requesterId, preset, weights, perRound: clampPerRound(perRound), seed, ranked, excluded, rounds: withVoices(rounds, request), winnerId: winner?.id || null, suggestion, ...summarizeOutcome(rounds, winner) };
}

function naiveCandidates({ request, requesterId }) {
  const { ranked, excluded } = rankCandidates({ request, requesterId });
  const ruleOutcomeOf = (reason) => (reason.code === 'OFFLINE' ? 'silent' : 'decline');
  const blocked = excluded.filter((e) => e.reason.code !== 'SELF').map((e) => ({ id: e.id, approachMin: featuresFor(byId[e.id], request).approachMin, ruleOutcome: ruleOutcomeOf(e.reason) }));
  return [...ranked, ...blocked];
}

export function dispatchBaselines({ request, requesterId, seed }) {
  const naive = runRounds({ ordered: randomOrder(naiveCandidates({ request, requesterId }), `${seed}|naive`), request, seed, useRings: false });
  return { naive: summarizeOutcome(naive.rounds, naive.winner) };
}

export const MIN_POOL_FOR_SUGGESTION = 3;
const FEE_STEPS = [2, 4, 6, 8, 10];
const SHIFT_STEP_MIN = 30;
const TIME_SHIFTS_MIN = [...Array.from({ length: 24 }, (_, i) => (i + 1) * SHIFT_STEP_MIN), -30, -60, -90];

export function suggestFix({ request, requesterId }) {
  const poolSize = (r) => rankCandidates({ request: r, requesterId }).ranked.length;
  const now = poolSize(request);
  for (const shift of TIME_SHIFTS_MIN) {
    const timeMin = request.timeMin + shift;
    if (timeMin < 0 || timeMin >= 1440) continue;
    const pool = poolSize({ ...request, timeMin });
    if (pool >= MIN_POOL_FOR_SUGGESTION && pool > now) return { kind: 'time', request: { ...request, timeMin }, pool, zh: `改到 ${hhmm(timeMin)}，有 ${pool} 位同学有空可问`, en: `Move it to ${hhmm(timeMin)}: ${pool} classmates are free to ask` };
  }
  for (const step of FEE_STEPS) {
    const fee = Math.min(FEE_CAP, request.fee + step);
    const pool = poolSize({ ...request, fee });
    if (pool >= MIN_POOL_FOR_SUGGESTION && pool > now) return { kind: 'fee', request: { ...request, fee }, pool, zh: `跑腿费提到 ¥${fee}，可问的人从 ${now} 位变成 ${pool} 位`, en: `Raise the fee to ¥${fee}: askable classmates go from ${now} to ${pool}` };
  }
  return null;
}
