// 说明页：自测结果与边界测试表都从 eval/results.json 读（scripts/eval.mjs 生成），不手抄数字。
import { $, esc, api, initTips } from '/ui.js';
import { L, initLang } from '/i18n.js';

initLang(); initTips();
const pct = (x) => (x == null ? '—' : `${Math.round(x * 1000) / 10}%`);
const COND = { day: ['白天（基准）', 'Day (baseline)'], night: ['夜间', 'Night'], rain: ['雨天', 'Rain'], fog: ['大雾', 'Fog'], crowd: ['人群围观倒地者', 'Crowd around the fallen person'], topdown: ['俯视角（摄像头正上方）', 'Top-down camera'], far: ['远处小目标', 'Far away / small'], bench: ['躺在长椅上（不应提示）', 'Lying on a bench (should not prompt)'] };
let R = null;

function render() {
  if (!R || R.error) { $('#results').innerHTML = `<p class="hint">${L('还没有自测结果（运行 npm run eval）', 'No self-test yet (run npm run eval)')}</p>`; return; }
  const ok = (v, good) => `<b class="${good ? 'pass' : 'fail'}">${v} ${good ? '✓' : '✗'}</b>`;
  $('#results').innerHTML = `
  <div class="kstrip">
    <div><span>${L('倒地事件召回', 'Fall-event recall')}</span>${ok(`${R.fallsHit}/${R.falls} = ${pct(R.recall)}`, R.recall >= 0.85)}<small>${L('要求 ≥85%', 'required ≥85%')}</small></div>
    <div><span>${L('正常动作误报', 'False prompts on normal actions')}</span>${ok(`${R.normalsAlerted}/${R.normals} = ${pct(R.fpRate)}`, R.fpRate <= 0.1)}<small>${L('要求 ≤10%', 'required ≤10%')}</small></div>
    <div><span>${L('倒地→提示 最长', 'Fall → prompt, longest')}</span>${ok(`${R.latencyMax ?? '—'} ${L('秒', 's')}`, R.latencyMax != null && R.latencyMax <= 15)}<small>${L(`平均 ${R.latencyAvg ?? '—'} 秒，要求 ≤15 秒`, `average ${R.latencyAvg ?? '—'} s, required ≤15 s`)}</small></div>
  </div>
  <p>${L(`<b>方法：</b>${R.falls + R.normals} 段 AI 生成的街景视频（xAI Grok Imagine，每段 8 秒），每秒取 1 帧，末帧再延长 14 秒模拟“一直躺着/一直坐着”，每段 22 帧。按“这段该不该提示”人工标注：${R.falls} 段倒地（应提示）、${R.normals} 段正常动作（不应提示）。每段从头到尾跑完整规则（RTMO-s 姿态 → 姿态判定 → 连续 ${R.cfg.confirm} 帧确认 → 持续 ≥${R.cfg.holdSec} 秒）。召回＝倒地段中按时提示的比例；误报率＝正常段中出现任何提示的比例；时延＝画面里第一帧躺地到提示的秒数。每帧处理中位 ${(R.msPerFrame.median / 1000).toFixed(2)} 秒（${R.frames} 帧，共享服务器 4 线程）。`,
    `<b>Method:</b> ${R.falls + R.normals} AI-generated street videos (xAI Grok Imagine, 8 s each), 1 frame per second, last frame held another 14 s to simulate “stays down / stays seated”, 22 frames each. Labelled by whether a prompt is due: ${R.falls} falls (should prompt), ${R.normals} normal actions (should not). Each runs the full rule end to end (RTMO-s pose → posture → ${R.cfg.confirm} frames confirm → ≥${R.cfg.holdSec} s). Recall = share of fall sequences prompted; false-prompt rate = share of normal sequences with any prompt; latency = picture seconds from the first frame on the ground to the prompt. Median ${(R.msPerFrame.median / 1000).toFixed(2)} s per frame (${R.frames} frames, shared server, 4 threads).`)}</p>
  <table><tr><th>${L('序列', 'Sequence')}</th><th>${L('应否提示', 'Expected')}</th><th>${L('结果', 'Result')}</th><th>${L('倒地→提示', 'Latency')}</th></tr>
  ${R.rows.map((r) => `<tr class="${r.ok ? '' : 'weak'}"><td>${esc(L(r.title.zh, r.title.en))}</td><td>${r.label === 'fall' ? L('应提示', 'prompt') : L('不应提示', 'no prompt')}</td><td>${r.alerted ? L(`提示（第 ${r.alertAt} 秒）`, `prompted (at ${r.alertAt} s)`) : L('无提示', 'none')} ${r.ok ? '✓' : '✗'}</td><td>${r.latency != null ? `${r.latency} ${L('秒', 's')}` : '—'}</td></tr>`).join('')}</table>
  <p>${L('持续时间设定对结果的影响（同一批序列）：', 'Effect of the hold time (same sequences):')}</p>
  <table><tr><th>${L('持续时间', 'Hold')}</th><th>${L('召回', 'Recall')}</th><th>${L('误报', 'False')}</th><th>${L('最长时延', 'Longest latency')}</th></tr>
  ${R.holdSweep.map((h) => `<tr><td>${h.holdSec} ${L('秒', 's')}${h.holdSec === R.cfg.holdSec ? L('（默认）', ' (default)') : ''}</td><td>${pct(h.recall)}</td><td>${pct(h.fpRate)}</td><td>${h.latencyMax ?? '—'} ${L('秒', 's')}</td></tr>`).join('')}</table>
  <p class="hint">${L(`自测时间 ${R.at.slice(0, 16).replace('T', ' ')}，模型 ${R.model}。复现：npm run eval。测试集仍小（${R.falls + R.normals} 段），数字是趋势而非保证；现场试运行中继续累计。`, `Run ${R.at.slice(0, 16).replace('T', ' ')}, model ${R.model}. Reproduce: npm run eval. Still a small set (${R.falls + R.normals} sequences): read the numbers as a trend, not a guarantee; the on-site trial extends it.`)}</p>`;
}

