import { esc, footer, langBar, page } from "./card.ts";

// /sop (and /numbers): the B2B implementation SOP for the event (rule 11), the event load and per-letter cost
// worked from the event's real schedule (rule 9), and what every number on the pages means (rule 10). zh + en.
type L = "zh" | "en";
type Bi = { zh: string; en: string };

// ---- event model: every figure below is an assumption or a measurement, labelled as such ----
export const EVENT = {
  hours: 8, // 10:00–18:00, one event day (assumption; organiser confirms)
  stations: 8, // phones/tablets at the booth (assumption)
  minutesPerPerson: 5, // 3 min chat + ~1 min letter wait + ~1 min confirm & NFC
  peakHours: 2, // opening hour + record-count hour at full use
  offPeakUse: 0.5, // other hours at half use (assumption)
};
const perStationHour = 60 / EVENT.minutesPerPerson; // 12
const peakPerHour = EVENT.stations * perStationHour; // 96
const perDay = Math.round(EVENT.peakHours * peakPerHour + (EVENT.hours - EVENT.peakHours) * peakPerHour * EVENT.offPeakUse); // 480
export const COST = {
  claude: 0.2016, // measured: total_cost_usd of one real `claude -p` draft (in 2 + cache read 26,779 + cache write 19,390 + out 2,036 tokens)
  grokChat: 3 * ((300 * 1.25 + 30 * 2.5) / 1_000_000), // 3 echo turns × (~300 in + ~30 out tokens) at $1.25 / $2.50 per M (published, app/server/llm.ts)
  image: 0.02, // xAI published price for grok-imagine-image: $0.02 per image (https://docs.x.ai/developers/models/grok-imagine-image, checked Dec 2026)
  usdCny: 7.2, // ASSUMPTION: exchange rate
};
const perLetter = COST.claude + COST.grokChat + COST.image;
const perLetterWorst = 2 * COST.claude + COST.grokChat + COST.image; // a corrective redraft doubles the Claude part
const money = (usd: number) => `$${usd.toFixed(usd < 0.01 ? 4 : 2)} ≈ ¥${(usd * COST.usdCny).toFixed(usd * COST.usdCny < 1 ? 2 : 0)}`;

