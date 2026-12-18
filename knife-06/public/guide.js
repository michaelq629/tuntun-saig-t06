// 说明页：所有数字都从 eval/results.json（scripts/eval.mjs 自测输出）读，页面上写明每个数字怎么来的。
import { $, esc, initTips, api } from '/ui.js';
import { L, initLang } from '/i18n.js';

const pct = (x) => (x == null ? '—' : `${Math.round(x * 1000) / 10}%`);
const KZ = { umbrella: ['雨伞', 'Umbrella'], selfie: ['自拍杆', 'Selfie stick'], baguette: ['长面包', 'Baguette'], fan: ['扇子', 'Fan'], phone: ['手机/平板', 'Phone/tablet'], stick: ['拐杖/棍/扫帚', 'Cane/pole/broom'], rod: ['钓鱼竿', 'Fishing rod'], poster: ['纸筒/海报', 'Tube/poster'] };
const EDGE_GEN = { small: ['远处小目标', 'Small / distant'], bag: ['半遮挡（包里/腿后）', 'Partly hidden (bag / behind leg)'], angle: ['特殊角度（俯拍/仰拍）', 'Unusual angle (top-down / low)'], night: ['夜间（生成）', 'Night (generated)'], rain: ['雨天（生成）', 'Rain (generated)'], glare: ['逆光（生成）', 'Backlight (generated)'], conf: ['夜间雨伞（应不提示）', 'Umbrella at night (no prompt expected)'] };
let R = null;
const tbl = (head, rows) => `<div class="tblwrap"><table class="tbl"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td class="${i ? 'n' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const mark = (ok, s) => `<span class="${ok ? 'good' : 'bad'}">${esc(s)}</span>`;

function render() {
  const r = R; if (!r || r.error) { $('#results').innerHTML = `<p class="hint">${esc(r?.error || '')}</p>`; return; }
  const h = r.headline, c = r.confusers, t = r.timing;
  $('#kpis').innerHTML = [[pct(h.recall), L(`召回（${h.found}/${h.positives} 张道具刀图）`, `recall (${h.found}/${h.positives} prop-blade pictures)`)], [pct(c.rate), L(`长条物误报（${c.false}/${c.n} 张）`, `look-alike false alarms (${c.false}/${c.n})`)],
    [`${(t.p50 / 1000).toFixed(2)} s`, L(`单张中位耗时（95% ≤${(t.p95 / 1000).toFixed(2)} s）`, `median per picture (95% ≤${(t.p95 / 1000).toFixed(2)} s)`)], [`${Math.round(r.threshold * 100)}%`, L('默认提示阈值', 'default threshold')]]
    .map(([n, s]) => `<div class="kpi"><b>${n}</b><span>${esc(s)}</span></div>`).join('');
  $('#kpiNote').textContent = L(`自测时间 ${new Date(r.generated).toLocaleString()}，模型 ${r.model}。耗时在演示服务器（${t.cpu}，${t.threads} 线程，与其他项目共用，测时负载 ${t.load}）上逐张不用缓存实测 ${t.images} 张；空闲的 4 核电脑会更快。`,
    `Self-test run ${new Date(r.generated).toLocaleString()}, models ${r.model}. Timing measured without cache on ${t.images} pictures on the demo server (${t.cpu}, ${t.threads} threads, shared with other projects, load ${t.load}); an idle 4-core computer is faster.`);
  const S = r.sets;
  $('#results').innerHTML = tbl([L('测试集', 'Set'), L('道具刀图', 'Blade pictures'), L('找到', 'Found'), L('召回', 'Recall'), L('长条物图', 'Look-alikes'), L('误报', 'False'), L('误报率', 'False rate')], [
    [L('第一批（构建时生成）', 'Batch 1 (generated first)'), S.blade.positives, S.blade.found, pct(S.blade.recall), S.confuser.negatives, S.confuser.false, pct(S.confuser.false / S.confuser.negatives)],
    [L('留出集（换人物/衣着/场景，从未用于调整）', 'Held-out (new people, clothes, places; never used for tuning)'), S.holdout.positives, S.holdout.found, pct(S.holdout.recall), S.holdout.negatives, S.holdout.false, pct(S.holdout.false / S.holdout.negatives)],
    [`<b>${L('合计', 'Total')}</b>`, h.positives, h.found, mark(h.recall >= 0.8, `${pct(h.recall)} ${h.recall >= 0.8 ? '✓ ≥80%' : '✗'}`), c.n, c.false, mark(c.rate <= 0.05, `${pct(c.rate)} ${c.rate <= 0.05 ? '✓ ≤5%' : '✗'}`)],
  ]) + `<p class="hint">${esc(L('召回＝道具刀图中至少一处达到阈值的比例；误报率＝长条物图中出现任何提示的比例（按整张图计，比按框计更严）。', 'Recall = share of prop-blade pictures with at least one spot above the threshold; false rate = share of look-alike pictures with any prompt (per picture, stricter than per box).'))}</p>`;
  $('#confusers').innerHTML = tbl([L('长条物', 'Look-alike'), L('图片', 'Pictures'), L('误报', 'False alarms'), L('误报率', 'Rate'), L('最高“像刀”分', 'Highest blade score')],
    Object.entries(c.per).map(([k, v]) => [esc(L(...(KZ[k] || [k, k]))), v.n, v.false, mark(v.false / v.n <= 0.05, pct(v.false / v.n)), pct(v.maxScore)]));
  $('#sweep').innerHTML = tbl([L('阈值', 'Threshold'), L('召回', 'Recall'), L('误报率', 'False rate')], r.sweep.map((s) => [`${Math.round(s.t * 100)}%${s.t === r.threshold ? L('（默认）', ' (default)') : ''}`, mark(s.recall >= 0.8, pct(s.recall)), mark(s.fp <= 0.05, pct(s.fp))]));
  const e = r.edge;
  const gen = {}; for (const g of e.generated) { gen[g.cond] ||= { n: 0, ok: 0, blade: g.blade }; gen[g.cond].n++; gen[g.cond].ok += (g.hit === g.blade) ? 1 : 0; }
  $('#edge').innerHTML = tbl([L('条件', 'Condition'), L('道具刀召回', 'Blade recall'), L('长条物误报', 'Look-alike false alarms')],
    e.conditions.map((x) => [esc(L(x.zh, x.en)), mark(x.recall >= 0.8, `${x.found}/${x.positives} ${pct(x.recall)}`), mark(x.falseRate <= 0.05, `${x.false}/${x.negatives} ${pct(x.falseRate)}`)])
      .concat(Object.entries(gen).map(([k, g]) => [esc(L(...(EDGE_GEN[k] || [k, k]))), g.blade ? mark(g.ok === g.n, `${g.ok}/${g.n}`) : '—', g.blade ? '—' : mark(g.ok === g.n, `${g.n - g.ok}/${g.n}`)])));
  const weak = e.conditions.filter((x) => x.recall < 0.8).map((x) => L(x.zh, x.en));
  $('#weak').innerHTML = `<h3>${esc(L('薄弱点（如实说明）', 'Weak spots (honestly)'))}</h3><ul>
    <li>${esc(weak.length ? L(`召回低于 80% 的条件：${weak.join('、')}。对策：夜间/低清场景把阈值调到 35–40%（页面滑块），并配合补光或更高分辨率抓拍。`, `Conditions below 80% recall: ${weak.join(', ')}. Mitigation: lower the threshold to 35–40% for night / low-res cameras (slider), plus lighting or higher-resolution snapshots.`) : L('各合成条件召回都不低于 80%。', 'Every synthetic condition keeps recall at or above 80%.'))}</li>
    <li>${esc(L('远处很小的刀（人高不到画面 6%）不会生成手部区域，会漏；这类摄像头需要更高分辨率或分块检测。', 'Very small distant blades (person under 6% of the picture height) get no hand zone and are missed; such cameras need higher resolution or tiled detection.'))}</li>
    <li>${esc(L('测试图全部是 AI 生成的道具刀画面，人物和姿势有限；真实部署前必须用本地同意拍摄的照片复测（见 SOP 第 2 步）。', 'All test pictures are AI-generated prop-blade scenes with limited people and poses; re-test on consented local photos before deployment (SOP step 2).'))}</li>
    <li>${esc(L('只认“长刀类”外观：折叠小刀收起、刀放在包里完全看不见时，本系统不会也不应提示。', 'It recognises the look of long blades only: a folded pocket knife or a blade fully inside a bag is not, and should not be, prompted.'))}</li></ul>`;
}
async function boot() {
  initLang(); initTips();
  try { R = await api('/api/results'); } catch (e) { R = { error: e.message }; }
  render();
  document.addEventListener('langchange', render);
}
boot();
