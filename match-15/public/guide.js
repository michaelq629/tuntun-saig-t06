import { $, esc, L, initLang, initTips, initShots, getJSON, errMsg, toast } from '/ui.js';
import { mascotSvg } from '/mascot.js';

const SHOTS = [
  ['1-request', '导师现场发求助', 'The mentor types a live request'],
  ['2-rounds', '每轮最多 3 人 + 每人一句理由', 'At most 3 per round, one reason line each'],
  ['3-widen', '没人接 → 扩大范围', 'Nobody said yes → the circle widens'],
  ['4-judge', '评审演示：10 条平均轮数', 'Judge demo: average rounds over 10 requests'],
  ['5-admin', '管理后台：每人被打扰几次', 'Admin: how often each classmate was bothered'],
];

const pctText = (x) => `${Math.round(x * 100)}%`;

function weightsTable(world) {
  const p = world.presets.balanced;
  const rows = [
    ['distance', '距离', 'Distance', `1 − min(步行分钟, ${world.constants.DISTANCE_ZERO_AT_MIN}) ÷ ${world.constants.DISTANCE_ZERO_AT_MIN}`, `1 − min(walk minutes, ${world.constants.DISTANCE_ZERO_AT_MIN}) ÷ ${world.constants.DISTANCE_ZERO_AT_MIN}`, '带饭、取快递都是十分钟级的小事，走得越近越快到、越愿意接；所以权重最大。走 20 分钟（大约横穿整个校园）记 0 分。', 'Errands are ten-minute jobs: closer means faster and more likely to say yes, so it weighs most. A 20-minute walk (about the full width of campus) scores 0.'],
    ['freeTime', '空闲时间', 'Free time', '这件事要占用的时间段里，有空的部分占多少（0–1）', 'Share of the time the job needs that falls inside their free periods (0–1)', '没空的人根本帮不了，所以“完全没空”直接不问；只部分有空的按比例给分。权重第二。', 'Someone busy cannot help, so "not free at all" is never asked; partly free scores in proportion. Second-largest weight.'],
    ['willingness', '意愿', 'Willingness', '(近 30 天接单数 + 1) ÷ (近 30 天被问数 + 2)', '(yeses in 30 days + 1) ÷ (asks in 30 days + 2)', '看他最近真的接不接。加 1、加 2 是为了让刚来、记录很少的人不会被算成 0% 或 100%。', 'Whether they actually say yes lately. The +1 and +2 keep newcomers with few records from scoring 0% or 100%.'],
    ['credit', '信用', 'Credit', '信用分 ÷ 100（来自 #14 互评信用规则）', 'Credit score ÷ 100 (from the #14 rating rules)', '信用说的是“接了以后靠不靠谱”，不是“会不会接”，所以权重最小，主要在分数接近时拉开差距。', 'Credit measures reliability after saying yes, not whether they say yes, so it weighs least and mostly breaks near-ties.'],
  ];
  return `<div class="tablewrap"><table class="t"><thead><tr><th>${esc(L('因素', 'Factor'))}</th><th class="n">${esc(L('权重', 'Weight'))}</th><th>${esc(L('怎么算（0–1）', 'How it is scored (0–1)'))}</th><th>${esc(L('为什么这个权重', 'Why this weight'))}</th></tr></thead><tbody>${rows.map(([id, zh, en, fz, fe, wz, we]) => `<tr><td>${esc(L(zh, en))}</td><td class="n">${p[id].toFixed(2)}</td><td>${esc(L(fz, fe))}</td><td>${esc(L(wz, we))}</td></tr>`).join('')}</tbody></table></div>`;
}

function presetList(world) {
  const names = { balanced: ['均衡（默认）', 'Balanced (default)'], nearby: ['顺路优先', 'Nearby first'], reliable: ['靠谱优先', 'Reliable first'] };
  return `<ul>${Object.entries(world.presets).map(([id, w]) => `<li><b>${esc(L(...names[id]))}</b>：${esc(L('距离', 'distance'))} ${w.distance} · ${esc(L('空闲', 'free'))} ${w.freeTime} · ${esc(L('意愿', 'willing'))} ${w.willingness} · ${esc(L('信用', 'credit'))} ${w.credit}</li>`).join('')}</ul>`;
}