const SOP: { phase: Bi; when: Bi; org: Bi; us: Bi; vol: Bi; deliver: Bi; accept: Bi; dur: Bi }[] = [
  {
    phase: { zh: "1 启动", en: "1 Kick-off" },
    when: { zh: "活动前 14 天", en: "D-14" },
    org: { zh: "确认日期、时段、预计人数、工位数、品牌素材", en: "Confirm date, hours, expected people, stations, brand assets" },
    us: { zh: "发本 SOP 和费用估算；按人数定 AI 插画上限", en: "Send this SOP and the cost estimate; set the AI-picture cap from the head count" },
    vol: { zh: "—", en: "—" },
    deliver: { zh: "签字的范围单", en: "Signed scope sheet" },
    accept: { zh: "人数、时段、工位三项写进范围单", en: "Head count, hours and stations written into the scope sheet" },
    dur: { zh: "0.5 天", en: "0.5 day" },
  },
  {
    phase: { zh: "2 部署", en: "2 Set-up" },
    when: { zh: "D-10 → D-5", en: "D-10 → D-5" },
    org: { zh: `订购 NFC 空白卡（NTAG215，${Math.ceil(perDay * 1.1)} 张：${perDay} 人再多备 10%）并印 Mark印 卡面`, en: `Order blank NFC cards (NTAG215, ${Math.ceil(perDay * 1.1)}: ${perDay} people plus 10% spare) and print the Mark印 face` },
    us: { zh: "部署到活动 HTTPS 域名，设 PUBLIC_BASE_URL；单元测试和全按钮检查全部通过", en: "Deploy to the event HTTPS domain, set PUBLIC_BASE_URL; unit tests and the every-button check all pass" },
    vol: { zh: "—", en: "—" },
    deliver: { zh: "线上地址 + 测试报告", en: "Live URL + test report" },
    accept: { zh: "中英文各走一遍完整流程，均 ≤ 3 分钟", en: "One full run in zh and one in en, each ≤ 3 min" },
    dur: { zh: "2 天", en: "2 days" },
  },
  {
    phase: { zh: "3 NFC 试卡", en: "3 NFC card test" },
    when: { zh: "D-5 → D-2", en: "D-5 → D-2" },
    org: { zh: "确认卡面样品", en: "Approve the printed card sample" },
    us: { zh: "写 20 张样卡：安卓 Chrome 一键写入；iPhone 用 NFC Tools 写入", en: "Write 20 sample cards: one tap on Android Chrome; NFC Tools on iPhone" },
    vol: { zh: "两人协助碰卡测试", en: "Two volunteers help tap-test" },
    deliver: { zh: "20 张样卡（写入并碰卡测试）", en: "20 sample cards (written and tap-tested)" },
    accept: { zh: "目标：20/20 张在 iPhone XS 及更新机型和开启 NFC 的安卓手机上，亮屏解锁后碰一下即打开对应卡片页（更早的 iPhone 需从控制中心打开 NFC 读取器）", en: "Target: 20/20 cards open the right card page with one tap on iPhone XS or later and NFC-enabled Android phones, screen on and unlocked (older iPhones need the NFC reader in Control Center)" },
    dur: { zh: "0.5 天", en: "0.5 day" },
  },
  {
    phase: { zh: "4 志愿者培训", en: "4 Volunteer briefing" },
    when: { zh: "D-1", en: "D-1" },
    org: { zh: `召集志愿者（每 2 个工位 1 人，共 ${EVENT.stations / 2} 人）`, en: `Recruit volunteers (1 per 2 stations, ${EVENT.stations / 2} in total)` },
    us: { zh: "30 分钟讲解：流程、隐私话术（只有你能看）、PIN、写卡、断网时点「重试」；每个工位用浏览器无痕窗口，每位参与者结束后关掉重开", en: "30-min briefing: flow, privacy script (only you can read it), PIN, writing cards, tap Retry if the network drops; every station runs a private browser window, closed and reopened after each person" },
    vol: { zh: "每人自己完整写一封", en: "Each writes one full letter" },
    deliver: { zh: "培训签到表", en: "Briefing sign-in sheet" },
    accept: { zh: "每位志愿者 3 分钟内完成一封并写好卡", en: "Every volunteer finishes a letter and writes a card within 3 min" },
    dur: { zh: "0.5 天", en: "0.5 day" },
  },
  {
    phase: { zh: "5 活动当天", en: "5 Event day" },
    when: { zh: "D，10:00–18:00", en: "D, 10:00–18:00" },
    org: { zh: "现场计数与吉尼斯见证", en: "Counting and the Guinness witness" },
    us: { zh: "值守：每小时看 /healthz 和日志（封存数、写信耗时、插画用量）", en: "On call: check /healthz and the log hourly (letters sealed, letter times, pictures used)" },
    vol: { zh: "引导参与者、盖印后帮忙写卡", en: "Guide people, write the card after sealing" },
    deliver: { zh: "每小时封存数记录", en: "Hourly sealed-letter log" },
    accept: { zh: "没有一封信丢失；断网后草稿可恢复", en: "No letter lost; drafts recover after a network drop" },
    dur: { zh: "1 天", en: "1 day" },
  },
  {
    phase: { zh: "6 交接", en: "6 Handover" },
    when: { zh: "D+1 → D+3", en: "D+1 → D+3" },
    org: { zh: "确定十年托管方案（域名续费、数据备份保管人）", en: "Decide the 10-year hosting plan (domain renewal, who keeps the backup)" },
    us: { zh: "只导出数量（不含信的内容）；加密备份数据目录；随机抽 10 张卡碰卡复测", en: "Export counts only (no letter contents); encrypted backup of the data dir; tap-test 10 random cards" },
    vol: { zh: "—", en: "—" },
    deliver: { zh: "交接单 + 加密备份", en: "Handover sheet + encrypted backup" },
    accept: { zh: "10/10 张卡能打开；交接单签字", en: "10/10 cards open; handover sheet signed" },
    dur: { zh: "1 天", en: "1 day" },
  },
];