function renderEdge() {
  if (!R || R.error) { $('#edge').innerHTML = ''; return; }
  const by = {};
  for (const r of R.rows) { (by[r.cond] ||= []).push(r); }
  const rows = Object.entries(by).map(([c, list]) => {
    const f = list.filter((x) => x.label === 'fall'), n = list.filter((x) => x.label === 'normal');
    const good = list.every((x) => x.ok);
    return `<tr class="${good ? '' : 'weak'}"><td>${L(...(COND[c] || [c, c]))}</td><td>${f.length ? `${f.filter((x) => x.alerted).length}/${f.length}` : '—'}</td><td>${n.length ? `${n.filter((x) => x.alerted).length}/${n.length}` : '—'}</td><td>${list.map((x) => esc(L(x.title.zh, x.title.en))).join('；')}</td></tr>`;
  }).join('');
  const aug = R.edge?.conditions || [];
  $('#edge').innerHTML = `
  <p>${L('① 生成的场景条件（每种条件单独生成的视频序列）：', '① Generated scene conditions (a separate video per condition):')}</p>
  <table><tr><th>${L('条件', 'Condition')}</th><th>${L('倒地被提示', 'Falls prompted')}</th><th>${L('正常被误报', 'Normal falsely prompted')}</th><th>${L('序列', 'Sequences')}</th></tr>${rows}</table>
  ${aug.length ? `<p>${L(`② 合成退化：把全部 ${R.falls + R.normals} 段序列分别加上模糊、低分辨率+强压缩、遮挡等处理后重跑同一规则：`, `② Synthetic degradation: all ${R.falls + R.normals} sequences re-run with blur, low resolution + heavy JPEG, occlusion and so on:`)}</p>
  <table><tr><th>${L('处理', 'Degradation')}</th><th>${L('召回', 'Recall')}</th><th>${L('误报', 'False')}</th></tr>${aug.map((c) => `<tr class="${c.recall < 0.85 || c.fpRate > 0.1 ? 'weak' : ''}"><td>${esc(L(c.zh, c.en))}</td><td>${pct(c.recall)}</td><td>${pct(c.fpRate)}</td></tr>`).join('')}</table>` : ''}
  <p><b>${L('薄弱点（如实说明）', 'Weak spots (honestly)')}</b></p>
  <ul>
    <li>${L('俯视角：摄像头正上方往下看时，“躯干横着”看不出来，只能靠人框形状判断；顺着画面上下方向躺着的人可能漏掉。对策：安装时摄像头俯角不超过 60°。', 'Top-down: looking straight down, “torso horizontal” cannot be seen, only the box shape helps; a person lying along the picture’s vertical axis may be missed. Mitigation: mount cameras at no more than 60° down.')}</li>
    <li>${L('沿视线方向躺倒（头朝摄像头或脚朝摄像头）：透视下人看起来是竖的，角度规则失效。对策：同一区域用两个不同方向的摄像头；或缩短持续时间、靠人工复核。', 'Lying along the line of sight (head or feet towards the camera): in perspective the body looks upright and the angle rule fails. Mitigation: two cameras at different angles on the same spot, or a shorter hold time with human review.')}</li>
    <li>${L('蜷缩倒地（跪趴、侧蜷）：躯干和腿都不水平，像蹲着；大雾序列里的老人就是这种姿势。这是规则法最大的弱点，后续可加“蹲姿持续不动超过 60 秒”提示。', 'Curled-up falls (kneeling forward, foetal position): neither torso nor legs are horizontal, so it looks like squatting; the fog sequence is this case. The biggest weakness of a rule-based method; a “still in a squat for over 60 s” prompt can follow.')}</li>
    <li>${L('躺在长椅上：身体横着但不在地面，姿态规则分不出“椅面”和“地面”，躺满设定时间会被提示；由人工复核排除（结果见上表）。', 'Lying on a bench: horizontal but not on the ground; the posture rule cannot tell a bench seat from the ground, so lying there for the hold time can prompt; dismissed at human review (see the table above).')}</li>
    <li>${L('远处很小的人（高不到 40 像素）关节点不可靠，改用框形状；夜间、大雾、强压缩会降低检出率。', 'Very small people (under 40 px tall) have unreliable joints, so the box shape decides; night, fog and heavy compression lower detection.')}</li>
    <li>${L('所有结果只是提示，由人工复核；漏报的代价高于误报，所以默认参数偏向“宁可多提示”。', 'Every result is a prompt for human review; a miss costs more than a false prompt, so defaults lean towards prompting.')}</li>
  </ul>`;
}
R = await api('/api/results').catch(() => null);
render(); renderEdge();
document.addEventListener('langchange', () => { render(); renderEdge(); });