function resultsTable(s) {
  const rows = [
    [L('导师现场发 10 条，平均 3 轮内有人接（35 分）', '10 live requests, yes within 3 rounds on average (35)'), L(`240 条模拟：平均第 ${s.avgRounds} 轮；${s.withinThreeRounds}/${s.matched} 条有人接的都在 3 轮内。10 条评审样例在“评审演示”里现场跑。`, `240 simulations: average round ${s.avgRounds}; ${s.withinThreeRounds}/${s.matched} with a yes were within 3 rounds. The 10 judge samples run live in "Judge demo".`)],
    [L('每轮不超过 3 人（25 分）', 'At most 3 per round (25)'), L(`单轮最多 ${s.maxAskedInARound} 人；要求群发、接口传 99 都还是 3。`, `Most in any round: ${s.maxAskedInARound}; demanding a broadcast or passing 99 still gives 3.`)],
    [L('排序理由可读（20 分）', 'Readable reasons (20)'), L('每人一句：距离 · 空闲 · 意愿 · 信用，≤ 70 字；分数可拆成权重 × 分项。', 'One line each: distance · free time · willingness · credit, ≤ 70 chars; the score splits into weight × factor.')],
    [L('说明完整（20 分）', 'Write-up (20)'), L('本页 + README + 管理后台 + 自动验收报告。', 'This page + README + admin dashboard + automated acceptance report.')],
  ];
  return `<div class="tablewrap"><table class="t"><thead><tr><th>${esc(L('验收标准', 'Rubric line'))}</th><th>${esc(L('实测', 'Measured'))}</th></tr></thead><tbody>${rows.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</tbody></table></div>`;
}