export function numbers(lang: L): { n: string; what: string }[] {
  const zh = lang === "zh";
  return [
    { n: "3:00", what: zh ? "每人的目标时长（活动评分要求）：4 个问题每个约 30 秒打字，再加约 1 分钟写信和确认。从点「开始写信」起算。" : "Target time per person (the event's scoring rule): about 30 s of typing for each of the 4 questions, plus about 1 min for the letter and confirming. Counted from tapping Start." },
    { n: zh ? "4 个问题" : "4 questions", what: zh ? "此刻 / 最在意 / 想问 / 最想看到的一句话。4 问是 3 分钟内答得完的上限（实测每问约 30 秒）。" : "Now / what matters / a question / one sentence. Four is the most that fits in 3 minutes (~30 s each, measured)." },
    { n: zh ? "原话占比 %" : "own-words %", what: zh ? "信里有多大比例和你的回答一字不差（只算至少 4 个汉字或 12 个字母连续相同的片段），按正文字数计。程序逐字比对得出，不是模型自报。" : "The share of the letter, by length, that matches your answers word for word (only runs of at least 4 Chinese characters or 12 letters count). Measured by the program, not reported by the model." },
    { n: "40%–75%", what: zh ? "原话占比的合格区间（我们的设定）：低于 40% 像代写，高于 75% 像照抄。超出就带着实测值重写一次。" : "Accepted own-words range (our setting): under 40% reads like a ghost-writer, over 75% like pasted answers. Outside it, the letter is redrafted once with the measured value." },
    { n: zh ? "10 年" : "10 years", what: zh ? "开启日期是封存那天往后 10 年（订单主题：给十年后的自己）。距开启天数是从今天数到开启日。" : "The opening date is 10 years after the sealing date (the brief: a letter to yourself in 10 years). Days left counts from today to the opening date." },
    { n: zh ? "4–8 位 PIN" : "4–8 digit PIN", what: zh ? "4 位好记，8 位封顶。连续输错 5 次锁 15 分钟（我们的设定）；配合 128 位随机链接，被猜中的概率可忽略。" : "4 digits is easy to remember, 8 is the cap. 5 wrong tries lock it for 15 minutes (our setting); behind a 128-bit random link, guessing is negligible." },
    { n: "No. 00000", what: zh ? "卡片编号由链接令牌的哈希值算出的 5 位数字，只用来区分卡片，看不出链接本身。" : "The card number is a 5-digit number derived from a hash of the link token. It tells cards apart without revealing the link." },
    { n: zh ? "20–45 秒" : "20–45 s", what: zh ? "写信时间：实测 19.9–44.6 秒，最长不超过 85 秒。" : "Letter time: measured 19.9–44.6 s, never more than 85 s." },
    { n: zh ? "约 4–5 秒 / 600 张" : "~4–5 s / 600", what: zh ? `AI 插画：实测 3.9–4.8 秒生成。每台服务器上限 600 张（= 一天约 ${perDay} 人 + 余量，见下方测算），用完改用 Mark印 插画。` : `AI picture: measured 3.9–4.8 s to make. Cap of 600 per server (≈ ${perDay} people a day + margin, see the estimate below); after that the Mark印 illustration is used.` },
    { n: zh ? "30 分钟" : "30 minutes", what: zh ? "封存或输对 PIN 后，这台手机记住你是主人 30 分钟（我们的设定：活动现场的平板是共用的）。之后在这台手机上也要输 PIN。" : "After sealing or entering the PIN, this phone remembers you as the owner for 30 minutes (our setting: booth tablets are shared). After that, the PIN is needed here too." },
    { n: zh ? "2 小时" : "2 hours", what: zh ? "未封存的草稿加密暂存最多 2 小时（钥匙只在你的浏览器里），用于断线恢复，到期自动删除。" : "An unsealed draft is kept encrypted for up to 2 hours (the key is only in your browser) so a dropped connection doesn't lose it, then deleted." },
  ];
}

