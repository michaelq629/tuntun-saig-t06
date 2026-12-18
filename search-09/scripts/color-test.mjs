// Clothing-colour test: confusion matrices of the upper-garment colour, before (Chinese-CLIP picks the best of
// 11 colour sentences for the person crop) and after (lib/colors.mjs torso measurement).
// Test crops: people from the generated library whose recorded top colour is unique in their snapshot. The
// detection box for that person is picked by CLIP with a colour-free description ("穿夹克的男人，背着双肩包"),
// so the choice of crop does not depend on colour. Writes eval/color-results.json.
// Usage: nice -n 19 node scripts/color-test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { readIndex } from '../lib/library.mjs';
import { embedTexts } from '../lib/models.mjs';
import { dot } from '../lib/rank.mjs';
import { COLORS, ZH, accepts, dominant } from '../lib/colors.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const index = new Map(readIndex(path.join(ROOT, 'library')).map((e) => [e.id, e]));
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'library/manifest.json'), 'utf8'));
const GT = { navy: 'blue', beige: 'brown' }; // generator colour names -> the 11 test colours
const KIND = { 'down jacket': '羽绒服', jacket: '夹克', 'long coat': '长大衣', hoodie: '卫衣', sweater: '毛衣' };
const WHO = { man: '男人', woman: '女人', 'elderly man': '老年男性', 'elderly woman': '老年女性', boy: '男孩', girl: '女孩', child: '小孩' };
const BAG = { backpack: '，背着双肩包', handbag: '，拎着手提包', suitcase: '，拉着行李箱', 'crossbody bag': '，挎着斜挎包' };
const PER_COLOR = 20;

const crops = [];
for (const im of manifest.images) {
  const e = index.get(im.id);
  const cand = e.persons.map((p, i) => i).slice(0, 6); // the largest detections (foreground people)
  const taken = new Set();
  for (const p of im.persons) {
    const label = GT[p.top.color] || p.top.color;
    if (p.role || !COLORS.includes(label) || im.persons.filter((q) => (GT[q.top.color] || q.top.color) === label).length > 1) continue;
    const [t] = await embedTexts([`穿${KIND[p.top.kind]}的${WHO[p.who]}${p.bag ? BAG[p.bag.kind] : ''}`]);
    const best = cand.filter((i) => !taken.has(i)).sort((a, b) => dot(t, e.vectors, (b + 1) * 512) - dot(t, e.vectors, (a + 1) * 512))[0];
    if (best == null) continue;
    taken.add(best);
    crops.push({ id: im.id, person: best, label, night: +im.time.slice(11, 13) >= 18 || +im.time.slice(11, 13) < 7 });
  }
}
const set = COLORS.flatMap((c) => crops.filter((x) => x.label === c).slice(0, PER_COLOR));

const prompts = await embedTexts(COLORS.map((c) => `穿${ZH[c]}色衣服的人`));
const clipOrder = (x) => prompts.map((t, k) => [dot(t, index.get(x.id).vectors, (x.person + 1) * 512), k]).sort((a, b) => b[0] - a[0]).map(([, k]) => COLORS[k]);
const before = (x) => clipOrder(x)[0];
const hist = (x) => index.get(x.id).persons[x.person].colors.upper;
const after = (x) => dominant(hist(x)) || 'uncertain';

function matrix(pred) {
  const m = Object.fromEntries(COLORS.map((c) => [c, Object.fromEntries([...COLORS, 'uncertain'].map((d) => [d, 0]))]));
  for (const x of set) m[x.label][pred(x)]++;
  const correct = set.filter((x) => pred(x) === x.label).length;
  return { m, correct, total: set.length };
}
const pairs = [['yellow', 'green'], ['green', 'yellow'], ['yellow', 'brown'], ['brown', 'yellow']];
const res = { builtAt: new Date().toISOString(), crops: set.length, night: set.filter((x) => x.night).length, perColor: Object.fromEntries(COLORS.map((c) => [c, set.filter((x) => x.label === c).length])), before: matrix(before), after: matrix(after) };
// The search gate: would a description asking for colour A let this person into the main results?
// Before = CLIP alone (A is CLIP's top colour for the crop); after = lib/colors.mjs accepts().
const gateBefore = (x, a) => clipOrder(x)[0] === a;
const gateAfter = (x, a) => accepts(hist(x), a, clipOrder(x).indexOf(a));
const rate = (gate, asked, actual) => { const xs = set.filter((x) => x.label === actual); return { accepted: xs.filter((x) => gate(x, asked)).length, of: xs.length }; };
res.gate = Object.fromEntries(pairs.map(([asked, actual]) => [`ask ${asked}, wear ${actual}`, { before: rate(gateBefore, asked, actual), after: rate(gateAfter, asked, actual) }]));
res.recall = Object.fromEntries(COLORS.map((c) => [c, { before: rate(gateBefore, c, c), after: rate(gateAfter, c, c) }]));
const wrong = (gate) => set.reduce((s, x) => s + COLORS.filter((a) => a !== x.label && gate(x, a)).length, 0);
res.falseAccepts = { before: wrong(gateBefore), after: wrong(gateAfter), of: set.length * (COLORS.length - 1) };
fs.writeFileSync(path.join(ROOT, 'eval/color-results.json'), JSON.stringify(res, null, 1));

const show = (name, { m, correct, total }) => {
  console.log(`\n${name}: ${correct}/${total} correct`);
  console.log('truth\\pred  ' + [...COLORS, 'unsure'].map((c) => c.slice(0, 6).padStart(7)).join(''));
  for (const c of COLORS) console.log(c.padEnd(11) + [...COLORS, 'uncertain'].map((d) => String(m[c][d] || '.').padStart(7)).join(''));
};
console.log(`${set.length} crops (${res.night} at night)`, res.perColor);
show('BEFORE (CLIP colour sentence)', res.before);
show('AFTER (torso measurement, dominant colour or uncertain)', res.after);
console.log('\nsearch gate (accepted / crops):');
for (const [k, v] of Object.entries(res.gate)) console.log(`  ${k.padEnd(26)} before ${v.before.accepted}/${v.before.of}  after ${v.after.accepted}/${v.after.of}`);
console.log('  recall (asked = worn):', Object.entries(res.recall).map(([c, v]) => `${c} ${v.before.accepted}->${v.after.accepted}/${v.after.of}`).join(', '));
console.log('  wrong-colour accepts:', `before ${res.falseAccepts.before}, after ${res.falseAccepts.after} of ${res.falseAccepts.of}`);