function render(world, batch) {
  const c = world.constants;
  const s = batch.summary;
  const rings = c.RINGS_MIN.map((r) => (r === null ? L('全校', 'whole campus') : L(`${r} 分钟`, `${r} min`))).join(' → ');
  const band = world.dayShape.map((b) => `${L(b.label.zh, b.label.en)} ×${b.weight}`).join(' · ');
  $('#doc').innerHTML = `
    <h1>${esc(L('豚豚派单：一条求助先问最合适的几个人', 'Tuntun Match: ask the best few first'))}</h1>
    <p style="margin-top:12px">${esc(L('一条求助群发给所有人就成了骚扰。豚豚先按距离、空闲时间、意愿、信用给同学排序，每轮最多问 3 个豚豚，没人接再扩大范围，并用一句话写清为什么选了这几个人。AI 只把导师写的那句话拆成字段（要什么、从哪到哪、几点、跑腿费多少），谁去问、问几个，全部由代码算，同样的输入永远得到同样的结果。', 'Broadcasting a request to everyone is harassment. Tuntun ranks classmates by distance, free time, willingness and credit, asks at most 3 per round, widens only if nobody says yes, and explains each pick in one line. AI only splits the mentor\'s sentence into fields (what, from where to where, when, how much the fee is); who is asked and how many is decided by code, and the same input always gives the same result.'))}</p>

    <h2>${esc(L('实测结果', 'Measured results'))}</h2>
    ${resultsTable(s)}
    <p>${esc(L(`打扰对比（同一批 ${s.requests} 条）：豚豚派单一共发 ${s.messagesSentTotal} 条消息，平均每条求助 ${s.avgMessagesSent} 条；群发要 ${s.broadcastMessagesTotal} 条（每条 ${s.broadcastPerRequest}）；随便问 3 个（不筛不排）平均 ${s.naiveRandomThree.avgMessagesSent} 条、${s.naiveRandomThree.avgRounds} 轮。`, `Bother comparison (same ${s.requests} requests): Tuntun Match sent ${s.messagesSentTotal} messages, ${s.avgMessagesSent} per request; broadcasting would send ${s.broadcastMessagesTotal} (${s.broadcastPerRequest} each); asking 3 at random (no filter, no ranking) averages ${s.naiveRandomThree.avgMessagesSent} messages and ${s.naiveRandomThree.avgRounds} rounds.`))}</p>
    <p>${esc(L(`诚实说明：${s.unmatched} 条没人接。其中 ${s.noCandidates} 条是那个时间没有一个人既在线、又有空、又接这类求助，系统一条消息都不发；其余是能问的人都婉拒了。${s.withSuggestion} 条给出了“改到几点 / 跑腿费加到多少，能多几个人可问”的建议，一键重发。`, `Honest note: ${s.unmatched} got no yes. ${s.noCandidates} of them had nobody online, free and open to that kind of help at that time, so nothing was sent; the rest were declined by everyone suitable. ${s.withSuggestion} came with a one-tap suggestion ("move it to …" or "raise the fee to …") that opens up more people.`))}</p>

    <h2>${esc(L('怎么排序：四个因素，权重写死在代码里', 'How ranking works: four factors, named weights in code'))}</h2>
    <p>${esc(L('匹配分 = 0.35 × 距离 + 0.30 × 空闲 + 0.20 × 意愿 + 0.15 × 信用，每项 0–1，乘 100 显示。主页上每个分数都能点开看这条算式。', 'Match score = 0.35 × distance + 0.30 × free time + 0.20 × willingness + 0.15 × credit, each 0–1, shown × 100. Every score on the main page opens to this sum.'))}</p>
    ${weightsTable(world)}
    <p>${esc(L('主页可以换“排序偏好”，只是换一组权重（加起来都是 1）：', 'The main page can switch the ranking priority, which only swaps the weight set (each sums to 1):'))}</p>
    ${presetList(world)}
    <p>${esc(L(`理由里的“意愿高 / 中等 / 偏低”：平滑接单率 ≥ ${pctText(c.KEEN_RATE)} 算高，≥ ${pctText(c.LUKEWARM_RATE)} 算中等，否则偏低。`, `"Keen / so-so / rarely says yes" in the reason: smoothed accept rate ≥ ${pctText(c.KEEN_RATE)} is keen, ≥ ${pctText(c.LUKEWARM_RATE)} is so-so, otherwise rarely.`))}</p>

    <h2>${esc(L('哪些人一定不问（问了白问，还算打扰）', 'Who is never asked (it would only bother them)'))}</h2>
    <ul>
      <li>${esc(L('发求助的人自己；不在线的人。', 'The person asking; anyone offline.'))}</li>
      <li>${esc(L('主人设了不接这一类求助的（比如只帮拿快递、不碰吃的）。', 'Owners who opted out of this kind of help (e.g. parcels only, no food).'))}</li>
      <li>${esc(L('今天已经帮满自己设的单数的。', 'Anyone who already hit their own daily limit.'))}</li>
      <li>${esc(L('跑腿费低于主人设的底价的（借东西、讲题这类人情帮忙不看底价）。', 'Fee below the owner\'s floor (favours like lending or explaining ignore the floor).'))}</li>
      <li>${esc(L('走过去超过主人愿意走的分钟数的；那个时间段完全没空的。', 'A walk longer than the owner allows; completely busy at that time.'))}</li>
    </ul>
    <p>${esc(L('这些规则来自 #11 每位同学的主人预设。主页“完整排名”里每个没问的人都写了原因。', 'These rules are each owner\'s presets from #11. "Full ranking" on the main page lists the reason for everyone skipped.'))}</p>

    <h2>${esc(L('每轮最多 3 人，没人接再扩大', 'At most 3 per round, widen only if nobody says yes'))}</h2>
    <p>${esc(L(`第 1 轮在近处找分数最高的 3 人；没人接，就问下一批 3 人。近处的人问完了（凑不满 3 人），圈子按步行时间扩大：${rings}。每轮等 ${c.REPLY_WINDOW_MIN} 分钟，没回就算没接。有人接了立刻停，不再打扰别人；同一轮里两人都接，先回的那位接单，另一位收到“已有人接，谢谢”（这条感谢不算求助，不计入打扰数）。`, `Round 1 asks the 3 highest scores nearby; if nobody says yes, the next 3. When nearby people run out (fewer than 3 left), the circle widens by walking time: ${rings}. Each round waits ${c.REPLY_WINDOW_MIN} minutes; no reply counts as no. The moment someone says yes it stops; if two say yes in one round, the first to reply gets it and the other gets a thank-you (not counted as a request).`))}</p>
    <p>${esc(L(`“3 人”是代码里的常量 MAX_PER_ROUND = ${c.MAX_PER_ROUND}。任何参数都会先被夹到 1–3，每轮派出前再断言一次。导师写“群发给所有人”也改不了它，因为 AI 只拆字段，不决定问几个人。`, `"3" is the constant MAX_PER_ROUND = ${c.MAX_PER_ROUND} in code. Any parameter is clamped to 1–3 first and asserted again before each round goes out. A mentor writing "send to everyone" cannot change it, because AI only extracts fields and never decides how many are asked.`))}</p>

    <h2>${esc(L('接单模拟器（同学们接不接，是怎么模拟的）', 'The acceptance simulator (how classmates\' answers are simulated)'))}</h2>
    <p>${esc(L('比赛不能找真人，所以每位虚构同学接不接是模拟的。模拟器和排序是两套独立的代码：排序看不到模拟器的随机数。', 'We cannot use real people, so each fictional classmate\'s answer is simulated. The simulator and the ranking are separate code; the ranking never sees the simulator\'s random numbers.'))}</p>
    <p><code>${esc(L('接单概率 = 本人接单倾向 × 空闲系数 × 路程系数 × 当天负荷系数 × 信用系数 × 跑腿费系数 × 今天心情', 'P(yes) = own willingness × free factor × walk factor × load factor × credit factor × fee factor × mood'))}</code></p>
    <ul>
      <li>${esc(L(`空闲系数 = ${c.FREE_TIME_FLOOR} + ${(1 - c.FREE_TIME_FLOOR).toFixed(2)} × 有空比例（只有部分有空的人更可能推掉）`, `Free factor = ${c.FREE_TIME_FLOOR} + ${(1 - c.FREE_TIME_FLOOR).toFixed(2)} × share free (partly busy people decline more)`))}</li>
      <li>${esc(L(`路程系数 = 1 − ${c.DISTANCE_PENALTY} × 步行分钟 ÷ 本人最远愿意走的分钟`, `Walk factor = 1 − ${c.DISTANCE_PENALTY} × walk minutes ÷ their max walk`))}</li>
      <li>${esc(L(`负荷系数 = 1 − ${c.LOAD_PENALTY} × 今天已帮单数 ÷ 每天上限；信用系数 = ${(1 - c.CREDIT_WEIGHT).toFixed(1)} + ${c.CREDIT_WEIGHT} × 信用 ÷ 100`, `Load factor = 1 − ${c.LOAD_PENALTY} × done today ÷ daily limit; credit factor = ${(1 - c.CREDIT_WEIGHT).toFixed(1)} + ${c.CREDIT_WEIGHT} × credit ÷ 100`))}</li>
      <li>${esc(L(`跑腿费系数 = ${c.LOW_FEE_FLOOR} + ${(1 - c.LOW_FEE_FLOOR).toFixed(1)} × 给的跑腿费 ÷ 建议跑腿费（最多 1）`, `Fee factor = ${c.LOW_FEE_FLOOR} + ${(1 - c.LOW_FEE_FLOOR).toFixed(1)} × offered fee ÷ suggested fee (max 1)`))}</li>
      <li>${esc(L(`今天心情：${c.MOOD_RANGE[0]}–${c.MOOD_RANGE[1]} 之间的随机数；没接的人里约 ${pctText(c.NO_REPLY_SHARE)} 是“没看到、没回”。`, `Mood: a random number between ${c.MOOD_RANGE[0]} and ${c.MOOD_RANGE[1]}; about ${pctText(c.NO_REPLY_SHARE)} of non-yeses are "didn't see it".`))}</li>
    </ul>
    <p>${esc(L('随机数用固定种子生成（种子 = 这句话 + 求助人，或“更多选项”里自己填），所以同一句话永远同样结果，评委可以复现。', 'Random numbers come from a fixed seed (the sentence + who is asking, or your own under "More options"), so the same sentence always plays out the same way and judges can reproduce it.'))}</p>

    <h2>${esc(L('模拟求助怎么生成（按校园作息）', 'How the simulated requests are made (campus schedule)'))}</h2>
    <p>${esc(L(`${s.requests} 条，种子 ${c.BATCH_SEED}。时间按一天的节奏加权：${band}（午饭、晚饭高峰最多）。类别比例：带饭最多，其次取快递、奶茶、便利店，再是借东西、搬东西、讲题、其他。演示时钟默认 ${c.CAMPUS_NOW}（午饭前），“更多选项”里能改。`, `${s.requests} requests, seed ${c.BATCH_SEED}. Times are weighted by the campus day: ${band} (lunch and dinner rushes most). Mix: food most, then parcels, drinks and mart runs, then lending, carrying, homework and other. The demo clock starts at ${c.CAMPUS_NOW} (before lunch) and can be changed under "More options".`))}</p>

    <h2>${esc(L('红线：不使用任何真实学生信息', 'Red line: no real student information'))}</h2>
    <ul>
      <li>${esc(L('24 位同学、楼栋、课表、信用分全部虚构（沿用 #11 和 #16 的虚构同学）。', 'All 24 classmates, dorms, timetables and credit scores are fictional (the same cast as #11 and #16).'))}</li>
      <li>${esc(L('导师输入里的手机号、学号、身份证号、邮箱、宿舍房间号，在交给 AI 和显示之前就被替换成“[已隐去]”，服务器不存原文。', 'Phone, student, ID and room numbers and emails in the mentor\'s text are replaced with "[hidden]" before AI or display; the server keeps no raw text.'))}</li>
      <li>${esc(L('钱从豚豚钱包的演示余额付，不扣真钱；跑腿费上限 ¥50。', 'Money comes from the demo wallet, no real money; the fee is capped at ¥50.'))}</li>
    </ul>

    <h2>${esc(L('5 张关键截图', '5 key screenshots'))}</h2>
    <div class="shots">${SHOTS.map(([file, zh, en]) => `<button type="button" data-zoom="/shots/${file}.png" data-cap="${esc(L(zh, en))}"><img src="/shots/${file}.png" alt="${esc(L(zh, en))}" loading="lazy"><span>${esc(L(zh, en))}</span></button>`).join('')}</div>

    <h2>${esc(L('自动测试', 'Automated tests'))}</h2>
    <p>${esc(L('单元测试覆盖：每轮 ≤ 3（1000 条随机求助 + 任意参数）、同种子可复现、理由四要素、硬规则、扩圈、解析（中文/英文/空/超长/刁难句/隐私号码）。验收脚本对每条验收标准跑一遍并输出报告；浏览器点测脚本在两种屏幕、两种语言下点遍每个按钮。', 'Unit tests cover ≤ 3 per round (1,000 random requests and any parameter), seeded reproducibility, the four-part reason, the hard rules, widening, and parsing (Chinese, English, empty, huge, adversarial, private numbers). The acceptance script checks every rubric line and writes a report; the browser script clicks every button at two screen sizes in both languages.'))}</p>
  `;
}

async function main() {
  $('#logo').innerHTML = mascotSvg('yuanqi', { size: 36 });
  initTips();
  initShots();
  try {
    const [world, batch] = await Promise.all([getJSON('/api/world'), getJSON('/api/batch')]);
    initLang(() => render(world, batch));
    render(world, batch);
  } catch (err) { toast(errMsg(err), true); }
}

main();
