import { SCENARIOS } from '../lib/world.mjs';
import { PERSONA_IDS } from '../lib/personas.mjs';
import { negotiate } from '../lib/negotiate.mjs';
import { voiceLog } from '../lib/voice.mjs';
import { makeDiary } from '../lib/diary.mjs';
import { flushCache, stats } from '../lib/llm.mjs';
const PATHS = [['yes', 'yes', 'yes'], ['no', 'yes', 'yes', 'yes'], ['yes', 'no', 'yes'], ['yes', 'yes', 'no'], ['no', 'no', 'yes', 'yes', 'yes']];
const WARM_ALL = process.argv[2] === 'all';
const DEMO_PATHS = 3;
let n = 0;
const combos = [];
for (const [id, base] of Object.entries(SCENARIOS)) for (const a of PERSONA_IDS) for (const b of PERSONA_IDS) combos.push({ id, base, a, b, pri: b === base.helpers[base.helpers.length - 1].persona ? 0 : 1 });
combos.sort((x, y) => x.pri - y.pri);
const todo = WARM_ALL ? combos : Object.entries(SCENARIOS).flatMap(([id, base]) => PERSONA_IDS.map((a) => ({ id, base, a, b: null })));
for (const { id, base, a, b } of todo) {
  const sc = structuredClone(base); sc.me.persona = a; if (b) sc.helpers = sc.helpers.map((h) => ({ ...h, persona: b }));
  const jobs = [];
  for (const ans of WARM_ALL ? PATHS : PATHS.slice(0, DEMO_PATHS)) for (let k = 0; k <= ans.length; k++) { const lg = negotiate(sc, ans.slice(0, k), {}); jobs.push(voiceLog(lg, sc, { timeoutMs: 30000 })); }
  await Promise.all(jobs); n++;
  const def = base.helpers[base.helpers.length - 1].persona;
  if (!b || b === def) for (const ans of PATHS.slice(0, DEMO_PATHS)) { const lg = negotiate(sc, ans, {}); if (lg.outcome !== 'pending') await makeDiary(lg, sc, { timeoutMs: 60000 }); }
  console.log(id, a, b, JSON.stringify(stats)); flushCache();
}
flushCache(); console.log('done', n, stats);
