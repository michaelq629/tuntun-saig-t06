import { $, esc, initTips, lightbox, api } from '/ui.js';
import { L, initLang } from '/i18n.js';

const pct = (x) => (x == null || Number.isNaN(x) ? '—' : `${Math.round(x * 1000) / 10}%`);
const fr = (a, b) => `${a}/${b}`;
const T = (zh, en) => esc(L(zh, en));
const thumb = (r) => `<img src="/samples/${esc(r.set)}/${esc(r.file)}" alt="" data-cap="${esc(L(r.zh || '', r.en || ''))}">`;
const TYPE = { cover: ['全脸遮挡', 'Full-face covering'], bundle: ['超大包裹', 'Oversized bundle'] };

function render(r) {
  if (r.error) { $('#evalMeta').textContent = r.error; return; }
  const h = r.holdout, n = r.negatives;
  const kpi = (v, zh, en, tz, te) => `<div class="kpi" data-tip="${esc(L(tz, te))}"><b>${v}</b><span>${T(zh, en)}</span></div>`;
  $('#kpis').innerHTML = kpi(fr(h.cover.found, h.cover.pos), '全脸遮挡识别（新图测试 4）', 'Full-face found (unseen-test-4)', `新图测试 4 ${h.cover.pos} 张全脸遮挡图里识别到的张数（阈值 ${r.thresholds.cover}）。新图测试 4从未参与训练和选阈值。`, `Unseen test 4 full-face pictures detected (threshold ${r.thresholds.cover}). Never used for training or thresholds.`)
    + kpi(fr(h.bundle.found, h.bundle.pos), '超大包裹识别（新图测试 4）', 'Bundles found (unseen-test-4)', `新图测试 4 ${h.bundle.pos} 张超大包裹图里识别到的张数（阈值 ${r.thresholds.bundle}）。`, `Unseen test 4 bundle pictures detected (threshold ${r.thresholds.bundle}).`)
    + kpi(`${fr(n.holdout.false, n.holdout.n)}`, '误报（新图测试 4，未见过）', 'False alarms (unseen test 4)', `新图测试 4 的 ${n.holdout.n} 张不应提示的图里，有 ${n.holdout.false} 张被识别为任一类（${pct(n.holdout.rate)}，最严口径：单张图、不等持续时长）。${n.holdout.rate > 0.05 ? '高于 5%：如实标出，下一轮专门改进。' : ''}训练池交叉验证＋新图合计 ${fr(n.all.false, n.all.n)}＝${pct(n.all.rate)}。`, `${n.holdout.false} of ${n.holdout.n} no-prompt pictures in unseen test 4 had either case detected (${pct(n.holdout.rate)}, strictest count). ${n.holdout.rate > 0.05 ? 'Above 5%: stated openly; the next round targets it. ' : ''}CV pool + unseen combined: ${fr(n.all.false, n.all.n)} = ${pct(n.all.rate)}.`)
    + kpi(`${r.scenes.filter((s) => s.ok).length}/${r.scenes.length}`, '场景序列全部正确', 'Scenes correct', '端到端：每个场景在 23:00（时段内）应得到期望的提示（或不提示），在 14:00（时段外）一条都不应提示。', 'End to end: each scene gives the expected prompt (or none) at 23:00 inside the period, and no prompt at all at 14:00 outside it.');
  $('#evalMeta').innerHTML = T(`自测时间 ${new Date(r.generated).toLocaleString()} · 模型 ${r.model} · 阈值：全脸 ${r.thresholds.cover}、包裹 ${r.thresholds.bundle}。主结果是“新图测试 4”：100 张人物、场景、描述全新的图，逐张目视核对标注（4 张按画面改标），在训练和选择结束后只评了一次，并且只用来在第二轮和第四轮两个模型之间二选一。判断头和阈值只用“训练池”（调参集 + 新图测试 1–3）按生成描述分组交叉验证选出；包裹阈值加了“交叉验证误报 ≤3%”的约束。新图测试 1–3 都在当轮评完后才并入训练池，它们对现在这一版已经不算“没见过”。`,
    `Self-test ${new Date(r.generated).toLocaleString()} · model ${r.model} · thresholds: face ${r.thresholds.cover}, bundle ${r.thresholds.bundle}. The main result is "unseen test 4": 100 pictures with new people, places and descriptions, labels checked by eye (4 corrected from the picture), scored once after training and selection and used only to choose between the round-2 and round-4 models. Heads and thresholds were chosen only on the training pool (tuning set + unseen tests 1-3) by prompt-grouped cross-validation, with a ≤3% cross-validated false-alarm limit for bundles. Unseen tests 1-3 joined the pool only after being scored, so they no longer count as unseen for this version.`);
  const row = (name, s, tip) => `<tr><td data-tip="${esc(tip)}">${name}</td><td class="n">${fr(s.cover.found, s.cover.pos)} · ${pct(s.cover.found / s.cover.pos)}</td><td class="n">${fr(s.bundle.found, s.bundle.pos)} · ${pct(s.bundle.found / s.bundle.pos)}</td><td class="n">${fr(s.negatives.false, s.negatives.n)} · ${pct(s.negatives.rate)}</td></tr>`;
  $('#tDetect').innerHTML = `<tr><th>${T('测试集', 'Set')}</th><th>${T('全脸遮挡识别', 'Full-face found')}</th><th>${T('超大包裹识别', 'Bundles found')}</th><th>${T('不应提示的图被识别', 'False alarms')}</th></tr>`
    + row(T('新图测试 4（主结果）', 'Unseen test 4 (main result)'), h, L('人物、场景、措辞都和调参集不同，从未参与训练和选阈值。', 'Different people, places and wording; never used for training or thresholds.'))
    + (r.disjoint ? row(T('新图测试 4·描述也不同', 'Unseen test 4, unseen descriptions'), r.disjoint, L('新图测试 4里的两批（h3_、h4v）：遮挡物、包裹和装扮的“生成描述”从未出现在调参集里，最能说明换一种画法还认不认得出。', 'Two unseen-test-4 batches (h3_, h4v) whose generation descriptions never appear in the tuning set — the best test of whether it generalises to new wording.')) : '')
    + row(T('训练池：调参集＋新图测试 1–3（分组交叉验证）', 'Training pool: tuning + unseen tests 1-3 (grouped CV)'), r.tuning, L('判断头在调参集上训练；这里按“生成描述”分组留出，每张图都由没见过这句描述的判断头打分，避免近似重复图让结果虚高。', 'The heads were trained here; pictures are held out by generation description, so each is scored by a head that never saw that description.'))
    + row(T('对照：只用中文描述（零样本）', 'Baseline: text prompts only (zero-shot)'), r.zeroShot, L('同一批留出图，只用 Chinese-CLIP 和中文描述比相似度（阈值 0.5），不训练判断头。这就是我们改用训练判断头的原因。', 'Same unseen-test-4 pictures, Chinese-CLIP with Chinese text prompts only (threshold 0.5), no trained head. This is why we trained heads.'));
  const hist = r.unseenHistory || [];
  $('#tHistory').innerHTML = `<tr><th>${T('新图测试', 'Unseen test')}</th><th>${T('模型', 'Model')}</th><th class="n">${T('全脸遮挡', 'Full-face')}</th><th class="n">${T('超大包裹', 'Bundle')}</th><th class="n">${T('误报', 'False alarms')}</th></tr>`
    + hist.map((u) => `<tr><td>${T(`新图测试 ${u.test}（${u.images} 张）`, `Unseen test ${u.test} (${u.images})`)}</td><td>${T(u.zh, u.en)}</td><td class="n">${fr(u.cover.found, u.cover.pos)}</td><td class="n">${fr(u.bundle.found, u.bundle.pos)}</td><td class="n ${u.negatives.rate <= 0.05 ? 'good' : 'bad'}">${fr(u.negatives.false, u.negatives.n)} · ${pct(u.negatives.rate)}</td></tr>`).join('')
    + `<tr><td colspan="5" class="hint">${T('每个新图测试都在当轮训练和选择结束后只评一次。评完的测试集会并入下一轮的训练池，所以上线的第四轮模型真正没见过的只有新图测试 4；新图测试 4 只用来在两个模型（第二轮、第四轮）之间二选一，没有参与训练或调阈值。误报全部来自大件日常物品（床垫、旅行袋、印着商标的米袋/狗粮袋、靠垫）和脸部彩绘；面纱、汉服、头盔、民族服饰、口罩在所有测试里都是 0。', `Each unseen test was scored once after that round's training and selection, then joined the next round's training pool — so for the live round-4 model only unseen test 4 is truly unseen. Unseen test 4 was used only to choose between two models (round 2 and round 4), never for training or thresholds. False alarms come from large everyday items (mattress, duffel bags, branded rice/dog-food sacks, cushions) and face paint; face veils, hanfu, helmets, ethnic dress and masks are 0 in every test.`)}</td></tr>`;
  $('#zsCard').innerHTML = `<p>${T(`只用中文描述（“戴头套的人”对比“戴口罩的人”“戴墨镜的人”“cosplay 半脸面具”…）时，新图测试 4误报 ${fr(r.zeroShot.negatives.false, r.zeroShot.negatives.n)}＝${pct(r.zeroShot.negatives.rate)}，全脸遮挡只识别 ${fr(r.zeroShot.cover.found, r.zeroShot.cover.pos)}：白色全脸面具常被当成“露出的脸”，半脸面具和兜帽+口罩又常被当成“蒙面”。Chinese-CLIP 的图像特征本身分得开这些情况，只差一条分界线——所以我们在调参集上训练了两个很小的线性判断头（各 512 个权重，几秒训练完），模型本身不改。训练后新图测试 4误报 ${pct(h.negatives.rate)}。`,
    `With text prompts alone (“person in a balaclava” vs “surgical mask”, “sunglasses”, “cosplay half mask”…), the unseen-test-4 false-alarm rate is ${pct(r.zeroShot.negatives.rate)} and only ${fr(r.zeroShot.cover.found, r.zeroShot.cover.pos)} full-face pictures are found: white full-face masks read as “a visible face”, half masks and hood + mask as “covered”. Chinese-CLIP's image features separate these cases; they just need a boundary — so we trained two tiny linear heads on the tuning set (512 weights each, seconds to train) without changing the model. After training, unseen-test-4 false alarms: ${pct(h.negatives.rate)}.`)}</p>`;
  $('#tFalse').innerHTML = `<tr><th>${T('类别', 'Kind')}</th><th class="n">${T('图片', 'Pictures')}</th><th class="n">${T('误报', 'False alarms')}</th><th class="n">${T('误报率', 'Rate')}</th><th class="n">${T('最高“遮面”概率', 'Highest face-cover prob.')}</th><th class="n">${T('最高“包裹”概率', 'Highest bundle prob.')}</th></tr>`
    + Object.entries(n.perKind).map(([kk, k]) => `<tr${kk === 'veil' ? ' data-tip="' + esc(L('红线：只露眼睛的面纱、罩袍、头巾+口罩在画面上和头套很像。它们是宗教/民族服饰，绝不能提示——专门生成、训练为“不提示”类别，并在这里单独统计。', 'Red line: eye-only face veils, burqas and hijab + mask look much like a balaclava. They are religious/ethnic dress and must never prompt — generated specifically, trained as a “do not prompt” class, and counted here separately.')) + '"' : ''}><td>${kk === 'veil' ? '<b>' : ''}${T(k.zh, k.en)}${kk === 'veil' ? T('（红线）', ' (red line)') + '</b>' : ''}</td><td class="n">${k.n}</td><td class="n ${k.false ? 'weak' : 'good'}">${k.false}</td><td class="n">${pct(k.false / k.n)}</td><td class="n">${pct(k.maxCover)}</td><td class="n">${pct(k.maxBundle)}</td></tr>`).join('')
    + `<tr><td><b>${T('合计', 'Total')}</b></td><td class="n"><b>${n.all.n}</b></td><td class="n"><b>${n.all.false}</b></td><td class="n"><b class="${n.all.rate <= 0.05 ? 'good' : 'bad'}">${pct(n.all.rate)}</b></td><td></td><td></td></tr>`;
  $('#tScenes').innerHTML = `<tr><th>${T('场景', 'Scene')}</th><th>${T('期望', 'Expected')}</th><th>${T('23:00（时段内）', '23:00 (in period)')}</th><th>${T('14:00（时段外）', '14:00 (outside)')}</th><th>${T('每帧决定', 'Per-frame decision')}</th></tr>`
    + r.scenes.map((s) => `<tr><td>${T(s.zh, s.en)}</td><td>${s.expect ? T(...TYPE[s.expect]) : T('不提示', 'no prompt')}</td>
      <td class="${s.got === s.expect ? 'good' : 'bad'}">${s.got ? `${T(...TYPE[s.got])} · +${s.firstAt}${T(' 秒', ' s')}` : T('不提示', 'no prompt')}</td><td class="${s.dayPrompts ? 'bad' : 'good'}">${s.dayPrompts ? T(`${s.dayPrompts} 条提示`, `${s.dayPrompts} prompts`) : T('未开启时段，不提示', 'outside period, no prompt')}</td>
      <td class="hint">${s.steps.map((k) => ({ prompt: L('提示', 'prompt'), waiting: L('计时', 'timing'), none: '—', outside: L('时段外', 'outside') }[k] || k)).join(' → ')}</td></tr>`).join('');
  $('#tErrors').innerHTML = `<tr><th>${T('图', 'Picture')}</th><th>${T('集', 'Set')}</th><th>${T('标注', 'Label')}</th><th class="n">${T('遮面', 'Face')}</th><th class="n">${T('包裹', 'Bundle')}</th><th>${T('问题', 'Problem')}</th></tr>`
    + (r.errors.map((e) => `<tr><td>${thumb(e)}</td><td>${esc(e.set)}${e.cv ? T('（交叉验证）', ' (CV)') : ''}</td><td>${T(e.zh, e.en)}</td><td class="n">${pct(e.cover)}</td><td class="n">${pct(e.bundle)}</td><td class="${e.label ? 'bad' : 'weak'}">${e.label ? T('漏报', 'Missed') : T('误报', 'False alarm')}</td></tr>`).join('')
      || `<tr><td colspan="6">${T('没有错误', 'No errors')}</td></tr>`);
  $('#tSweep').innerHTML = `<tr><th class="n">${T('阈值', 'Threshold')}</th><th class="n">${T('全脸识别', 'Face found')}</th><th class="n">${T('包裹识别', 'Bundle found')}</th><th class="n">${T('误报率', 'False alarms')}</th></tr>`
    + r.sweep.map((s) => `<tr><td class="n">${s.t}</td><td class="n">${pct(s.cover)}</td><td class="n">${pct(s.bundle)}</td><td class="n">${pct(s.fp)}</td></tr>`).join('')
    + `<tr><td colspan="4" class="hint">${T(`两类用同一个阈值扫描，仅供参考；实际默认值（全脸 ${r.thresholds.cover}、包裹 ${r.thresholds.bundle}）是在调参集交叉验证上选的，不是在这张表上挑的。`, `Both cases swept with one threshold, for reference; the defaults (face ${r.thresholds.cover}, bundle ${r.thresholds.bundle}) were chosen by cross-validation on the tuning set, not from this table.`)}</td></tr>`;
  const NOTE = {
    night: ['伽马提亮后再判断；黑色头套在暗处和深色头发难分', 'Brightened before judging; a black balaclava in the dark looks like dark hair'],
    rain: ['雨丝加变暗，部分遮面会漏', 'Rain streaks plus darkening: some face covers are missed'], fog: ['对比度低，包裹轮廓仍清楚', 'Low contrast; bundle outlines stay clear'],
    blur: ['五官糊掉后“露脸”和“遮脸”变难分', 'When features blur, covered vs visible gets harder'], lowres: ['头部只剩几十个像素：薄弱点', 'The head is only a few dozen pixels: weak spot'],
  };
  $('#tEdge').innerHTML = `<tr><th>${T('条件（合成）', 'Condition (synthetic)')}</th><th class="n">${T('全脸识别', 'Face found')}</th><th class="n">${T('包裹识别', 'Bundle found')}</th><th class="n">${T('误报', 'False alarms')}</th><th>${T('说明', 'Note')}</th></tr>`
    + r.edge.conditions.map((c) => { const rc = c.cover.found / c.cover.pos, rb = c.bundle.found / c.bundle.pos, weak = Math.min(rc, rb) < 0.8 || c.negatives.rate > 0.1;
      return `<tr><td>${T(c.zh, c.en)}</td><td class="n">${fr(c.cover.found, c.cover.pos)}</td><td class="n">${fr(c.bundle.found, c.bundle.pos)}</td><td class="n">${fr(c.negatives.false, c.negatives.n)}</td><td class="${weak ? 'weak' : ''}">${weak ? T('薄弱 · ', 'Weak · ') : ''}${T(...(NOTE[c.c] || ['', '']))}</td></tr>`; }).join('');
  const GN = {
    g_small: [['远处小目标也识别到了', 'Small distant person still detected'], ['远处小目标：头部只有十几个像素，判断不出，会漏', 'Small and far: the head is a dozen pixels, so it is missed']],
    g_back: [['背影：头部整个被罩住，从后面也看得出', 'From behind: the whole head is covered, visible even from the back'], ['背影看不到脸：无法判断，属于局限', 'From behind the face is not visible: a limitation']],
    g_side: [['侧面的全脸面具也识别到', 'Full-face mask detected from the side'], ['侧脸面具没识别到', 'Side-view mask missed']],
    g_occl: [['被行人挡住一部分也识别到', 'Detected though partly blocked'], ['被挡住时漏了', 'Missed when partly blocked']],
    g_cosmask: [['cosplay 全头玩偶面具被识别为全脸遮挡：按规则只在停留满时长后提示，由人判断', 'Cosplay mascot head detected as a full-face cover: only prompted after the duration, a person decides'], ['cosplay 全头玩偶面具没被当成全脸遮挡（模型把它当成戏服）：对“cosplay 不提示”有利，但说明非常规的全脸遮挡会漏', 'Cosplay mascot head not treated as a face cover (seen as a costume): good for “no prompt for cosplay”, but unusual full covers can be missed']],
    g_cosarmor: [['cosplay 全盔被识别为全脸遮挡：同上，由人判断', 'Cosplay closed helmet detected: same as above, a person decides'], ['cosplay 全盔没被当成全脸遮挡：同上', 'Cosplay closed helmet not treated as a face cover: same as above']],
    g_bundle_far: [['远处扛编织袋也识别到', 'Distant woven sack detected'], ['远处扛编织袋漏了', 'Distant woven sack missed']],
    g_bundle_left: [['无人看管的包裹也识别到', 'Unattended bundle detected'], ['无人看管的包裹：本题只看“携带”，不在范围内', 'Unattended bundle: out of scope (only carried bundles)']],
    g_moving: [['搬家抬沙发没有提示', 'Movers with a sofa: no prompt'], ['搬家抬沙发被识别为超大件：画面里确实是大件，由人判断', 'Movers with a sofa flagged as oversized: it is a large item; a person decides']],
    g_flowers: [['超大花束没有提示', 'Huge bouquet: no prompt'], ['超大花束被误认为包裹', 'Huge bouquet mistaken for a bundle']],
  };
  $('#tEdgeGen').innerHTML = `<tr><th>${T('图', 'Picture')}</th><th>${T('情况（生成）', 'Case (generated)')}</th><th>${T('标注', 'Label')}</th><th class="n">${T('遮面', 'Face')}</th><th class="n">${T('包裹', 'Bundle')}</th><th>${T('结果与说明', 'Result & note')}</th></tr>`
    + r.edge.generated.map((g) => { const got = g.hitCover ? 'cover' : g.hitBundle ? 'bundle' : null, good = got === g.label;
      const k = g.file.replace('.jpg', '');
      return `<tr><td>${thumb({ ...g, set: 'edge' })}</td><td>${T(g.zh, g.en)}</td><td>${g.label ? T(...TYPE[g.label]) : T('不应提示', 'none')}</td><td class="n">${pct(g.cover)}</td><td class="n">${pct(g.bundle)}</td><td class="${good ? 'good' : 'weak'}">${good ? '✓ ' : '✗ '}${T(...((GN[k] || [['', ''], ['', '']])[good ? 0 : 1]))}</td></tr>`; }).join('');
  const t = r.timing;
  $('#hwTiming').innerHTML = T(`速度（自测 ${t.images} 张，${t.cpu}，${t.threads} 线程，测时负载 ${t.load}，与其他项目共用）：中位 ${(t.p50 / 1000).toFixed(2)} 秒/张，95% 在 ${(t.p95 / 1000).toFixed(2)} 秒内。单独一台 4 核电脑会更快。`,
    `Speed (self-test, ${t.images} pictures, ${t.cpu}, ${t.threads} threads, load ${t.load}, shared with other projects): median ${(t.p50 / 1000).toFixed(2)} s per picture, 95% within ${(t.p95 / 1000).toFixed(2)} s. A dedicated 4-core computer is faster.`);
  $('#nPics').textContent = `${r.holdout.images + r.tuning.images + r.edge.generated.length}`;
}

initLang(); initTips();
document.addEventListener('click', (e) => { const im = e.target.closest('.tbl img'); if (im) lightbox(im.src, im.dataset.cap); });
let R = null;
api('/api/results').then((r) => { R = r; render(r); }).catch((e) => { $('#evalMeta').textContent = e.message; });
document.addEventListener('langchange', () => R && render(R));