export function renderSop(lang: L, here: string): string {
  const zh = lang === "zh";
  const T = (b: Bi) => esc(b[lang]);
  const rows = SOP.map(
    (s) => `<section class="panel stack" style="margin-top:12px"><div class="row" style="justify-content:space-between"><b style="font-family:var(--serif);font-size:18px">${T(s.phase)}</b><span class="pill">${T(s.when)} · ${T(s.dur)}</span></div>
<div class="hint"><b>${zh ? "组织方" : "Organiser"}</b>：${T(s.org)}</div>
<div class="hint"><b>${zh ? "我方" : "Our team"}</b>：${T(s.us)}</div>
<div class="hint"><b>${zh ? "志愿者" : "Volunteers"}</b>：${T(s.vol)}</div>
<div class="hint"><b>${zh ? "交付" : "Deliverable"}</b>：${T(s.deliver)}</div>
<div class="hint"><b>${zh ? "验收" : "Acceptance"}</b>：${T(s.accept)}</div></section>`,
  ).join("");
  const load = zh
    ? [
        `活动时段：${EVENT.hours} 小时（10:00–18:00，一天）〔假设，组织方确认〕`,
        `工位：${EVENT.stations} 台手机/平板〔假设〕；每人占用工位约 ${EVENT.minutesPerPerson} 分钟〔假设〕：写信流程 3 分钟（目标，见下方 3:00），写卡约 1 分钟，换人和讲解约 1 分钟，所以每台每小时 ${perStationHour} 人`,
        `高峰：开场和吉尼斯计数各 1 小时满负荷，每小时 ${peakPerHour} 人；其余 ${EVENT.hours - EVENT.peakHours} 小时按 ${EVENT.offPeakUse * 100}% 〔假设〕`,
        `一天约 ${perDay} 封：${EVENT.peakHours} 个高峰小时各 ${peakPerHour} 封，加上其余 ${EVENT.hours - EVENT.peakHours} 小时各 ${peakPerHour * EVENT.offPeakUse} 封`,
        `高峰负载：${peakPerHour} 封/小时 ≈ ${(peakPerHour / 60).toFixed(1)} 封/分钟；写信实测 20–45 秒 → 平均同时 ${((peakPerHour / 60) * 20 / 60).toFixed(1)}–${((peakPerHour / 60) * 45 / 60).toFixed(1)} 个，按 4 个并发准备`,
      ]
    : [
        `Event hours: ${EVENT.hours} (10:00–18:00, one day) [assumption; organiser confirms]`,
        `Stations: ${EVENT.stations} phones/tablets [assumption]; each person holds a station for about ${EVENT.minutesPerPerson} min [assumption]: the 3-min letter flow (target, see 3:00 below), about 1 min writing the card and about 1 min changeover, so ${perStationHour} people per station per hour`,
        `Peaks: the opening hour and the Guinness count hour at full use, ${peakPerHour} people an hour; the other ${EVENT.hours - EVENT.peakHours} hours at ${EVENT.offPeakUse * 100}% [assumption]`,
        `About ${perDay} letters a day: ${EVENT.peakHours} peak hours at ${peakPerHour} each, plus the other ${EVENT.hours - EVENT.peakHours} hours at ${peakPerHour * EVENT.offPeakUse} each`,
        `Peak load: ${peakPerHour} letters/hour ≈ ${(peakPerHour / 60).toFixed(1)}/min; a letter takes 20–45 s (measured) → ${((peakPerHour / 60) * 20 / 60).toFixed(1)}–${((peakPerHour / 60) * 45 / 60).toFixed(1)} running on average; provision 4`,
      ];
  const cost = zh
    ? [
        `写信模型：${money(COST.claude)}〔实测估算：本地命令行工具对一次真实写信报告的费用，按 API 价格折算，不是账单；大头是工具自带的上下文。命令行工具只用于演示和测试，正式活动改用 API 直连，预计更低，上线前重测〕`,
        `对话模型：约 ${money(COST.grokChat)}。3 次追问，每次约 300 个输入和 30 个输出 token，按每百万 token 输入 $1.25、输出 $2.50 计〔服务商公布价，见 app/server/llm.ts〕`,
        `插画模型：${money(COST.image)}〔服务商官方价，每张 $0.02，2026-12 查〕`,
        `每封合计 ≈ ${money(perLetter)}；若触发一次重写，最多 ${money(perLetterWorst)}〔汇率 ${COST.usdCny} 为假设〕`,
        `一天 ${perDay} 封 ≈ ${money(perDay * perLetter)}，最坏 ${money(perDay * perLetterWorst)}`,
        "电费：不适用。模型全部走云端 API，服务器只是一台笔记本级的 Node 进程，没有自建 GPU。",
      ]
    : [
        `Letter model: ${money(COST.claude)} [measured estimate: the cost the local command-line tool reported for one real letter, at API prices, not an invoice; mostly the tool's own context. The tool is for demos and tests only; a real event would call the API directly, expected to cost less; re-measure before quoting]`,
        `Chat model: about ${money(COST.grokChat)}. Three turns of about 300 input and 30 output tokens each, at $1.25 per million input and $2.50 per million output tokens [provider's published price, app/server/llm.ts]`,
        `Picture model: ${money(COST.image)} [the provider's published price, $0.02 per image, checked Dec 2026]`,
        `Per letter ≈ ${money(perLetter)}; with one redraft at most ${money(perLetterWorst)} [exchange rate ${COST.usdCny} is an assumption]`,
        `A ${perDay}-letter day ≈ ${money(perDay * perLetter)}, worst case ${money(perDay * perLetterWorst)}`,
        "Electricity: not applicable. All models are cloud APIs and the server is one laptop-class Node process, with no self-hosted GPU.",
      ];
  const list = (xs: string[]) => `<ul class="hint" style="padding-left:18px;margin:6px 0">${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
  const nums = numbers(lang)
    .map((x) => `<li><b>${esc(x.n)}</b>：${esc(x.what)}</li>`)
    .join("");
  const body = `<main class="wrap stack narrow-wide">
${langBar(lang, here)}
<h1 style="font-family:var(--serif);font-size:24px;margin:4px 0">${zh ? "Mark印 时光胶囊 · 活动执行 SOP" : "Mark印 Time Capsule · Event SOP"}</h1>
<p class="hint">${zh ? "客户：数命SPU社区 / Mark印 活动方。角色：组织方、我方（技术）、志愿者。" : "Client: 数命SPU Community / the Mark印 event organiser. Roles: organiser, our team (tech), volunteers."}</p>
<div class="sop-phases">${rows}</div>
<h2 style="font-family:var(--serif);font-size:20px;margin:22px 0 4px">${zh ? "活动负载测算" : "Event load"}</h2>${list(load)}
<h2 style="font-family:var(--serif);font-size:20px;margin:22px 0 4px">${zh ? "每封信成本" : "Cost per letter"}</h2>${list(cost)}
<h2 id="numbers" style="font-family:var(--serif);font-size:20px;margin:22px 0 4px">${zh ? "页面上每个数字的含义" : "What every number on the pages means"}</h2><ul class="hint" style="padding-left:18px;margin:6px 0">${nums}</ul>
${footer(lang)}
</main>`;
  return page(lang, zh ? "Mark印 · 活动执行 SOP" : "Mark印 · Event SOP", body);
}
