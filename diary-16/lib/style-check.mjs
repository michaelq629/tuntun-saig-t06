import { PERSONAS, PERSONA_IDS } from './personas.mjs';

export const IDENTIFY_WEIGHTS = { catchphrase: 3, signature: 2, emoji: 2, length: 1, bannedPenalty: 3, otherCatchphrasePenalty: 1 };

const EMOJI = /\p{Extended_Pictographic}/gu;
const PUNCT = /[\s，。！？；：、“”‘’（）《》…～,.!?;:'"()\-—~·]/gu;

const emojisOf = (s) => (String(s).match(EMOJI) || []);
export const lenOf = (s) => String(s).replace(EMOJI, '').replace(/️|‍/g, '').replace(PUNCT, '').length;
const clausesOf = (s) => String(s).replace(EMOJI, '').split(/[，。！？；…～,.!?;]+/).map((x) => x.replace(PUNCT, '')).filter(Boolean);

export function checkLine(text, personaId, opts = {}) {
  const p = PERSONAS[personaId];
  if (!p) throw new Error(`unknown persona ${personaId}`);
  const s = String(text || '').trim();
  const em = emojisOf(s);
  const len = lenOf(s);
  const catchHit = p.catchphrases.find((c) => s.includes(c)) || null;
  const lenOk = opts.kind === 'diary' ? true : len >= p.len[0] && len <= p.len[1];
  const longestClause = Math.max(0, ...clausesOf(s).map((c) => c.length));
  const clauseOk = opts.kind === 'diary' || !p.maxClause || longestClause <= p.maxClause;
  const emojiMax = opts.kind === 'diary' ? p.emoji.max * 2 : p.emoji.max;
  const emojiMin = opts.kind === 'diary' ? 0 : p.emoji.min;
  const emojiOk = em.length >= emojiMin && em.length <= emojiMax && em.every((e) => p.emoji.set.some((x) => x.startsWith(e) || e.startsWith(x)));
  const mustOk = p.mustHave.every((re) => re.test(s));
  const bannedHits = p.banned.filter((b) => b.re.test(s)).map((b) => ({ zh: b.zh, en: b.en, match: (s.match(b.re) || [''])[0] }));
  const pass = s.length > 0 && lenOk && clauseOk && emojiOk && mustOk && bannedHits.length === 0;
  return {
    persona: personaId, text: s, pass,
    len, lenRange: p.len, lenOk, longestClause, clauseOk,
    emojis: em.length, emojiOk, catchHit, mustOk, bannedHits, banned: bannedHits.length,
  };
}

export function summarize(personaId, lines, opts = {}) {
  const rs = lines.map((t) => checkLine(t, personaId, opts));
  const n = rs.length || 1;
  const pct = (k) => Math.round((rs.filter(k).length / n) * 1000) / 10;
  const avg = (f) => Math.round((rs.reduce((a, r) => a + f(r), 0) / n) * 10) / 10;
  return {
    persona: personaId, n: rs.length,
    passRate: pct((r) => r.pass),
    catchRate: pct((r) => r.catchHit),
    lenOkRate: pct((r) => r.lenOk && r.clauseOk), avgLen: avg((r) => r.len),
    minLen: rs.length ? Math.min(...rs.map((r) => r.len)) : 0, maxLen: rs.length ? Math.max(...rs.map((r) => r.len)) : 0,
    emojiLineRate: pct((r) => r.emojis > 0), avgEmoji: avg((r) => r.emojis), emojiOkRate: pct((r) => r.emojiOk),
    mustRate: pct((r) => r.mustOk),
    bannedCount: rs.reduce((a, r) => a + r.banned, 0),
    results: rs,
  };
}

export function identify(text) {
  const scores = {};
  for (const id of PERSONA_IDS) {
    const r = checkLine(text, id);
    let sc = 0;
    sc += r.catchHit ? IDENTIFY_WEIGHTS.catchphrase : 0;
    sc += r.mustOk ? IDENTIFY_WEIGHTS.signature : 0;
    sc += r.emojiOk ? IDENTIFY_WEIGHTS.emoji : 0;
    sc += r.lenOk && r.clauseOk ? IDENTIFY_WEIGHTS.length : 0;
    sc -= r.banned * IDENTIFY_WEIGHTS.bannedPenalty;
    for (const o of PERSONA_IDS) if (o !== id && PERSONAS[o].catchphrases.some((c) => String(text).includes(c))) sc -= IDENTIFY_WEIGHTS.otherCatchphrasePenalty;
    scores[id] = sc;
  }
  const best = PERSONA_IDS.slice().sort((a, b) => scores[b] - scores[a]);
  const guess = scores[best[0]] > scores[best[1]] ? best[0] : null;
  return { guess, scores };
}
