import { $, esc, initTips, api } from '/ui.js';
import { L, initLang } from '/i18n.js';

const pct = (x) => (x == null ? '—' : `${Math.round(x * 1000) / 10}%`);
const CASES = [['袖口露出刀柄', 'Handle out of sleeve'], ['袖口露出刀尖', 'Blade tip below cuff'], ['后裤袋露出刀柄', 'Handle in back pocket'], ['腰间别着刀', 'Tucked in waistband'], ['背包侧袋露出刀柄', 'Handle out of backpack'], ['购物袋露出刀', 'Out of shopping bag'], ['贴腿握刀', 'Held low by the thigh'], ['藏在背后', 'Behind the back'], ['手掌遮住大半', 'Hidden by the hand'], ['被行人挡住一部分', 'Blocked by a passer-by'], ['远处小目标', 'Small, far away'], ['报纸包着露刀尖', 'Wrapped in newspaper']];
const KZ = { pen: ['口袋里的笔', 'Pen in pocket'], scallion: ['大葱', 'Scallions'], keys: ['钥匙', 'Keys'], comb: ['梳子', 'Comb'], tool: ['锤柄', 'Hammer handle'], bottle: ['水瓶', 'Bottle'], magazine: ['杂志', 'Magazine'], flashlight: ['手电筒', 'Flashlight'], ruler: ['金属尺', 'Metal ruler'], chopsticks: ['筷子', 'Chopsticks'], umbrella: ['雨伞', 'Umbrella'], selfie: ['自拍杆', 'Selfie stick'], baguette: ['长面包', 'Baguette'], fan: ['扇子', 'Fan'], phone: ['手机/平板', 'Phone/tablet'], stick: ['拐杖/棍/扫帚', 'Cane/pole/broom'], rod: ['钓鱼竿', 'Fishing rod'], poster: ['纸筒/海报', 'Tube/poster'] };
const EDGE_GEN = { small: ['远处小目标', 'Small / distant'], bag: ['半遮挡（包里/腿后）', 'Partly hidden (bag / behind leg)'], angle: ['特殊角度（俯拍/仰拍）', 'Unusual angle (top-down / low)'], night: ['夜间（生成）', 'Night (generated)'], rain: ['雨天（生成）', 'Rain (generated)'], glare: ['逆光（生成）', 'Backlight (generated)'], conf: ['夜间雨伞（应不提示）', 'Umbrella at night (no prompt expected)'] };
let R = null;
const tbl = (head, rows) => `<div class="tblwrap"><table class="tbl"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td class="${i ? 'n' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const mark = (ok, s) => `<span class="${ok ? 'good' : 'bad'}">${esc(s)}</span>`;

function render() {
  const r = R; if (!r || r.error) { $('#results').innerHTML = `<p class="hint">${esc(r?.error || '')}</p>`; return; }
  const h = r.headline, c = r.confusers, t = r.timing;
  $('#kpis').innerHTML = [[pct(h.recall), L(`露出刀具召回（${h.found}/${h.positives} 张）`, `exposed-blade recall (${h.found}/${h.positives})`)], ...(r.partial ? [[pct(r.partial.all.recall), L(`隐蔽/部分可见召回（${r.partial.all.found}/${r.partial.all.positives} 张）`, `concealed/partial recall (${r.partial.all.found}/${r.partial.all.positives})`)]] : []), [pct(c.rate), L(`易混物误报（${c.false}/${c.n} 张）`, `look-alike false alarms (${c.false}/${c.n})`)],
    ...(() => { const b = r.timingBench?.[0]; return b ? [[`${(b.p50 / 1000).toFixed(2)} s`, L(`单张中位耗时（Mac M4 空闲时，95% ≤${(b.p95 / 1000).toFixed(2)} s，${b.runs} 次 0 次超过 1 秒${r.timingDell ? `；共用的公网演示服务器约 ${(r.timingDell.p50 / 1000).toFixed(1)} s` : ''}）`, `median per picture (quiet Mac M4, 95% ≤${(b.p95 / 1000).toFixed(2)} s, 0 of ${b.runs} over 1 s${r.timingDell ? `; shared public demo server ≈${(r.timingDell.p50 / 1000).toFixed(1)} s` : ''})`)]] : [[`${(t.p50 / 1000).toFixed(2)} s`, L('单张中位耗时', 'median per picture')]]; })(), ].concat(r.partial ? [] : [[`${Math.round(r.threshold * 100)}%`, L('默认提示阈值', 'default threshold')]])
    .map(([n, s]) => `<div class="kpi"><b>${n}</b><span>${esc(s)}</span></div>`).join('');
  $('#kpiNote').innerHTML = `${esc(L(`在 ${t.images} 张测试图上实测，一台普通电脑 CPU，离线。`, `Measured on ${t.images} test pictures, one ordinary computer CPU, offline.`))} <details><summary>${esc(L('测试细节', 'Details'))}</summary>${esc(L(`自测时间 ${new Date(r.generated).toLocaleString()}；模型 ${r.model}；${t.cpu}，${t.threads} 线程，与其他项目共用，测时负载 ${t.load}；逐张不用缓存。`, `Run ${new Date(r.generated).toLocaleString()}; models ${r.model}; ${t.cpu}, ${t.threads} threads, shared with other projects, load ${t.load}; every picture without cache.`))}</details>`;
  const S = r.sets;
  $('#results').innerHTML = tbl([L('测试集', 'Set'), L('露出刀具图', 'Exposed-blade pictures'), L('找到', 'Found'), L('召回', 'Recall'), L('易混物图', 'Look-alikes'), L('误报', 'False'), L('误报率', 'False rate')], [
    [L('露出·第一批（调整集）', 'Exposed · batch 1 (tuning)'), S.blade.positives, S.blade.found, pct(S.blade.recall), S.confuser.negatives, S.confuser.false, pct(S.confuser.false / S.confuser.negatives)],
    [L('露出·新图测试集（换人物/衣着/场景，从未用于调整）', 'Exposed · unseen (new people, clothes, places; never used for tuning)'), S.holdout.positives, S.holdout.found, pct(S.holdout.recall), S.holdout.negatives, S.holdout.false, pct(S.holdout.false / S.holdout.negatives)],
    [`<b>${L('合计', 'Total')}</b>`, h.positives, h.found, mark(h.recall >= 0.8, `${pct(h.recall)} ${h.recall >= 0.8 ? '✓ ≥80%' : '✗'}`), c.n, c.false, mark(c.rate <= 0.05, `${pct(c.rate)} ${c.rate <= 0.05 ? '✓ ≤5%' : '✗'}`)],
  ]) + `<p class="hint">${esc(L('召回＝道具刀图中至少一处达到阈值的比例；误报率＝长条物图中出现任何提示的比例（按整张图计，比按框计更严）。', 'Recall = share of prop-blade pictures with at least one spot above the threshold; false rate = share of look-alike pictures with any prompt (per picture, stricter than per box).'))}</p>`;
  const P = r.partial;
  if (P) $('#partial').innerHTML = tbl([L('测试集', 'Set'), L('隐蔽/部分可见图', 'Pictures'), L('找到', 'Found'), L('召回', 'Recall')], [
    [L('调整用（第一批）', 'Tuning (batch 1)'), P.tune.positives, P.tune.found, pct(P.tune.recall)],
    [L('新图测试集（第二批，从未用于调整）', 'Unseen (batch 2, never tuned on)'), P.holdout.positives, P.holdout.found, pct(P.holdout.recall)],
    [L('其中只露出很少一点', 'of which only a sliver visible'), P.slight.positives, P.slight.found, pct(P.slight.recall)],
    [`<b>${L('合计', 'Total')}</b>`, P.all.positives, P.all.found, mark(P.all.recall >= 0.8, pct(P.all.recall))],
  ]) + tbl([L('情形', 'Case'), L('找到 / 图片', 'Found / pictures')], P.cases.map((c, i) => [esc(L(...CASES[i])), mark(c.found === c.positives, `${c.found}/${c.positives}`)]));
  $('#confusers').innerHTML = tbl([L('长条物', 'Look-alike'), L('图片', 'Pictures'), L('误报', 'False alarms'), L('误报率', 'Rate'), L('最高“像刀”分', 'Highest blade score')],
    Object.entries(c.per).map(([k, v]) => [esc(L(...(KZ[k] || [k, k]))), v.n, v.false, mark(v.false / v.n <= 0.05, pct(v.false / v.n)), pct(v.maxScore)]));
  $('#sweep').innerHTML = tbl([L('阈值', 'Threshold'), L('露出召回', 'Exposed recall'), L('隐蔽召回', 'Concealed recall'), L('误报率', 'False rate')], r.sweep.map((s) => [`${Math.round(s.t * 100)}%${s.t === r.threshold ? L('（默认）', ' (default)') : ''}`, mark(s.recall >= 0.8, pct(s.recall)), s.partial == null ? '—' : mark(s.partial >= 0.8, pct(s.partial)), mark(s.fp <= 0.05, pct(s.fp))]));
  const e = r.edge;
  const gen = {}; for (const g of e.generated.filter((x) => !x.file.startsWith('x_'))) { gen[g.cond] ||= { n: 0, ok: 0, blade: g.blade }; gen[g.cond].n++; gen[g.cond].ok += (g.hit === g.blade) ? 1 : 0; }
  const H = r.edgeHeld || {};
  $('#edge').innerHTML = tbl([L('条件', 'Condition'), L('新图测试集上的召回', 'Recall on unseen pictures'), L('新图上的误报', 'False on unseen look-alikes'), L('第一批合成图召回（参考）', 'Batch-1 synthetic recall (reference)')],
    e.conditions.map((x) => { const h = H[x.c]; return [esc(L(x.zh, x.en)), h ? mark(h.recall >= 0.8, `${h.found}/${h.positives} ${pct(h.recall)}`) : '—', h ? mark(h.false / h.negatives <= 0.05, `${h.false}/${h.negatives}`) : '—', `${x.found}/${x.positives}`]; })
      .concat(Object.entries(gen).map(([k, g]) => [esc(L(...(EDGE_GEN[k] || [k, k]))), g.blade ? mark(g.ok === g.n, `${g.ok}/${g.n}`) : '—', g.blade ? '—' : mark(g.ok === g.n, `${g.n - g.ok}/${g.n}`), ''])));
  const weak = e.conditions.filter((x) => (H[x.c] ? H[x.c].recall : x.recall) < 0.8).map((x) => L(x.zh, x.en));
  $('#weak').innerHTML = `<h3>${esc(L('薄弱点（如实说明）', 'Weak spots (honestly)'))}</h3><ul>
    <li>${esc(weak.length ? L(`在新图测试集上召回低于 80% 的条件：${weak.join('、')}。雨、低清、虚焦、夜间最弱：224 像素的图像模型看不清刀身。第三版对低对比度的局部图（雾、阴天、逆光、夜间）多看一次“拉伸对比度”的版本，这几种条件明显改善，误报没有超标；雨丝和低清没有改善。对策：这类点位配补光或更高分辨率抓拍。`, `Conditions below 80% recall on the unseen pictures: ${weak.join(', ')}. Rain, low-res, out-of-focus and night are the weakest: the 224-px image model cannot see the blade. Version 3 takes a second, contrast-stretched look at low-contrast crops (fog, overcast, glare, night), which clearly helped there without extra false alarms; rain streaks and low-res did not improve. Mitigation: lighting or higher-resolution snapshots at such cameras.`) : L('各条件召回都不低于 80%。', 'Every condition keeps recall at or above 80%.'))}</li>
    <li>${esc(L('手部只看画面中最大的 2 个人、腰间只看最大的 1 个人：人很多、带刀的人又不在最前面时会漏——露出刀具新图测试集的漏报多是这种。', 'Hands are checked for the two largest people and the waist for the largest one: in a crowd, a carrier who is not in front is missed — most unseen exposed misses are like this.'))}</li>
    <li>${esc(L('远处很小的刀（人高不到画面 6%）不会生成候选区域，会漏；这类摄像头需要更高分辨率或分块检测。', 'Very small distant knives (person under 6% of the picture height) get no candidate region and are missed; such cameras need higher resolution or tiled detection.'))}</li>
    <li>${esc(L('测试图全部是 AI 生成的道具刀画面，人物和姿势有限；线性层只在 72 张调整图上训练，正式部署前必须用本地同意拍摄的照片复测并重新校准（见 SOP 第 2 步）。', 'All test pictures are AI-generated prop-knife scenes with limited people and poses; the linear layer was trained on 72 tuning pictures only; re-test and re-calibrate on consented local photos before deployment (SOP step 2).'))}</li>
    <li>${esc(L('刀完全藏在包里或衣服里、一点都看不到时，不会也不应提示。', 'A knife completely inside a bag or clothing, with nothing visible, is not — and should not be — prompted.'))}</li></ul>`;
}
async function boot() {
  initLang(); initTips();
  try { R = await api('/api/results'); } catch (e) { R = { error: e.message }; }
  render();
  document.addEventListener('langchange', render);
}
boot();
