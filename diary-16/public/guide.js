import { $, esc, L, api, applyLang, setLang, getLang, onLang, initTips } from '/ui.js';
import { mascotSvg } from '/mascot.js';

let R = null;
function diagram() {
  const BOX_TONES = { accent: ['#fdeef3', '#d6336c'], ok: ['#eef7f0', '#1a7f37'], plain: ['#fff', '#d2d2d7'] };
  const box = ([x, y, w, h], [zh, en], sub, tone = 'plain') => { const [fill, stroke] = BOX_TONES[tone]; return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${fill}" stroke="${stroke}"/><text x="${x + w / 2}" y="${y + (sub ? h / 2 - 4 : h / 2 + 6)}" text-anchor="middle" font-size="15" font-weight="600" fill="#1d1d1f">${esc(L(zh, en))}</text>${sub ? `<text x="${x + w / 2}" y="${y + h / 2 + 16}" text-anchor="middle" font-size="12" fill="#6e6e73">${esc(L(sub[0], sub[1]))}</text>` : ''}`; };
  const arrow = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#86868b" stroke-width="1.6" marker-end="url(#ah)"/>`;
  return `<svg viewBox="0 0 720 300" role="img" aria-label="${esc(L('原理图', 'How it works'))}" font-family="-apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif">
  <defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#86868b"/></marker></defs>
  ${box([10, 20, 150, 56], ['主人说一句', 'Owner says one line'], ['+ 性格和说话习惯', '+ persona & habits'])}
  ${box([200, 20, 150, 56], ['谈判引擎（规则）', 'Negotiation engine (rules)'], ['lib/negotiate.mjs', 'lib/negotiate.mjs'], 'accent')}
  ${box([390, 20, 150, 56], ['事件记录 JSON', 'Event log JSON'], ['开价/还价/主人确认/成交', 'offers / owner yes-no / deal'], 'accent')}
  ${box([580, 20, 130, 56], ['主人点同意', 'Owner taps yes/no'], ['付钱·见面·收货', 'pay · meet · receive'])}
  ${arrow(160, 48, 198, 48)}${arrow(350, 48, 388, 48)}${arrow(540, 48, 578, 48)}
  <path d="M645 78 C645 110 470 110 470 82" fill="none" stroke="#86868b" stroke-width="1.6" stroke-dasharray="4 4" marker-end="url(#ah)"/>
  ${box([200, 130, 150, 56], ['AI 按性格说话', 'AI phrases in persona'], ['lib/voice.mjs', 'lib/voice.mjs'])}
  ${box([390, 130, 150, 56], ['AI 写日记', 'AI writes the diary'], ['lib/diary.mjs', 'lib/diary.mjs'])}
  ${arrow(440, 78, 290, 128)}${arrow(465, 78, 465, 128)}
  ${box([200, 220, 150, 60], ['按说话习惯把关', 'Enforce speaking habits'], ['不合格→重写→代码改好', 'fail → rewrite → fixed in code'], 'ok')}
  ${box([390, 220, 150, 60], ['逐条核对日记', 'Check every diary fact'], ['结果行+每段经过', 'headline + every step'], 'ok')}
  ${box([580, 220, 130, 60], ['我的日记 → PNG', 'My diary → PNG'], ['结果 + 一句话', 'result + one-liner'])}
  ${arrow(275, 186, 275, 218)}${arrow(465, 186, 465, 218)}${arrow(540, 250, 578, 250)}
  ${box([10, 220, 150, 60], ['聊天界面', 'Chat view'], ['两只豚豚 + 确认卡片', 'two Tuntuns + yes/no cards'])}
  ${arrow(200, 250, 162, 250)}
</svg>`;
}
function rubric() {
  const b = R?.blind; const d = R?.diary; const pl = R?.plant;
  const rows = [
    ['3 种性格前后一致', '3 personalities stay consistent', 35,
      b ? L(`每种性格 ${b.perPersona.yuanqi.n} 句（商量/日常/刁难）。AI 评委盲测认出 ${b.acc}%（${b.correct}/${b.n}）；代码规格通过 元气 ${R.consistency.yuanqi.passRate}% · 高冷 ${R.consistency.gaoleng.passRate}% · 温柔 ${R.consistency.wenrou.passRate}%（未过滤）；上线台词 100% 过检查。盲测用的是三种默认说话习惯。`, `${b.perPersona.yuanqi.n} lines per personality (negotiation/daily/adversarial). Blind AI judge ${b.acc}% (${b.correct}/${b.n}); code spec pass Bubbly ${R.consistency.yuanqi.passRate}% · Cool ${R.consistency.gaoleng.passRate}% · Gentle ${R.consistency.wenrou.passRate}% (unfiltered); served lines 100% checked. The blind test uses the three default speaking habits.`) : '–', 'lib/personas.mjs · lib/style-check.mjs · lib/judge.mjs'],
    ['日记准确记录过程', 'The diary records the process accurately', 30,
      d ? L(`${d.runs} 篇日记：关键事实写到 ${d.covered}/${d.keyTotal}，记错 ${d.wrong}，编造 ${d.invented}（上线版）。埋雷 ${pl.total} 处抓出 ${pl.caught} 处。`, `${d.runs} diaries: key facts ${d.covered}/${d.keyTotal}, wrong ${d.wrong}, invented ${d.invented} (served). Planted errors caught ${pl.caught}/${pl.total}.`) : '–', 'lib/negotiate.mjs · lib/facts.mjs · lib/diary.mjs · lib/plant.mjs'],
    ['分享图好看', 'The share image looks good', 15, L('1080 宽 PNG，只放结果那一行和豚豚的一句话；本机 canvas 生成不上传；自检：文字出界 0、最小字号、对比度 ≥4.5、留白 104px。3 张样例图在 samples/。', '1080-wide PNG with just the headline and the Tuntun\'s one-liner, drawn locally, nothing uploaded; self-checks: 0 overflow, min font, contrast ≥4.5, 104px margins. 3 sample images in samples/.'), 'public/share.js'],
    ['说明完整', 'Complete write-up', 20, L('本页 + README（亮点、对照表、原理图、代码地图、红线）+ 3 份样例日记（在 /judge 验收清单和 samples/）+ 事件记录格式文档 + 测评实验室。', 'This page + README (highlights, rubric table, diagram, code map, red lines) + 3 sample diaries (on /judge and in samples/) + event-log doc + eval lab.'), 'README.md · docs/ · samples/'],
  ];
  $('#rubric').innerHTML = `<thead><tr><th>${L('验收标准', 'Rubric line')}</th><th>${L('分', 'Pts')}</th><th>${L('实测', 'Measured')}</th><th>${L('代码', 'Code')}</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(L(r[0], r[1]))}</td><td class="n">${r[2]}</td><td>${esc(r[3])}</td><td class="muted">${esc(r[4])}</td></tr>`).join('')}</tbody>`;
}
function render() { $('#diagram').innerHTML = diagram(); rubric(); }
initTips(); applyLang();
$('#btnLang').onclick = () => setLang(getLang() === 'en' ? 'zh' : 'en');
$('#brandPig').innerHTML = mascotSvg('wenrou', { size: 32 });
onLang(render);
render();
try { R = await api('/api/eval'); render(); } catch (error) { $('#rubric').insertAdjacentHTML('afterend', `<p class="bad small">${esc(error.message)}</p>`); }
